"use server";

import { requireMember } from "@/lib/hub";
import {
  PROJECT_HEALTHS,
  PROJECT_PRIORITIES,
  type ProjectColumn,
  type ProjectDoc,
  type ProjectHealth,
  type ProjectPriority,
  type ProjectTask,
} from "@/lib/projects";
import { TEAMS, type Team } from "@/lib/teams";
import { hubDb } from "@/lib/supabase/hub";

/**
 * NOTA: estas acciones NO llaman `revalidatePath`. El board mantiene el estado en
 * cliente y aplica cada cambio de forma optimista; revalidar aquí volvería a montar
 * la lista y produciría el "tirón" que queremos evitar. En un fallo de escritura el
 * cliente hace `router.refresh()` para resincronizar.
 */

function normalizeUrl(raw: string): string {
  const t = raw.trim();
  if (!t) return "";
  return /^https?:\/\//i.test(t) || t.startsWith("/") ? t : `https://${t}`;
}

// --- Columnas del Kanban ---

export async function createColumn(): Promise<ProjectColumn> {
  await requireMember();
  const { data: last } = await hubDb
    .from("project_columns")
    .select("position")
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();
  const position = ((last?.position as number | undefined) ?? -1) + 1;
  const { data, error } = await hubDb
    .from("project_columns")
    .insert({ label: "Nueva columna", position })
    .select("id, label, position")
    .single();
  if (error || !data) throw new Error(error?.message ?? "create column failed");
  return { id: data.id, label: data.label, position: data.position };
}

export async function renameColumn(id: string, label: string): Promise<void> {
  await requireMember();
  await hubDb
    .from("project_columns")
    .update({ label: label.trim().slice(0, 40) || "Sin nombre" })
    .eq("id", id);
}

export async function deleteColumn(id: string): Promise<void> {
  await requireMember();
  // on delete set null: los proyectos de la columna quedan "sin columna" (bandeja).
  await hubDb.from("project_columns").delete().eq("id", id);
}

export async function reorderColumns(ids: string[]): Promise<void> {
  await requireMember();
  await Promise.all(
    ids.map((id, i) => hubDb.from("project_columns").update({ position: i }).eq("id", id)),
  );
}

// --- Proyectos ---

export async function createProject(columnId: string | null): Promise<string> {
  await requireMember();
  const scope = hubDb.from("projects").select("position");
  const { data: last } = await (columnId
    ? scope.eq("column_id", columnId)
    : scope.is("column_id", null)
  )
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();
  const position = ((last?.position as number | undefined) ?? -1) + 1;
  const { data, error } = await hubDb
    .from("projects")
    .insert({ column_id: columnId, position })
    .select("id")
    .single();
  if (error || !data) throw new Error(error?.message ?? "create project failed");
  return data.id as string;
}

type ProjectPatch = {
  title?: string;
  info?: string;
  successCriteria?: string;
  health?: ProjectHealth;
  priority?: ProjectPriority;
  ownerId?: string | null;
  team?: Team | null;
  startDate?: string | null;
  endDate?: string | null;
  strategicPriorityId?: string | null;
};

export async function updateProject(id: string, patch: ProjectPatch): Promise<void> {
  await requireMember();
  const clean: Record<string, unknown> = {};
  if (typeof patch.title === "string") clean.title = patch.title.trim().slice(0, 120) || "Sin título";
  if (typeof patch.info === "string") clean.info = patch.info.slice(0, 4000);
  if (typeof patch.successCriteria === "string")
    clean.success_criteria = patch.successCriteria.slice(0, 4000);
  if (patch.health && PROJECT_HEALTHS.includes(patch.health)) clean.health = patch.health;
  if (patch.priority && PROJECT_PRIORITIES.includes(patch.priority)) clean.priority = patch.priority;
  if ("ownerId" in patch) clean.owner_id = patch.ownerId || null;
  if ("team" in patch) clean.team = patch.team && TEAMS.includes(patch.team) ? patch.team : null;
  if ("startDate" in patch) clean.start_date = patch.startDate || null;
  if ("endDate" in patch) clean.end_date = patch.endDate || null;
  if ("strategicPriorityId" in patch) {
    const pid = patch.strategicPriorityId || null;
    if (pid) {
      const { data: obj } = await hubDb.from("okr_items").select("kind").eq("id", pid).maybeSingle();
      if (obj?.kind !== "objective") throw new Error("La prioridad estratégica debe ser un objetivo");
    }
    clean.strategic_priority_id = pid;
  }
  if (Object.keys(clean).length === 0) return;
  await hubDb.from("projects").update(clean).eq("id", id);
  // Al cambiar de prioridad, los OKR enlazados de la anterior dejan de aplicar.
  if ("strategic_priority_id" in clean) await pruneOkrLinks(id, clean.strategic_priority_id as string | null);
}

/** Ids de todos los descendientes (KR / iniciativas) de un objetivo. */
async function descendantIds(objectiveId: string): Promise<Set<string>> {
  const { data, error } = await hubDb.from("okr_items").select("id, parent_id");
  if (error) throw new Error(`okr_items: ${error.message}`);
  const kids = new Map<string, string[]>();
  for (const r of (data ?? []) as { id: string; parent_id: string | null }[]) {
    if (!r.parent_id) continue;
    kids.set(r.parent_id, [...(kids.get(r.parent_id) ?? []), r.id]);
  }
  const out = new Set<string>();
  const stack = [objectiveId];
  while (stack.length) {
    for (const k of kids.get(stack.pop()!) ?? []) {
      out.add(k);
      stack.push(k);
    }
  }
  return out;
}

