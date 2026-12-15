"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  HEALTH_COLOR,
  HEALTH_LABEL,
  PROJECT_HEALTHS,
  type OkrOption,
  type Project,
  type ProjectColumn,
  type ProjectDoc,
  type ProjectOwner,
  type ProjectTask,
} from "@/lib/projects";
import { TEAMS, TEAM_LABEL, type Team } from "@/lib/teams";
import {
  addDoc as addDocAction,
  addTask as addTaskAction,
  createColumn,
  createProject,
  deleteColumn,
  deleteDoc as deleteDocAction,
  deleteProject,
  deleteTask as deleteTaskAction,
  moveProjects,
  renameColumn,
  reorderColumns,
  reorderTasks as reorderTasksAction,
  setProjectOkrs,
  toggleTask as toggleTaskAction,
  updateProject,
  updateTask as updateTaskAction,
  updateTaskDueDate as updateTaskDueDateAction,
  updateTaskOwner as updateTaskOwnerAction,
} from "@/app/proyectos/actions";
import { GanttView } from "./GanttView";
import { ProjectCard } from "./ProjectCard";
import { ProjectModal, type ModalHandlers } from "./ProjectModal";
import { WeekView } from "./WeekView";
import type { CalendarEvent, CalendarStatus } from "@/lib/events";

const NONE = "__none__";
/** Proyecto ficticio para las iniciativas sin proyecto (solo en la vista Semana, 2026-12-15). */
const LOOSE_ID = "__loose__";
type StatusFilter = "all" | "active" | "done";
type Filter = { team: Team | "all"; mine: boolean; status: StatusFilter };
// "semana": planificador de iniciativas por persona (Carlos 2026-12-15), ver WeekView.tsx.
type View = "kanban" | "gantt" | "semana";

const NO_TASKS: ProjectTask[] = [];

/** Proyecto en blanco recién creado (espejo de los defaults de la tabla). */
function blankProject(
  id: string,
  columnId: string | null,
  position: number,
): Project {
  return {
    id,
    title: "Nuevo proyecto",
    info: "",
    successCriteria: "",
    columnId,
    position,
    health: "on_track",
    priority: "medium",
    ownerId: null,
    owner: null,
    team: null,
    startDate: null,
    endDate: null,
    strategicPriorityId: null,
    okrIds: [],
    tasks: [],
    docs: [],
  };
}

