"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { clearDiag, readDiag } from "@/lib/client/diag";
import { checkOfflineReady, listTravelProjects } from "@/lib/client/offline";

interface Snapshot {
  installata: boolean;
  rete: boolean;
  serviceWorker: string;
  cache: string[];
  copie: string[];
  browser: string;
  registro: string[];
  servizio: string[];
}

async function collect(): Promise<Snapshot> {
  const installata = window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  const registration = await navigator.serviceWorker?.getRegistration().catch(() => undefined);
  const worker = registration?.active ? `attivo (${registration.active.state})` : registration ? "registrato, non attivo" : "non registrato";
  const cache: string[] = [];
  let servizio: string[] = [];
  try {
    for (const name of await caches.keys()) {
      const entries = await (await caches.open(name)).keys();
      cache.push(`${name}: ${entries.length} voci`);
      if (name === "writly-log-v1") {
        const res = await (await caches.open(name)).match("/__diag");
        servizio = res ? ((await res.json()) as string[]) : [];
      }
    }
  } catch {
    cache.push("cache non leggibili");
  }
  const copie: string[] = [];
  for (const c of await listTravelProjects()) {
    copie.push(`${c.project.owner}/${c.project.repo}: ${c.capitoli.length} capitoli, scaricata il ${new Date(c.scaricatoIl).toLocaleString("it-IT")}`);
    const r = await checkOfflineReady(c.project.owner, c.project.repo);
    if (r) {
      copie.push(`  pagine mancanti: ${r.pagineMancanti.join(", ") || "nessuna"}`);
      copie.push(`  file dell'app mancanti: ${r.fileMancanti.join(", ") || "nessuno"}`);
    }
  }
  return { installata, rete: navigator.onLine, serviceWorker: worker, cache, copie, browser: navigator.userAgent, registro: readDiag(), servizio };
}

/** Pagina «Diagnostica»: lo stato dell'uso senza rete e gli ultimi errori, leggibili anche dove non c'è la console. */
export default function DiagnosticsView() {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [copied, setCopied] = useState(false);

  const refresh = useCallback(() => {
    void collect().then(setSnap);
  }, []);
  useEffect(() => {
    refresh();
  }, [refresh]);

  const text = snap
    ? [
        `App installata: ${snap.installata ? "sì" : "no"} · rete: ${snap.rete ? "sì" : "no"} · service worker: ${snap.serviceWorker}`,
        `Browser: ${snap.browser}`,
        `Copie sul dispositivo:\n${snap.copie.join("\n") || "nessuna"}`,
        `Cache:\n${snap.cache.join("\n") || "nessuna"}`,
        `Pagine servite dal service worker (ultime):\n${snap.servizio.join("\n") || "nessuna"}`,
        `Registro della pagina (ultime):\n${snap.registro.join("\n") || "vuoto"}`,
      ].join("\n\n")
    : "";

  return (
    <main className="page">
      <div className="page-head">
        <div>
          <div className="small muted">Per capire cosa non va senza rete</div>
          <h1>Diagnostica</h1>
        </div>
        <Link href="/" className="btn">
          Libreria
        </Link>
      </div>
      {!snap ? (
        <p className="muted">Controllo…</p>
      ) : (
        <>
          <div className="row">
            <button type="button" className="btn btn-primary" onClick={() => void navigator.clipboard.writeText(text).then(() => setCopied(true)).catch(() => setCopied(false))}>
              Copia tutto
            </button>
            <button type="button" className="btn" onClick={refresh}>
              Aggiorna
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                clearDiag();
                refresh();
              }}
            >
              Svuota il registro
            </button>
            {copied && <span className="small">Copiato.</span>}
          </div>
          <pre className="card" style={{ whiteSpace: "pre-wrap", wordBreak: "break-word", fontSize: 13, margin: 0 }}>
            {text}
          </pre>
        </>
      )}
    </main>
  );
}
