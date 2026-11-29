"use client";

/**
 * Registro di diagnostica, solo sul dispositivo (localStorage): errori JavaScript, violazioni della
 * politica di sicurezza, cambi di rete e uscite dalla pagina. Serve a capire, dalla pagina
 * «Diagnostica», cosa è andato storto dove non si può aprire la console (iPad). Non lascia mai il dispositivo.
 */
const KEY = "writly:diag";
const MAX_LINES = 80;

function stamp(): string {
  return new Date().toLocaleTimeString("it-IT");
}

export function readDiag(): string[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "[]") as string[];
  } catch {
    return [];
  }
}

export function logDiag(line: string): void {
  try {
    const lines = readDiag();
    lines.push(`${stamp()} ${line}`.slice(0, 400));
    localStorage.setItem(KEY, JSON.stringify(lines.slice(-MAX_LINES)));
  } catch {
    // niente registro: l'app funziona lo stesso
  }
}

export function clearDiag(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // niente da cancellare
  }
}

let installed = false;

/** Comincia a registrare (una volta sola per pagina caricata). */
export function installDiagnostics(): void {
  if (installed || typeof window === "undefined") return;
  installed = true;
  const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  logDiag(`apro ${location.pathname} · app installata:${standalone} · rete:${navigator.onLine} · service worker:${navigator.serviceWorker?.controller ? "attivo" : "assente"}`);
  window.addEventListener("error", (e) => logDiag(`ERRORE JS: ${e.message} (${(e.filename || "").split("/").pop()}:${e.lineno})`));
  window.addEventListener("unhandledrejection", (e) => logDiag(`PROMESSA RIFIUTATA: ${String((e.reason as Error)?.message ?? e.reason)}`));
  window.addEventListener("securitypolicyviolation", (e) => logDiag(`CSP: ${e.violatedDirective} ha bloccato ${e.blockedURI || "(inline)"}`));
  window.addEventListener("online", () => logDiag("rete tornata"));
  window.addEventListener("offline", () => logDiag("rete assente"));
  window.addEventListener("pagehide", (e) => logDiag(`lascio ${location.pathname}${e.persisted ? " (in cache del browser)" : ""}`));
  // Next.js scrive qui, per esempio, «Falling back to browser navigation»: è la riga che spiega un ricaricamento.
  const original = console.error;
  console.error = (...args: unknown[]) => {
    const text = args.map((a) => (a instanceof Error ? a.message : String(a))).join(" ");
    if (!/Failed to load resource/.test(text)) logDiag(`console: ${text}`);
    original.apply(console, args);
  };
}
