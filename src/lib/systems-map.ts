/**
 * Mapa de sistemas (página /mapa, 2026-11-04 — Carlos: "nodos que sean attio, gmail, exa, supabase… y se vea el
 * flujo de datos que hacen los agentes"). Los NODOS son los sistemas donde viven los datos; las FLECHAS son lo
 * que mueve cada agente de un sistema a otro. Solo agentes (no apps como el formulario de aplicación).
 *
 * Definido a mano a partir de lo que hace cada agente en el VPS (~/.openclaw/agents + skills de Maru). Si un
 * agente cambia de flujo, se actualiza aquí. Las flechas con `eventTypes` (o `source`) se anotan con la
 * actividad real de los últimos 7 días (hub.agent_audit_events).
 *
 * 2026-12-10 (Carlos): la Maru antigua (`main`) sale del mapa; Maru 2.0 se dibuja tal y como está, con las
 * piezas que faltan marcadas (`pending`: flecha discontinua y "falta").
 * 2026-12-14 (Carlos): entra Limpieza CRM (crm-cleanup), ya definitiva.
 * 2026-12-15 (Carlos): entra Tareas (tasks): el equipo apunta sus tareas escribiendo a Maru.
 * 2026-12-15 (Carlos): entra Diario (diario): piloto con Carlos; lee calendario, canales de Slack y commits.
 */

export type MapAgentId =
  | "inbound-follow-up"
  | "events"
  | "invoices"
  | "infra-watch"
  | "dm-router"
  | "maru-outbound"
  | "crm-cleanup"
  | "tasks"
  | "diario";

export const MAP_AGENTS: {
  id: MapAgentId;
  label: string;
  emoji: string;
  color: string;
  what: string;
}[] = [
  {
    id: "inbound-follow-up",
    label: "Inbound Follow-Up",
    emoji: "📨",
    color: "#1158e5",
    what: "Correos de startups a startups@: lead en Attio, primera respuesta y conversación con aprobación.",
  },
  {
    id: "events",
    label: "Shakira (eventos)",
    emoji: "📅",
    color: "#0b9bb0",
    what: "Eventos de VC y tecnología (events@ y Exa) al Brain, a #events y a Google Calendar.",
  },
  {
    id: "invoices",
    label: "Facturas",
    emoji: "🧾",
    color: "#7a4fd6",
    what: "Facturas mensuales de SaaS: las junta del Gmail de Carlos, de #facturas y buscándolas en la web, y se las envía a Carmen (sin borradores).",
  },
  {
    id: "infra-watch",
    label: "Actualizaciones",
    emoji: "🔍",
    color: "#2f8f6b",
    what: "Cada lunes: fallos de seguridad en las librerías de los repos y versiones del software del VPS. DM a Carlos, no actualiza nada.",
  },
  {
    id: "dm-router",
    label: "Maru (privados)",
    emoji: "🛎️",
    color: "#c2410c",
    what: "Recibe los privados del equipo al bot Maru y se los pasa al agente que toca (eventos, inbound, limpieza del CRM o tareas).",
  },
  {
    id: "crm-cleanup",
    label: "Limpieza CRM",
    emoji: "🧹",
    color: "#8a6d1f",
    what: "Cada lunes, duplicados de Attio a Carlos con botones; también se le puede contestar por escrito (vía Maru). Solo fusiona al confirmar.",
  },
  {
    id: "tasks",
    label: "Tareas",
    emoji: "✅",
    color: "#3f7d20",
    what: "El equipo apunta, mueve y cierra sus tareas escribiendo a Maru; quedan en el Brain (Proyectos, Semana y Calendario).",
  },
  {
    id: "diario",
    label: "Diario",
    emoji: "📓",
    color: "#5b6b8c",
    what: "Cada tarde lee el día de cada persona (calendario, canales de Slack, commits), lo apunta en su diario y actualiza sus proyectos e iniciativas; lo dudoso lo pregunta por privado. Piloto con Carlos.",
  },
  {
    id: "maru-outbound",
    label: "Maru 2.0 (outbound)",
    emoji: "🎯",
    color: "#d6336c",
    what: "En construcción (fase 1 hecha, aún sin programar): busca founders para Menorca 2027 con Exa, filtra, descarta los que ya están en Attio, resume y redacta; Carlos aprueba cada mensaje por DM. Faltan: agente de LinkedIn, conversación y seguimientos, Attio y llamadas.",
  },
];

