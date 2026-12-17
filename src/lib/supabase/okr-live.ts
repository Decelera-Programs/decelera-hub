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
  return out;
}
