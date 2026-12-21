/**
 * De dónde sale el dato de cada KR / SKR (vista /estrategia → "Por OKR").
 *
 * Carlos 2026-12-16, proyecto "[Brain] Estrategia y OKR": mapa de fuentes hecho leyendo Attio (historico.deals).
 * Este archivo NO define los OKR (metas, unidades y responsables son de sus responsables): solo dice de dónde
 * sale cada número. Va por `code` porque es lo que el equipo usa para hablar de cada KR; si se renumera un
 * KR, hay que actualizar aquí su código.
 *
 * - attio: el dato existe en Attio. Con `connected` se calcula en directo (src/lib/supabase/okr-live.ts);
 *   sin él sale como "Attio · por conectar".
 * - manual: lo pone el responsable (los hitos Sí/No y lo que no está en ningún sistema).
 * - none: hoy no hay fuente; `note` dice qué falta.
 */
import type { OkrItem } from "@/lib/okr";

export type OkrSourceKind = "attio" | "manual" | "none";
export type OkrSource = { kind: OkrSourceKind; connected?: boolean; note?: string };

const SOURCES: Record<string, OkrSource> = {
  // Inversión: lo que Attio ya permite contar.
  // Conectados en directo el 2026-12-17 (Carlos): solo cuentan las inversiones desde el 1 de enero de 2027.
  "1.2.1": { kind: "attio", connected: true, note: "Punto de partida (Kelo y Permut) + deals que pasan a Invested desde el 1 ene 2027" },
  // Conectado en directo el 2026-12-16 (Carlos): src/lib/supabase/okr-live.ts.
  "1.2.5": { kind: "attio", connected: true, note: "Deals creados en Attio la última semana completa" },
  // Conectado el 2026-12-17 (Carlos) con el historial de estados de Attio (historico.deals.status_history).
  "1.2.6": { kind: "attio", connected: true, note: "Punto de partida + deals que entran en Pre-committee desde el 1 ene 2027" },
  "1.2.7": { kind: "attio", connected: true, note: "De las inversiones de 2027, Reference = Referral, Portfolio o Investor" },
  "1.2.8": { kind: "attio", connected: true, note: "Punto de partida + inversiones desde el 1 ene 2027 con stage Menorca 2027 o Leads Menorca 2027. Definición pendiente con Raquel y Lorenzo" },
  // Inversión: Attio tiene el campo pero no sirve tal como está.
  "1": { kind: "none", note: "Faltan importes invertidos en Attio" },
  "1.1": { kind: "none", note: "Faltan importes invertidos en Attio" },
  "1.2": { kind: "none", note: "Faltan importes invertidos en Attio" },
  "1.3": { kind: "none", note: "Faltan importes y marca de follow-on en Attio" },
  "1.3.2": { kind: "none", note: "Falta marca de follow-on en Attio" },
  "1.2.2": { kind: "none", note: "NBO no es un estado en Attio: pendiente del sistema de Attio" },
  "1.2.10": { kind: "none", note: "Falta % de participación en Attio" },
  "1.2.9": { kind: "manual", note: "Pendiente con Raquel y Lorenzo: metas por trimestre o acumuladas (título 24, meta 10)" },
  // Fondo II = DV II Europa = lista LPs Fundraising EMEA (Carlos 2026-12-17). La de América es otro fondo.
  "2.1": { kind: "none", note: "Pendiente: la lista LPs Fundraising EMEA (DV II Europa) aún no tiene estado ni importe" },
  "2.3.1": { kind: "attio", connected: true, note: "LPs que entran en la lista LPs Fundraising EMEA (DV II Europa) desde el 17 dic 2026" },
  "2.3.2": { kind: "none", note: "Pendiente: la lista LPs Fundraising EMEA aún no tiene estado (pitch)" },
  "2.3.4": { kind: "none", note: "Pendiente: la lista LPs Fundraising EMEA aún no marca el roadshow de Davalos" },
  "1.3.4": { kind: "none", note: "Pendiente del sistema de Attio (relación con VCs)" },
  "2.2": { kind: "none", note: "Pendiente del sistema de Attio (renovación de LPs de DV I)" },
  "2.2.1": { kind: "none", note: "Pendiente del sistema de Attio (contacto con LPs de DV I)" },
  "3.1.2": { kind: "none", note: "Pendiente: definir EM activo (Carmen) y tier en Attio" },
  "3.2": { kind: "none", note: "Pendiente: definir EM activo (Carmen)" },
  "1.2.11": { kind: "none", note: "Pendiente: agente de antiportfolio (rondas grandes del sur de Europa frente a CRM e inversiones)" },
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
