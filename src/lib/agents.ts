/** Tipos y catálogos compartidos para el dashboard de auditoría de agentes (`/agentes`). Los datos
 * viven en `hub.agent_audit_runs` / `hub.agent_audit_events` (ver src/lib/supabase/agents.ts) — ambos
 * escritos por los propios agentes (`inbound-follow-up`, `events`, `invoices`, `maru-outbound`…) a través de un script compartido en
 * el VPS, no por esta app. */

export type AgentRunStatus = "running" | "success" | "error" | "no_op";
// Maru 2.0 (maru-outbound, 2026-12-10): cada pieza es un agente con su propia cola y registra su pass.
export type AgentPass =
  | "fast"
  | "slow"
  | "email"
  | "exa"
  | "recordatorio"
  | "buscador"
  | "filtro"
  | "investigador"
  | "redactor"
  | "linkedin"
  | "conversacion"
  | "supervisor"
  | null;

export type AgentRun = {
  id: string;
  agentId: string;
  pass: AgentPass;
  trigger: string | null;
  startedAt: string;
  endedAt: string | null;
  status: AgentRunStatus;
  itemsIn: number;
  summary: string | null;
  error: string | null;
};

/** event_type: catálogo cerrado, ver audit_log.py en el repo del agente para la lista autoritativa. */
export type AgentEvent = {
  id: string;
  runId: string | null;
  agentId: string;
  eventType: string;
  messageId: string | null;
  threadId: string | null;
  founder: string | null;
  company: string | null;
  region: string | null;
  detail: Record<string, unknown>;
  createdAt: string;
};

export type AgentHealth = "healthy" | "stalled" | "unknown";

export type AgentSummary = {
  agentId: string;
  label: string;
  health: AgentHealth;
  lastRunAt: string | null;
  lastRunStatus: AgentRunStatus | null;
  eventsToday: number;
  runsToday: number;
};

export type PendingApproval = {
  threadId: string;
  founder: string | null;
  company: string | null;
  region: string | null;
  draftedAt: string;
};

/** Agentes que escriben a esta auditoría, por ahora solo uno — cualquier otro (milu, main, el de
 * LinkedIn outreach) puede sumarse más adelante sin cambiar el modelo, solo añadiendo su entrada aquí.
 * `description`/`vpsPath`: ficha del agente (las tarjetas de la auditoría se quitaron el 2026-12-14). */
