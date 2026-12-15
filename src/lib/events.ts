/**
 * Calendario de eventos del equipo (`hub.events`, los escribe el agente `events` del VPS — ver
 * [[project-events-agent-build]]). Tipos y utilidades de fecha compartidas entre el servidor y la vista
 * cliente. Todo se pinta en hora de Madrid, que es donde está el equipo y la zona del calendario de Maru.
 */

export type CalendarPerson = {
  id: string;
  name: string | null;
  email: string;
  avatarUrl: string | null;
};

export type CalendarEvent = {
  id: string;
  title: string;
  description: string | null;
  location: string | null;
  url: string | null;
  startsAt: string;
  endsAt: string | null;
  allDay: boolean;
  eventTz: string | null;
  source: string | null;
  slackUrl: string | null;
  googleUrl: string | null;
  going: CalendarPerson[];
  notGoing: CalendarPerson[];
  suggested: CalendarPerson[];
  /** Qué es: un evento (por defecto), una iniciativa de un proyecto, un proyecto entero (barra de fechas) o una
   * reunión del Google Calendar de quien mira (2026-12-15, solo lectura). */
  kind?: "event" | "task" | "project" | "meeting";
  /** Iniciativa hecha. */
  done?: boolean;
  /** Es del usuario: responsable de la iniciativa / del proyecto, o con alguna iniciativa asignada en él. */
  mine?: boolean;
  projectId?: string | null;
  projectTitle?: string | null;
  ownerName?: string | null;
};

/** Estado de la conexión con el Google Calendar de quien mira (2026-12-15). */
export type CalendarStatus = {
  enabled: boolean;
  connected: boolean;
  error?: string;
};

export const TZ = "Europe/Madrid";

export type View = "mes" | "semana" | "agenda";
export const VIEWS: { id: View; label: string; key: string }[] = [
  { id: "mes", label: "Mes", key: "m" },
  { id: "semana", label: "Semana", key: "w" },
  { id: "agenda", label: "Agenda", key: "a" },
];
export function isView(v: string | undefined): v is View {
  return VIEWS.some((x) => x.id === v);
}

export const WEEKDAYS_SHORT = ["lun", "mar", "mié", "jue", "vie", "sáb", "dom"];
export const MONTHS = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];

/** Clave de día `yyyy-mm-dd`. */
export type DayKey = string;

const partsFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** Fecha/hora de un instante ISO vista desde Madrid. */
export function madrid(iso: string): {
  day: DayKey;
  hour: number;
  minute: number;
} {
  const p = Object.fromEntries(
    partsFmt.formatToParts(new Date(iso)).map((x) => [x.type, x.value]),
  );
  return {
    day: `${p.year}-${p.month}-${p.day}`,
    hour: Number(p.hour),
    minute: Number(p.minute),
  };
}

export function hhmm(iso: string): string {
  const m = madrid(iso);
  return `${String(m.hour).padStart(2, "0")}:${String(m.minute).padStart(2, "0")}`;
}

// Aritmética de días sobre fechas de calendario puras (UTC a medianoche): sin sustos de cambio de hora.
export function keyToDate(key: DayKey): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}
export function dateToKey(d: Date): DayKey {
  return d.toISOString().slice(0, 10);
}
export function addDays(key: DayKey, n: number): DayKey {
  const d = keyToDate(key);
  d.setUTCDate(d.getUTCDate() + n);
  return dateToKey(d);
}
export function addMonths(key: DayKey, n: number): DayKey {
  const d = keyToDate(key);
  return dateToKey(
    new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1)),
  );
}
/** 0 = lunes … 6 = domingo. */
export function weekday(key: DayKey): number {
  return (keyToDate(key).getUTCDay() + 6) % 7;
}
export function startOfWeek(key: DayKey): DayKey {
  return addDays(key, -weekday(key));
}
export function startOfMonth(key: DayKey): DayKey {
  return key.slice(0, 8) + "01";
}
export function dayOfMonth(key: DayKey): number {
  return Number(key.slice(8, 10));
}
export function monthIndex(key: DayKey): number {
  return Number(key.slice(5, 7)) - 1;
}
export function year(key: DayKey): number {
  return Number(key.slice(0, 4));
}

/** Las 6 semanas (42 días) que pinta una vista de mes, empezando en lunes. */
export function monthGrid(anchor: DayKey): DayKey[] {
  const first = startOfWeek(startOfMonth(anchor));
  return Array.from({ length: 42 }, (_, i) => addDays(first, i));
}

