import type { SupabaseClient } from "@supabase/supabase-js";

// Protección contra el abuso del formulario. La idea: un alta real no se rechaza
// nunca; lo que se frena es que usen el formulario para mandar mails a cualquiera
// en nombre de hola@rodaclub.ar o para gastar el cupo diario de Resend, que
// también se usa para reenviar lo que llega a @rodaclub.ar.

// Mails de confirmación por día. El plan gratis de Resend permite 100 en total.
// Las altas que pasen el tope se guardan igual, sin mail. Si crece (o cambia el
// plan de Resend), subir este número.
export const TOPE_MAILS_POR_DIA = 80;

// Altas en las últimas 24 h, contando la que acaba de entrar. Si no se puede
// contar devuelve 0: ante la duda, el mail se manda.
export async function altasDelDia(supabase: SupabaseClient): Promise<number> {
  const desde = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { count, error } = await supabase
    .from("leads")
    .select("id", { count: "exact", head: true })
    .gte("created_at", desde);
  if (error) console.error("limites: no se pudieron contar las altas", error.code);
  return count ?? 0;
}

// Pedidos por IP. Muy por arriba de lo normal a propósito: con datos móviles o en
// el wifi de un café mucha gente comparte la misma IP. Se cuenta en la memoria de
// cada servidor, así que frena a un script, no a un ataque grande.
const VENTANA_MS = 10 * 60 * 1000;
const MAX_POR_IP = 60;
const pedidos = new Map<string, { n: number; hasta: number }>();

export function demasiadosPedidos(ip: string | null, ahora = Date.now()): boolean {
  if (!ip) return false;
  if (pedidos.size > 5000) for (const [k, v] of pedidos) if (v.hasta < ahora) pedidos.delete(k);
  const actual = pedidos.get(ip);
  if (!actual || actual.hasta < ahora) {
    pedidos.set(ip, { n: 1, hasta: ahora + VENTANA_MS });
    return false;
  }
  actual.n += 1;
  return actual.n > MAX_POR_IP;
}