export const KNOWN_AGENTS: {
  id: string;
  label: string;
  emoji: string;
  description: string;
  vpsPath: string;
}[] = [
  {
    id: "inbound-follow-up",
    label: "Inbound Follow-Up",
    emoji: "📨",
    description:
      "Lee los correos nuevos a startups@decelera.com, registra cada lead en Attio y gestiona la primera " +
      "respuesta automática (solo EU) y las conversaciones de seguimiento con founders, siempre con " +
      "aprobación humana en Slack para cualquier cosa más allá del primer correo.",
    vpsPath: "/home/maru/.openclaw/agents/inbound-follow-up",
  },
  {
    id: "events",
    label: "Shakira (eventos)",
    emoji: "📅",
    description:
      "Lee lo que el equipo envía a events@decelera.com (y una búsqueda semanal en Exa), decide qué eventos " +
      "de startups/VC merecen la pena, los guarda en el calendario del hub y los publica en #events con " +
      "botones Voy / No voy que gestionan la invitación en Google Calendar.",
    vpsPath: "/home/maru/.openclaw/agents/events",
  },
  {
    id: "invoices",
    label: "Facturas",
    emoji: "🧾",
    description:
      "El último día de cada mes junta las facturas mensuales de SaaS (Railway, Anthropic y Supabase del " +
      "Gmail de Carlos, las que se suben a #facturas y las que busca en la web), las renombra y se las envía " +
      "directamente a Carmen desde maru@ (no deja borradores). El día 25 recuerda en #facturas qué hay que bajar a mano.",
    vpsPath: "/home/maru/.openclaw/agents/invoices",
  },
  {
    id: "infra-watch",
    label: "Actualizaciones",
    emoji: "🔍",
    description:
      "Cada lunes revisa qué hay que actualizar: fallos de seguridad en las librerías de los repos de GitHub " +
      "(alertas de Dependabot) y versiones del software que tenemos instalado en el VPS (OpenClaw, Node, Chrome, " +
      "sistema operativo). Manda un DM a Carlos con lo urgente primero. No actualiza nada, solo avisa. Sin IA.",
    vpsPath: "/home/maru/.openclaw/agents/infra-watch",
  },
  {
    id: "dm-router",
    label: "Maru (privados)",
    emoji: "🛎️",
    description:
      "Recibe los mensajes privados que el equipo escribe al bot Maru en Slack, decide a qué agente le tocan " +
      "(eventos, inbound, limpieza del CRM o tareas) y les pasa la petición; la respuesta del agente se devuelve tal cual. No hace el " +
      "trabajo él mismo (2026-12-02).",
    vpsPath: "/home/maru/.openclaw/agents/dm-router",
  },
  {
    id: "crm-cleanup",
    label: "Limpieza CRM",
    emoji: "🧹",
    description:
      "Cada lunes busca duplicados en Attio (deals y personas del pipeline) y manda a Carlos un DM con botones " +
      "Fusionar / No fusionar. Desde 2026-12-14 Carlos también puede contestar por escrito en el hilo (vía Maru): " +
      "el agente entiende qué quiere fusionar y deja una confirmación; solo se fusiona al pulsar Confirmar, " +
      "con comprobación en vivo y copia de seguridad.",
    vpsPath: "/home/maru/.openclaw/agents/crm-cleanup",
  },
  {
    id: "tasks",
    label: "Tareas",
    emoji: "✅",
    description:
      'El equipo le escribe a Maru por privado ("apúntame revisar el deck de X para el jueves", "qué tengo hoy", ' +
      '"ya he hecho lo de Y") y este agente apunta, mueve o cierra sus tareas en el Brain: son las iniciativas de ' +
      "Proyectos, la vista Semana y el Calendario. Cada uno solo toca las suyas; no borra nada (2026-12-15).",
    vpsPath: "/home/maru/.openclaw/agents/tasks",
  },
  {
    id: "diario",
    label: "Diario",
    emoji: "📓",
    description:
      "Cada tarde (L-V, 19:00) lee el día de cada persona que lo tiene activado (su calendario, los canales de " +
      "Slack donde está el bot y sus commits; nunca privados), apunta en su diario lo que hizo, decidió o prometió y lo " +
      "cruza con sus proyectos e iniciativas. Lo dudoso se lo pregunta por privado con Aprobar/Rechazar; solo toca " +
      "lo de esa persona y como mucho 10 cambios al día. Piloto con Carlos (2026-12-15); un agente para todo el equipo.",
    vpsPath: "/home/maru/.openclaw/agents/diario",
  },
  {
    id: "maru-outbound",
    label: "Maru 2.0 (outbound)",
    emoji: "🎯",
    description:
      "En construcción. Fase 1 hecha (2026-12-10) y aún sin programar: busca founders early stage europeos para " +
      "Menorca 2027 con Exa, los filtra, comprueba que no estén ya en Attio, prepara un resumen y redacta el primer " +
      "mensaje, que Carlos aprueba por DM; resumen diario y propuesta semanal de mejora. Faltan (fase 2): el agente " +
      "de LinkedIn (único que toca la cuenta), la conversación y los seguimientos, el registro en Attio y las llamadas.",
    vpsPath: "/home/maru/.openclaw/agents/maru-outbound",
  },
];

