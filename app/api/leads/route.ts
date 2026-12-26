import { createClient } from "@supabase/supabase-js";
import { after } from "next/server";
import { leadSchema, toRow, type Lead } from "@/lib/leads";
import { altasDelDia, demasiadosPedidos, TOPE_MAILS_POR_DIA } from "@/lib/limites";
import { avisarTope, sendLeadEmails } from "@/lib/mail/send";

// Mínimo de tiempo entre que carga la página y llega el envío (anti-bots).
const MIN_ELAPSED_MS = 2000;
// Un alta completa ocupa unos 2 KB.
const MAX_BODY = 20_000;

const invalido = (status: number) => Response.json({ ok: false, error: "invalid" }, { status });

export async function POST(request: Request) {
  // Otra página no puede mandar el formulario desde el navegador de una visita.
  if (request.headers.get("sec-fetch-site") === "cross-site") return invalido(403);
  if (Number(request.headers.get("content-length")) > MAX_BODY) return invalido(413);
  if (demasiadosPedidos(request.headers.get("x-real-ip"))) {
    console.error("leads: demasiados pedidos de una misma IP");
    return Response.json({ ok: false, error: "server" }, { status: 429 });
  }

  let body: Record<string, unknown>;
  try {
    const texto = await request.text();
    if (texto.length > MAX_BODY) return invalido(413);
    body = JSON.parse(texto);
  } catch {
    return invalido(400);
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) return invalido(400);

  // Honeypot: un humano nunca lo ve. Respondemos ok para no darle pistas al bot.
  if (typeof body.website === "string" && body.website.trim() !== "") {
    return Response.json({ ok: true });
  }

  const elapsed = Number(body.elapsed_ms);
  if (!Number.isFinite(elapsed) || elapsed < MIN_ELAPSED_MS) {
    return Response.json({ ok: false, error: "too_fast" }, { status: 400 });
  }

  const parsed = leadSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { ok: false, error: "invalid", fields: parsed.error.issues.map((i) => i.path.join(".")) },
      { status: 400 },
    );
  }

  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.error("leads: faltan SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY");
    return Response.json({ ok: false, error: "server" }, { status: 500 });
  }

  const supabase = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  let row: Partial<ReturnType<typeof toRow>> & { email: string; tipo: string } = toRow(parsed.data);
  let { error } = await supabase.from("leads").insert(row);

  // Si la base todavía no tiene las columnas de novedades (migración 0002),
  // el alta se guarda igual sin ese dato: el formulario no puede fallar por eso.
  if (error?.code === "PGRST204") {
    console.error("leads: falta la migración 0002 (acepta_novedades); se guarda sin novedades");
    const { acepta_novedades: _a, novedades_at: _n, ...sinNovedades } = row;
    row = sinNovedades;
    ({ error } = await supabase.from("leads").insert(row));
  }

  // Mismo mail y tipo ya anotado: se actualiza en vez de duplicar. La tabla
  // tiene un índice único sobre (lower(email), tipo), que PostgREST no acepta
  // como onConflict, así que el upsert va en dos pasos. El mail ya llega en
  // minúsculas desde la validación.
  const esAltaNueva = !error;
  if (error?.code === "23505") {
    ({ error } = await supabase.from("leads").update(row).eq("email", row.email).eq("tipo", row.tipo));
  }

  if (error) {
    console.error("leads: error de Supabase", error.code, error.message);
    return Response.json({ ok: false, error: "server" }, { status: 500 });
  }

  // Mail de confirmación solo en altas nuevas, después de responder: si falla,
  // el alta ya está guardada y la persona ve igual "Ya estás adentro.".
  if (esAltaNueva) {
    const lead: Lead = parsed.data;
    after(async () => {
      const hoy = await altasDelDia(supabase);
      if (hoy <= TOPE_MAILS_POR_DIA) return sendLeadEmails(lead);
      console.error(`leads: ${hoy} altas en 24 h, pasó el tope de mails (${TOPE_MAILS_POR_DIA}); se guarda sin mail`);
      if (hoy === TOPE_MAILS_POR_DIA + 1) await avisarTope(hoy);
    });
  }

  return Response.json({ ok: true });
}
