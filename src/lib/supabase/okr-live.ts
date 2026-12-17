import "server-only";
import { OKR_YEAR, type OkrLive } from "@/lib/okr";
import { historico } from "@/lib/supabase";

/**
 * Datos de KR calculados en directo desde la copia de Attio (`historico.deals_live`), por código de KR.
 * Carlos 2026-12-16, proyecto "[Brain] Estrategia y OKR": se calculan al abrir /estrategia y NO se escriben en
 * `hub.okr_items` (los datos de trimestre que apunte a mano el responsable siguen mandando). Las definiciones de
 * los OKR no se tocan; aquí solo se cuenta.
 *
 * - 1.2.5 "100 weekly identify leads": deals creados en Attio en la última semana completa (lunes a domingo,
 *   hora de Madrid). Cada fila de `deals_live` es un deal distinto (comprobado: filas = record_id distintos).
 *
 * Inversiones (Carlos 2026-12-17): cuentan solo las de 2027, "todo es para 2027, hay que invertir desde enero".
 * La fecha es `status_since` de `historico.deals` (desde cuándo tiene el deal su estado actual, lo guarda la
 * sincronización desde el 2026-12-16 con el `active_from` de Attio). No se usa "Investment Confirmation Date":
 * en Attio es un desplegable de fechas sin año ("16 Nov", "31 Jan"). `deals_live` no trae `status_since`, así
 * que se lee la tabla con el mismo filtro que la vista (`deleted_at is null`).
 * - 1.2.1 nuevas inversiones: deals en Invested desde el 1 de enero de 2027 (hora de Madrid).
 * - 1.2.7 % por referidos (EMs, portfolio, co-inversores): de esos, Reference = Referral, Portfolio o Investor.
 * - 1.2.6 compañías a comité (4 al mes, 38 en el año): deals que entran en Pre-committee desde el 1 de enero de
 *   2027, según `status_history` (historial de estados de Attio, lo guarda la sincronización desde el 2026-12-17).
 *   Una compañía que vuelve a comité cuenta una vez, en el mes de su primera entrada del año.
 * Fondo II (Carlos 2026-12-17), desde `historico.lps` (listas "LPs Fundraising America" y "EMEA" de Attio; el
 * embudo solo existe en América, EMEA no tiene campos):
 * - 2.3.1 leads de LP: LPs añadidos a cualquiera de las dos listas desde el 1 de enero de 2027.
 * - 2.3.2 pitches: LPs que llegan por primera vez a First Meeting o más allá desde el 1 de enero de 2027.
 * - 2.3.4 reuniones del roadshow: lo mismo, solo Cohort "Roadshow Mex".
 * - 2.1 compromisos (M€): suma del importe de los LPs en Verbal Commitment, Signed o Money Transferred. No se limita
 *   a 2027: un compromiso de 2026 también es para el fondo II.
 * - 1.2.8 inversiones en Europa: de esos, los de Menorca de este año por `stage` ("Menorca 2027", "Leads Menorca
 *   2027"). Carlos 2026-12-17: Menorca, no Fund = Europe; solo el año de los OKR, no cualquier año; `stage` vale
 *   aunque tenga algún error suelto.
 */

const WEEKS = 8;

