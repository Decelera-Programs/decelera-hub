import type { Metadata } from "next";
import Link from "next/link";
import { AccountMenu } from "@/components/AccountMenu";
import { AgentTabs } from "@/components/agents/AgentTabs";
import { PageSwitcher } from "@/components/PageSwitcher";
import type { AgentEvent } from "@/lib/agents";
import { eventIcon, eventLabel } from "@/lib/agents";
import { getThread, gmailConfigured, type MailMessage } from "@/lib/gmail";
import { requireMember } from "@/lib/hub";
import { getInboundConversations, type InboundConversation } from "@/lib/supabase/agents";

/**
 * Auditoría de inbound por conversación (Carlos 2026-12-14): lista de conversaciones con founders y, al abrir
 * una, sus correos (leídos de Gmail en el momento, no se guardan) intercalados con lo que hizo el agente
 * (respuestas, aprobaciones, cambios en Attio). Abierta a todo el equipo: es para que el equipo la use.
 */

export const metadata: Metadata = {
  title: "Conversaciones de inbound | Decelera Brain",
};

export const dynamic = "force-dynamic";

const DATE_FMT = new Intl.DateTimeFormat("es-ES", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Madrid",
});
const DAY_FMT = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short", timeZone: "Europe/Madrid" });

function who(c: InboundConversation): string {
  return c.founder || c.company || "Sin nombre";
}

function matches(c: InboundConversation, q: string): boolean {
  const s = q.toLowerCase();
  return [c.founder, c.company].some((v) => v?.toLowerCase().includes(s));
}

function str(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v : null;
}

/** Qué hizo el agente, en una o varias líneas legibles, a partir del `detail` del evento. */
function eventDetailLines(e: AgentEvent): string[] {
  const d = e.detail ?? {};
  const lines: string[] = [];
  if (Array.isArray(d.changes)) {
    for (const ch of d.changes as { field?: string; from?: string | null; to?: string }[]) {
      lines.push(ch.from ? `${ch.field}: ${ch.from} → ${ch.to}` : `${ch.field}: ${ch.to}`);
    }
  } else if (d.written && typeof d.written === "object") {
    // Eventos anteriores al 2026-12-14: solo guardaban qué campos se escribieron.
    for (const [k, v] of Object.entries(d.written as Record<string, unknown>)) {
      lines.push(`${k}: ${typeof v === "string" ? v : JSON.stringify(v)}`);
    }
  }
  if (Array.isArray(d.conflicts)) {
    for (const c of d.conflicts as string[]) lines.push(`No cambiado: ${c}`);
  }
  if (str(d.from) && str(d.to)) lines.push(`${d.from} → ${d.to}`);
  if (str(d.reason)) lines.push(String(d.reason));
  if (str(d.note)) lines.push(String(d.note));
  if (str(d.requested_by)) lines.push(`Pedido por ${d.requested_by}`);
  if (d.edited === true) lines.push("Editado antes de aprobar");
  if (str(d.cc)) lines.push(`CC: ${d.cc}`);
  if (Array.isArray(d.attachments) && d.attachments.length) lines.push(`Adjuntos: ${(d.attachments as string[]).join(", ")}`);
  return lines;
}

type TimelineItem = { at: string; kind: "mail"; mail: MailMessage } | { at: string; kind: "event"; event: AgentEvent };

