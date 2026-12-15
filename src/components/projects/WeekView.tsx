"use client";

/**
 * Vista "Semana" de /proyectos: planificar el día o la semana con las iniciativas de una persona.
 * (Carlos 2026-12-15: "visualizar tus iniciativas, agrupadas por proyecto, para planearte el día o la semana").
 *
 * - Qué iniciativas salen (opción A elegida por Carlos): las que tienen a la persona como responsable, más
 *   las que no tienen responsable en proyectos de los que es encargada. Proyectos terminados fuera.
 * - Izquierda: pendientes sin fecha, agrupadas por proyecto (prioridad alta → baja). Derecha: lunes a viernes
 *   (fin de semana solo si hay algo). Arrastrar a un día pone `due_date`; arrastrar a la izquierda la quita.
 * - Se abre en "Hoy"; "Semana" a un clic (Carlos 2026-12-15).
 * - Dentro de cada día, atrasadas y "Más adelante" también se agrupa por proyecto (Carlos 2026-12-15).
 * - Tarjetas redondeadas y con sombra suave (Carlos 2026-12-15: "más redondas, más modernete").
 * - Reuniones del Google Calendar de quien mira arriba de cada día (solo en su propia semana, 2026-12-15).
 * - Usa la misma `due_date` que /calendario, así que lo planificado aquí aparece también allí. Sin tablas nuevas.
 */
import { useMemo, useState } from "react";
import { ConnectCalendar } from "@/components/ConnectCalendar";
import { TEAM_ACCENT, TEAM_LABEL } from "@/lib/teams";
import type { CalendarEvent, CalendarStatus } from "@/lib/events";
import {
  byProjectPriority,
  type Project,
  type ProjectOwner,
  type ProjectTask,
} from "@/lib/projects";

type Item = { task: ProjectTask; project: Project };

const WEEKDAY = [
  "Lunes",
  "Martes",
  "Miércoles",
  "Jueves",
  "Viernes",
  "Sábado",
  "Domingo",
];

/** ISO `yyyy-mm-dd` en hora LOCAL. */
function iso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function addDays(d: Date, n: number): Date {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}
function mondayOf(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}
/** Agrupa por proyecto (prioridad alta → baja) conservando el orden de las iniciativas dentro de cada grupo. */
/** Punto de color del EQUIPO del proyecto, el mismo que en el Kanban (Carlos 2026-12-15: antes era la prioridad
 * y el naranja de "media" parecía un aviso). Sin equipo, gris. */
function teamColor(p: Project): string {
  return p.team ? TEAM_ACCENT[p.team] : "var(--text-muted)";
}

/** Fondo suave del color del equipo: cada proyecto es un bloque y sus tareas, filas blancas dentro (2026-12-15:
 * "confuso a simple vista": antes el nombre del proyecto era un texto gris suelto entre tarjetas iguales). */
function blockStyle(p: Project): React.CSSProperties {
  return {
    background: `color-mix(in srgb, ${teamColor(p)} 9%, var(--surface-1))`,
  };
}

/** Cabecera del bloque: etiqueta del equipo (color) + nombre del proyecto en negrita. */
function BlockHeader({
  project,
  extra,
}: {
  project: Project;
  extra?: React.ReactNode;
}) {
  const c = teamColor(project);
  return (
    <span className="flex min-w-0 flex-1 items-center gap-2">
      <span
        className="shrink-0 rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-white"
        style={{ background: c }}
      >
        {project.team ? TEAM_LABEL[project.team] : "Sin equipo"}
      </span>
      <span className="min-w-0 flex-1 truncate text-[12px] font-bold text-[var(--text-primary)]">
        {project.id === "__loose__" ? "Sin proyecto" : project.title}
      </span>
      {extra}
    </span>
  );
}

function groupByProject(list: Item[]): { project: Project; items: Item[] }[] {
  const groups = new Map<string, { project: Project; items: Item[] }>();
  for (const x of list) {
    const g = groups.get(x.project.id) ?? { project: x.project, items: [] };
    g.items.push(x);
    groups.set(x.project.id, g);
  }
  return [...groups.values()].sort((a, b) =>
    byProjectPriority(a.project, b.project),
  );
}

