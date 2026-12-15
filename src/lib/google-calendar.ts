import "server-only";
import type { CalendarEvent } from "@/lib/events";
import { decryptToken, encryptToken } from "@/lib/google-drive";
import { hubDb } from "@/lib/supabase/hub";

/**
 * Calendario de Google de cada persona, SOLO LECTURA (Carlos 2026-12-15: "vincúlalo al calendario de cada uno; la
 * vista Calendario debería mostrar los eventos de cada uno").
 *
 * El permiso (calendar.readonly) se pide al entrar con Google, no como conexión aparte: la de Drive era opcional y
 * nadie la activó (0 de 7). Quien ya tenía sesión abierta lo concede con el botón "Conectar mi calendario", que
 * repite el login con `prompt=consent` para que Google devuelva el token de actualización.
 * El token se guarda cifrado en hub.member_calendar_tokens (misma clave BRAIN_TOKEN_KEY que Drive). Cada persona solo
 * ve su propio calendario: el Brain lo lee con el token de quien mira la página.
 */

export const CALENDAR_SCOPE =
  "https://www.googleapis.com/auth/calendar.readonly";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const EVENTS_URL =
  "https://www.googleapis.com/calendar/v3/calendars/primary/events";

export function calendarEnabled(): boolean {
  return !!(
    process.env.BRAIN_TOKEN_KEY &&
    process.env.AUTH_GOOGLE_ID &&
    process.env.AUTH_GOOGLE_SECRET
  );
}

/** Guarda el token de actualización que Google devuelve al entrar (si incluye el permiso del calendario). */
export async function saveCalendarToken(
  email: string,
  refreshToken: string,
  scope: string,
): Promise<void> {
  if (!calendarEnabled() || !scope.includes(CALENDAR_SCOPE)) return;
  const { data: m } = await hubDb
    .from("members")
    .select("id")
    .eq("email", email.toLowerCase())
    .maybeSingle();
  if (!m) return;
  const { error } = await hubDb.from("member_calendar_tokens").upsert({
    member_id: m.id,
    refresh_token_enc: encryptToken(refreshToken),
    scope,
    updated_at: new Date().toISOString(),
  });
  if (error)
    console.error("[calendar] no se pudo guardar el token:", error.message);
}

// Token de acceso en memoria (dura ~1 h): evita pedir uno nuevo en cada carga de página.
const accessCache = new Map<string, { token: string; until: number }>();

async function accessToken(memberId: string): Promise<string | null> {
  const hit = accessCache.get(memberId);
  if (hit && hit.until > Date.now()) return hit.token;
  const { data } = await hubDb
    .from("member_calendar_tokens")
    .select("refresh_token_enc")
    .eq("member_id", memberId)
    .maybeSingle();
  if (!data) return null;
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.AUTH_GOOGLE_ID!,
      client_secret: process.env.AUTH_GOOGLE_SECRET!,
      refresh_token: decryptToken(data.refresh_token_enc as string),
      grant_type: "refresh_token",
    }),
    cache: "no-store",
  });
  const t = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    expires_in?: number;
    error?: string;
  };
  if (!t.access_token) {
    // Permiso retirado o token caducado: se borra y la página vuelve a ofrecer "Conectar mi calendario".
    if (t.error === "invalid_grant")
      await hubDb
        .from("member_calendar_tokens")
        .delete()
        .eq("member_id", memberId);
    console.error(
      "[calendar] no se pudo renovar el acceso:",
      t.error ?? res.status,
    );
    return null;
  }
  accessCache.set(memberId, {
    token: t.access_token,
    until: Date.now() + ((t.expires_in ?? 3600) - 120) * 1000,
  });
  return t.access_token;
}

/** Ids de Google de los eventos del equipo (hub.events, los que crea Shakira). */
async function teamEventGoogleIds(): Promise<Set<string>> {
  const { data } = await hubDb
    .from("events")
    .select("google_event_id")
    .not("google_event_id", "is", null)
    .limit(5000);
  return new Set((data ?? []).map((r) => r.google_event_id as string));
}

type GEvent = {
  id: string;
  status?: string;
  summary?: string;
  description?: string;
  location?: string;
  htmlLink?: string;
  hangoutLink?: string;
  eventType?: string;
  start?: { date?: string; dateTime?: string };
  end?: { date?: string; dateTime?: string };
  attendees?: { email?: string; self?: boolean; responseStatus?: string }[];
  organizer?: { email?: string };
};

