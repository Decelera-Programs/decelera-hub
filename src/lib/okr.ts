/**
 * OKR de la empresa (vista /estrategia). Tipos + lógica pura (sin acceso a datos, usable en cliente).
 *
 * Modelo: un árbol objetivo → KR → SKR (secondary key result; kind "initiative" en `hub.okr_items`). Cada nodo puede tener una métrica
 * propia (baseline, metas por trimestre, reales por trimestre). El avance de un nodo es el de su
 * métrica si ya tiene datos reales; si no, la media del avance de sus hijos. Así lo que se mide en
 * los SKR sube solo hasta los objetivos.
 */
import type { ProjectHealth } from "@/lib/projects";

export type OkrKind = "objective" | "kr" | "initiative";
export type OkrUnit = "eur_m" | "pct" | "count" | "bool" | "weeks" | "per_week" | "score";
export type Quad<T> = [T, T, T, T];

export const OKR_YEAR = 2027;
export const OKR_UNITS: OkrUnit[] = ["eur_m", "pct", "count", "bool", "weeks", "per_week", "score"];
export const UNIT_LABEL: Record<OkrUnit, string> = {
  eur_m: "€ millones",
  pct: "Porcentaje",
  count: "Número",
  bool: "Sí / No",
  weeks: "Semanas",
  per_week: "Por semana",
  score: "Puntuación",
};

/** Dato calculado en directo (p.ej. desde Attio), ver src/lib/supabase/okr-live.ts. */
export type OkrLive = {
  value: number;
  /** Inicio del periodo del dato (YYYY-MM-DD), p.ej. el lunes de la semana contada. */
  asOf: string;
  history: { weekStart: string; value: number }[];
  /** Texto del periodo en la ficha (p.ej. "Desde el 1 ene 2027"); sin él, "Semana del <asOf>". */
  periodLabel?: string;
  /** Lo que se ha contado (p.ej. nombres de deals), para que el equipo pueda comprobarlo. */
  counted?: string[];
  /** Periodo de cada barra del historial: semanas (por defecto) o meses. */
  historyUnit?: "week" | "month";
  /** Meta de cada barra si no es la del KR (p.ej. 4 al mes en un KR de 38 al año). */
  historyGoal?: number;
  /** Conteo desde el 1 de enero que se suma al punto de partida (Carlos 2026-12-17: "el punto de partida es 2,
   *  y lo que entre se suma a eso"). Los porcentajes, ritmos y saldos vivos no lo llevan. */
  addsToBaseline?: boolean;
};

export type OkrItem = {
  id: string;
  year: number;
  parentId: string | null;
  kind: OkrKind;
  position: number;
  code: string;
  title: string;
  group: string | null;
  owner: string;
  unit: OkrUnit;
  /** "down" = menos es mejor (p.ej. semanas de ciclo). */
  direction: "up" | "down";
  baseline: number | null;
  target: number | null;
  targets: Quad<number | null>;
  actuals: Quad<number | null>;
  keyProject: string;
  notes: string;
  /** Proyectos del Hub enlazados a este nodo. */
  projectIds: string[];
  /** Dato en directo, si su fuente está conectada (no se guarda en la base de datos). */
  live?: OkrLive;
};

/** Proyecto del Hub reducido a lo que necesita la vista. */
export type OkrProject = {
  id: string;
  title: string;
  health: ProjectHealth;
  team: string | null;
  tasksDone: number;
  tasksTotal: number;
  endDate: string | null;
  /** Para la vista "Por prioridad" (2026-12-16). */
  ownerName: string | null;
  columnLabel: string | null;
  /** Objetivo raíz del que cuelga (prioridad estratégica) o null. */
  priorityId: string | null;
  okrIds: string[];
  /** En curso: ni en la columna Done ni con salud "done". */
  active: boolean;
};

export type OkrStatus = "done" | "on_track" | "at_risk" | "off_track" | "pending" | "none";

export const STATUS_LABEL: Record<OkrStatus, string> = {
  done: "Cumplido",
  on_track: "En ritmo",
  at_risk: "En riesgo",
  off_track: "Fuera de ritmo",
  pending: "Aún no toca",
  none: "Sin medir",
};
export const STATUS_COLOR: Record<OkrStatus, string> = {
  done: "var(--brand-sea)",
  on_track: "var(--status-good)",
  at_risk: "var(--status-warning)",
  off_track: "var(--status-critical)",
  pending: "var(--text-muted)",
  none: "var(--baseline)",
};

export const KIND_LABEL: Record<OkrKind, string> = { objective: "Objetivo", kr: "KR", initiative: "SKR" };