export type MapSystem = {
  id: string;
  label: string;
  sub: string;
  icon: string;
  /** Logo oficial en /public/logos (si existe); si no, se usa el emoji. */
  logo?: string;
  x: number;
  y: number;
};

export const NODE_W = 196;
export const NODE_H = 66;

// Izquierda: de dónde entran los datos · centro: dónde se guardan · derecha: dónde se avisa / se actúa.
export const MAP_SYSTEMS: MapSystem[] = [
  {
    id: "gmail",
    label: "Gmail",
    sub: "startups@ · events@",
    icon: "✉️",
    logo: "/logos/gmail.svg",
    x: 30,
    y: 100,
  },
  {
    id: "exa",
    label: "Exa",
    sub: "búsqueda web",
    icon: "🔎",
    logo: "/logos/exa.png",
    x: 30,
    y: 255,
  },
  {
    id: "linkedin",
    label: "LinkedIn",
    sub: "Sales Navigator",
    icon: "💼",
    logo: "/logos/linkedin.svg",
    x: 30,
    y: 420,
  },
  {
    id: "calendly",
    label: "Calendly",
    sub: "calls reservadas",
    icon: "🗓️",
    logo: "/logos/calendly.svg",
    x: 30,
    y: 545,
  },
  {
    id: "supabase",
    label: "Brain",
    sub: "Supabase · eventos",
    icon: "🧠",
    logo: "/logos/supabase.svg",
    x: 492,
    y: 80,
  },
  {
    id: "attio",
    label: "Attio",
    sub: "CRM · deal flow",
    icon: "🏢",
    logo: "/logos/attio.ico",
    x: 492,
    y: 480,
  },
  {
    id: "gcal",
    label: "Google Calendar",
    sub: "invitaciones",
    icon: "📆",
    logo: "/logos/gcal.svg",
    x: 954,
    y: 30,
  },
  {
    id: "slack",
    label: "Slack",
    sub: "canales",
    icon: "💬",
    logo: "/logos/slack.svg",
    x: 954,
    y: 250,
  },
  {
    id: "gmail-out",
    label: "Gmail",
    sub: "respuestas a founders",
    icon: "📤",
    logo: "/logos/gmail.svg",
    x: 954,
    y: 470,
  },
  // Franja de facturas (abajo, separada del resto para que sus flechas no crucen el mapa)
  {
    id: "gmail-invoices",
    label: "Gmail de Carlos",
    sub: "Railway · Anthropic · Supabase",
    icon: "✉️",
    logo: "/logos/gmail.svg",
    x: 30,
    y: 700,
  },
  {
    id: "web",
    label: "Web",
    sub: "busca las facturas",
    icon: "🌐",
    x: 30,
    y: 830,
  },
  {
    id: "slack-invoices",
    label: "Slack #facturas",
    sub: "PDFs subidos · recordatorio",
    icon: "💬",
    logo: "/logos/slack.svg",
    x: 492,
    y: 940,
  },
  {
    id: "carmen",
    label: "Carmen",
    sub: "email desde maru@",
    icon: "📤",
    logo: "/logos/gmail.svg",
    x: 954,
    y: 765,
  },
  // Franja de actualizaciones (abajo del todo)
  {
    id: "github",
    label: "GitHub",
    sub: "alertas de seguridad · VPS",
    icon: "🛡️",
    x: 30,
    y: 1080,
  },
  {
    id: "slack-dm",
    label: "DM a Carlos",
    sub: "informe de los lunes",
    icon: "💬",
    logo: "/logos/slack.svg",
    x: 954,
    y: 1080,
  },
];

export type MapFlow = {
  id: string;
  agent: MapAgentId;
  from: string;
  to: string;
  label: string;
  when: string;
  /** Tipos de evento de auditoría que cuentan como actividad de esta flecha. */
  eventTypes?: string[];
  /** Para flechas que se distinguen por origen del dato (events: email vs exa). */
  source?: "email" | "exa";
  /** Pieza que aún no existe: se dibuja discontinua y con "falta". */
  pending?: boolean;
};

