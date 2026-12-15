import "server-only";
import { cache } from "react";
import type {
  Project,
  ProjectColumn,
  ProjectDoc,
  ProjectHealth,
  ProjectOwner,
  ProjectPriority,
  ProjectTask,
} from "@/lib/projects";
import type { Team } from "@/lib/teams";
import { hubDb } from "@/lib/supabase/hub";

type ColumnRow = { id: string; label: string; position: number };
type TaskRow = {
  id: string;
  label: string;
  done: boolean;
  position: number;
  owner_id: string | null;
  owner: OwnerRow | null;
  due_date: string | null;
};
type DocRow = { id: string; label: string; url: string; position: number };
type OwnerRow = {
  id: string;
  full_name: string | null;
  email: string;
  avatar_url: string | null;
};
type ProjectRow = {
  id: string;
  title: string;
  info: string;
  success_criteria: string;
  column_id: string | null;
  position: number;
  health: ProjectHealth;
  priority: ProjectPriority;
  owner_id: string | null;
  team: Team | null;
  start_date: string | null;
  end_date: string | null;
  strategic_priority_id: string | null;
  project_okr_links: { item_id: string }[] | null;
  owner: OwnerRow | null;
  project_tasks: TaskRow[] | null;
  project_docs: DocRow[] | null;
};

const byPos = <T extends { position: number }>(a: T, b: T) =>
  a.position - b.position;

export const getProjectColumns = cache(async (): Promise<ProjectColumn[]> => {
  const { data, error } = await hubDb
    .from("project_columns")
    .select("id, label, position")
    .order("position");
  // No tragarnos el error: una lectura fallida no debe verse como "no hay columnas".
  if (error) throw new Error(`getProjectColumns: ${error.message}`);
  return ((data ?? []) as ColumnRow[]).map((c) => ({
    id: c.id,
    label: c.label,
    position: c.position,
  }));
});

function toOwner(r: OwnerRow | null): ProjectOwner | null {
  if (!r) return null;
  return {
    id: r.id,
    name: r.full_name,
    email: r.email,
    avatarUrl: r.avatar_url,
  };
}

export const getProjects = cache(async (): Promise<Project[]> => {
  const { data, error } = await hubDb
    .from("projects")
    .select(
      `id, title, info, success_criteria, column_id, position, health, priority, owner_id, team, start_date, end_date, strategic_priority_id,
       project_okr_links(item_id),
       owner:members!projects_owner_id_fkey(id, full_name, email, avatar_url),
       project_tasks(id, label, done, position, owner_id, due_date,
         owner:members!project_tasks_owner_id_fkey(id, full_name, email, avatar_url)),
       project_docs(id, label, url, position)`,
    )
    .order("position");

  // Una lectura fallida (p.ej. caché de esquema de PostgREST desactualizada tras una
  // migración) NO debe convertirse en un tablero vacío: eso se ve igual que "se borró
  // todo". Mejor romper y que se vea el error.
  if (error) throw new Error(`getProjects: ${error.message}`);

  return ((data ?? []) as unknown as ProjectRow[]).map((p) => ({
    id: p.id,
    title: p.title,
    info: p.info,
    successCriteria: p.success_criteria,
    columnId: p.column_id,
    position: p.position,
    health: p.health,
    priority: p.priority,
    ownerId: p.owner_id,
    owner: toOwner(p.owner),
    team: p.team,
    startDate: p.start_date,
    endDate: p.end_date,
    strategicPriorityId: p.strategic_priority_id,
    okrIds: (p.project_okr_links ?? []).map((l) => l.item_id),
    tasks: ((p.project_tasks ?? []) as TaskRow[])
      .slice()
      .sort(byPos)
      .map((t) => ({
        id: t.id,
        label: t.label,
        done: t.done,
        position: t.position,
        ownerId: t.owner_id,
        owner: toOwner(t.owner),
        dueDate: t.due_date,
      })),
    docs: ((p.project_docs ?? []) as DocRow[])
      .slice()
      .sort(byPos) as ProjectDoc[],
  }));
});

/**
 * Iniciativas sin proyecto (las crea el agente Tareas cuando alguien apunta algo por privado a Maru sin decir
 * de qué proyecto es, 2026-12-15). Solo pendientes o con fecha reciente: la vista Semana las muestra aparte.
 */
export const getLooseTasks = cache(async (): Promise<ProjectTask[]> => {
  const { data, error } = await hubDb
    .from("project_tasks")
    .select(
      "id, label, done, position, owner_id, due_date, owner:members!project_tasks_owner_id_fkey(id, full_name, email, avatar_url)",
    )
    .is("project_id", null)
    .order("created_at");
  if (error) throw new Error(`getLooseTasks: ${error.message}`);
  return ((data ?? []) as unknown as TaskRow[]).map((t) => ({
    id: t.id,
    label: t.label,
    done: t.done,
    position: t.position,
    ownerId: t.owner_id,
    owner: toOwner(t.owner),
    dueDate: t.due_date,
  }));
});

/** Miembros activos, para el selector de "encargado". */
export const getMemberOptions = cache(async (): Promise<ProjectOwner[]> => {
  const { data, error } = await hubDb
    .from("members")
    .select("id, full_name, email, avatar_url")
    .eq("is_active", true)
    .order("full_name");
  if (error) throw new Error(`getMemberOptions: ${error.message}`);
  return ((data ?? []) as OwnerRow[]).map((r) => ({
    id: r.id,
    name: r.full_name,
    email: r.email,
    avatarUrl: r.avatar_url,
  }));
});
