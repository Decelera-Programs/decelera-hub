import "server-only";

/**
 * Lectura de hilos de Gmail de maru@decelerastartups.com para la auditoría de inbound (Carlos 2026-12-14).
 *
 * Los correos NO se guardan en Supabase: se leen de Gmail al abrir una conversación (decisión de Carlos, para
 * no llenar la base de datos ni copiar datos de founders a otro sitio). Permiso de SOLO LECTURA
 * (gmail.readonly), distinto del del agente (que además puede enviar): si el Brain se viera comprometido, no
 * se podría mandar correo como maru@. Variables en Railway: GMAIL_RO_CLIENT_ID, GMAIL_RO_CLIENT_SECRET,
 * GMAIL_RO_REFRESH_TOKEN.
 */

const API = "https://gmail.googleapis.com/gmail/v1/users/me";

export type MailMessage = {
  id: string;
  threadId: string;
  date: string; // ISO
  from: string;
  to: string;
  cc: string;
  subject: string;
  /** Texto del correo sin la parte citada de correos anteriores. */
  body: string;
  attachments: string[];
  /** Enviado por maru@ (nuestro lado de la conversación). */
  fromUs: boolean;
};

export type ThreadResult = { threadId: string; messages: MailMessage[] } | { threadId: string; error: string };

export function gmailConfigured(): boolean {
  return Boolean(
    process.env.GMAIL_RO_CLIENT_ID && process.env.GMAIL_RO_CLIENT_SECRET && process.env.GMAIL_RO_REFRESH_TOKEN,
  );
}

let cachedToken: { value: string; expiresAt: number } | null = null;

async function accessToken(): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) return cachedToken.value;
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.GMAIL_RO_CLIENT_ID ?? "",
      client_secret: process.env.GMAIL_RO_CLIENT_SECRET ?? "",
      refresh_token: process.env.GMAIL_RO_REFRESH_TOKEN ?? "",
      grant_type: "refresh_token",
    }),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Gmail token: HTTP ${res.status}`);
  const data = (await res.json()) as { access_token: string; expires_in: number };
  cachedToken = { value: data.access_token, expiresAt: Date.now() + data.expires_in * 1000 };
  return data.access_token;
}

type Part = {
  mimeType?: string;
  filename?: string;
  headers?: { name: string; value: string }[];
  body?: { data?: string; attachmentId?: string };
  parts?: Part[];
};

function decode(data: string): string {
  return Buffer.from(data.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf-8");
}

function header(p: Part, name: string): string {
  return p.headers?.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value ?? "";
}

function walk(p: Part, out: { plain: string[]; html: string[]; files: string[] }) {
  if (p.filename && p.body?.attachmentId) out.files.push(p.filename);
  else if (p.mimeType === "text/plain" && p.body?.data) out.plain.push(decode(p.body.data));
  else if (p.mimeType === "text/html" && p.body?.data) out.html.push(decode(p.body.data));
  for (const c of p.parts ?? []) walk(c, out);
}

function htmlToText(html: string): string {
  return html
    .replace(/<(style|script)[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|tr|h\d)>/gi, "\n")
    .replace(/<blockquote[\s\S]*?<\/blockquote>/gi, "")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

/** Quita lo citado de correos anteriores (ya sale como su propio mensaje en el hilo). */
function stripQuoted(text: string): string {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    const quoteHeader =
      /^(On|El|Em|Le) .{4,200}(wrote|escribió|escreveu|a écrit):?$/i.test(t) ||
      /^-{2,}\s*(Original Message|Mensaje original)/i.test(t) ||
      // Cabecera estilo Outlook: "From: …" seguida de "Sent:/Date:" en las líneas siguientes.
      (out.length > 0 && /^(From|De):\s/.test(t) &&
        lines.slice(i + 1, i + 4).some((l) => /^(Sent|Enviado|Date|Fecha):\s/.test(l.trim())));
    if (quoteHeader) break;
    if (t.startsWith(">")) continue;
    out.push(lines[i]);
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

const OUR_ADDRESSES = ["maru@decelerastartups.com", "startups@decelera.com"];

export async function getThread(threadId: string): Promise<ThreadResult> {
  try {
    const token = await accessToken();
    const res = await fetch(`${API}/threads/${encodeURIComponent(threadId)}?format=full`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (res.status === 404) return { threadId, error: "not_found" };
    if (!res.ok) return { threadId, error: `HTTP ${res.status}` };
    const data = (await res.json()) as {
      messages?: { id: string; threadId: string; internalDate: string; payload: Part }[];
    };
    const messages = (data.messages ?? []).map((m) => {
      const acc = { plain: [] as string[], html: [] as string[], files: [] as string[] };
      walk(m.payload, acc);
      const raw = acc.plain.length ? acc.plain.join("\n") : htmlToText(acc.html.join("\n"));
      const from = header(m.payload, "From");
      return {
        id: m.id,
        threadId: m.threadId,
        date: new Date(Number(m.internalDate)).toISOString(),
        from,
        to: header(m.payload, "To"),
        cc: header(m.payload, "Cc"),
        subject: header(m.payload, "Subject"),
        body: stripQuoted(raw),
        attachments: acc.files,
        fromUs: OUR_ADDRESSES.some((a) => from.toLowerCase().includes(a)),
      };
    });
    return { threadId, messages };
  } catch (e) {
    return { threadId, error: e instanceof Error ? e.message : String(e) };
  }
}