const dayFmts = new Map<string, Intl.DateTimeFormat>();
/** Día de calendario de un instante en una zona concreta. */
function dayIn(iso: string, tz: string): DayKey {
  let f = dayFmts.get(tz);
  if (!f) {
    try {
      f = new Intl.DateTimeFormat("en-CA", {
        timeZone: tz,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      });
    } catch {
      f = new Intl.DateTimeFormat("en-CA", {
        timeZone: TZ,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      });
    }
    dayFmts.set(tz, f);
  }
  return f.format(new Date(iso));
}

/** Días que ocupa un evento: uno solo, o varios si dura más de un día. */
export function eventDays(ev: CalendarEvent): DayKey[] {
  if (ev.allDay) {
    // Días de calendario EN LA ZONA DEL EVENTO (Slush 18 nov 00:00 Helsinki son las 23:00 del 17 en Madrid), y
    // ends_at es el último día, inclusive (así lo escribe el agente).
    const tz = ev.eventTz || TZ;
    const first = dayIn(ev.startsAt, tz);
    const last = ev.endsAt ? dayIn(ev.endsAt, tz) : first;
    const out: DayKey[] = [];
    for (let k = first; k <= last && out.length < 31; k = addDays(k, 1))
      out.push(k);
    return out.length ? out : [first];
  }
  const start = madrid(ev.startsAt).day;
  let end = ev.endsAt ? madrid(ev.endsAt).day : start;
  // Un evento que termina justo a medianoche no "ocupa" el día siguiente.
  if (ev.endsAt && end > start) {
    const e = madrid(ev.endsAt);
    if (e.hour === 0 && e.minute === 0) end = addDays(end, -1);
  }
  const out: DayKey[] = [];
  for (let k = start; k <= end && out.length < 31; k = addDays(k, 1))
    out.push(k);
  return out;
}

export function longDate(key: DayKey): string {
  return `${WEEKDAYS_SHORT[weekday(key)]}, ${dayOfMonth(key)} de ${MONTHS[monthIndex(key)]}`;
}

export function whenLabel(ev: CalendarEvent): string {
  const days = eventDays(ev);
  const first = longDate(days[0]);
  if (ev.allDay)
    return days.length > 1
      ? `${first} – ${longDate(days[days.length - 1])}`
      : `${first} · todo el día`;
  const start = hhmm(ev.startsAt);
  if (!ev.endsAt) return `${first} · ${start}`;
  if (days.length > 1)
    return `${first} ${start} – ${longDate(days[days.length - 1])} ${hhmm(ev.endsAt)}`;
  return `${first} · ${start} – ${hhmm(ev.endsAt)}`;
}

/** Iniciativa sin fecha de la persona: sale en el panel "Sin fecha" del calendario. */
export type UnscheduledTask = {
  id: string;
  title: string;
  projectId: string | null;
  projectTitle: string | null;
};

/** Instante UTC de `minutes` (desde medianoche) del día `day` en hora de Madrid (respeta el cambio de hora). */
export function madridToIso(day: DayKey, minutes: number): string {
  const [y, m, d] = day.split("-").map(Number);
  const want = Date.UTC(y, m - 1, d, 0, minutes);
  let t = want;
  for (let i = 0; i < 2; i++) {
    const p = madrid(new Date(t).toISOString());
    const got = Date.UTC(
      Number(p.day.slice(0, 4)),
      Number(p.day.slice(5, 7)) - 1,
      Number(p.day.slice(8, 10)),
      p.hour,
      p.minute,
    );
    t += want - got;
  }
  return new Date(t).toISOString();
}

/** Campos de fecha de una iniciativa: con hora (`minutes` + duración) o de día completo (`minutes` null). */
export function scheduledFields(
  day: DayKey,
  minutes: number | null,
  durationMin: number,
): Pick<CalendarEvent, "startsAt" | "endsAt" | "allDay" | "eventTz"> {
  if (minutes == null)
    return {
      startsAt: `${day}T00:00:00Z`,
      endsAt: null,
      allDay: true,
      eventTz: "UTC",
    };
  const startsAt = madridToIso(day, minutes);
  return {
    startsAt,
    endsAt: new Date(
      new Date(startsAt).getTime() + durationMin * 60_000,
    ).toISOString(),
    allDay: false,
    eventTz: null,
  };
}

/** Duración en minutos de una entrada con hora (60 si no tiene fin). */
export function durationOf(ev: CalendarEvent): number {
  if (ev.allDay || !ev.endsAt) return 60;
  return Math.max(
    15,
    Math.round(
      (new Date(ev.endsAt).getTime() - new Date(ev.startsAt).getTime()) /
        60_000,
    ),
  );
}
