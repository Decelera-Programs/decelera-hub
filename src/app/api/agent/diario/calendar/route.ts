import { createPublicKey, verify } from "node:crypto";
import { NextResponse } from "next/server";
import { getMeetingsForAgent } from "@/lib/google-calendar";
import { hubDb } from "@/lib/supabase/hub";

/**
 * Calendario de una persona para el agente diario del VPS (Carlos 2026-12-15: el agente apunta lo que hace cada uno
 * en el día y actualiza sus proyectos; el calendario es una de sus fuentes).
 *
 * Sin sesión (está en PUBLIC_PREFIXES de src/proxy.ts): se autentica con una FIRMA Ed25519. La llave privada solo
 * existe en el VPS (agents/diario/credentials/, fuera de git); aquí está la pública, que no sirve para firmar. Así no
 * hay ningún secreto compartido entre Railway y el VPS.
 *
 * Firma sobre: "diario-calendar\n<email>\n<from>\n<to>\n<ts>" (ts en segundos, ±5 min). Límites: solo personas
 * con el diario activado y la fuente "calendar" en hub.diary_settings, y como mucho 16 días por petición.
 * Devuelve título, horas, asistentes y el principio de la descripción; nada más.
 */

const AGENT_PUBLIC_KEY = createPublicKey(`-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAxrPJBkOSj7XdBZCyLO+/rK7yjc/wAyZiYfVwD4lQ77Y=
-----END PUBLIC KEY-----`);

const MAX_SKEW_S = 300;
const MAX_RANGE_MS = 16 * 86_400_000;

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const u = new URL(req.url);
  const email = (u.searchParams.get("email") ?? "").toLowerCase();
  const from = u.searchParams.get("from") ?? "";
  const to = u.searchParams.get("to") ?? "";
  const ts = u.searchParams.get("ts") ?? "";
  const sig = req.headers.get("x-diario-signature") ?? "";

  const now = Math.floor(Date.now() / 1000);
  if (!email || !from || !to || !/^\d+$/.test(ts) || !sig)
    return NextResponse.json({ error: "Faltan datos" }, { status: 400 });
  if (Math.abs(now - Number(ts)) > MAX_SKEW_S)
    return NextResponse.json({ error: "Firma caducada" }, { status: 401 });

  let ok = false;
  try {
    ok = verify(
      null,
      Buffer.from(`diario-calendar\n${email}\n${from}\n${to}\n${ts}`),
      AGENT_PUBLIC_KEY,
      Buffer.from(sig, "base64"),
    );
  } catch {
    ok = false;
  }
  if (!ok) return NextResponse.json({ error: "Firma no válida" }, { status: 401 });

  const fromMs = Date.parse(from);
  const toMs = Date.parse(to);
  if (Number.isNaN(fromMs) || Number.isNaN(toMs) || toMs <= fromMs || toMs - fromMs > MAX_RANGE_MS)
    return NextResponse.json({ error: "Rango no válido" }, { status: 400 });

  const { data: m } = await hubDb
    .from("members")
    .select("id, is_active")
    .eq("email", email)
    .maybeSingle();
  if (!m?.is_active) return NextResponse.json({ error: "No es miembro activo" }, { status: 403 });

  const { data: s } = await hubDb
    .from("diary_settings")
    .select("enabled, sources")
    .eq("member_id", m.id)
    .maybeSingle();
  if (!s?.enabled || !(s.sources as string[]).includes("calendar"))
    return NextResponse.json({ error: "Diario o calendario no activados" }, { status: 403 });

  try {
    const events = await getMeetingsForAgent(
      m.id as string,
      new Date(fromMs).toISOString(),
      new Date(toMs).toISOString(),
    );
    if (events === null) return NextResponse.json({ connected: false, events: [] });
    return NextResponse.json({ connected: true, events });
  } catch (err) {
    console.error("[diario] calendario:", err);
    return NextResponse.json({ error: "No se pudo leer el calendario" }, { status: 502 });
  }
}
