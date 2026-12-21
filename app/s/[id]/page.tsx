import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Footer } from "@/components/Footer";
import { Logo } from "@/components/Logo";
import styles from "./page.module.css";

// Link de una salida que alguien compartió desde la app (rodaclub.ar/s/<id>).
// En Android, con la app instalada, el teléfono abre la app directo y esta página
// ni se ve (App Links, ver public/.well-known/assetlinks.json). Si no, cae acá.
// No muestra datos de la salida: los ve quien está en la app.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const TITLE = "Te pasaron una salida de RODA";
const DESCRIPTION = "Abrila en la app para ver a qué ritmo van, dónde se juntan y confirmar tu lugar.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  robots: { index: false, follow: false },
  openGraph: { title: TITLE, description: DESCRIPTION },
  twitter: { title: TITLE, description: DESCRIPTION },
};

export default async function SalidaCompartida({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();

  return (
    <>
      <header className={styles.header}>
        <div className={`container ${styles.headerInner}`}>
          <Link href="/" aria-label="RODA, inicio" className={styles.logoLink}>
            <Logo className={styles.logo} />
          </Link>
        </div>
      </header>
      <main className={styles.main}>
        <p className="eyebrow">Salida</p>
        <h1 className={`h2 ${styles.title}`}>Te pasaron una salida.</h1>
        <p className={styles.lead}>{DESCRIPTION}</p>
        <a className={`btn btnPrimary ${styles.cta}`} href={`roda://salida/${id}`}>
          Abrir en la app
        </a>

        <div className={styles.noApp}>
          <h2 className={styles.h3}>¿Todavía no tenés la app?</h2>
          <p>RODA está en beta cerrada y abre en 2027. Anotate y te avisamos apenas puedas sumarte.</p>
          <Link className={`btn btnGhost ${styles.cta}`} href="/#sumate">
            Anotarme
          </Link>
        </div>
      </main>
      <Footer />
    </>
  );
}