export const MAP_FLOWS: MapFlow[] = [
  // Actualizaciones (infra-watch)
  {
    id: "w-report",
    agent: "infra-watch",
    from: "github",
    to: "slack-dm",
    label: "Qué hay que actualizar",
    when: "lunes 9:00",
    eventTypes: ["infra_report_sent"],
  },
  // Inbound Follow-Up
  {
    id: "i-lead",
    agent: "inbound-follow-up",
    from: "gmail",
    to: "attio",
    label: "Registra el lead",
    when: "cada 5 min",
    eventTypes: ["attio_deal_created", "attio_deal_merged"],
  },
  {
    id: "i-reply",
    agent: "inbound-follow-up",
    from: "gmail",
    to: "gmail-out",
    label: "Responde al founder",
    when: "9:00 y 18:00",
    eventTypes: ["first_reply_sent", "approval_sent"],
  },
  {
    id: "i-slack",
    agent: "inbound-follow-up",
    from: "gmail",
    to: "slack",
    label: "Borradores para aprobar",
    when: "al responder un founder",
    eventTypes: ["reply_drafted", "attio_needs_review", "reply_escalated"],
  },
  {
    id: "i-report",
    agent: "inbound-follow-up",
    from: "attio",
    to: "slack",
    label: "Informe de conversión",
    when: "lunes 9:30",
  },
  {
    id: "i-outbound",
    agent: "inbound-follow-up",
    from: "slack",
    to: "gmail-out",
    label: "Correo nuevo a founder (lo pide el equipo)",
    when: "al aprobar el borrador",
    eventTypes: ["outbound_drafted", "outbound_sent"],
  },
  // Events
  {
    id: "e-mail",
    agent: "events",
    from: "gmail",
    to: "supabase",
    label: "Eventos reenviados",
    when: "9:00 y 18:00",
    source: "email",
  },
  {
    id: "e-exa",
    agent: "events",
    from: "exa",
    to: "supabase",
    label: "VC + tech en Europa",
    when: "lunes 9:00",
    source: "exa",
  },
  {
    id: "e-post",
    agent: "events",
    from: "supabase",
    to: "slack",
    label: "Publica en #events",
    when: "al guardar",
    eventTypes: ["event_slack_posted"],
  },
  {
    id: "e-rsvp",
    agent: "events",
    from: "slack",
    to: "gcal",
    label: "Voy → invitación",
    when: "cada minuto",
    eventTypes: ["event_rsvp_voy", "event_rsvp_no_voy"],
  },
  {
    id: "e-dm",
    agent: "events",
    from: "slack",
    to: "gcal",
    label: "Asignaciones y cambios por privado",
    when: "al pedirlo",
    eventTypes: [
      "event_assigned_dm",
      "event_creado_slack",
      "event_borrado_slack",
      "event_restaurado_slack",
    ],
  },
  // Maru (privados)
  {
    id: "r-dm",
    agent: "dm-router",
    from: "slack",
    to: "slack",
    label: "Reparte los privados entre agentes",
    when: "al escribirle",
    eventTypes: ["dm_routed", "dm_route_error"],
  },
  // Limpieza CRM (crm-cleanup; en el Hub desde 2026-12-14)
  {
    id: "c-digest",
    agent: "crm-cleanup",
    from: "attio",
    to: "slack",
    label: "Duplicados para decidir (DM a Carlos)",
    when: "lunes 9:15",
    eventTypes: ["crm_dup_digest_sent", "crm_dm_proposed"],
  },
  {
    id: "c-merge",
    agent: "crm-cleanup",
    from: "slack",
    to: "attio",
    label: "Fusiona lo que Carlos confirma",
    when: "al pulsar",
    eventTypes: ["crm_dup_merged", "crm_dup_rejected", "crm_dup_merge_skipped"],
  },
  // Tareas (tasks, 2026-12-15)
  {
    id: "t-dm",
    agent: "tasks",
    from: "slack",
    to: "supabase",
    label: "Apunta, mueve y cierra tareas del equipo",
    when: "al escribirle",
    eventTypes: ["task_created", "task_moved", "task_done", "task_reopened"],
  },
  // Diario (diario, 2026-12-15, piloto con Carlos)
  {
    id: "d-cal",
    agent: "diario",
    from: "gcal",
    to: "supabase",
    label: "Reuniones del día → diario",
    when: "L-V 19:00",
    eventTypes: ["diary_entries_added"],
  },
  {
    id: "d-slack",
    agent: "diario",
    from: "slack",
    to: "supabase",
    label: "Canales de Slack → diario",
    when: "L-V 19:00",
  },
  {
    id: "d-git",
    agent: "diario",
    from: "github",
    to: "supabase",
    label: "Commits → diario",
    when: "L-V 19:00",
  },
  {
    id: "d-ask",
    agent: "diario",
    from: "supabase",
    to: "slack-dm",
    label: "Lo dudoso, por privado con Aprobar/Rechazar",
    when: "L-V 19:00",
    eventTypes: ["diary_change_proposed", "diary_summary_sent"],
  },
  {
    id: "d-apply",
    agent: "diario",
    from: "slack-dm",
    to: "supabase",
    label: "Actualiza proyectos e iniciativas",
    when: "al aprobar",
    eventTypes: ["diary_change_applied", "diary_change_rejected"],
  },
  // Facturas
  {
    id: "f-mail",
    agent: "invoices",
    from: "gmail-invoices",
    to: "carmen",
    label: "Facturas del correo → Carmen",
    when: "último día 19:00",
    eventTypes: ["factura_enviada"],
  },
  {
    id: "f-web",
    agent: "invoices",
    from: "web",
    to: "carmen",
    label: "Busca en la web → Carmen",
    when: "último día 19:00",
  },
  {
    id: "f-upload",
    agent: "invoices",
    from: "slack-invoices",
    to: "carmen",
    label: "PDFs de #facturas → Carmen",
    when: "último día 19:00",
  },
  {
    id: "f-remind",
    agent: "invoices",
    from: "slack-invoices",
    to: "slack-invoices",
    label: "Recordatorio día 25",
    when: "día 25",
    eventTypes: ["factura_recordatorio"],
  },
  // Maru 2.0 (maru-outbound). Hecho (2026-12-10), se lanza a mano hasta que Carlos dé el OK a programarlo.
  {
    id: "o-source",
    agent: "maru-outbound",
    from: "exa",
    to: "supabase",
    label: "Busca, filtra e investiga founders",
    when: "a mano (sin programar)",
    eventTypes: [
      "maru_sourced",
      "maru_qualified",
      "maru_discarded",
      "maru_enriched",
    ],
  },
  {
    id: "o-dedup",
    agent: "maru-outbound",
    from: "attio",
    to: "supabase",
    label: "Comprueba duplicados (solo lectura)",
    when: "al investigar",
    eventTypes: ["maru_duplicate"],
  },
  {
    id: "o-approve",
    agent: "maru-outbound",
    from: "supabase",
    to: "slack",
    label: "Mensajes para aprobar y resumen diario (DM a Carlos)",
    when: "al redactar · 9:00",
    eventTypes: ["maru_approval_requested"],
  },
  {
    id: "o-decide",
    agent: "maru-outbound",
    from: "slack",
    to: "supabase",
    label: "Aprobar / Rechazar / correcciones",
    when: "cada minuto",
    eventTypes: ["maru_approved", "maru_rejected", "maru_discarded_by_carlos"],
  },
  // Maru 2.0: piezas que faltan (fase 2)
  {
    id: "o-linkedin",
    agent: "maru-outbound",
    from: "supabase",
    to: "linkedin",
    label: "Envía por LinkedIn",
    when: "falta",
    pending: true,
  },
  {
    id: "o-inbox",
    agent: "maru-outbound",
    from: "linkedin",
    to: "supabase",
    label: "Respuestas y seguimientos",
    when: "falta",
    pending: true,
  },
  {
    id: "o-attio",
    agent: "maru-outbound",
    from: "supabase",
    to: "attio",
    label: "Registra el lead en Attio",
    when: "falta",
    pending: true,
  },
  {
    id: "o-calls",
    agent: "maru-outbound",
    from: "calendly",
    to: "supabase",
    label: "Llamadas reservadas",
    when: "falta",
    pending: true,
  },
];

/** Actividad de una flecha en los últimos 7 días, o null si ese agente no la registra. */
export function flowCount(
  f: MapFlow,
  counts: Record<string, Record<string, number>>,
): number | null {
  const c = counts[f.agent];
  if (!c) return null;
  if (f.source) return c[`source:${f.source}`] ?? 0;
  if (!f.eventTypes) return null;
  return f.eventTypes.reduce((s, t) => s + (c[t] ?? 0), 0);
}

export const MAP_WIDTH = 1180;
export const MAP_HEIGHT = 1180;
