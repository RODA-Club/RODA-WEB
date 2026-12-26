// Revisa las dependencias contra la lista pública de fallas conocidas. Falla si
// aparece una alta o crítica que no esté en EXCEPCIONES.
// Uso: npm run auditoria
import { spawnSync } from "node:child_process";

// Solo entran acá fallas sin arreglo publicado y que no nos afectan, con el porqué.
const EXCEPCIONES = {
  // domutils llega por @react-email → html-to-text, que pasa un mail de HTML a texto. No lo
  // usamos (el texto lo arma lib/mail/content.ts) y las plantillas las escribimos nosotros:
  // nadie de afuera puede mandarle el HTML gigante que hace falta. Revisado el 2026-12-26.
  domutils: [
    "GHSA-42h4-gpjh-8xhf",
    "GHSA-qx47-vpjg-465w",
    "GHSA-f3vc-4w2g-4762",
    "GHSA-5pwf-qwq7-cwxj",
    "GHSA-pvqx-4ghw-x6gp",
    "GHSA-67qx-9g9r-35qr",
  ],
};

const { stdout } = spawnSync("npm", ["audit", "--omit=dev", "--json"], { encoding: "utf8" });
const { vulnerabilities } = JSON.parse(stdout);
if (!vulnerabilities) {
  console.error("No se pudo consultar la lista de fallas:", stdout.slice(0, 500));
  process.exit(1);
}

const nuevas = new Map();
for (const v of Object.values(vulnerabilities))
  for (const falla of v.via) {
    if (typeof falla !== "object" || !["high", "critical"].includes(falla.severity)) continue;
    const id = falla.url.split("/").pop();
    if (!EXCEPCIONES[falla.name]?.includes(id)) nuevas.set(id, `${falla.name}: ${falla.title} (${falla.url})`);
  }

if (nuevas.size) {
  console.error("Dependencias con fallas altas o críticas:\n" + [...nuevas.values()].join("\n"));
  console.error("\nArreglo habitual: npm audit fix");
  process.exit(1);
}
console.log("Dependencias sin fallas altas ni críticas nuevas.");