export function ProjectsBoard({
  columns: initialColumns,
  projects: initialProjects,
  looseTasks: initialLoose = NO_TASKS,
  meetings,
  calendar,
  members,
  okrOptions,
  currentMemberId,
  initialOpenId,
}: {
  columns: ProjectColumn[];
  projects: Project[];
  /** Iniciativas sin proyecto (p. ej. apuntadas por privado a Maru). */
  looseTasks?: ProjectTask[];
  /** Google Calendar de quien mira, para la vista Semana (2026-12-15). */
  meetings?: CalendarEvent[];
  calendar?: CalendarStatus;
  members: ProjectOwner[];
  okrOptions: OkrOption[];
  currentMemberId: string;
  /** Proyecto que se abre al cargar (enlace desde /estrategia). */
  initialOpenId?: string | null;
}) {
  const router = useRouter();
  const [columns, setColumns] = useState(initialColumns);
  const [projects, setProjects] = useState(initialProjects);
  const [loose, setLoose] = useState(initialLoose);
  const [openId, setOpenId] = useState<string | null>(initialOpenId ?? null);
  const [filter, setFilter] = useState<Filter>({
    team: "all",
    mine: false,
    status: "all",
  });
  const [view, setViewState] = useState<View>("kanban");
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropCol, setDropCol] = useState<string | null>(null);
  const dragRef = useRef<string | null>(null);
  // Arrastre de columnas (independiente del de tarjetas): columna arrastrada y dónde caería.
  const [colDragId, setColDragId] = useState<string | null>(null);
  const [colHover, setColHover] = useState<{
    id: string;
    after: boolean;
  } | null>(null);
  // Vista recordada entre recargas.
  const [viewHydrated, setViewHydrated] = useState(false);
  if (!viewHydrated) {
    setViewHydrated(true);
    try {
      const v = localStorage.getItem("hub:proyectos:view");
      if (v === "gantt" || v === "kanban" || v === "semana") setViewState(v);
    } catch {
      // sin localStorage
    }
  }
  function setView(v: View) {
    setViewState(v);
    try {
      localStorage.setItem("hub:proyectos:view", v);
    } catch {
      // sin persistencia
    }
  }

  // Resincroniza con el servidor SOLO cuando llega un payload nuevo (tras `router.refresh`
  // en un fallo o navegación). Patrón "ajustar estado en render" de la doc de React.
  const [seenCols, setSeenCols] = useState(initialColumns);
  const [seenProjects, setSeenProjects] = useState(initialProjects);
  const [seenLoose, setSeenLoose] = useState(initialLoose);
  if (
    seenCols !== initialColumns ||
    seenProjects !== initialProjects ||
    seenLoose !== initialLoose
  ) {
    setSeenCols(initialColumns);
    setSeenProjects(initialProjects);
    setSeenLoose(initialLoose);
    setLoose(initialLoose);
    setColumns(initialColumns);
    setProjects(initialProjects);
  }

  /** Lanza la escritura en segundo plano; si falla, resincroniza desde el servidor. */
  const fire = useCallback(
    (p: Promise<unknown>) => {
      p.catch((err) => {
        console.error("[proyectos] escritura fallida:", err);
        router.refresh();
      });
    },
    [router],
  );

  const patchProject = useCallback(
    (id: string, patch: Partial<Project>, action?: Promise<unknown>) => {
      setProjects((ps) =>
        ps.map((p) => (p.id === id ? { ...p, ...patch } : p)),
      );
      if (action) fire(action);
    },
    [fire],
  );

  const reschedule = useCallback(
    (id: string, startDate: string, endDate: string) => {
      patchProject(
        id,
        { startDate, endDate },
        updateProject(id, { startDate, endDate }),
      );
    },
    [patchProject],
  );

  const visible = useMemo(
    () =>
      projects.filter(
        (p) =>
          (filter.team === "all" || p.team === filter.team) &&
          (!filter.mine ||
            p.ownerId === currentMemberId ||
            p.tasks.some((t) => t.ownerId === currentMemberId)) &&
          (filter.status === "all" ||
            (filter.status === "done"
              ? p.health === "done"
              : p.health !== "done")),
      ),
    [projects, filter, currentMemberId],
  );

  const byColumn = useMemo(() => {
    const map = new Map<string, Project[]>();
    for (const c of columns) map.set(c.id, []);
    map.set(NONE, []);
    for (const p of visible) {
      const key = p.columnId && map.has(p.columnId) ? p.columnId : NONE;
      map.get(key)!.push(p);
    }
    for (const list of map.values())
      list.sort((a, b) => a.position - b.position);
    return map;
  }, [columns, visible]);

  const noColumn = byColumn.get(NONE) ?? [];

  // Vista Semana: los proyectos más un "Sin proyecto" con las iniciativas sueltas (si hay).
  const weekProjects = useMemo(
    () =>
      loose.length === 0
        ? projects
        : [
            ...projects,
            {
              ...blankProject(LOOSE_ID, null, 1e9),
              title: "Sin proyecto",
              priority: "low" as const,
              tasks: loose,
            },
          ],
    [projects, loose],
  );

  function endDrag() {
    dragRef.current = null;
    setDragId(null);
    setDropCol(null);
  }

  /** Suelta la tarjeta arrastrada en `colId` antes de `beforeId` (o al final). Optimista. */
  function dropInColumn(colId: string, beforeId: string | null) {
    const pid = dragRef.current;
    endDrag();
    if (!pid) return;
    const key = colId || NONE;
    const targetColId = colId || null;
    const ids = (byColumn.get(key) ?? [])
      .map((p) => p.id)
      .filter((id) => id !== pid);
    const at = beforeId ? ids.indexOf(beforeId) : ids.length;
    ids.splice(at < 0 ? ids.length : at, 0, pid);

    setProjects((ps) => {
      const order = new Map(ids.map((id, i) => [id, i]));
      return ps.map((p) =>
        order.has(p.id)
          ? { ...p, columnId: targetColId, position: order.get(p.id)! }
          : p,
      );
    });
    fire(moveProjects(targetColId, ids));
  }

  // --- CRUD proyectos ---

  async function addProject(columnId: string | null) {
    const key = columnId ?? NONE;
    const position = (byColumn.get(key) ?? []).length;
    try {
      const id = await createProject(columnId);
      setProjects((ps) => [...ps, blankProject(id, columnId, position)]);
      setOpenId(id);
    } catch (err) {
      console.error("[proyectos] crear proyecto falló:", err);
      router.refresh();
    }
  }

  function removeProject(id: string) {
    setProjects((ps) => ps.filter((p) => p.id !== id));
    setOpenId(null);
    fire(deleteProject(id));
  }

  // --- CRUD columnas ---

  async function addColumn() {
    try {
      const col = await createColumn();
      setColumns((cs) => [...cs, col]);
    } catch (err) {
      console.error("[proyectos] crear columna falló:", err);
      router.refresh();
    }
  }
  function renameCol(id: string, label: string) {
    const clean = label.trim() || "Sin nombre";
    setColumns((cs) =>
      cs.map((c) => (c.id === id ? { ...c, label: clean } : c)),
    );
    fire(renameColumn(id, clean));
  }
  /** Aplica un orden nuevo de columnas (optimista) y lo persiste. */
  function applyColumnOrder(next: ProjectColumn[]) {
    setColumns(next.map((c, i) => ({ ...c, position: i })));
    fire(reorderColumns(next.map((c) => c.id)));
  }
  /** Mueve `id` antes/después de la columna `targetId`. */
  function moveColumn(id: string, targetId: string, after: boolean) {
    if (id === targetId) return;
    const moving = columns.find((c) => c.id === id);
    const rest = columns.filter((c) => c.id !== id);
    let at = rest.findIndex((c) => c.id === targetId);
    if (!moving || at < 0) return;
    if (after) at += 1;
    const next = [...rest];
    next.splice(at, 0, moving);
    applyColumnOrder(next);
  }
  /** Mueve `id` una posición a la izquierda (-1) o a la derecha (+1). */
  function shiftColumn(id: string, dir: -1 | 1) {
    const i = columns.findIndex((c) => c.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= columns.length) return;
    const next = [...columns];
    [next[i], next[j]] = [next[j], next[i]];
    applyColumnOrder(next);
  }
  function endColDrag() {
    setColDragId(null);
    setColHover(null);
  }
  function removeColumn(id: string) {
    setColumns((cs) => cs.filter((c) => c.id !== id));
    setProjects((ps) =>
      ps.map((p) => (p.columnId === id ? { ...p, columnId: null } : p)),
    );
    fire(deleteColumn(id));
  }

  // --- Handlers del modal (optimistas) ---

  const openProject = projects.find((p) => p.id === openId) ?? null;

  const setTasks = useCallback(
    (pid: string, fn: (t: ProjectTask[]) => ProjectTask[]) =>
      setProjects((ps) =>
        ps.map((p) => (p.id === pid ? { ...p, tasks: fn(p.tasks) } : p)),
      ),
    [],
  );

  /** Marca/desmarca una tarea; la usan tanto el modal como el desplegable de la tarjeta. */
  const toggleProjectTask = useCallback(
    (pid: string, taskId: string, done: boolean) => {
      setTasks(pid, (t) =>
        t.map((x) => (x.id === taskId ? { ...x, done } : x)),
      );
      if (!taskId.startsWith("tmp_")) fire(toggleTaskAction(taskId, done));
    },
    [fire, setTasks],
  );

  const modalHandlers: ModalHandlers = useMemo(() => {
    const setDocs = (pid: string, fn: (d: ProjectDoc[]) => ProjectDoc[]) =>
      setProjects((ps) =>
        ps.map((p) => (p.id === pid ? { ...p, docs: fn(p.docs) } : p)),
      );

    return {
      patch: (pid, patch) => {
        // patch usa las claves del modal (ownerId/team/…); reflejamos owner también.
        const local: Partial<Project> = { ...patch };
        if ("ownerId" in patch) {
          local.ownerId = patch.ownerId ?? null;
          local.owner = patch.ownerId
            ? (members.find((m) => m.id === patch.ownerId) ?? null)
            : null;
        }
        // Cambiar de prioridad estratégica vacía los OKR enlazados (el servidor hace lo mismo).
        if ("strategicPriorityId" in patch) local.okrIds = [];
        patchProject(pid, local, updateProject(pid, patch));
      },
      setOkrs: (pid, itemIds) =>
        patchProject(pid, { okrIds: itemIds }, setProjectOkrs(pid, itemIds)),
      addTask: async (pid, label) => {
        const tmp: ProjectTask = {
          id: `tmp_${Date.now()}`,
          label,
          done: false,
          position: 1e9,
          ownerId: null,
          owner: null,
          dueDate: null,
        };
        setTasks(pid, (t) => [...t, tmp]);
        try {
          const real = await addTaskAction(pid, label);
          if (real)
            setTasks(pid, (t) => t.map((x) => (x.id === tmp.id ? real : x)));
          else setTasks(pid, (t) => t.filter((x) => x.id !== tmp.id));
        } catch (err) {
          console.error(err);
          router.refresh();
        }
      },
      toggleTask: toggleProjectTask,
      updateTask: (pid, id, label) => {
        setTasks(pid, (t) => t.map((x) => (x.id === id ? { ...x, label } : x)));
        if (!id.startsWith("tmp_")) fire(updateTaskAction(id, label));
      },
      setTaskOwner: (pid, id, ownerId) => {
        const owner = ownerId
          ? (members.find((m) => m.id === ownerId) ?? null)
          : null;
        setTasks(pid, (t) =>
          t.map((x) => (x.id === id ? { ...x, ownerId, owner } : x)),
        );
        if (!id.startsWith("tmp_")) fire(updateTaskOwnerAction(id, ownerId));
      },
      setTaskDueDate: (pid, id, dueDate) => {
        setTasks(pid, (t) =>
          t.map((x) => (x.id === id ? { ...x, dueDate } : x)),
        );
        if (!id.startsWith("tmp_")) fire(updateTaskDueDateAction(id, dueDate));
      },
      reorderTasks: (pid, ids) => {
        setTasks(pid, (t) => {
          const byId = new Map(t.map((x) => [x.id, x]));
          return ids.map((id, i) => ({ ...byId.get(id)!, position: i }));
        });
        fire(reorderTasksAction(pid, ids));
      },
      deleteTask: (pid, id) => {
        setTasks(pid, (t) => t.filter((x) => x.id !== id));
        if (!id.startsWith("tmp_")) fire(deleteTaskAction(id));
      },
      addDoc: async (pid, label, url) => {
        const tmp: ProjectDoc = {
          id: `tmp_${Date.now()}`,
          label: label || url,
          url,
          position: 1e9,
        };
        setDocs(pid, (d) => [...d, tmp]);
        try {
          const real = await addDocAction(pid, label, url);
          if (real)
            setDocs(pid, (d) => d.map((x) => (x.id === tmp.id ? real : x)));
          else setDocs(pid, (d) => d.filter((x) => x.id !== tmp.id));
        } catch (err) {
          console.error(err);
          router.refresh();
        }
      },
      deleteDoc: (pid, id) => {
        setDocs(pid, (d) => d.filter((x) => x.id !== id));
        if (!id.startsWith("tmp_")) fire(deleteDocAction(id));
      },
      remove: removeProject,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fire, members, patchProject, router, setTasks, toggleProjectTask]);

  return (
    <>
      <div className="pj mx-auto flex min-h-0 w-full max-w-[1180px] flex-1 flex-col px-4 py-6 sm:px-6 lg:px-10">
        <div className="flex shrink-0 flex-col gap-3">
          <div className="aurora-light hub-reveal flex flex-wrap items-end justify-between gap-4 rounded-[20px] px-5 py-3 sm:px-6">
            <div>
              <h1 className="page-title text-2xl tracking-tight text-[var(--text-primary)] sm:text-3xl">
                Proyectos
              </h1>
              <p className="max-w-xl text-xs text-[var(--text-secondary)]">
                Qué se está haciendo, quién lo lleva y en qué punto está cada
                cosa.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <HeroStat
                label="Proyectos"
                value={visible.length}
                color="var(--brand-sea)"
              />
              {PROJECT_HEALTHS.filter((h) => h !== "done").map((h) => (
                <HeroStat
                  key={h}
                  label={HEALTH_LABEL[h]}
                  value={visible.filter((p) => p.health === h).length}
                  color={HEALTH_COLOR[h]}
                />
              ))}
            </div>
          </div>
          <div className="glass flex flex-wrap items-center gap-2 rounded-xl border border-[var(--border)] px-3 py-1.5 shadow-[0_8px_30px_-20px_rgba(45,56,82,0.35)]">
            <div className="flex items-center gap-0.5 rounded-full border border-[var(--border)] p-0.5">
              <ViewTab
                active={view === "kanban"}
                onClick={() => setView("kanban")}
              >
                Kanban
              </ViewTab>
              <ViewTab
                active={view === "gantt"}
                onClick={() => setView("gantt")}
              >
                Gantt
              </ViewTab>
              <ViewTab
                active={view === "semana"}
                onClick={() => setView("semana")}
              >
                Semana
              </ViewTab>
            </div>
            {/* En "Semana" los filtros de proyecto no aplican: manda el selector de persona de la vista. */}
            {view !== "semana" && (
              <>
                <span className="mx-1 h-4 w-px bg-[var(--border)]" />
                <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                  Filtrar
                </span>
                <Chip
                  active={filter.team === "all"}
                  onClick={() => setFilter((f) => ({ ...f, team: "all" }))}
                >
                  Todos
                </Chip>
                {TEAMS.map((t) => (
                  <Chip
                    key={t}
                    active={filter.team === t}
                    onClick={() =>
                      setFilter((f) => ({
                        ...f,
                        team: f.team === t ? "all" : t,
                      }))
                    }
                  >
                    {TEAM_LABEL[t]}
                  </Chip>
                ))}
                <span className="mx-1 h-4 w-px bg-[var(--border)]" />
                <Chip
                  active={filter.mine}
                  onClick={() => setFilter((f) => ({ ...f, mine: !f.mine }))}
                >
                  Míos
                </Chip>
                <span className="mx-1 h-4 w-px bg-[var(--border)]" />
                {(
                  [
                    ["all", "Cualquiera"],
                    ["active", "En curso"],
                    ["done", "Terminados"],
                  ] as [StatusFilter, string][]
                ).map(([key, label]) => (
                  <Chip
                    key={key}
                    active={filter.status === key}
                    onClick={() => setFilter((f) => ({ ...f, status: key }))}
                  >
                    {label}
                  </Chip>
                ))}
              </>
            )}
            {view === "kanban" && (
              <button
                type="button"
                onClick={addColumn}
                className="ml-auto rounded-full border border-dashed border-[var(--border)] px-3 py-1 text-xs font-semibold text-[var(--text-secondary)] transition-colors hover:border-[var(--brand-water)] hover:text-[var(--text-primary)]"
              >
                + Columna
              </button>
            )}
          </div>
        </div>

        {view === "semana" ? (
          <WeekView
            projects={weekProjects}
            meetings={meetings}
            calendar={calendar}
            members={members}
            currentMemberId={currentMemberId}
            onToggle={(pid, tid, done) => {
              if (pid !== LOOSE_ID) return toggleProjectTask(pid, tid, done);
              setLoose((ts) =>
                ts.map((t) => (t.id === tid ? { ...t, done } : t)),
              );
              fire(toggleTaskAction(tid, done));
            }}
            onSetDue={(pid, tid, due) => {
              if (pid !== LOOSE_ID)
                return modalHandlers.setTaskDueDate(pid, tid, due);
              setLoose((ts) =>
                ts.map((t) => (t.id === tid ? { ...t, dueDate: due } : t)),
              );
              fire(updateTaskDueDateAction(tid, due));
            }}
            onOpen={(pid) => {
              if (pid !== LOOSE_ID) setOpenId(pid);
            }}
            onDelete={(pid, tid) => {
              if (pid !== LOOSE_ID) return modalHandlers.deleteTask(pid, tid);
              setLoose((ts) => ts.filter((t) => t.id !== tid));
              fire(deleteTaskAction(tid));
            }}
          />
        ) : view === "gantt" ? (
          <div className="card mt-4 flex min-h-0 flex-1 flex-col overflow-hidden">
            <GanttView
              projects={visible}
              columns={columns}
              onOpen={setOpenId}
              onReschedule={reschedule}
            />
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 gap-4 overflow-x-auto pb-2 pt-4">
            {columns.map((col, idx) => (
              <Column
                key={col.id}
                col={col}
                colDragging={colDragId === col.id}
                colDragActive={colDragId !== null}
                colDropSide={
                  colHover?.id === col.id && colDragId !== col.id
                    ? colHover.after
                      ? "after"
                      : "before"
                    : null
                }
                onColDragStart={() => setColDragId(col.id)}
                onColDragEnd={endColDrag}
                onColReorderOver={(after) => setColHover({ id: col.id, after })}
                onColReorderDrop={(after) => {
                  if (colDragId) moveColumn(colDragId, col.id, after);
                  endColDrag();
                }}
                onMoveLeft={idx > 0 ? () => shiftColumn(col.id, -1) : undefined}
                onMoveRight={
                  idx < columns.length - 1
                    ? () => shiftColumn(col.id, 1)
                    : undefined
                }
                projects={byColumn.get(col.id) ?? []}
                dragId={dragId}
                isDropTarget={dropCol === col.id}
                onColDragOver={() => setDropCol(col.id)}
                onColDrop={() => dropInColumn(col.id, null)}
                onCardDrop={(beforeId) => dropInColumn(col.id, beforeId)}
                onCardDragStart={(id) => {
                  dragRef.current = id;
                  setDragId(id);
                }}
                onCardDragEnd={endDrag}
                onOpen={setOpenId}
                onAdd={() => addProject(col.id)}
                onRename={(label) => renameCol(col.id, label)}
                onDelete={() => removeColumn(col.id)}
              />
            ))}

            {noColumn.length > 0 && (
              <Column
                col={{ id: NONE, label: "Sin columna", position: 999 }}
                projects={noColumn}
                dragId={dragId}
                isDropTarget={dropCol === NONE}
                onColDragOver={() => setDropCol(NONE)}
                onColDrop={() => dropInColumn("", null)}
                onCardDrop={(beforeId) => dropInColumn("", beforeId)}
                onCardDragStart={(id) => {
                  dragRef.current = id;
                  setDragId(id);
                }}
                onCardDragEnd={endDrag}
                onOpen={setOpenId}
              />
            )}
          </div>
        )}
      </div>

      {openProject && (
        <ProjectModal
          project={openProject}
          members={members}
          okrOptions={okrOptions}
          handlers={modalHandlers}
          onClose={() => setOpenId(null)}
        />
      )}
    </>
  );
}

