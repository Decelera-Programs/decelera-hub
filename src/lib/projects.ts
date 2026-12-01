/** Tipos compartidos del gestor de proyectos (`hub.projects` y tablas hijas). */
import type { Team } from "@/lib/teams";

export type ProjectHealth = "on_track" | "at_risk" | "blocked" | "done";

export const PROJECT_HEALTHS: ProjectHealth[] = ["on_track", "at_risk", "blocked", "done"];

export const HEALTH_LABEL: Record<ProjectHealth, string> = {
  on_track: "En marcha",
  at_risk: "En riesgo",
  blocked: "Bloqueado",
  done: "Terminado",
};

export const HEALTH_COLOR: Record<ProjectHealth, string> = {
  on_track: "var(--status-good)",
  at_risk: "var(--status-warning)",
  blocked: "var(--status-critical)",
  done: "var(--text-muted)",
};

export type ProjectPriority = "high" | "medium" | "low";

export const PROJECT_PRIORITIES: ProjectPriority[] = ["high", "medium", "low"];

export const PRIORITY_LABEL: Record<ProjectPriority, string> = {
  high: "Alta",
  medium: "Media",
  low: "Baja",
};

export const PRIORITY_COLOR: Record<ProjectPriority, string> = {
  high: "var(--status-critical)",
  medium: "var(--status-warning)",
  low: "var(--text-muted)",
};

export type ProjectColumn = { id: string; label: string; position: number };

const PRIORITY_RANK: Record<ProjectPriority, number> = { high: 0, medium: 1, low: 2 };
/** Comparador: prioridad del proyecto (alta → baja) y luego posición. */
export function byProjectPriority(a: Project, b: Project): number {
  return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || a.position - b.position;
}

export type ProjectTask = {
  id: string;
  label: string;
  done: boolean;
  position: number;
  ownerId: string | null;
  owner: ProjectOwner | null;
  dueDate: string | null;
};

export type ProjectDoc = {
  id: string;
  label: string;
  url: string;
  position: number;
};

export type ProjectOwner = {
  id: string;
  name: string | null;
  email: string;
  avatarUrl: string | null;
};

export type Project = {
  id: string;
  title: string;
  info: string;
  successCriteria: string;
  columnId: string | null;
  position: number;
  health: ProjectHealth;
  priority: ProjectPriority;
  ownerId: string | null;
  owner: ProjectOwner | null;
  team: Team | null;
  startDate: string | null;
  endDate: string | null;
  /** Prioridad estratégica = objetivo raíz de /estrategia (`hub.okr_items`, kind=objective). */
  strategicPriorityId: string | null;
  /** KR / iniciativas enlazados (`hub.project_okr_links`); siempre cuelgan de la prioridad elegida. */
  okrIds: string[];
  tasks: ProjectTask[];
  docs: ProjectDoc[];
};

/** Nodo OKR reducido para los selectores del proyecto. */
export type OkrOption = {
  id: string;
  code: string;
  title: string;
  kind: "objective" | "kr" | "initiative";
  parentId: string | null;
};

/** Progreso de la checklist como fracción "hechas/total" (0 tareas → null). */
export function taskProgress(tasks: ProjectTask[]): { done: number; total: number } | null {
  if (tasks.length === 0) return null;
  return { done: tasks.filter((t) => t.done).length, total: tasks.length };
}
