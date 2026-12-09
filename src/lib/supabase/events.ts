import "server-only";
import type { CalendarEvent, CalendarPerson, UnscheduledTask } from "@/lib/events";
import { hubDb } from "./hub";

const CALENDAR_OWNER = "maru@decelerastartups.com"; // calendario donde el agente crea los eventos

type EventRow = {
  id: string;
  title: string | null;
  description: string | null;
  location: string | null;
  url: string | null;
  source_url: string | null;
  starts_at: string | null;
  ends_at: string | null;
  all_day: boolean | null;
  event_tz: string | null;
  source: string | null;
  slack_channel: string | null;
  slack_ts: string | null;
  google_event_id: string | null;
};

type AttendeeRow = { event_id: string; member_id: string; suggested: boolean | null; response: string | null };
type MemberRow = { id: string; email: string; full_name: string | null; avatar_url: string | null };

function slackUrl(r: EventRow): string | null {
  if (!r.slack_channel || !r.slack_ts) return null;
  return `https://slack.com/archives/${r.slack_channel}/p${r.slack_ts.replace(".", "")}`;
}

/** Enlace de Google Calendar a partir del id del evento (eid = base64(id + " " + calendario)). */
function googleUrl(r: EventRow): string | null {
  if (!r.google_event_id) return null;
  const eid = Buffer.from(`${r.google_event_id} ${CALENDAR_OWNER}`).toString("base64").replace(/=+$/, "");
  return `https://www.google.com/calendar/event?eid=${eid}`;
}

/** Eventos publicados (los descartados/retirados no salen en el calendario) con quién va y sugeridos. */
export async function getCalendarEvents(): Promise<CalendarEvent[]> {
  const { data: rows, error } = await hubDb
    .from("events")
    .select(
      "id, title, description, location, url, source_url, starts_at, ends_at, all_day, event_tz, source, slack_channel, slack_ts, google_event_id",
    )
    .eq("status", "publicado")
    .not("starts_at", "is", null)
    .order("starts_at", { ascending: true })
    .limit(1000);
  if (error) throw new Error(`hub.events: ${error.message}`);
  const events = (rows ?? []) as EventRow[];
  if (events.length === 0) return [];

  const { data: att, error: attErr } = await hubDb
    .from("event_attendees")
    .select("event_id, member_id, suggested, response")
    .in(
      "event_id",
      events.map((e) => e.id),
    );
  if (attErr) throw new Error(`hub.event_attendees: ${attErr.message}`);
  const attendees = (att ?? []) as AttendeeRow[];

  const memberIds = [...new Set(attendees.map((a) => a.member_id))];
  const people = new Map<string, CalendarPerson>();
  if (memberIds.length > 0) {
    const { data: mem } = await hubDb.from("members").select("id, email, full_name, avatar_url").in("id", memberIds);
    for (const m of (mem ?? []) as MemberRow[]) {
      people.set(m.id, { id: m.id, email: m.email, name: m.full_name, avatarUrl: m.avatar_url });
    }
  }

  return events.map((r) => {
    const mine = attendees.filter((a) => a.event_id === r.id);
    const pick = (f: (a: AttendeeRow) => boolean) =>
      mine.filter(f).flatMap((a) => (people.has(a.member_id) ? [people.get(a.member_id)!] : []));
    return {
      id: r.id,
      title: r.title || "Evento",
      description: r.description,
      location: r.location,
      url: r.url || r.source_url,
      startsAt: r.starts_at!,
      endsAt: r.ends_at,
      allDay: Boolean(r.all_day),
      eventTz: r.event_tz,
      source: r.source,
      slackUrl: slackUrl(r),
      googleUrl: googleUrl(r),
      going: pick((a) => a.response === "voy"),
      notGoing: pick((a) => a.response === "no_voy"),
      suggested: pick((a) => Boolean(a.suggested) && a.response !== "voy" && a.response !== "no_voy"),
    };
  });
}

type TaskRow = {
  id: string;
  project_id: string | null;
  label: string;
  done: boolean;
  owner_id: string | null;
  due_date: string | null;
  starts_at: string | null;
  duration_min: number | null;
};
type ProjectRow = {
  id: string;
  title: string;
  health: string;
  owner_id: string | null;
  start_date: string | null;
  end_date: string | null;
};

const NO_PEOPLE: CalendarPerson[] = [];