export type OkrNode = {
  item: OkrItem;
  children: OkrNode[];
  /** 0–1 o null si no hay nada medible. */
  progress: number | null;
  /** Avance que tocaría llevar hoy según las metas trimestrales (0–1) o null. */
  expected: number | null;
  status: OkrStatus;
  /** Valor actual y trimestre del último dato real (null = baseline / sin dato). */
  value: number | null;
  valueQuarter: number | null;
  /** Proyectos enlazados al nodo o a cualquiera de sus descendientes. */
  projects: OkrProject[];
  /** Cuántos de esos proyectos están bloqueados / en riesgo (señal de alerta que sube por el árbol). */
  blocked: number;
  atRisk: number;
  /** Avance que tocaba al cierre del último trimestre terminado (0–1) o null si aún no ha cerrado ninguno. */
  closedExpected: number | null;
  /** true si ya pasó un trimestre y no se llegó a su meta (la barra de avance sale en rojo). */
  missed: boolean;
};

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/** Último dato real del año (el trimestre más avanzado que tenga valor). */
export function latestActual(item: OkrItem): { value: number; quarter: number } | null {
  for (let q = 3; q >= 0; q--) {
    const v = item.actuals[q];
    if (v != null) return { value: v, quarter: q };
  }
  return null;
}

/** Punto de partida de la métrica: baseline, o 0 si no se midió (los "de cero a meta"). */
function startOf(item: OkrItem): number | null {
  if (item.baseline != null) return item.baseline;
  return item.direction === "up" ? 0 : null;
}

function fraction(value: number, start: number, target: number, dir: "up" | "down"): number {
  if (target === start) return value === target ? 1 : dir === "up" ? (value >= target ? 1 : 0) : value <= target ? 1 : 0;
  return clamp01(dir === "up" ? (value - start) / (target - start) : (start - value) / (start - target));
}

/**
 * Posición en el año (0 = 1-ene, 1 = fin de Q1 … 4 = 31-dic). Antes de que empiece el año → 0;
 * después → 4.
 */
export function yearPosition(today: Date, year = OKR_YEAR): number {
  const start = Date.UTC(year, 0, 1);
  const end = Date.UTC(year + 1, 0, 1);
  const t = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  if (t <= start) return 0;
  if (t >= end) return 4;
  // Trimestres por meses naturales (no por días) para que los cortes caigan en fin de mes.
  const month = today.getUTCMonth();
  const qStart = Math.floor(month / 3) * 3;
  const qs = Date.UTC(year, qStart, 1);
  const qe = Date.UTC(year, qStart + 3, 1);
  return Math.floor(month / 3) + (t - qs) / (qe - qs);
}

/** Valor que tocaría llevar en la posición `pos` del año (interpolando entre metas trimestrales). */
function expectedValue(item: OkrItem, pos: number): number | null {
  const start = startOf(item);
  if (start == null || item.target == null) return null;
  if (item.unit === "bool") {
    // Un hito se cumple o no: no se "interpola". Se espera completo al cierre del trimestre fijado.
    const due = item.targets.findIndex((t) => t != null && t >= 1);
    return due >= 0 && pos >= due + 1 ? item.target : start;
  }
  const pts: [number, number][] = [[0, start]];
  item.targets.forEach((t, i) => t != null && pts.push([i + 1, t]));
  if (pos <= 0) return start;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1];
    const [x1, y1] = pts[i];
    if (pos <= x1) return y0 + ((y1 - y0) * (pos - x0)) / (x1 - x0);
  }
  return pts[pts.length - 1][1];
}

const mean = (xs: number[]): number | null => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

function statusOf(progress: number | null, expected: number | null): OkrStatus {
  if (progress == null) return "none";
  if (progress >= 0.995) return "done";
  const exp = expected ?? 0;
  if (exp < 0.02) return "pending";
  if (progress >= exp * 0.9) return "on_track";
  if (progress >= exp * 0.6) return "at_risk";
  return "off_track";
}