function Column({
  col,
  projects,
  dragId,
  isDropTarget,
  onColDragOver,
  onColDrop,
  onCardDrop,
  onCardDragStart,
  onCardDragEnd,
  onOpen,
  onAdd,
  onRename,
  onDelete,
  colDragging = false,
  colDragActive = false,
  colDropSide = null,
  onColDragStart,
  onColDragEnd,
  onColReorderOver,
  onColReorderDrop,
  onMoveLeft,
  onMoveRight,
}: {
  colDragging?: boolean;
  colDragActive?: boolean;
  colDropSide?: "before" | "after" | null;
  onColDragStart?: () => void;
  onColDragEnd?: () => void;
  onColReorderOver?: (after: boolean) => void;
  onColReorderDrop?: (after: boolean) => void;
  onMoveLeft?: () => void;
  onMoveRight?: () => void;
  col: ProjectColumn;
  projects: Project[];
  dragId: string | null;
  isDropTarget: boolean;
  onColDragOver: () => void;
  onColDrop: () => void;
  onCardDrop: (beforeId: string | null) => void;
  onCardDragStart: (id: string) => void;
  onCardDragEnd: () => void;
  onOpen: (id: string) => void;
  onAdd?: () => void;
  onRename?: (label: string) => void;
  onDelete?: () => void;
}) {
  const [renaming, setRenaming] = useState(false);
  const [menu, setMenu] = useState(false);
  const editable = !!onRename;

  return (
    <section
      className="flex w-[272px] shrink-0 flex-col rounded-[18px] border border-[var(--border)] bg-[color-mix(in_srgb,var(--surface-1)_55%,transparent)] shadow-[0_10px_34px_-22px_rgba(45,56,82,0.45)] backdrop-blur-md transition-colors"
      style={{
        ...(isDropTarget ? { borderColor: "var(--brand-water)" } : null),
        ...(colDragging ? { opacity: 0.45 } : null),
        ...(colDropSide === "before"
          ? { boxShadow: "-4px 0 0 0 var(--brand-water)" }
          : null),
        ...(colDropSide === "after"
          ? { boxShadow: "4px 0 0 0 var(--brand-water)" }
          : null),
      }}
      onDragOver={(e) => {
        if (colDragActive) {
          // Reordenando columnas: solo las columnas reales (con handler) son destino.
          if (onColReorderOver) {
            e.preventDefault();
            const r = e.currentTarget.getBoundingClientRect();
            onColReorderOver(e.clientX > r.left + r.width / 2);
          }
          return;
        }
        if (dragId) {
          e.preventDefault();
          onColDragOver();
        }
      }}
      onDrop={(e) => {
        if (colDragActive) {
          if (onColReorderDrop) {
            e.preventDefault();
            const r = e.currentTarget.getBoundingClientRect();
            onColReorderDrop(e.clientX > r.left + r.width / 2);
          }
          return;
        }
        if (dragId) {
          e.preventDefault();
          onColDrop();
        }
      }}
    >
      <header
        className={`flex items-center gap-2 px-3 py-2 ${onColDragStart && !renaming ? "cursor-grab active:cursor-grabbing" : ""}`}
        draggable={!!onColDragStart && !renaming}
        onDragStart={(e) => {
          if (!onColDragStart) return;
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", col.id); // Firefox exige datos para iniciar el arrastre
          onColDragStart();
        }}
        onDragEnd={() => onColDragEnd?.()}
      >
        <span
          aria-hidden
          className="h-2 w-2 shrink-0 rounded-full"
          style={{
            background:
              "linear-gradient(135deg, var(--brand-water), var(--brand-sea))",
          }}
        />
        {renaming && editable ? (
          <input
            autoFocus
            defaultValue={col.label}
            onBlur={(e) => {
              onRename?.(e.target.value);
              setRenaming(false);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
              if (e.key === "Escape") setRenaming(false);
            }}
            className="min-w-0 flex-1 rounded bg-[var(--surface-1)] px-1 text-sm font-semibold text-[var(--text-primary)] outline-none ring-1 ring-[var(--brand-water)]"
          />
        ) : (
          <span className="min-w-0 flex-1 truncate text-xs font-semibold uppercase tracking-[0.06em] text-[var(--text-primary)]">
            {col.label}
          </span>
        )}
        <span className="shrink-0 rounded-full bg-[color-mix(in_srgb,var(--brand-water)_16%,transparent)] px-2 py-0.5 text-[11px] font-bold text-[var(--brand-sea)]">
          {projects.length}
        </span>
        {editable && (
          <div className="relative">
            <button
              type="button"
              onClick={() => setMenu((v) => !v)}
              aria-label="Opciones de la columna"
              className="grid h-6 w-6 place-items-center rounded text-[var(--text-muted)] hover:bg-[var(--row-hover)] hover:text-[var(--text-primary)]"
            >
              ⋯
            </button>
            {menu && (
              <div
                className="absolute right-0 top-7 z-20 w-48 overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--surface-1)] py-1 shadow-md"
                onMouseLeave={() => setMenu(false)}
              >
                {onMoveLeft && (
                  <button
                    type="button"
                    onClick={() => {
                      onMoveLeft();
                      setMenu(false);
                    }}
                    className="block w-full px-3 py-1.5 text-left text-sm text-[var(--text-secondary)] hover:bg-[var(--row-hover)] hover:text-[var(--text-primary)]"
                  >
                    ← Mover a la izquierda
                  </button>
                )}
                {onMoveRight && (
                  <button
                    type="button"
                    onClick={() => {
                      onMoveRight();
                      setMenu(false);
                    }}
                    className="block w-full px-3 py-1.5 text-left text-sm text-[var(--text-secondary)] hover:bg-[var(--row-hover)] hover:text-[var(--text-primary)]"
                  >
                    Mover a la derecha →
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setRenaming(true);
                    setMenu(false);
                  }}
                  className="block w-full px-3 py-1.5 text-left text-sm text-[var(--text-secondary)] hover:bg-[var(--row-hover)] hover:text-[var(--text-primary)]"
                >
                  Renombrar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onDelete?.();
                    setMenu(false);
                  }}
                  className="block w-full px-3 py-1.5 text-left text-sm text-[var(--text-secondary)] hover:bg-[var(--row-hover)] hover:text-[var(--status-critical)]"
                >
                  Borrar columna
                </button>
              </div>
            )}
          </div>
        )}
      </header>

      <div className="flex min-h-16 flex-1 flex-col gap-2 overflow-y-auto px-2 pb-2">
        {projects.map((p) => (
          <div
            key={p.id}
            onDragOver={(e) => {
              if (dragId && dragId !== p.id) {
                e.preventDefault();
                onColDragOver();
              }
            }}
            onDrop={(e) => {
              if (dragId) {
                e.preventDefault();
                e.stopPropagation();
                const r = e.currentTarget.getBoundingClientRect();
                const after = e.clientY > r.top + r.height / 2;
                onCardDrop(after ? nextId(projects, p.id) : p.id);
              }
            }}
          >
            <ProjectCard
              project={p}
              dragging={dragId === p.id}
              onOpen={() => onOpen(p.id)}
              onDragStart={(e) => {
                e.dataTransfer.effectAllowed = "move";
                onCardDragStart(p.id);
              }}
              onDragEnd={onCardDragEnd}
            />
          </div>
        ))}

        {onAdd && (
          <button
            type="button"
            onClick={onAdd}
            className="rounded-xl border border-dashed border-[var(--border)] py-2 text-xs font-semibold text-[var(--text-muted)] transition-colors hover:border-[var(--brand-water)] hover:text-[var(--text-primary)]"
          >
            + Proyecto
          </button>
        )}
      </div>
    </section>
  );
}