/**
 * Iniciativas (puntos de checklist con fecha) y proyectos (barra de inicio–fin) como entradas del calendario.
 * Solo lectura: se editan en /proyectos. `mine` marca lo del usuario para el filtro "Lo mío".
 */
export async function getCalendarWork(meId: string): Promise<{
  items: CalendarEvent[];
  unscheduled: UnscheduledTask[];
  projects: { id: string; title: string }[];
}> {
  const [{ data: t, error: tErr }, { data: p, error: pErr }] = await Promise.all([
    hubDb
      .from("project_tasks")
      .select("id, project_id, label, done, owner_id, due_date, starts_at, duration_min")
      .or(`due_date.not.is.null,starts_at.not.is.null,and(owner_id.eq.${meId},done.eq.false)`)
      .limit(2000),
    hubDb.from("projects").select("id, title, health, owner_id, start_date, end_date").limit(500),
  ]);
  if (tErr) throw new Error(`hub.project_tasks: ${tErr.message}`);
  if (pErr) throw new Error(`hub.projects: ${pErr.message}`);
  const tasks = (t ?? []) as TaskRow[];
  const projects = (p ?? []) as ProjectRow[];
  const projById = new Map(projects.map((x) => [x.id, x]));

  const ownerIds = [...new Set([...tasks.map((x) => x.owner_id), ...projects.map((x) => x.owner_id)].filter((x): x is string => !!x))];
  const names = new Map<string, string>();
  if (ownerIds.length > 0) {
    const { data: mem } = await hubDb.from("members").select("id, email, full_name").in("id", ownerIds);
    for (const m of (mem ?? []) as { id: string; email: string; full_name: string | null }[]) names.set(m.id, m.full_name || m.email);
  }

  // Proyectos donde el usuario tiene alguna iniciativa (cuenta como suyo, igual que el filtro "Míos" de /proyectos).
  const withMyTask = new Set(tasks.filter((x) => x.owner_id === meId && x.project_id).map((x) => x.project_id!));

  const base = { description: null, location: null, url: null, eventTz: "UTC", source: null, slackUrl: null, googleUrl: null, going: NO_PEOPLE, notGoing: NO_PEOPLE, suggested: NO_PEOPLE };
  const out: CalendarEvent[] = [];
  const unscheduled: UnscheduledTask[] = [];

  for (const x of tasks) {
    if (!x.due_date && !x.starts_at) {
      // Sin fecha: solo las mías y pendientes (la consulta ya las filtra).
      unscheduled.push({ id: `task:${x.id}`, title: x.label || "Iniciativa", projectId: x.project_id, projectTitle: x.project_id ? (projById.get(x.project_id)?.title ?? null) : null });
      continue;
    }
    const proj = x.project_id ? projById.get(x.project_id) : null;
    const common = {
      ...base,
      id: `task:${x.id}`,
      title: x.label || "Iniciativa",
      kind: "task" as const,
      done: x.done,
      mine: x.owner_id === meId,
      projectId: x.project_id,
      projectTitle: proj?.title ?? null,
      ownerName: x.owner_id ? (names.get(x.owner_id) ?? null) : null,
    };
    if (x.starts_at) {
      const end = new Date(new Date(x.starts_at).getTime() + (x.duration_min ?? 60) * 60_000).toISOString();
      out.push({ ...common, startsAt: x.starts_at, endsAt: end, allDay: false, eventTz: null });
    } else if (x.due_date) {
      out.push({ ...common, startsAt: `${x.due_date}T00:00:00Z`, endsAt: null, allDay: true });
    }
  }

  for (const x of projects) {
    if (x.health === "done") continue;
    const start = x.start_date ?? x.end_date;
    const end = x.end_date ?? x.start_date;
    if (!start || !end) continue;
    out.push({
      ...base,
      id: `project:${x.id}`,
      title: x.title,
      kind: "project",
      mine: x.owner_id === meId || withMyTask.has(x.id),
      projectId: x.id,
      projectTitle: x.title,
      ownerName: x.owner_id ? (names.get(x.owner_id) ?? null) : null,
      startsAt: `${start}T00:00:00Z`,
      endsAt: `${end}T00:00:00Z`,
      allDay: true,
    });
  }
  return {
    items: out,
    unscheduled,
    projects: projects.filter((x) => x.health !== "done").map((x) => ({ id: x.id, title: x.title })).sort((a, b) => a.title.localeCompare(b.title)),
  };
}
