"use client";

import { useCallback, useMemo, type Dispatch, type SetStateAction } from "react";
import { useRouter } from "next/navigation";
import type { Project, ProjectDoc, ProjectOwner, ProjectTask } from "@/lib/projects";
import {
  addDoc as addDocAction,
  addTask as addTaskAction,
  deleteDoc as deleteDocAction,
  deleteProject,
  deleteTask as deleteTaskAction,
  reorderTasks as reorderTasksAction,
  setProjectOkrs,
  toggleTask as toggleTaskAction,
  updateProject,
  updateTask as updateTaskAction,
  updateTaskDueDate as updateTaskDueDateAction,
  updateTaskOwner as updateTaskOwnerAction,
} from "@/app/proyectos/actions";
import type { ModalHandlers } from "./ProjectModal";

/**
 * Escrituras optimistas de la ficha de proyecto: se aplica en local y, si falla, se resincroniza
 * con el servidor. Las comparten /proyectos y /estrategia, que abre la misma ficha sin salir de la
 * página (Carlos 2026-12-17). Antes vivían dentro de ProjectsBoard.
 */
export function useProjectHandlers({
  setProjects,
  members,
  onRemoved,
}: {
  setProjects: Dispatch<SetStateAction<Project[]>>;
  members: ProjectOwner[];
  /** Tras borrar un proyecto (p.ej. cerrar la ficha). */
  onRemoved: (id: string) => void;
}) {
  const router = useRouter();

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
      setProjects((ps) => ps.map((p) => (p.id === id ? { ...p, ...patch } : p)));
      if (action) fire(action);
    },
    [fire, setProjects],
  );

  const setTasks = useCallback(
    (pid: string, fn: (t: ProjectTask[]) => ProjectTask[]) =>
      setProjects((ps) => ps.map((p) => (p.id === pid ? { ...p, tasks: fn(p.tasks) } : p))),
    [setProjects],
  );

  /** Marca/desmarca una tarea; la usan tanto el modal como el desplegable de la tarjeta. */
  const toggleProjectTask = useCallback(
    (pid: string, taskId: string, done: boolean) => {
      setTasks(pid, (t) => t.map((x) => (x.id === taskId ? { ...x, done } : x)));
      if (!taskId.startsWith("tmp_")) fire(toggleTaskAction(taskId, done));
    },
    [fire, setTasks],
  );

  const removeProject = useCallback(
    (id: string) => {
      setProjects((ps) => ps.filter((p) => p.id !== id));
      onRemoved(id);
      fire(deleteProject(id));
    },
    [fire, onRemoved, setProjects],
  );

  const modalHandlers: ModalHandlers = useMemo(() => {
    const setDocs = (pid: string, fn: (d: ProjectDoc[]) => ProjectDoc[]) =>
      setProjects((ps) => ps.map((p) => (p.id === pid ? { ...p, docs: fn(p.docs) } : p)));

    return {
      patch: (pid, patch) => {
        // patch usa las claves del modal (ownerId/team/…); reflejamos owner también.
        const local: Partial<Project> = { ...patch };
        if ("ownerId" in patch) {
          local.ownerId = patch.ownerId ?? null;
          local.owner = patch.ownerId ? (members.find((m) => m.id === patch.ownerId) ?? null) : null;
        }
        // Cambiar de prioridad estratégica vacía los OKR enlazados (el servidor hace lo mismo).
        if ("strategicPriorityId" in patch) local.okrIds = [];
        patchProject(pid, local, updateProject(pid, patch));
      },
      setOkrs: (pid, itemIds) => patchProject(pid, { okrIds: itemIds }, setProjectOkrs(pid, itemIds)),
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
          if (real) setTasks(pid, (t) => t.map((x) => (x.id === tmp.id ? real : x)));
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
        const owner = ownerId ? (members.find((m) => m.id === ownerId) ?? null) : null;
        setTasks(pid, (t) => t.map((x) => (x.id === id ? { ...x, ownerId, owner } : x)));
        if (!id.startsWith("tmp_")) fire(updateTaskOwnerAction(id, ownerId));
      },
      setTaskDueDate: (pid, id, dueDate) => {
        setTasks(pid, (t) => t.map((x) => (x.id === id ? { ...x, dueDate } : x)));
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
        const tmp: ProjectDoc = { id: `tmp_${Date.now()}`, label: label || url, url, position: 1e9 };
        setDocs(pid, (d) => [...d, tmp]);
        try {
          const real = await addDocAction(pid, label, url);
          if (real) setDocs(pid, (d) => d.map((x) => (x.id === tmp.id ? real : x)));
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
  }, [fire, members, patchProject, removeProject, router, setProjects, setTasks, toggleProjectTask]);

  return { fire, patchProject, toggleProjectTask, modalHandlers };
}