function shortDate(d: Date): string {
  return d.toLocaleDateString("es-ES", { day: "numeric", month: "short" });
}

const NO_MEETINGS: CalendarEvent[] = [];
const MEETING = "#db2777"; // mismo rosa que las reuniones en /calendario (el violeta es del equipo Programa)

/** Día (yyyy-mm-dd, hora de Madrid) en que cae cada reunión; las de varios días, en todos. */
function meetingDays(m: CalendarEvent): string[] {
  if (!m.allDay) {
    return [
      new Date(m.startsAt).toLocaleDateString("sv-SE", {
        timeZone: "Europe/Madrid",
      }),
    ];
  }
  const first = m.startsAt.slice(0, 10);
  const last = (m.endsAt ?? m.startsAt).slice(0, 10);
  const out: string[] = [];
  for (
    let d = new Date(`${first}T00:00:00Z`);
    d.toISOString().slice(0, 10) <= last;
    d.setUTCDate(d.getUTCDate() + 1)
  ) {
    out.push(d.toISOString().slice(0, 10));
    if (out.length > 31) break;
  }
  return out;
}
function meetingTime(m: CalendarEvent): string {
  if (m.allDay) return "Todo el día";
  const f = (iso: string) =>
    new Date(iso).toLocaleTimeString("es-ES", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Europe/Madrid",
    });
  return m.endsAt ? `${f(m.startsAt)}–${f(m.endsAt)}` : f(m.startsAt);
}