async function pruneOkrLinks(projectId: string, priorityId: string | null): Promise<void> {
  const allowed = priorityId ? await descendantIds(priorityId) : new Set<string>();
  const { data } = await hubDb.from("project_okr_links").select("item_id").eq("project_id", projectId);
  const stale = ((data ?? []) as { item_id: string }[]).map((l) => l.item_id).filter((i) => !allowed.has(i));
  if (stale.length) await hubDb.from("project_okr_links").delete().eq("project_id", projectId).in("item_id", stale);
}

/** Sustituye los KR / iniciativas enlazados al proyecto; solo valen los de su prioridad estratégica. */
export async function setProjectOkrs(projectId: string, itemIds: string[]): Promise<void> {
  await requireMember();
  const { data: proj, error } = await hubDb
    .from("projects")
    .select("strategic_priority_id")
    .eq("id", projectId)
    .single();
  if (error || !proj) throw new Error("Proyecto no encontrado");
  const priorityId = proj.strategic_priority_id as string | null;
  if (!priorityId) throw new Error("Elige antes la prioridad estratégica");
  const allowed = await descendantIds(priorityId);
  const unique = [...new Set(itemIds)].filter((i) => allowed.has(i));
  const { error: delErr } = await hubDb.from("project_okr_links").delete().eq("project_id", projectId);
  if (delErr) throw new Error(`setProjectOkrs: ${delErr.message}`);
  if (!unique.length) return;
  const { error: insErr } = await hubDb
    .from("project_okr_links")
    .insert(unique.map((item_id) => ({ project_id: projectId, item_id })));
  if (insErr) throw new Error(`setProjectOkrs: ${insErr.message}`);
}

export async function deleteProject(id: string): Promise<void> {
  await requireMember();
  await hubDb.from("projects").delete().eq("id", id);
}

/** Reordena/mueve proyectos: reescribe `column_id` y `position` de cada id recibido. */
export async function moveProjects(columnId: string | null, ids: string[]): Promise<void> {
  await requireMember();
  await Promise.all(
    ids.map((id, i) =>
      hubDb.from("projects").update({ position: i, column_id: columnId }).eq("id", id),
    ),
  );
}

// --- Checklist ---

export async function addTask(projectId: string, label: string): Promise<ProjectTask | null> {
  await requireMember();
  const clean = label.trim().slice(0, 200);
  if (!clean) return null;
  const { data: last } = await hubDb
    .from("project_tasks")
    .select("position")
    .eq("project_id", projectId)
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();
  const position = ((last?.position as number | undefined) ?? -1) + 1;
  const { data, error } = await hubDb
    .from("project_tasks")
    .insert({ project_id: projectId, label: clean, position })
    .select("id, label, done, position, owner_id, due_date")
    .single();
  if (error || !data) throw new Error(error?.message ?? "add task failed");
  return {
    id: data.id,
    label: data.label,
    done: data.done,
    position: data.position,
    ownerId: data.owner_id,
    owner: null,
    dueDate: data.due_date,
  };
}

export async function toggleTask(id: string, done: boolean): Promise<void> {
  await requireMember();
  await hubDb.from("project_tasks").update({ done }).eq("id", id);
}

export async function updateTask(id: string, label: string): Promise<void> {
  await requireMember();
  await hubDb.from("project_tasks").update({ label: label.trim().slice(0, 200) }).eq("id", id);
}

export async function updateTaskOwner(id: string, ownerId: string | null): Promise<void> {
  await requireMember();
  await hubDb.from("project_tasks").update({ owner_id: ownerId || null }).eq("id", id);
}

export async function updateTaskDueDate(id: string, dueDate: string | null): Promise<void> {
  await requireMember();
  await hubDb.from("project_tasks").update({ due_date: dueDate || null }).eq("id", id);
}

export async function deleteTask(id: string): Promise<void> {
  await requireMember();
  await hubDb.from("project_tasks").delete().eq("id", id);
}

export async function reorderTasks(projectId: string, ids: string[]): Promise<void> {
  await requireMember();
  await Promise.all(
    ids.map((id, i) =>
      hubDb.from("project_tasks").update({ position: i }).eq("id", id).eq("project_id", projectId),
    ),
  );
}

// --- Documentos ---

export async function addDoc(
  projectId: string,
  label: string,
  url: string,
): Promise<ProjectDoc | null> {
  await requireMember();
  const cleanUrl = normalizeUrl(url);
  if (!cleanUrl) return null;
  const { data: last } = await hubDb
    .from("project_docs")
    .select("position")
    .eq("project_id", projectId)
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();
  const position = ((last?.position as number | undefined) ?? -1) + 1;
  const { data, error } = await hubDb
    .from("project_docs")
    .insert({
      project_id: projectId,
      label: label.trim().slice(0, 120) || cleanUrl,
      url: cleanUrl,
      position,
    })
    .select("id, label, url, position")
    .single();
  if (error || !data) throw new Error(error?.message ?? "add doc failed");
  return { id: data.id, label: data.label, url: data.url, position: data.position };
}

export async function deleteDoc(id: string): Promise<void> {
  await requireMember();
  await hubDb.from("project_docs").delete().eq("id", id);
}