function dayBefore(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

function toCalendarEvent(e: GEvent): CalendarEvent | null {
  if (e.status === "cancelled" || e.eventType === "workingLocation")
    return null;
  if (e.attendees?.some((a) => a.self && a.responseStatus === "declined"))
    return null;
  const base = {
    id: `gcal:${e.id}`,
    title: e.summary || "(Sin título)",
    description: e.description ?? null,
    location: e.location ?? null,
    url: e.hangoutLink ?? null,
    source: "google",
    slackUrl: null,
    googleUrl: e.htmlLink ?? null,
    going: [],
    notGoing: [],
    suggested: [],
    kind: "meeting" as const,
    mine: true,
  };
  if (e.start?.dateTime) {
    return {
      ...base,
      startsAt: e.start.dateTime,
      endsAt: e.end?.dateTime ?? null,
      allDay: false,
      eventTz: null,
    };
  }
  if (e.start?.date) {
    // Google da el fin de un evento de día completo como el día SIGUIENTE (exclusivo).
    const last = e.end?.date ? dayBefore(e.end.date) : e.start.date;
    return {
      ...base,
      startsAt: `${e.start.date}T00:00:00Z`,
      endsAt: last > e.start.date ? `${last}T00:00:00Z` : null,
      allDay: true,
      eventTz: "UTC",
    };
  }
  return null;
}

/**
 * Reuniones del calendario principal de la persona, de hace `daysBack` días a dentro de `daysAhead`. `connected=false` si no ha dado el
 * permiso (o se retiró). Un fallo de Google no rompe la página: devuelve la lista vacía y `error`.
 */
export async function getMyMeetings(
  memberId: string,
  daysBack: number,
  daysAhead: number,
): Promise<{
  enabled: boolean;
  connected: boolean;
  events: CalendarEvent[];
  error?: string;
}> {
  const now = Date.now();
  const from = new Date(now - daysBack * 86_400_000);
  const to = new Date(now + daysAhead * 86_400_000);
  if (!calendarEnabled())
    return { enabled: false, connected: false, events: [] };
  try {
    const token = await accessToken(memberId);
    if (!token) return { enabled: true, connected: false, events: [] };
    const u = new URL(EVENTS_URL);
    u.searchParams.set("timeMin", from.toISOString());
    u.searchParams.set("timeMax", to.toISOString());
    u.searchParams.set("singleEvents", "true");
    u.searchParams.set("orderBy", "startTime");
    u.searchParams.set("maxResults", "2500");
    const res = await fetch(u, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      console.error(
        "[calendar] Google respondió",
        res.status,
        body.slice(0, 300),
      );
      return {
        enabled: true,
        connected: true,
        events: [],
        error: `Google Calendar respondió ${res.status}`,
      };
    }
    const json = (await res.json()) as { items?: GEvent[] };
    // Los eventos de Shakira a los que dices "Voy" te llegan como invitación con el MISMO id de Google: ya salen
    // como evento (azul), así que no se repiten como reunión (Carlos 2026-12-15).
    const teamIds = await teamEventGoogleIds();
    const events = (json.items ?? [])
      .filter((e) => !teamIds.has(e.id.split("_")[0]))
      .map(toCalendarEvent)
      .filter((x): x is CalendarEvent => x !== null);
    return { enabled: true, connected: true, events };
  } catch (err) {
    console.error("[calendar] error leyendo el calendario:", err);
    return {
      enabled: true,
      connected: true,
      events: [],
      error: "No se pudo leer tu calendario",
    };
  }
}

/** Evento del calendario tal como lo necesita el agente diario: sin descripción larga ni datos de más. */
export type AgentCalendarEvent = {
  id: string;
  title: string;
  start: string | null;
  end: string | null;
  allDay: boolean;
  attendees: string[];
  organizer: string | null;
  description: string | null;
  url: string | null;
};

/**
 * Reuniones de una persona entre `from` y `to` (ISO), para el agente diario (Carlos 2026-12-15). Solo la llama
 * /api/agent/diario/calendar tras comprobar la firma del agente. `null` si la persona no ha conectado su calendario.
 */
export async function getMeetingsForAgent(
  memberId: string,
  from: string,
  to: string,
): Promise<AgentCalendarEvent[] | null> {
  if (!calendarEnabled()) return null;
  const token = await accessToken(memberId);
  if (!token) return null;
  const u = new URL(EVENTS_URL);
  u.searchParams.set("timeMin", from);
  u.searchParams.set("timeMax", to);
  u.searchParams.set("singleEvents", "true");
  u.searchParams.set("orderBy", "startTime");
  u.searchParams.set("maxResults", "500");
  const res = await fetch(u, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Google Calendar respondió ${res.status}`);
  const json = (await res.json()) as {
    items?: GEvent[];
  };
  return (json.items ?? [])
    .filter(
      (e) =>
        e.status !== "cancelled" &&
        e.eventType !== "workingLocation" &&
        !e.attendees?.some((a) => a.self && a.responseStatus === "declined"),
    )
    .map((e) => ({
      id: e.id,
      title: e.summary || "(Sin título)",
      start: e.start?.dateTime ?? e.start?.date ?? null,
      end: e.end?.dateTime ?? e.end?.date ?? null,
      allDay: !e.start?.dateTime,
      attendees: (e.attendees ?? [])
        .filter((a) => !a.self && a.email)
        .map((a) => a.email as string)
        .slice(0, 30),
      organizer: e.organizer?.email ?? null,
      description: e.description
        ? e.description.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 600)
        : null,
      url: e.htmlLink ?? null,
    }));
}