export const EVENT_LABEL: Record<string, string> = {
  attio_deal_created: "Lead nuevo registrado en Attio",
  attio_deal_merged: "Lead ya existente actualizado",
  attio_needs_review: "Marcado para revisión humana",
  first_reply_queued: "Primera respuesta en cola",
  first_reply_sent: "Primera respuesta enviada",
  reply_drafted: "Borrador listo para aprobar",
  approval_sent: "Respuesta aprobada y enviada",
  approval_rejected: "Respuesta rechazada",
  reply_escalated: "Escalado a un humano",
  outbound_drafted: "Correo nuevo a founder: borrador para aprobar",
  outbound_sent: "Correo nuevo a founder enviado",
  watchdog_stall: "El agente lleva varias veces sin avanzar",
  watchdog_recovered: "El agente volvió a avanzar",
  event_publicado: "Evento publicado",
  event_descartado: "Evento descartado",
  event_duplicado: "Evento duplicado (ya estaba)",
  event_remitente_rechazado: "Correo de remitente no autorizado",
  event_sin_fecha_avisado: "Evento sin fecha (aviso en #events)",
  event_slack_posted: "Publicado en #events y Calendar",
  event_rsvp_voy: "Alguien va (invitación enviada)",
  event_rsvp_no_voy: "Alguien no va",
  factura_enviada: "Factura enviada a Carmen",
  factura_falta: "Factura que aún no ha llegado",
  factura_patron_aprendido: "Formato de nombre nuevo aprendido",
  factura_recordatorio: "Recordatorio del día 25 en #facturas",
  infra_report_sent: "Informe semanal de actualizaciones enviado",
  dm_routed: "Privado pasado al agente que toca",
  dm_route_error: "Privado que no se pudo pasar",
  event_assigned_dm: "Evento asignado (aviso por privado)",
  event_creado_slack: "Evento creado por privado",
  event_borrado_slack: "Evento borrado por privado",
  event_restaurado_slack: "Evento restaurado por privado",
  crm_dup_digest_sent: "Resumen de duplicados enviado a Carlos",
  crm_dm_proposed: "Fusión pedida por escrito: confirmación enviada",
  crm_dup_merged: "Duplicados fusionados en Attio",
  crm_dup_rejected: "Grupo descartado (no son duplicados)",
  crm_dup_merge_skipped: "Fusión no hecha (algo cambió en Attio)",
  task_created: "Tarea apuntada por privado",
  task_moved: "Tarea movida de día",
  task_done: "Tarea marcada como hecha",
  task_reopened: "Tarea reabierta",
  diary_entries_added: "Día apuntado en el diario",
  diary_change_proposed: "Cambio propuesto (para aprobar)",
  diary_change_applied: "Cambio aplicado en un proyecto o iniciativa",
  diary_change_rejected: "Cambio rechazado",
  diary_summary_sent: "Resumen del día enviado",
  diary_correction: "Corrección por Slack",
  maru_sourced: "Founder encontrado",
  maru_discarded: "Founder descartado (no encaja)",
  maru_duplicate: "Founder ya estaba en Attio o contactado",
  maru_qualified: "Founder encaja",
  maru_enriched: "Resumen del founder listo",
  maru_approval_requested: "Mensaje enviado a Carlos para aprobar",
  maru_approved: "Mensaje aprobado",
  maru_rejected: "Mensaje rechazado (se reescribe)",
  maru_discarded_by_carlos: "Founder descartado por Carlos",
  maru_linkedin_sent: "Enviado por LinkedIn",
  maru_reply_received: "El founder ha contestado",
  maru_call_booked: "Llamada agendada",
  maru_parked: "Apartado tras 3 fallos",
  maru_brake: "Freno: LinkedIn ha dado un aviso",
};