/** Construye el árbol con avance, ritmo, estado y proyectos agregados. */
export function buildOkrTree(
  items: OkrItem[],
  projects: OkrProject[],
  today: Date,
  year = OKR_YEAR,
): OkrNode[] {
  const pos = yearPosition(today, year);
  const projById = new Map(projects.map((p) => [p.id, p]));
  const kids = new Map<string | null, OkrItem[]>();
  for (const it of items) {
    const list = kids.get(it.parentId) ?? [];
    list.push(it);
    kids.set(it.parentId, list);
  }
  const byPos = (a: OkrItem, b: OkrItem) => a.position - b.position;

  function build(item: OkrItem): OkrNode {
    const children = (kids.get(item.id) ?? []).sort(byPos).map(build);
    // En los conteos que suman punto de partida, ese punto ya cuenta como avance: se mide desde 0 (Carlos
    // 2026-12-21: "esas 2 deberían contar para el avance"; el 1.2.1 va 2 de 15, no 0 de 13).
    const start = item.live?.addsToBaseline ? 0 : startOf(item);
    // Con dato en directo (KR conectado a Attio), manda Attio y lo apuntado a mano se guarda pero no se usa
    // (Carlos 2026-12-21: el 1.2.1 enseñaba el 0 apuntado en Q4 en vez de lo de Attio; "no borres nada").
    // Si la fuente en directo falla, `live` no llega y vuelve a mandar lo apuntado a mano.
    const last = item.live ? null : latestActual(item);
    const hasOwn = start != null && item.target != null;
    // Valor: el dato en directo (con su punto de partida si suma); si no hay, lo apuntado a mano; si no, el punto de partida.
    const live = item.live;
    const liveValue = live ? live.value + (live.addsToBaseline ? (item.baseline ?? 0) : 0) : null;
    const value = last ? last.value : (liveValue ?? item.baseline);

    const ownProgress = hasOwn && value != null ? fraction(value, start!, item.target!, item.direction) : null;
    const exp = hasOwn ? expectedValue(item, pos) : null;
    const ownExpected = exp != null ? fraction(exp, start!, item.target!, item.direction) : null;

    const childProgress = children.map((c) => c.progress).filter((x): x is number => x != null);
    const childExpected = children.map((c) => c.expected).filter((x): x is number => x != null);

    // Meta del trimestre del último dato real (misma lógica que `expected`, pero en ese corte).
    // (Ya no depende de la fecha: se compara el último dato real con la meta de su trimestre.)
    const closedExp = last && hasOwn ? expectedValue(item, last.quarter + 1) : null;
    const ownClosed = closedExp != null ? fraction(closedExp, start!, item.target!, item.direction) : null;
    const childClosed = children.map((c) => c.closedExpected).filter((x): x is number => x != null);

    // Con datos reales, manda la métrica propia; sin ellos y con hijos medibles, la media de los hijos.
    const useOwn = hasOwn && (last != null || item.live != null || childProgress.length === 0);
    const progress = useOwn ? ownProgress : (mean(childProgress) ?? ownProgress);
    const expected = useOwn ? ownExpected : (mean(childExpected) ?? ownExpected);
    const closedExpected = useOwn ? ownClosed : (mean(childClosed) ?? ownClosed);
    const ownMissed = ownClosed != null && ownClosed > 0.02 && ownProgress != null && ownProgress < ownClosed - 0.005;
    // Con métrica propia y datos: se compara con su meta. Si no, sale en rojo si algún hijo lo está.
    const missed = useOwn ? ownMissed : children.some((c) => c.missed);

    const seen = new Set<string>();
    const own = item.projectIds.map((id) => projById.get(id)).filter((p): p is OkrProject => !!p);
    const all: OkrProject[] = [];
    for (const p of [...own, ...children.flatMap((c) => c.projects)]) {
      if (!seen.has(p.id)) {
        seen.add(p.id);
        all.push(p);
      }
    }

    return {
      item,
      children,
      progress,
      expected,
      status: statusOf(progress, expected),
      value,
      valueQuarter: last ? last.quarter : null,
      projects: all,
      blocked: all.filter((p) => p.health === "blocked").length,
      atRisk: all.filter((p) => p.health === "at_risk").length,
      closedExpected,
      missed,
    };
  }

  return (kids.get(null) ?? []).filter((i) => i.year === year).sort(byPos).map(build);
}

/** Aplana el árbol en orden de lectura. */
export function flattenTree(nodes: OkrNode[]): OkrNode[] {
  return nodes.flatMap((n) => [n, ...flattenTree(n.children)]);
}

/** Ruta desde el objetivo hasta el nodo `id` (ambos incluidos), para ver cómo sube el avance. */
export function pathTo(nodes: OkrNode[], id: string): OkrNode[] {
  for (const n of nodes) {
    if (n.item.id === id) return [n];
    const sub = pathTo(n.children, id);
    if (sub.length) return [n, ...sub];
  }
  return [];
}

/** Formatea un valor según la unidad. */
export function fmtValue(v: number | null, unit: OkrUnit): string {
  if (v == null) return "—";
  const r = Math.round(v * 100) / 100;
  switch (unit) {
    case "eur_m":
      return `€${r}M`;
    case "pct":
      return `${r}%`;
    case "bool":
      return v >= 1 ? "Sí" : "No";
    case "weeks":
      return `${r} sem`;
    case "per_week":
      return `${r}/sem`;
    default:
      return String(r);
  }
}

export const QUARTER_LABEL = ["Q1", "Q2", "Q3", "Q4"] as const;

/** Trimestre en curso del año OKR (0–3), o null si el año no ha empezado / ya acabó. */
export function currentQuarter(today: Date, year = OKR_YEAR): number | null {
  if (today.getUTCFullYear() !== year) return null;
  return Math.floor(today.getUTCMonth() / 3);
}