/** Lunes 00:00 (Madrid) de la semana de `d`, como fecha YYYY-MM-DD. */
function mondayOf(d: Date): string {
  const madrid = new Date(d.toLocaleString("en-US", { timeZone: "Europe/Madrid" }));
  const dow = (madrid.getDay() + 6) % 7; // 0 = lunes
  madrid.setDate(madrid.getDate() - dow);
  const y = madrid.getFullYear();
  const m = String(madrid.getMonth() + 1).padStart(2, "0");
  const day = String(madrid.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

async function leadsPerWeek(now: Date): Promise<OkrLive> {
  const thisMonday = mondayOf(now);
  const from = addDays(thisMonday, -7 * WEEKS);
  const { data, error } = await historico
    .from("deals_live")
    .select("created_at_entry")
    // Margen de un día por la zona horaria; el reparto exacto por semana se hace abajo.
    .gte("created_at_entry", `${addDays(from, -1)}T00:00:00Z`)
    .limit(10000);
  if (error) throw new Error(`leadsPerWeek: ${error.message}`);

  const counts = new Map<string, number>();
  for (let i = 0; i < WEEKS; i++) counts.set(addDays(from, 7 * i), 0);
  for (const r of (data ?? []) as { created_at_entry: string | null }[]) {
    if (!r.created_at_entry) continue;
    const wk = mondayOf(new Date(r.created_at_entry));
    if (counts.has(wk)) counts.set(wk, counts.get(wk)! + 1);
  }
  const history = [...counts.entries()].map(([weekStart, value]) => ({ weekStart, value }));
  const last = history[history.length - 1];
  return { value: last.value, asOf: last.weekStart, history };
}

/** 1 de enero de 2027 a las 00:00 en Madrid (UTC+1 en invierno). */
const INVEST_FROM = "2026-12-31T23:00:00Z";
const INVEST_PERIOD = "Desde el 1 ene 2027";
const REFERRAL_REFERENCES = ["Referral", "Portfolio", "Investor"];

type InvestedRow = { name: string | null; status_since: string | null; reference_3: string | null; stage: string | null };

/** `reference_3` llega como literal de array de Postgres (`{Referral}`, `{"Contacted by LinkedIn"}`). */
function references(raw: string | null): string[] {
  if (!raw) return [];
  return raw
    .replace(/^\{|\}$/g, "")
    .split(",")
    .map((v) => v.trim().replace(/^"|"$/g, ""))
    .filter(Boolean);
}

async function investmentKrs(now: Date): Promise<Record<string, OkrLive>> {
  const { data, error } = await historico
    .from("deals")
    .select("name, status_since, reference_3, stage")
    .eq("status", "Invested")
    .is("deleted_at", null)
    .gte("status_since", INVEST_FROM)
    .order("status_since")
    .limit(1000);
  if (error) throw new Error(`investmentKrs: ${error.message}`);
  const rows = (data ?? []) as InvestedRow[];
  const asOf = mondayOf(now);
  const name = (r: InvestedRow) => r.name ?? "(sin nombre)";

  const referred = rows.filter((r) => references(r.reference_3).some((v) => REFERRAL_REFERENCES.includes(v)));
  const menorca = rows.filter((r) => /menorca/i.test(r.stage ?? "") && (r.stage ?? "").includes(String(OKR_YEAR)));

  const out: Record<string, OkrLive> = {
    "1.2.1": { value: rows.length, asOf, history: [], periodLabel: INVEST_PERIOD, counted: rows.map(name) },
    "1.2.8": { value: menorca.length, asOf, history: [], periodLabel: INVEST_PERIOD, counted: menorca.map(name) },
  };
  // Un porcentaje sin ninguna inversión no dice nada: hasta la primera, el KR se queda sin dato.
  if (rows.length > 0) {
    out["1.2.7"] = {
      value: Math.round((referred.length / rows.length) * 100),
      asOf,
      history: [],
      periodLabel: `${INVEST_PERIOD} · ${referred.length} de ${rows.length}`,
      counted: referred.map(name),
    };
  }
  return out;
}

type HistoryStep = { status: string; from: string | null };

/** Primer día (YYYY-MM-DD) del mes de `iso`, en hora de Madrid. */
function monthOf(iso: string): string {
  return `${new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid" }).format(new Date(iso)).slice(0, 7)}-01`;
}

async function committeeKr(now: Date): Promise<OkrLive> {
  const { data, error } = await historico
    .from("deals")
    .select("name, status_history")
    .is("deleted_at", null)
    .contains("status_history", [{ status: "Pre-committee" }])
    .limit(5000);
  if (error) throw new Error(`committeeKr: ${error.message}`);

  const firstEntry: { name: string; at: string }[] = [];
  for (const r of (data ?? []) as { name: string | null; status_history: HistoryStep[] | null }[]) {
    const at = (r.status_history ?? [])
      .filter((h) => h.status === "Pre-committee" && h.from && h.from >= INVEST_FROM)
      .map((h) => h.from!)
      .sort()[0];
    if (at) firstEntry.push({ name: r.name ?? "(sin nombre)", at });
  }
  firstEntry.sort((a, b) => a.at.localeCompare(b.at));

  // Un mes por barra, de enero de 2027 al mes actual (antes de 2027 no hay barras).
  const counts = new Map<string, number>();
  const thisMonth = monthOf(now.toISOString());
  for (let m = 1; m <= 12; m++) {
    const key = `${OKR_YEAR}-${String(m).padStart(2, "0")}-01`;
    if (key > thisMonth) break;
    counts.set(key, 0);
  }
  for (const e of firstEntry) {
    const key = monthOf(e.at);
    if (counts.has(key)) counts.set(key, counts.get(key)! + 1);
  }
  return {
    value: firstEntry.length,
    asOf: mondayOf(now),
    history: [...counts.entries()].map(([weekStart, value]) => ({ weekStart, value })),
    historyUnit: "month",
    historyGoal: 4,
    periodLabel: INVEST_PERIOD,
    counted: firstEntry.map((e) => e.name),
  };
}

/** Estados del embudo de LPs desde la primera reunión (pitch) en adelante. */
const LP_PITCH_STAGES = ["First Meeting", "Reviewing docs", "Verbal Commitment", "Signed", "Money Transferred / WON"];
const LP_COMMITTED_STAGES = ["Verbal Commitment", "Signed", "Money Transferred / WON"];

type LpRow = {
  stage: string | null;
  deal_value: number | string | null;
  cohort: string[] | null;
  created_at_america: string | null;
  created_at_emea: string | null;
  stage_history: HistoryStep[] | null;
};

async function lpKrs(now: Date): Promise<Record<string, OkrLive>> {
  const { data, error } = await historico
    .from("lps")
    .select("stage, deal_value, cohort, created_at_america, created_at_emea, stage_history")
    .is("deleted_at", null)
    .limit(10000);
  if (error) throw new Error(`lpKrs: ${error.message}`);
  const rows = (data ?? []) as LpRow[];
  const asOf = mondayOf(now);

  const addedAt = (r: LpRow) => [r.created_at_america, r.created_at_emea].filter((x): x is string => !!x).sort()[0];
  const leads = rows.filter((r) => {
    const at = addedAt(r);
    return at != null && new Date(at).getTime() >= new Date(INVEST_FROM).getTime();
  });

  const pitchedAt = (r: LpRow) =>
    (r.stage_history ?? [])
      .filter((h) => LP_PITCH_STAGES.includes(h.status) && h.from)
      .map((h) => h.from!)
      .sort()[0];
  const pitched = rows.filter((r) => {
    const at = pitchedAt(r);
    return at != null && at >= INVEST_FROM;
  });
  const roadshow = pitched.filter((r) => (r.cohort ?? []).includes("Roadshow Mex"));

  const committed = rows.filter((r) => r.stage != null && LP_COMMITTED_STAGES.includes(r.stage));
  const committedM = committed.reduce((sum, r) => sum + (Number(r.deal_value) || 0), 0) / 1e6;

  // Sin `counted`: son nombres de inversores e importes, y /estrategia la ve todo el equipo (Carlos 2026-12-17:
  // "estos datos son más sensibles"). La ficha solo muestra el número.
  return {
    "2.3.1": { value: leads.length, asOf, history: [], periodLabel: INVEST_PERIOD },
    "2.3.2": { value: pitched.length, asOf, history: [], periodLabel: INVEST_PERIOD },
    "2.3.4": { value: roadshow.length, asOf, history: [], periodLabel: INVEST_PERIOD },
    "2.1": {
      value: Math.round(committedM * 10) / 10,
      asOf,
      history: [],
      periodLabel: `Compromisos vivos hoy · ${committed.length} ${committed.length === 1 ? "LP" : "LPs"}`,
    },
  };
}

/** Valores en directo por código de KR. Si una fuente falla, ese KR se queda sin dato (no rompe la página). */
export async function getLiveOkrValues(now = new Date()): Promise<Record<string, OkrLive>> {
  const out: Record<string, OkrLive> = {};
  try {
    out["1.2.5"] = await leadsPerWeek(now);
  } catch (e) {
    console.error("okr-live 1.2.5", e);
  }
  try {
    Object.assign(out, await investmentKrs(now));
  } catch (e) {
    console.error("okr-live inversiones", e);
  }
  try {
    out["1.2.6"] = await committeeKr(now);
  } catch (e) {
    console.error("okr-live 1.2.6", e);
  }
  try {
    Object.assign(out, await lpKrs(now));
  } catch (e) {
    console.error("okr-live fondo II", e);
  }
  return out;
}