export const EVENT_ICON: Record<string, string> = {
  attio_deal_created: "🏢",
  attio_deal_merged: "🔄",
  attio_needs_review: "🔎",
  first_reply_queued: "⏳",
  first_reply_sent: "📨",
  reply_drafted: "📝",
  approval_sent: "✅",
  approval_rejected: "🚫",
  reply_escalated: "🙋",
  outbound_drafted: "✍️",
  outbound_sent: "📤",
  watchdog_stall: "⚠️",
  watchdog_recovered: "💚",
  event_publicado: "📅",
  event_descartado: "🗑️",
  event_duplicado: "🔁",
  event_remitente_rechazado: "🛡️",
  event_sin_fecha_avisado: "⚠️",
  event_slack_posted: "💬",
  event_rsvp_voy: "✅",
  event_rsvp_no_voy: "👋",
  factura_enviada: "📤",
  factura_falta: "⏳",
  factura_patron_aprendido: "🧠",
  factura_recordatorio: "🔔",
  infra_report_sent: "🔍",
  dm_routed: "🛎️",
  dm_route_error: "⚠️",
  event_assigned_dm: "🎯",
  event_creado_slack: "➕",
  event_borrado_slack: "🗑️",
  event_restaurado_slack: "↩️",
  crm_dup_digest_sent: "🧹",
  crm_dm_proposed: "📝",
  crm_dup_merged: "🔗",
  crm_dup_rejected: "🚫",
  crm_dup_merge_skipped: "⚠️",
  task_created: "📝",
  task_moved: "📆",
  task_done: "✅",
  task_reopened: "↩️",
  diary_entries_added: "📓",
  diary_change_proposed: "📝",
  diary_change_applied: "✅",
  diary_change_rejected: "🚫",
  diary_summary_sent: "💬",
  diary_correction: "✏️",
  maru_sourced: "🔎",
  maru_discarded: "🗑️",
  maru_duplicate: "🔁",
  maru_qualified: "✅",
  maru_enriched: "🧠",
  maru_approval_requested: "📝",
  maru_approved: "👍",
  maru_rejected: "✏️",
  maru_discarded_by_carlos: "🚫",
  maru_linkedin_sent: "💼",
  maru_reply_received: "💬",
  maru_call_booked: "📞",
  maru_parked: "⚠️",
  maru_brake: "🛑",
};

export function eventLabel(eventType: string): string {
  return EVENT_LABEL[eventType] ?? eventType;
}

export function eventIcon(eventType: string): string {
  return EVENT_ICON[eventType] ?? "•";
}

/** `Date.now()` wrapped in a plain helper (not inline in a Server Component body) — same pattern as
 * GanttView.tsx's own comment on this: a component render function must stay pure, impure reads like
 * the clock belong in a helper the render just calls, not inline in the component itself. */
export function daysAgoIso(days: number): string {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
}

// --- Diagrama de flujo (Opción A: forma fija, estadísticas en vivo) ---
//
// Los nodos y las flechas se definen a mano por agente (reflejan el SKILL.md de cada uno), y cada nodo
// se anota con cuántas veces disparó ese tipo de evento en la ventana de tiempo elegida — ver
// FlowDiagram.tsx. No es una animación en vivo de cada ejecución (eso quedó descartado el 2026-11-03:
// cada ejecución dura 30-60s y ocurre cada 5 min o 2 veces al día, nadie se va a quedar mirándolo
// correr). Si se quiere "repetir" una ejecución concreta más adelante, se resuelve resaltando sobre
// este mismo diagrama la secuencia de eventos de ese run_id — no hace falta un modelo de datos nuevo.
export type FlowTone =
  "neutral" | "info" | "warning" | "progress" | "success" | "critical";

export type FlowNode = {
  id: string;
  label: string;
  icon: string;
  tone: FlowTone;
  eventTypes: string[];
  col: number;
  row: number;
};
export type FlowEdge = { from: string; to: string };

export const AGENT_FLOWS: Record<
  string,
  { nodes: FlowNode[]; edges: FlowEdge[] }
