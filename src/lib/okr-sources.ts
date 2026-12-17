/**
 * De dónde sale el dato de cada KR / SKR (vista /estrategia → "Por OKR").
 *
 * Carlos 2026-12-16, proyecto "[Brain] Estrategia y OKR": mapa de fuentes hecho leyendo Attio (historico.deals).
 * Este archivo NO define los OKR (metas, unidades y responsables son de sus responsables): solo dice de dónde
 * sale cada número. Va por `code` porque es lo que el equipo usa para hablar de cada KR; si se renumera un
 * KR, hay que actualizar aquí su código.
 *
 * - attio: el dato existe en Attio. `connected` pasa a true cuando la sincronización automática lo escribe
 *   en `hub.okr_items` (tarea "Automatizar: datos de inversión desde Attio"); hasta entonces sale como
 *   "Attio · por conectar".
 * - manual: lo pone el responsable (los hitos Sí/No y lo que no está en ningún sistema).
 * - none: hoy no hay fuente; `note` dice qué falta.
 */
import type { OkrItem } from "@/lib/okr";

export type OkrSourceKind = "attio" | "manual" | "none";
export type OkrSource = { kind: OkrSourceKind; connected?: boolean; note?: string };

const SOURCES: Record<string, OkrSource> = {
  // Inversión: lo que Attio ya permite contar.
  // Conectados en directo el 2026-12-17 (Carlos): solo cuentan las inversiones desde el 1 de enero de 2027.
  "1.2.1": { kind: "attio", connected: true, note: "Deals que pasan a Invested desde el 1 de enero de 2027" },
  // Conectado en directo el 2026-12-16 (Carlos): src/lib/supabase/okr-live.ts.
  "1.2.5": { kind: "attio", connected: true, note: "Deals creados en Attio la última semana completa" },
  // Conectado el 2026-12-17 (Carlos) con el historial de estados de Attio (historico.deals.status_history).
  "1.2.6": { kind: "attio", connected: true, note: "Deals que entran en Pre-committee desde el 1 de enero de 2027" },
  "1.2.7": { kind: "attio", connected: true, note: "De las inversiones de 2027, Reference = Referral, Portfolio o Investor" },
  "1.2.8": { kind: "attio", connected: true, note: "De las inversiones de 2027, las de Menorca 2027 (stage)" },
  // Inversión: Attio tiene el campo pero no sirve tal como está.
  "1": { kind: "none", note: "Faltan importes invertidos en Attio" },
  "1.1": { kind: "none", note: "Faltan importes invertidos en Attio" },
  "1.2": { kind: "none", note: "Faltan importes invertidos en Attio" },
  "1.3": { kind: "none", note: "Faltan importes y marca de follow-on en Attio" },
  "1.3.2": { kind: "none", note: "Falta marca de follow-on en Attio" },
  "1.2.2": { kind: "none", note: "Faltan fechas de cambio de estado" },
  "1.2.10": { kind: "none", note: "Falta % de participación en Attio" },
  "1.2.9": { kind: "manual" },
  // Fondo II, conectados el 2026-12-17 (Carlos) desde historico.lps (listas de LPs de Attio; embudo solo en América).
  "2.1": { kind: "attio", connected: true, note: "Importe de los LPs en Verbal Commitment, Signed o Money Transferred" },
  "2.3.1": { kind: "attio", connected: true, note: "LPs añadidos a las listas de América o EMEA desde el 1 de enero de 2027" },
  "2.3.2": { kind: "attio", connected: true, note: "LPs que llegan a First Meeting desde el 1 de enero de 2027 (solo lista América)" },
  "2.3.4": { kind: "attio", connected: true, note: "Lo mismo que 2.3.2, solo Cohort Roadshow Mex" },
};

export const SOURCE_LABEL: Record<OkrSourceKind, string> = {
  attio: "Attio",
  manual: "Lo pone el responsable",
  none: "Sin fuente aún",
};

/** Fuente de un nodo: la del mapa; si no está, los hitos Sí/No los marca el responsable y el resto no tiene. */
export function sourceOf(item: Pick<OkrItem, "code" | "unit">): OkrSource {
  return SOURCES[item.code] ?? (item.unit === "bool" ? { kind: "manual" } : { kind: "none" });
}

/** Texto corto de la etiqueta. */
export function sourceBadge(s: OkrSource): string {
  if (s.kind === "attio") return s.connected ? "Automático · Attio" : "Attio · por conectar";
  return SOURCE_LABEL[s.kind];
}
