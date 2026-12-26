import { z } from "zod";
import { CONSENTIMIENTO_VERSION } from "./legal";
import { BICIS, CANTIDADES, LOCAL_TIPOS, RITMOS_CICLISTA, RITMOS_GRUPO, RITMOS_VIEJOS, ZONAS } from "./opciones";

// Saca saltos de línea y caracteres invisibles (los que dan vuelta el texto sirven para
// hacerse pasar por otro). Queda permitido el que une emojis (U+200D).
const limpiar = (v: string) =>
  v.replace(/[\u200B\u200C\u200E\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g, "").replace(/[\p{Cc}\s]+/gu, " ");

// Texto requerido / opcional. Los opcionales vacíos se guardan como null.
const req = (max: number) => z.string().transform(limpiar).pipe(z.string().trim().min(1).max(max));
const opt = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => v || null);

// De dónde vino la visita: si es muy largo se corta, nunca frena el alta.
const origen = (max: number) =>
  z
    .string()
    .nullish()
    .transform((v) => v?.trim().slice(0, max) || null);

// Ritmo con la escala anterior → escala actual.
const ritmo = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => (typeof v === "string" && RITMOS_VIEJOS[v]) || v, schema);

const base = {
  nombre: req(120),
  email: z.string().trim().toLowerCase().max(200).pipe(z.email()),
  whatsapp: opt(40),
  zona: z.enum(ZONAS),
  consentimiento: z.literal(true),
  // Casilla opcional para recibir novedades (newsletter); destildada por defecto.
  novedades: z.boolean().default(false),

  utm_source: origen(200),
  utm_medium: origen(200),
  utm_campaign: origen(200),
  utm_content: origen(200),
  utm_term: origen(200),
  ref: origen(100),
  referrer: origen(500),
};

export const leadSchema = z.discriminatedUnion("tipo", [
  z.object({
    tipo: z.literal("ciclista"),
    ...base,
    tipo_bici: z.enum(BICIS),
    ritmo: ritmo(z.enum(RITMOS_CICLISTA)),
  }),
  z.object({
    tipo: z.literal("lider"),
    ...base,
    tipo_bici: z.enum(BICIS),
    grupo_nombre: req(120),
    grupo_cantidad: z.enum(CANTIDADES),
    grupo_ritmo: ritmo(
      z
        .union([z.enum(RITMOS_GRUPO), z.literal("")])
        .nullish()
        .transform((v) => v || null),
    ),
    grupo_instagram: opt(80),
  }),
  z.object({
    tipo: z.literal("local"),
    ...base,
    local_tipo: z.enum(LOCAL_TIPOS),
    local_nombre: req(120),
    local_direccion: opt(200),
  }),
]);

export type Lead = z.infer<typeof leadSchema>;

// Fila completa para la tabla `leads` (sin id ni created_at, que pone la base).
// Las columnas que no aplican al tipo van en null explícito, así un
// re-registro (mismo mail y tipo) pisa todo.
export function toRow(lead: Lead) {
  return {
    tipo: lead.tipo,
    nombre: lead.nombre,
    email: lead.email,
    whatsapp: lead.whatsapp,
    zona: lead.zona,
    consentimiento: lead.consentimiento,
    consentimiento_at: new Date().toISOString(),
    consentimiento_version: CONSENTIMIENTO_VERSION,
    // Vale la última elección: si se vuelve a anotar sin tildarla, queda en false.
    acepta_novedades: lead.novedades,
    novedades_at: lead.novedades ? new Date().toISOString() : null,
    tipo_bici: lead.tipo !== "local" ? lead.tipo_bici : null,
    ritmo: lead.tipo === "ciclista" ? lead.ritmo : null,
    grupo_nombre: lead.tipo === "lider" ? lead.grupo_nombre : null,
    grupo_cantidad: lead.tipo === "lider" ? lead.grupo_cantidad : null,
    grupo_ritmo: lead.tipo === "lider" ? lead.grupo_ritmo : null,
    grupo_instagram: lead.tipo === "lider" ? lead.grupo_instagram : null,
    local_tipo: lead.tipo === "local" ? lead.local_tipo : null,
    local_nombre: lead.tipo === "local" ? lead.local_nombre : null,
    local_direccion: lead.tipo === "local" ? lead.local_direccion : null,
    utm_source: lead.utm_source,
    utm_medium: lead.utm_medium,
    utm_campaign: lead.utm_campaign,
    utm_content: lead.utm_content,
    utm_term: lead.utm_term,
    ref: lead.ref,
    referrer: lead.referrer,
  };
}