function nextId(list: Project[], id: string): string | null {
  const i = list.findIndex((p) => p.id === id);
  return i >= 0 && i + 1 < list.length ? list[i + 1].id : null;
}

function Chip({
  active,
  onClick,
  accent,
  children,
}: {
  active: boolean;
  onClick: () => void;
  accent?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-full px-2.5 py-1 text-xs font-semibold transition-colors"
      style={{
        background: active
          ? `color-mix(in srgb, ${accent ?? "var(--brand-water)"} 16%, transparent)`
          : "transparent",
        color: active ? (accent ?? "var(--brand-sea)") : "var(--text-muted)",
      }}
    >
      {children}
    </button>
  );
}

function HeroStat({
  label,
  value,
  color,
}: {
  label: string;
  value: number;
  color: string;
}) {
  return (
    <div className="glass flex min-w-[78px] flex-col rounded-xl border border-[var(--border)] px-3 py-1">
      <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
        <span
          aria-hidden
          className="h-1.5 w-1.5 rounded-full"
          style={{ background: color }}
        />
        {label}
      </span>
      <span className="page-title text-xl leading-tight tabular-nums text-[var(--text-primary)]">
        {value}
      </span>
    </div>
  );
}

function ViewTab({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-full px-3 py-1 text-xs font-semibold transition-colors"
      style={{
        background: active ? "var(--brand-sea)" : "transparent",
        boxShadow: active
          ? "0 4px 12px -4px color-mix(in srgb, var(--brand-sea) 60%, transparent)"
          : undefined,
        color: active ? "#fff" : "var(--text-muted)",
      }}
    >
      {children}
    </button>
  );
}