> = {
  "inbound-follow-up": {
    nodes: [
      {
        id: "intake",
        label: "Correo nuevo",
        icon: "📧",
        tone: "neutral",
        eventTypes: [],
        col: 0,
        row: 1,
      },
      {
        id: "attio",
        label: "Registrar en Attio",
        icon: "🏢",
        tone: "info",
        eventTypes: ["attio_deal_created", "attio_deal_merged"],
        col: 1,
        row: 1,
      },
      {
        id: "needs_review",
        label: "Revisión humana",
        icon: "🔎",
        tone: "warning",
        eventTypes: ["attio_needs_review"],
        col: 2,
        row: 0,
      },
      {
        id: "queue",
        label: "Cola (EU)",
        icon: "⏳",
        tone: "progress",
        eventTypes: ["first_reply_queued"],
        col: 2,
        row: 2,
      },
      {
        id: "sent1",
        label: "1ª respuesta enviada",
        icon: "📨",
        tone: "progress",
        eventTypes: ["first_reply_sent"],
        col: 3,
        row: 2,
      },
      {
        id: "draft",
        label: "Founder responde → borrador",
        icon: "💬",
        tone: "progress",
        eventTypes: ["reply_drafted"],
        col: 4,
        row: 2,
      },
      {
        id: "approved",
        label: "Aprobada y enviada",
        icon: "✅",
        tone: "success",
        eventTypes: ["approval_sent"],
        col: 5,
        row: 1,
      },
      {
        id: "rejected",
        label: "Rechazada",
        icon: "🚫",
        tone: "critical",
        eventTypes: ["approval_rejected"],
        col: 5,
        row: 2,
      },
      {
        id: "escalated",
        label: "Escalado",
        icon: "🙋",
        tone: "warning",
        eventTypes: ["reply_escalated"],
        col: 5,
        row: 3,
      },
      {
        id: "outbound_req",
        label: "Equipo pide contactar founder → borrador",
        icon: "✍️",
        tone: "progress",
        eventTypes: ["outbound_drafted"],
        col: 3,
        row: 0,
      },
      {
        id: "outbound_sent",
        label: "Correo nuevo enviado",
        icon: "📤",
        tone: "success",
        eventTypes: ["outbound_sent"],
        col: 4,
        row: 0,
      },
    ],
    edges: [
      { from: "intake", to: "attio" },
      { from: "attio", to: "needs_review" },
      { from: "attio", to: "queue" },
      { from: "queue", to: "sent1" },
      { from: "sent1", to: "draft" },
      { from: "draft", to: "approved" },
      { from: "outbound_req", to: "outbound_sent" },
      { from: "outbound_sent", to: "attio" },
      { from: "draft", to: "rejected" },
      { from: "draft", to: "escalated" },
    ],
  },
  events: {
    nodes: [
      {
        id: "email",
        label: "Correo a events@",
        icon: "📧",
        tone: "neutral",
        eventTypes: [],
        col: 0,
        row: 0,
      },
      {
        id: "exa",
        label: "Búsqueda semanal (Exa)",
        icon: "🔎",
        tone: "neutral",
        eventTypes: [],
        col: 0,
        row: 2,
      },
      {
        id: "rejected",
        label: "Remitente no autorizado",
        icon: "🛡️",
        tone: "warning",
        eventTypes: ["event_remitente_rechazado"],
        col: 1,
        row: 0,
      },
      {
        id: "judge",
        label: "El agente evalúa",
        icon: "🧠",
        tone: "info",
        eventTypes: ["event_publicado", "event_descartado", "event_duplicado"],
        col: 1,
        row: 1,
      },
      {
        id: "discarded",
        label: "Descartado",
        icon: "🗑️",
        tone: "neutral",
        eventTypes: ["event_descartado"],
        col: 2,
        row: 0,
      },
      {
        id: "published",
        label: "Guardado en el hub",
        icon: "📅",
        tone: "progress",
        eventTypes: ["event_publicado"],
        col: 2,
        row: 1,
      },
      {
        id: "duplicate",
        label: "Duplicado",
        icon: "🔁",
        tone: "neutral",
        eventTypes: ["event_duplicado"],
        col: 2,
        row: 2,
      },
      {
        id: "no_date",
        label: "Sin fecha → aviso en #events",
        icon: "⚠️",
        tone: "warning",
        eventTypes: ["event_sin_fecha_avisado"],
        col: 3,
        row: 0,
      },
      {
        id: "posted",
        label: "#events + Calendar",
        icon: "💬",
        tone: "progress",
        eventTypes: ["event_slack_posted"],
        col: 3,
        row: 1,
      },
      {
        id: "voy",
        label: "Voy → invitación",
        icon: "✅",
        tone: "success",
        eventTypes: ["event_rsvp_voy"],
        col: 4,
        row: 0,
      },
      {
        id: "no_voy",
        label: "No voy",
        icon: "👋",
        tone: "neutral",
        eventTypes: ["event_rsvp_no_voy"],
        col: 4,
        row: 2,
      },
    ],
    edges: [
      { from: "email", to: "rejected" },
      { from: "email", to: "judge" },
      { from: "exa", to: "judge" },
      { from: "judge", to: "discarded" },
      { from: "discarded", to: "no_date" },
      { from: "judge", to: "published" },
      { from: "judge", to: "duplicate" },
      { from: "published", to: "posted" },
      { from: "posted", to: "voy" },
      { from: "posted", to: "no_voy" },
    ],
  },
  invoices: {
    nodes: [
      {
        id: "remind",
        label: "Día 25: recordatorio en #facturas",
        icon: "🔔",
        tone: "neutral",
        eventTypes: ["factura_recordatorio"],
        col: 0,
        row: 0,
      },
      {
        id: "web",
        label: "Las busca en la web",
        icon: "🌐",
        tone: "neutral",
        eventTypes: [],
        col: 1,
        row: 1,
      },
      {
        id: "gmail",
        label: "Facturas por email (Gmail de Carlos)",
        icon: "📧",
        tone: "neutral",
        eventTypes: [],
        col: 1,
        row: 2,
      },
      {
        id: "upload",
        label: "PDFs subidos a #facturas",
        icon: "📎",
        tone: "neutral",
        eventTypes: [],
        col: 1,
        row: 0,
      },
      {
        id: "learned",
        label: "Formato de nombre nuevo",
        icon: "🧠",
        tone: "info",
        eventTypes: ["factura_patron_aprendido"],
        col: 2,
        row: 0,
      },
      {
        id: "collect",
        label: "Último día: junta y renombra",
        icon: "🧾",
        tone: "info",
        eventTypes: [],
        col: 2,
        row: 1,
      },
      {
        id: "sent",
        label: "Enviadas a Carmen",
        icon: "📤",
        tone: "success",
        eventTypes: ["factura_enviada"],
        col: 3,
        row: 1,
      },
      {
        id: "missing",
        label: "Faltan → siguiente envío",
        icon: "⏳",
        tone: "warning",
        eventTypes: ["factura_falta"],
        col: 3,
        row: 2,
      },
    ],
    edges: [
      { from: "remind", to: "upload" },
      { from: "upload", to: "learned" },
      { from: "upload", to: "collect" },
      { from: "web", to: "collect" },
      { from: "gmail", to: "collect" },
      { from: "collect", to: "sent" },
      { from: "collect", to: "missing" },
    ],
  },
  "infra-watch": {
    nodes: [
      {
        id: "github",
        label: "Alertas de seguridad de GitHub",
        icon: "🛡️",
        tone: "neutral",
        eventTypes: [],
        col: 0,
        row: 0,
      },
      {
        id: "vps",
        label: "Versiones del software del VPS",
        icon: "🖥️",
        tone: "neutral",
        eventTypes: [],
        col: 0,
        row: 1,
      },
      {
        id: "report",
        label: "Lunes 9:00: DM a Carlos",
        icon: "🔍",
        tone: "success",
        eventTypes: ["infra_report_sent"],
        col: 1,
        row: 0,
      },
    ],
    edges: [
      { from: "github", to: "report" },
      { from: "vps", to: "report" },
    ],
  },
  "dm-router": {
    nodes: [
      {
        id: "dm",
        label: "Privado al bot Maru",
        icon: "💬",
        tone: "neutral",
        eventTypes: [],
        col: 0,
        row: 0,
      },
      {
        id: "routed",
        label: "Pasado al agente (eventos / inbound / CRM / tareas)",
        icon: "🛎️",
        tone: "success",
        eventTypes: ["dm_routed"],
        col: 1,
        row: 0,
      },
      {
        id: "error",
        label: "No se pudo pasar",
        icon: "⚠️",
        tone: "warning",
        eventTypes: ["dm_route_error"],
        col: 1,
        row: 1,
      },
    ],
    edges: [
      { from: "dm", to: "routed" },
      { from: "dm", to: "error" },
    ],
  },
  "crm-cleanup": {
    nodes: [
      {
        id: "attio",
        label: "Lunes: lee Attio",
        icon: "🏢",
        tone: "neutral",
        eventTypes: [],
        col: 0,
        row: 1,
      },
      {
        id: "digest",
        label: "DM a Carlos con duplicados",
        icon: "🧹",
        tone: "info",
        eventTypes: ["crm_dup_digest_sent"],
        col: 1,
        row: 1,
      },
      {
        id: "text",
        label: "Carlos contesta por escrito → confirmación",
        icon: "📝",
        tone: "progress",
        eventTypes: ["crm_dm_proposed"],
        col: 2,
        row: 0,
      },
      {
        id: "merged",
        label: "Fusionado en Attio",
        icon: "🔗",
        tone: "success",
        eventTypes: ["crm_dup_merged"],
        col: 3,
        row: 0,
      },
      {
        id: "rejected",
        label: "No son duplicados",
        icon: "🚫",
        tone: "neutral",
        eventTypes: ["crm_dup_rejected"],
        col: 3,
        row: 1,
      },
      {
        id: "skipped",
        label: "No fusionado (cambió algo)",
        icon: "⚠️",
        tone: "warning",
        eventTypes: ["crm_dup_merge_skipped"],
        col: 3,
        row: 2,
      },
    ],
    edges: [
      { from: "attio", to: "digest" },
      { from: "digest", to: "text" },
      { from: "digest", to: "merged" },
      { from: "digest", to: "rejected" },
      { from: "digest", to: "skipped" },
      { from: "text", to: "merged" },
      { from: "text", to: "rejected" },
    ],
  },
  tasks: {
    nodes: [
      {
        id: "dm",
        label: "Privado a Maru",
        icon: "💬",
        tone: "neutral",
        eventTypes: [],
        col: 0,
        row: 1,
      },
      {
        id: "created",
        label: "Tarea apuntada",
        icon: "📝",
        tone: "success",
        eventTypes: ["task_created"],
        col: 1,
        row: 0,
      },
      {
        id: "moved",
        label: "Movida de día",
        icon: "📆",
        tone: "info",
        eventTypes: ["task_moved"],
        col: 1,
        row: 1,
      },
      {
        id: "done",
        label: "Hecha",
        icon: "✅",
        tone: "success",
        eventTypes: ["task_done", "task_reopened"],
        col: 1,
        row: 2,
      },
    ],
    edges: [
      { from: "dm", to: "created" },
      { from: "dm", to: "moved" },
      { from: "dm", to: "done" },
    ],
  },
  diario: {
    nodes: [
      { id: "sources", label: "Calendario, Slack y commits", icon: "📥", tone: "neutral", eventTypes: [], col: 0, row: 1 },
      { id: "entries", label: "Diario del día", icon: "📓", tone: "info", eventTypes: ["diary_entries_added"], col: 1, row: 1 },
      { id: "proposed", label: "Pregunta por privado", icon: "📝", tone: "info", eventTypes: ["diary_change_proposed", "diary_summary_sent", "diary_correction"], col: 2, row: 0 },
      { id: "applied", label: "Proyecto o iniciativa actualizada", icon: "✅", tone: "success", eventTypes: ["diary_change_applied"], col: 3, row: 1 },
      { id: "rejected", label: "Rechazado", icon: "🚫", tone: "neutral", eventTypes: ["diary_change_rejected"], col: 3, row: 2 },
    ],
    edges: [
      { from: "sources", to: "entries" },
      { from: "entries", to: "proposed" },
      { from: "entries", to: "applied" },
      { from: "proposed", to: "applied" },
      { from: "proposed", to: "rejected" },
    ],
  },
  "maru-outbound": {
    nodes: [
      {
        id: "sourced",
        label: "Buscador (Exa)",
        icon: "🔎",
        tone: "neutral",
        eventTypes: ["maru_sourced"],
        col: 0,
        row: 1,
      },
      {
        id: "discarded",
        label: "No encaja",
        icon: "🗑️",
        tone: "neutral",
        eventTypes: ["maru_discarded"],
        col: 1,
        row: 0,
      },
      {
        id: "qualified",
        label: "Filtro: encaja",
        icon: "✅",
        tone: "info",
        eventTypes: ["maru_qualified"],
        col: 1,
        row: 1,
      },
      {
        id: "duplicate",
        label: "Ya en Attio",
        icon: "🔁",
        tone: "neutral",
        eventTypes: ["maru_duplicate"],
        col: 2,
        row: 0,
      },
      {
        id: "enriched",
        label: "Investigador: resumen",
        icon: "🧠",
        tone: "info",
        eventTypes: ["maru_enriched"],
        col: 2,
        row: 1,
      },
      {
        id: "approval",
        label: "Redactor → DM a Carlos",
        icon: "📝",
        tone: "progress",
        eventTypes: ["maru_approval_requested"],
        col: 3,
        row: 1,
      },
      {
        id: "rejected",
        label: "Rechazado → se reescribe",
        icon: "✏️",
        tone: "warning",
        eventTypes: ["maru_rejected"],
        col: 3,
        row: 2,
      },
      {
        id: "dropped",
        label: "Descartado por Carlos",
        icon: "🚫",
        tone: "critical",
        eventTypes: ["maru_discarded_by_carlos"],
        col: 4,
        row: 2,
      },
      {
        id: "approved",
        label: "Aprobado",
        icon: "👍",
        tone: "progress",
        eventTypes: ["maru_approved"],
        col: 4,
        row: 1,
      },
      {
        id: "sent",
        label: "Agente de LinkedIn: enviado",
        icon: "💼",
        tone: "progress",
        eventTypes: ["maru_linkedin_sent"],
        col: 5,
        row: 1,
      },
      {
        id: "brake",
        label: "Freno de LinkedIn",
        icon: "🛑",
        tone: "critical",
        eventTypes: ["maru_brake", "maru_parked"],
        col: 5,
        row: 0,
      },
      {
        id: "reply",
        label: "Contesta → conversación",
        icon: "💬",
        tone: "progress",
        eventTypes: ["maru_reply_received"],
        col: 6,
        row: 1,
      },
      {
        id: "call",
        label: "Llamada agendada",
        icon: "📞",
        tone: "success",
        eventTypes: ["maru_call_booked"],
        col: 7,
        row: 1,
      },
    ],
    edges: [
      { from: "sourced", to: "discarded" },
      { from: "sourced", to: "qualified" },
      { from: "qualified", to: "duplicate" },
      { from: "qualified", to: "enriched" },
      { from: "enriched", to: "approval" },
      { from: "approval", to: "rejected" },
      { from: "rejected", to: "approval" },
      { from: "rejected", to: "dropped" },
      { from: "approval", to: "approved" },
      { from: "approved", to: "sent" },
      { from: "sent", to: "brake" },
      { from: "sent", to: "reply" },
      { from: "reply", to: "approval" },
      { from: "reply", to: "call" },
    ],
  },
};