export default async function ConversacionesPage({
  searchParams,
}: {
  searchParams: Promise<{ hilo?: string; q?: string }>;
}) {
  const member = await requireMember();
  const { hilo, q } = await searchParams;
  const all = await getInboundConversations();
  const list = q ? all.filter((c) => matches(c, q)) : all;
  const selected = hilo ? all.find((c) => c.threadIds.includes(hilo)) ?? null : null;

  let timeline: TimelineItem[] = [];
  let mailNote: string | null = null;
  if (selected) {
    if (!gmailConfigured()) {
      mailNote = "Falta conectar el Gmail de maru@ (solo lectura): de momento solo se ven las acciones del agente.";
    } else {
      const threads = await Promise.all(selected.threadIds.map((t) => getThread(t)));
      const failed = threads.filter((t) => "error" in t && t.error !== "not_found");
      if (failed.length) mailNote = "No se han podido leer algunos correos de Gmail. Prueba a recargar en un rato.";
      const seen = new Set<string>();
      for (const t of threads) {
        if (!("messages" in t)) continue;
        for (const m of t.messages) {
          if (seen.has(m.id)) continue;
          seen.add(m.id);
          timeline.push({ at: m.date, kind: "mail", mail: m });
        }
      }
    }
    timeline.push(...selected.events.map((e) => ({ at: e.createdAt, kind: "event" as const, event: e })));
    timeline = timeline.sort((a, b) => a.at.localeCompare(b.at));
  }

  const user = {
    name: member.full_name,
    email: member.email,
    avatarUrl: member.avatar_url,
    isAdmin: member.role === "admin",
    teams: member.teams,
  };

  const qs = (h: string) => `/agentes/auditoria/conversaciones?hilo=${encodeURIComponent(h)}${q ? `&q=${encodeURIComponent(q)}` : ""}`;

  return (
    <div className="ambient flex h-dvh flex-col overflow-hidden">
      <header className="glass hub-header relative z-20 grid h-14 shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-3 border-b border-[var(--border)] px-3 sm:px-4">
        <div className="flex min-w-0 items-center gap-2 justify-self-start">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/decelera-mark.svg" alt="Decelera" className="h-6 w-6 shrink-0" />
          <div className="hidden items-baseline gap-1.5 lg:flex">
            <span className="text-sm font-bold tracking-tight text-[var(--text-primary)]">Decelera</span>
            <span className="text-sm font-normal tracking-tight text-[var(--text-muted)]">Brain</span>
          </div>
          <div className="min-w-0 sm:hidden">
            <PageSwitcher />
          </div>
        </div>
        <div className="hidden sm:flex sm:justify-self-center">
          <PageSwitcher />
        </div>
        <div className="justify-self-end">
          <AccountMenu user={user} />
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-[1180px] min-w-0 flex-1 flex-col gap-4 overflow-hidden px-4 py-6 sm:px-6 lg:px-10">
        <div className="aurora-light hub-reveal flex shrink-0 flex-wrap items-end justify-between gap-4 rounded-[20px] px-5 py-3 sm:px-6">
          <div>
            <Link href="/agentes/auditoria?agente=inbound-follow-up" className="text-xs text-[var(--brand-sea)] hover:underline">
              ← Auditoría de Inbound
            </Link>
            <h1 className="page-title text-2xl tracking-tight text-[var(--text-primary)] sm:text-3xl">Conversaciones</h1>
            <p className="max-w-xl text-xs text-[var(--text-secondary)]">
              Los correos con cada founder y lo que hizo el agente de inbound, en orden. Últimos 6 meses.
            </p>
          </div>
          <AgentTabs active="auditoria" />
        </div>

        <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 md:grid-cols-[320px_1fr]">
          {/* Lista */}
          <div className={`card min-h-0 flex-col overflow-hidden ${selected ? "hidden md:flex" : "flex"}`}>
            <form className="border-b border-[var(--border)] p-3" action="/agentes/auditoria/conversaciones">
              <input
                name="q"
                defaultValue={q ?? ""}
                placeholder="Buscar founder o empresa"
                className="w-full rounded-full border border-[var(--border)] bg-transparent px-3 py-1.5 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--brand-sea)]"
              />
            </form>
            <ul className="min-h-0 flex-1 divide-y divide-[var(--border)] overflow-y-auto">
              {list.length === 0 && (
                <li className="p-6 text-center text-sm text-[var(--text-muted)]">No hay conversaciones.</li>
              )}
              {list.map((c) => {
                const on = selected?.key === c.key;
                return (
                  <li key={c.key}>
                    <Link
                      href={qs(c.key)}
                      scroll={false}
                      aria-current={on ? "true" : undefined}
                      className="block px-4 py-3 transition-colors hover:bg-[var(--pill-neutral-bg)]"
                      style={on ? { background: "var(--pill-neutral-bg)" } : undefined}
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="truncate text-sm font-semibold text-[var(--text-primary)]">{who(c)}</span>
                        <span className="shrink-0 text-[11px] text-[var(--text-muted)]">{DAY_FMT.format(new Date(c.lastAt))}</span>
                      </div>
                      <div className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
                        {c.founder && c.company && <span className="truncate">{c.company}</span>}
                        {c.region && (
                          <span className="rounded-full bg-[var(--pill-neutral-bg)] px-1.5 py-0.5 text-[10px] font-bold uppercase text-[var(--text-muted)]">
                            {c.region}
                          </span>
                        )}
                      </div>
                      <p className="truncate text-xs text-[var(--text-muted)]">
                        {eventLabel(c.events[c.events.length - 1].eventType)}
                      </p>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Detalle */}
          <div className={`card min-h-0 flex-col overflow-hidden ${selected ? "flex" : "hidden md:flex"}`}>
            {!selected ? (
              <p className="m-auto p-6 text-center text-sm text-[var(--text-muted)]">
                {hilo ? "No encuentro esa conversación." : "Elige una conversación de la lista."}
              </p>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] px-5 py-3">
                  <div className="min-w-0">
                    <Link href="/agentes/auditoria/conversaciones" className="text-xs text-[var(--brand-sea)] hover:underline md:hidden">
                      ← Todas
                    </Link>
                    <h2 className="truncate text-base font-semibold text-[var(--text-primary)]">
                      {who(selected)}
                      {selected.founder && selected.company && (
                        <span className="font-normal text-[var(--text-secondary)]"> · {selected.company}</span>
                      )}
                    </h2>
                  </div>
                  <div className="flex gap-3">
                    {selected.dealUrls.map((u, i) => (
                      <a key={u} href={u} target="_blank" rel="noreferrer" className="text-xs font-semibold text-[var(--brand-sea)] hover:underline">
                        Ver en Attio{selected.dealUrls.length > 1 ? ` (${i + 1})` : ""} →
                      </a>
                    ))}
                  </div>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
                  {mailNote && (
                    <p className="mb-3 rounded-lg bg-[var(--pill-neutral-bg)] px-3 py-2 text-xs text-[var(--text-secondary)]">{mailNote}</p>
                  )}
                  <ol className="flex flex-col gap-3">
                    {timeline.map((it) =>
                      it.kind === "mail" ? (
                        <li
                          key={`m-${it.mail.id}`}
                          className={`max-w-[92%] rounded-2xl border border-[var(--border)] px-4 py-3 ${it.mail.fromUs ? "self-end" : "self-start"}`}
                          style={{
                            background: it.mail.fromUs
                              ? "color-mix(in srgb, var(--brand-sea) 10%, transparent)"
                              : "var(--pill-neutral-bg)",
                          }}
                        >
                          <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-3 text-xs text-[var(--text-muted)]">
                            <span className="truncate font-semibold text-[var(--text-secondary)]">{it.mail.from}</span>
                            <span>{DATE_FMT.format(new Date(it.mail.date))}</span>
                          </div>
                          <p className="mb-1 truncate text-[11px] text-[var(--text-muted)]">
                            Para: {it.mail.to}
                            {it.mail.cc ? ` · CC: ${it.mail.cc}` : ""}
                          </p>
                          <p className="mb-2 text-sm font-medium text-[var(--text-primary)]">{it.mail.subject}</p>
                          <p className="whitespace-pre-wrap break-words text-sm text-[var(--text-primary)]">{it.mail.body || "(sin texto)"}</p>
                          {it.mail.attachments.length > 0 && (
                            <p className="mt-2 text-xs text-[var(--text-muted)]">Adjuntos: {it.mail.attachments.join(", ")}</p>
                          )}
                        </li>
                      ) : (
                        <li key={`e-${it.event.id}`} className="flex items-start gap-2 self-center text-xs text-[var(--text-secondary)]">
                          <span aria-hidden>{eventIcon(it.event.eventType)}</span>
                          <div className="min-w-0">
                            <p>
                              <span className="font-semibold text-[var(--text-primary)]">{eventLabel(it.event.eventType)}</span>
                              <span className="text-[var(--text-muted)]"> · {DATE_FMT.format(new Date(it.event.createdAt))}</span>
                            </p>
                            {eventDetailLines(it.event).map((l, i) => (
                              <p key={i} className="break-words">{l}</p>
                            ))}
                          </div>
                        </li>
                      ),
                    )}
                  </ol>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
