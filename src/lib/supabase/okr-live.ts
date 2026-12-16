import "server-only";
import type { OkrLive } from "@/lib/okr";
import { historico } from "@/lib/supabase";

/**
 * Datos de KR calculados en directo desde la copia de Attio (`historico.deals_live`), por código de KR.
 * Carlos 2026-12-16, proyecto "[Brain] Estrategia y OKR": se calculan al abrir /estrategia y NO se escriben en
 * `hub.okr_items` (los datos de trimestre que apunte a mano el responsable siguen mandando). Las definiciones de
 * los OKR no se tocan; aquí solo se cuenta.
 *
 * - 1.2.5 "100 weekly identify leads": deals creados en Attio en la última semana completa (lunes a domingo,
 *   hora de Madrid). Cada fila de `deals_live` es un deal distinto (comprobado: filas = record_id distintos).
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

/** Valores en directo por código de KR. Si una fuente falla, ese KR se queda sin dato (no rompe la página). */
export async function getLiveOkrValues(now = new Date()): Promise<Record<string, OkrLive>> {
  const out: Record<string, OkrLive> = {};
  try {
    out["1.2.5"] = await leadsPerWeek(now);
  } catch (e) {
    console.error("okr-live 1.2.5", e);
  }
  return out;
}
