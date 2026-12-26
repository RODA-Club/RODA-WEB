// Hace de atacante contra la web compilada, con Supabase y Resend de mentira: no
// toca datos reales ni manda mails. Uso: npm run build && npm run prueba:seguridad
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";

const PUERTO = 3199;
const WEB = `http://localhost:${PUERTO}`;
let leads = [];
let mails = [];
let altasPrevias = 0;

const leer = async (req) => {
  let texto = "";
  for await (const parte of req) texto += parte;
  return texto;
};
const escuchar = (atender) =>
  new Promise((listo) => {
    const s = createServer(atender).listen(0, "127.0.0.1", () => listo(s));
  });
const url = (s) => `http://127.0.0.1:${s.address().port}`;

const supabase = await escuchar(async (req, res) => {
  const cuerpo = await leer(req);
  if (req.method === "POST") leads.push(JSON.parse(cuerpo));
  res.writeHead(req.method === "POST" ? 201 : 200, { "content-range": `0-0/${leads.length + altasPrevias}` }).end();
});
const resend = await escuchar(async (req, res) => {
  mails.push(JSON.parse(await leer(req)));
  res.writeHead(200, { "content-type": "application/json" }).end('{"id":"prueba"}');
});

const web = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PUERTO)], {
  stdio: "ignore",
  env: {
    ...process.env,
    SUPABASE_URL: url(supabase),
    SUPABASE_SERVICE_ROLE_KEY: "prueba",
    RESEND_API_KEY: "re_prueba",
    RESEND_BASE_URL: url(resend),
    RESEND_WEBHOOK_SECRET: "whsec_cHJ1ZWJhcHJ1ZWJhcHJ1ZWJh",
    CRON_SECRET: "prueba",
  },
});

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const ALTA = {
  tipo: "ciclista",
  nombre: "PRUEBA",
  zona: "Vicente López / San Isidro",
  tipo_bici: "Ruta (manubrio curvo, cubiertas finas)",
  ritmo: "Intermedio · 25 a 30 km/h",
  consentimiento: true,
  elapsed_ms: 5000,
};
let n = 0;
const anotar = (datos = {}, headers = {}) =>
  fetch(`${WEB}/api/leads`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-real-ip": `10.0.0.${++n % 250}`, ...headers },
    body: JSON.stringify({ ...ALTA, email: `prueba${n}@example.com`, ...datos }),
  }).then((r) => r.status);

const pruebas = {
  "la página manda las cabeceras de seguridad": async () => {
    const h = (await fetch(WEB)).headers;
    assert.match(h.get("content-security-policy") ?? "", /default-src 'self'.*frame-ancestors 'none'/);
    assert.equal(h.get("x-frame-options"), "DENY");
    assert.equal(h.get("x-content-type-options"), "nosniff");
  },
  "un alta normal entra y recibe su mail": async () => {
    assert.equal(await anotar({ nombre: "Ana Pérez" }), 200);
    await esperar(1000);
    assert.equal(leads.length, 1);
    assert.match(mails[0].text, /Hola Ana:/);
  },
  "sin consentimiento o con datos rotos no entra": async () => {
    assert.equal(await anotar({ consentimiento: false }), 400);
    assert.equal(await anotar({ email: "no-es-un-mail" }), 400);
    assert.equal(await anotar({ nombre: "x".repeat(30_000) }), 413);
    assert.equal(leads.length, 0);
  },
  "otra página no puede mandar el formulario": async () => {
    assert.equal(await anotar({}, { "sec-fetch-site": "cross-site" }), 403);
  },
  "un link en el nombre no llega al mail": async () => {
    const lider = { tipo: "lider", grupo_nombre: "Premio en malo.example", grupo_cantidad: "11 a 20" };
    assert.equal(await anotar({ ...lider, nombre: "https://malo.example" }), 200);
    await esperar(1000);
    const mail = mails.find((m) => m.html);
    assert.ok(mail);
    assert.doesNotMatch(mail.html + mail.text, /malo\.example/);
  },
  "pasado el tope del día se guarda el alta pero no salen más mails": async () => {
    altasPrevias = 500;
    assert.equal(await anotar(), 200);
    await esperar(1000);
    assert.equal(leads.length, 1);
    assert.equal(mails.length, 0);
  },
  "una misma IP no puede mandar pedidos sin parar": async () => {
    altasPrevias = 500;
    const estados = [];
    for (let i = 0; i < 70; i++) estados.push(await anotar({}, { "x-real-ip": "10.9.9.9" }));
    assert.equal(estados.filter((s) => s === 200).length, 60);
    assert.equal(estados.at(-1), 429);
  },
  "sin la clave no andan el webhook de mails ni el cron, y las páginas internas no se ven": async () => {
    assert.equal((await fetch(`${WEB}/api/resend/inbound`, { method: "POST", body: "{}" })).status, 400);
    assert.equal((await fetch(`${WEB}/api/cron/keepalive`)).status, 401);
    assert.equal((await fetch(`${WEB}/dev/mails?tipo=lider`)).status, 404);
  },
};

let fallas = 0;
try {
  for (let i = 0; i < 40; i++) {
    if (await fetch(WEB).then((r) => r.ok, () => false)) break;
    await esperar(500);
  }
  for (const [nombre, prueba] of Object.entries(pruebas)) {
    leads = [];
    mails = [];
    altasPrevias = 0;
    try {
      await prueba();
      console.log(`bien  ${nombre}`);
    } catch (e) {
      fallas++;
      console.error(`MAL   ${nombre}\n      ${e.message}`);
    }
  }
} finally {
  web.kill();
  supabase.close();
  resend.close();
}
process.exit(fallas ? 1 : 0);