export function WeekView({
  projects,
  members,
  currentMemberId,
  onToggle,
  onSetDue,
  onOpen,
  onDelete,
  meetings = NO_MEETINGS,
  calendar,
}: {
  /** Reuniones del Google Calendar de quien mira (2026-12-15); solo se enseñan en su propia semana. */
  meetings?: CalendarEvent[];
  calendar?: CalendarStatus;
  projects: Project[];
  members: ProjectOwner[];
  currentMemberId: string;
  onToggle: (projectId: string, taskId: string, done: boolean) => void;
  onSetDue: (projectId: string, taskId: string, dueDate: string | null) => void;
  onOpen: (projectId: string) => void;
  /** Borrar una iniciativa (2026-12-15: "deberíamos poder borrarlas de alguna forma"). */
  onDelete: (projectId: string, taskId: string) => void;
}) {
  const [personId, setPersonId] = useState(currentMemberId);
  const [mode, setMode] = useState<"semana" | "hoy">("hoy");
  // "Hoy" fijado al montar (evita Date.now() en render).
  const [today] = useState(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  });
  const todayIso = iso(today);
  const [weekStart, setWeekStart] = useState(() => mondayOf(today));
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  // Iniciativa que se está arrastrando (estado y no ref: los handlers de las zonas se crean en render).
  const [dragItem, setDragItem] = useState<Item | null>(null);
  const [overZone, setOverZone] = useState<string | null>(null);

  const items = useMemo(() => {
    const out: Item[] = [];
    for (const p of projects) {
      if (p.health === "done") continue;
      for (const t of p.tasks) {
        if (t.id.startsWith("tmp_")) continue;
        const mine =
          t.ownerId === personId || (!t.ownerId && p.ownerId === personId);
        if (mine) out.push({ task: t, project: p });
      }
    }
    return out;
  }, [projects, personId]);

  const meetingsByDay = useMemo(() => {
    const m = new Map<string, CalendarEvent[]>();
    for (const ev of meetings) {
      for (const d of meetingDays(ev)) m.set(d, [...(m.get(d) ?? []), ev]);
    }
    // Primero las de todo el día, luego por hora.
    for (const l of m.values())
      l.sort(
        (a, b) =>
          Number(b.allDay) - Number(a.allDay) ||
          a.startsAt.localeCompare(b.startsAt),
      );
    return m;
  }, [meetings]);

  const days = useMemo(() => {
    if (mode === "hoy") return [today];
    const all = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
    const weekendUsed = all
      .slice(5)
      .some((d) => items.some((x) => x.task.dueDate === iso(d)));
    return weekendUsed ? all : all.slice(0, 5);
  }, [mode, today, weekStart, items]);

  const lastDay = iso(days[days.length - 1]);

  const overdue = items.filter(
    (x) => !x.task.done && x.task.dueDate && x.task.dueDate < todayIso,
  );
  const later = items
    .filter(
      (x) =>
        !x.task.done &&
        x.task.dueDate &&
        x.task.dueDate > lastDay &&
        x.task.dueDate >= todayIso,
    )
    .sort((a, b) => a.task.dueDate!.localeCompare(b.task.dueDate!));

  // Sin fecha, agrupadas por proyecto (prioridad del proyecto).
  const backlog = useMemo(() => {
    const groups = new Map<
      string,
      { project: Project; tasks: ProjectTask[] }
    >();
    for (const x of items) {
      if (x.task.done || x.task.dueDate) continue;
      const g = groups.get(x.project.id) ?? { project: x.project, tasks: [] };
      g.tasks.push(x.task);
      groups.set(x.project.id, g);
    }
    return [...groups.values()].sort((a, b) =>
      byProjectPriority(a.project, b.project),
    );
  }, [items]);
  const backlogCount = backlog.reduce((n, g) => n + g.tasks.length, 0);

  function startDrag(x: Item) {
    setDragItem(x);
  }
  function endDrag() {
    setDragItem(null);
    setOverZone(null);
  }
  function dropTo(due: string | null) {
    const x = dragItem;
    endDrag();
    if (!x || x.task.dueDate === due) return;
    onSetDue(x.project.id, x.task.id, due);
  }
  function zoneProps(zone: string, due: string | null) {
    return {
      onDragOver: (e: React.DragEvent) => {
        if (!dragItem) return;
        e.preventDefault();
        if (overZone !== zone) setOverZone(zone);
      },
      onDragLeave: (e: React.DragEvent) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null))
          setOverZone((z) => (z === zone ? null : z));
      },
      onDrop: (e: React.DragEvent) => {
        e.preventDefault();
        dropTo(due);
      },
    };
  }
  const zoneStyle = (zone: string) =>
    overZone === zone
      ? {
          outline: "2px dashed var(--brand-water)",
          outlineOffset: -2,
          background: "color-mix(in srgb, var(--brand-water) 8%, transparent)",
        }
      : undefined;

  const card = (
    x: Item,
    opts: { showProject: boolean; showDate?: boolean },
  ) => (
    <TaskCard
      key={x.task.id}
      item={x}
      showProject={opts.showProject}
      showDate={opts.showDate}
      dragging={dragItem?.task.id === x.task.id}
      onDragStart={() => startDrag(x)}
      onDragEnd={endDrag}
      onToggle={() => onToggle(x.project.id, x.task.id, !x.task.done)}
      onOpen={() => onOpen(x.project.id)}
      onDelete={() => {
        if (
          window.confirm(
            `¿Borrar la tarea «${x.task.label || "Iniciativa"}»? No se puede deshacer.`,
          )
        )
          onDelete(x.project.id, x.task.id);
      }}
      onUnschedule={
        x.task.dueDate
          ? () => onSetDue(x.project.id, x.task.id, null)
          : undefined
      }
    />
  );

  /** Bloque de un proyecto (cabecera + sus iniciativas), para días, atrasadas y "Más adelante". */
  const projectGroup = (
    g: { project: Project; items: Item[] },
    opts: { showDate?: boolean } = {},
  ) => (
    <div
      key={g.project.id}
      className="rounded-2xl p-1.5"
      style={blockStyle(g.project)}
    >
      <button
        type="button"
        onClick={() => onOpen(g.project.id)}
        title="Abrir el proyecto"
        className="flex w-full items-center rounded-full px-1 py-0.5 text-left"
      >
        <BlockHeader project={g.project} />
      </button>
      <div className="mt-1.5 space-y-1">
        {g.items.map((x) =>
          card(x, { showProject: false, showDate: opts.showDate }),
        )}
      </div>
    </div>
  );

  const isThisWeek = iso(weekStart) === iso(mondayOf(today));

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 pt-4">
      {/* Barra: persona, semana/hoy y navegación */}
      <div className="flex flex-wrap items-center gap-2">
        <select
          value={personId}
          onChange={(e) => setPersonId(e.target.value)}
          title="Ver la semana de"
          className="glass rounded-full border border-[var(--border)] px-3 py-1 text-xs font-semibold text-[var(--text-primary)] outline-none focus:border-[var(--brand-water)]"
        >
          {members.map((m) => (
            <option key={m.id} value={m.id}>
              {m.id === currentMemberId
                ? `Yo (${m.name ?? m.email})`
                : (m.name ?? m.email)}
            </option>
          ))}
        </select>
        <div className="flex items-center gap-0.5 rounded-full border border-[var(--border)] p-0.5">
          {(["semana", "hoy"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className="rounded-full px-3 py-1 text-xs font-semibold transition-colors"
              style={{
                background:
                  mode === m
                    ? "color-mix(in srgb, var(--brand-water) 16%, transparent)"
                    : "transparent",
                color: mode === m ? "var(--brand-sea)" : "var(--text-muted)",
              }}
            >
              {m === "semana" ? "Semana" : "Hoy"}
            </button>
          ))}
        </div>
        {mode === "semana" && (
          <div className="flex items-center gap-1 text-xs text-[var(--text-secondary)]">
            <NavBtn
              onClick={() => setWeekStart((w) => addDays(w, -7))}
              label="Semana anterior"
            >
              ‹
            </NavBtn>
            <span className="min-w-[130px] text-center font-semibold tabular-nums">
              {shortDate(days[0])} – {shortDate(days[days.length - 1])}
            </span>
            <NavBtn
              onClick={() => setWeekStart((w) => addDays(w, 7))}
              label="Semana siguiente"
            >
              ›
            </NavBtn>
            {!isThisWeek && (
              <button
                type="button"
                onClick={() => setWeekStart(mondayOf(today))}
                className="ml-1 rounded-full border border-[var(--border)] px-2.5 py-0.5 font-semibold text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                Esta semana
              </button>
            )}
          </div>
        )}
        {calendar && personId === currentMemberId && (
          <ConnectCalendar status={calendar} redirectTo="/proyectos" />
        )}
        <span className="ml-auto text-[11px] text-[var(--text-muted)]">
          Arrastra una iniciativa a un día para planificarla
        </span>
      </div>

      <div className="flex min-h-0 flex-1 gap-3 overflow-x-auto pb-2">
        {/* Por planificar */}
        <section
          {...zoneProps("backlog", null)}
          style={zoneStyle("backlog")}
          className="card flex w-[300px] shrink-0 flex-col overflow-hidden"
        >
          <header className="flex items-baseline justify-between border-b border-[var(--border)] px-3 py-2">
            <h3 className="text-sm font-bold text-[var(--text-primary)]">
              Por planificar
            </h3>
            <span className="text-xs tabular-nums text-[var(--text-muted)]">
              {backlogCount}
            </span>
          </header>
          <div className="flex-1 space-y-2 overflow-y-auto p-2">
            {backlog.length === 0 && (
              <p className="px-1 py-2 text-xs text-[var(--text-muted)]">
                Nada sin fecha. Todo planificado.
              </p>
            )}
            {backlog.map(({ project, tasks }) => {
              const isCollapsed = collapsed.has(project.id);
              return (
                <div
                  key={project.id}
                  className="rounded-2xl p-1.5"
                  style={blockStyle(project)}
                >
                  <button
                    type="button"
                    onClick={() =>
                      setCollapsed((s) => {
                        const n = new Set(s);
                        if (n.has(project.id)) n.delete(project.id);
                        else n.add(project.id);
                        return n;
                      })
                    }
                    className="flex w-full items-center gap-1 rounded-full px-1 py-0.5 text-left"
                  >
                    <span className="w-3 shrink-0 text-[10px] text-[var(--text-muted)]">
                      {isCollapsed ? "▸" : "▾"}
                    </span>
                    <BlockHeader
                      project={project}
                      extra={
                        <span className="pr-1 text-[11px] tabular-nums text-[var(--text-muted)]">
                          {tasks.length}
                        </span>
                      }
                    />
                  </button>
                  {!isCollapsed && (
                    <div className="mt-1.5 space-y-1">
                      {tasks.map((t) =>
                        card({ task: t, project }, { showProject: false }),
                      )}
                    </div>
                  )}
                </div>
              );
            })}
            {later.length > 0 && (
              <div className="border-t border-[var(--border)] pt-2">
                <p className="px-1 pb-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                  Más adelante
                </p>
                <div className="space-y-2">
                  {groupByProject(later).map((g) =>
                    projectGroup(g, { showDate: true }),
                  )}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Atrasadas + días */}
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          {overdue.length > 0 && (
            <section
              className="card shrink-0 px-3 py-2"
              style={{
                borderColor:
                  "color-mix(in srgb, var(--status-critical) 40%, var(--border))",
              }}
            >
              <h3
                className="mb-1.5 text-xs font-bold uppercase tracking-wide"
                style={{ color: "var(--status-critical)" }}
              >
                Atrasadas · {overdue.length}
              </h3>
              <div className="flex flex-wrap items-start gap-3">
                {groupByProject(overdue).map((g) => (
                  <div key={g.project.id} className="w-[240px]">
                    {projectGroup(g, { showDate: true })}
                  </div>
                ))}
              </div>
            </section>
          )}

          <div className="flex min-h-0 flex-1 gap-3">
            {days.map((d) => {
              const dIso = iso(d);
              const dayMeetings =
                personId === currentMemberId
                  ? (meetingsByDay.get(dIso) ?? [])
                  : [];
              const dayItems = items
                .filter((x) => x.task.dueDate === dIso)
                .sort(
                  (a, b) =>
                    Number(a.task.done) - Number(b.task.done) ||
                    byProjectPriority(a.project, b.project),
                );
              const isToday = dIso === todayIso;
              const pending = dayItems.filter((x) => !x.task.done).length;
              return (
                <section
                  key={dIso}
                  {...zoneProps(dIso, dIso)}
                  style={{
                    ...(isToday ? { borderColor: "var(--brand-water)" } : {}),
                    ...zoneStyle(dIso),
                  }}
                  className={`card flex min-w-[180px] flex-1 flex-col overflow-hidden ${dIso < todayIso ? "opacity-70" : ""}`}
                >
                  <header className="flex items-baseline justify-between border-b border-[var(--border)] px-3 py-2">
                    <h3
                      className="text-sm font-bold"
                      style={{
                        color: isToday
                          ? "var(--brand-sea)"
                          : "var(--text-primary)",
                      }}
                    >
                      {isToday ? "Hoy" : WEEKDAY[(d.getDay() + 6) % 7]}
                      <span className="ml-1.5 text-xs font-normal text-[var(--text-muted)]">
                        {shortDate(d)}
                      </span>
                    </h3>
                    <span className="text-xs tabular-nums text-[var(--text-muted)]">
                      {pending || ""}
                    </span>
                  </header>
                  <div className="flex-1 space-y-2.5 overflow-y-auto p-2">
                    {dayMeetings.length > 0 && (
                      <div className="space-y-1">
                        {dayMeetings.map((m) => (
                          <a
                            key={m.id}
                            href={m.googleUrl ?? undefined}
                            target="_blank"
                            rel="noreferrer"
                            title="Abrir en Google Calendar"
                            className="flex items-baseline gap-2 rounded-2xl px-3 py-1.5 text-xs transition-all hover:-translate-y-px hover:shadow-sm"
                            style={{
                              background: `color-mix(in srgb, ${MEETING} 12%, transparent)`,
                            }}
                          >
                            <span className="shrink-0 tabular-nums text-[10px] text-[var(--text-muted)]">
                              {meetingTime(m)}
                            </span>
                            <span className="min-w-0 truncate text-[var(--text-secondary)]">
                              {m.title}
                            </span>
                          </a>
                        ))}
                      </div>
                    )}
                    {groupByProject(dayItems).map((g) => projectGroup(g))}
                    {dayItems.length === 0 && (
                      <p className="px-1 py-2 text-[11px] text-[var(--text-muted)]">
                        Suelta aquí
                      </p>
                    )}
                  </div>
                </section>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

function TaskCard({
  item,
  showProject,
  showDate,
  dragging,
  onDragStart,
  onDragEnd,
  onToggle,
  onOpen,
  onUnschedule,
  onDelete,
}: {
  item: Item;
  showProject: boolean;
  showDate?: boolean;
  dragging: boolean;
  onDragStart: () => void;
  onDragEnd: () => void;
  onToggle: () => void;
  onOpen: () => void;
  onUnschedule?: () => void;
  onDelete: () => void;
}) {
  const { task, project } = item;
  return (
    <div
      draggable={!task.done}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", task.label);
        onDragStart();
      }}
      onDragEnd={onDragEnd}
      className={`group flex items-start gap-2 rounded-xl bg-[var(--surface-1)] px-2.5 py-2 shadow-[0_1px_3px_rgba(45,56,82,0.08)] transition-all hover:shadow-[0_4px_12px_-6px_rgba(45,56,82,0.3)] ${
        task.done ? "" : "cursor-grab"
      }`}
      style={{ opacity: dragging ? 0.4 : undefined }}
    >
      <input
        type="checkbox"
        checked={task.done}
        onChange={onToggle}
        title={task.done ? "Marcar como pendiente" : "Marcar como hecha"}
        className="mt-0.5 h-3.5 w-3.5 shrink-0 cursor-pointer accent-[var(--brand-sea)]"
      />
      <div className="min-w-0 flex-1">
        <p
          className={`text-[13px] leading-snug ${task.done ? "text-[var(--text-muted)] line-through" : "text-[var(--text-primary)]"}`}
        >
          {task.label || "Iniciativa"}
        </p>
        {(showProject || showDate) && (
          <button
            type="button"
            onClick={onOpen}
            title="Abrir el proyecto"
            className="mt-0.5 flex max-w-full items-center gap-1 text-[10px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            {showProject && (
              <>
                <span
                  aria-hidden
                  className="h-1.5 w-1.5 shrink-0 rounded-full"
                  style={{ background: teamColor(project) }}
                />
                <span className="truncate">{project.title}</span>
              </>
            )}
            {showDate && task.dueDate && (
              <span className="shrink-0 tabular-nums">
                {showProject ? "· " : ""}
                {new Date(`${task.dueDate}T00:00:00`).toLocaleDateString(
                  "es-ES",
                  { day: "numeric", month: "short" },
                )}
              </span>
            )}
          </button>
        )}
      </div>
      {onUnschedule && !task.done && (
        <button
          type="button"
          onClick={onUnschedule}
          title="Quitar la fecha (vuelve a Por planificar)"
          aria-label="Quitar la fecha"
          className="shrink-0 text-xs text-[var(--text-muted)] opacity-0 transition-opacity hover:text-[var(--text-primary)] group-hover:opacity-100"
        >
          ↩
        </button>
      )}
      <button
        type="button"
        onClick={onDelete}
        title="Borrar la tarea"
        aria-label="Borrar la tarea"
        className="shrink-0 text-xs text-[var(--text-muted)] opacity-0 transition-opacity hover:text-[var(--status-critical)] group-hover:opacity-100"
      >
        ×
      </button>
    </div>
  );
}

function NavBtn({
  onClick,
  label,
  children,
}: {
  onClick: () => void;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="flex h-6 w-6 items-center justify-center rounded-full border border-[var(--border)] text-sm text-[var(--text-muted)] hover:text-[var(--text-primary)]"
    >
      {children}
    </button>
  );
}
