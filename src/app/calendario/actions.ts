"use server";

import { signIn } from "@/auth";
import { madrid } from "@/lib/events";
import { requireMember } from "@/lib/hub";
import { hubDb } from "@/lib/supabase/hub";

/**
 * Voy / No voy desde el Brain. Solo escribe `hub.event_attendees` con `responded_via = 'brain'`; el
 * agente `events` del VPS (sync-attendance.py, cada minuto) lo aplica igual que un clic en #events:
 * añade o quita la invitación de Google Calendar y actualiza el mensaje de Slack. El hub no tiene (ni
 * debe tener) credenciales de Calendar ni de Slack para ESCRIBIR. Desde 2026-12-15 sí LEE el calendario de cada
 * persona con su propio permiso (src/lib/google-calendar.ts); eso no cambia esta regla.
 */
export async function setRsvp(
  eventId: string,
  response: "voy" | "no_voy",
): Promise<void> {
  const member = await requireMember();
  if (response !== "voy" && response !== "no_voy")
    throw new Error("respuesta no válida");

  const { data: ev, error } = await hubDb
    .from("events")
    .select("id, status, starts_at, ends_at")
    .eq("id", eventId)
    .maybeSingle();
  if (error || !ev) throw new Error("evento no encontrado");
  if (ev.status !== "publicado")
    throw new Error("el evento ya no está publicado");
  const end = ev.ends_at ?? ev.starts_at;
  if (end && new Date(end).getTime() < Date.now())
    throw new Error("el evento ya pasó");

  const { error: upErr } = await hubDb.from("event_attendees").upsert(
    {
      event_id: eventId,
      member_id: member.id,
      response,
      responded_via: "brain",
      responded_at: new Date().toISOString(),
    },
    { onConflict: "event_id,member_id" },
  );
  if (upErr) throw new Error(upErr.message);
}

// --- Iniciativas desde el calendario ---
// Mismo modelo de permisos que /proyectos (`requireMember`: cualquier miembro edita iniciativas). Sin
// `revalidatePath`: el calendario aplica los cambios en local y solo refresca si una escritura falla.

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

export type TaskSchedule = {
  /** Día (yyyy-mm-dd) o null para quitar la fecha. */
  date: string | null;
  /** Inicio con hora (ISO) o null si es de día completo. */
  startsAt: string | null;
  durationMin: number | null;
};

function cleanSchedule(s: TaskSchedule) {
  if (s.startsAt) {
    const t = new Date(s.startsAt);
    if (Number.isNaN(t.getTime())) throw new Error("hora no válida");
    const dur = Math.min(
      24 * 60,
      Math.max(15, Math.round(s.durationMin ?? 60)),
    );
    return {
      due_date: madrid(t.toISOString()).day,
      starts_at: t.toISOString(),
      duration_min: dur,
    };
  }
  if (s.date) {
    if (!DAY_RE.test(s.date)) throw new Error("fecha no válida");
    return { due_date: s.date, starts_at: null, duration_min: null };
  }
  return { due_date: null, starts_at: null, duration_min: null };
}

/** Pone, mueve o quita la fecha (y hora y duración) de una iniciativa. */
export async function scheduleTask(
  taskId: string,
  schedule: TaskSchedule,
): Promise<void> {
  await requireMember();
  const { error } = await hubDb
    .from("project_tasks")
    .update(cleanSchedule(schedule))
    .eq("id", taskId);
  if (error) throw new Error(error.message);
}

/** Crea una iniciativa (con proyecto opcional) cuyo responsable es quien la crea. */
export async function createCalendarTask(input: {
  label: string;
  projectId: string | null;
  schedule: TaskSchedule;
}): Promise<{ id: string }> {
  const member = await requireMember();
  const label = input.label.trim().slice(0, 200);
  if (!label) throw new Error("Escribe un título");
  let position = 0;
  if (input.projectId) {
    const { data: last } = await hubDb
      .from("project_tasks")
      .select("position")
      .eq("project_id", input.projectId)
      .order("position", { ascending: false })
      .limit(1)
      .maybeSingle();
    position = ((last?.position as number | undefined) ?? -1) + 1;
  }
  const { data, error } = await hubDb
    .from("project_tasks")
    .insert({
      label,
      project_id: input.projectId || null,
      owner_id: member.id,
      position,
      ...cleanSchedule(input.schedule),
    })
    .select("id")
    .single();
  if (error || !data) throw new Error(error?.message ?? "no se pudo crear");
  return { id: data.id as string };
}

/**
 * "Conectar mi calendario" (2026-12-15): repite el login con Google pidiendo el permiso de leer el calendario y
 * `prompt=consent`, para que Google devuelva el token de actualización aunque la persona ya hubiera entrado antes.
 */
export async function connectCalendar(formData: FormData): Promise<void> {
  await requireMember();
  const to = String(formData.get("redirectTo") ?? "/calendario");
  await signIn(
    "google",
    {
      redirectTo:
        to.startsWith("/") && !to.startsWith("//") ? to : "/calendario",
    },
    { prompt: "consent", access_type: "offline" },
  );
}
