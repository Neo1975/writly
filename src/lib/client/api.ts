import { readOfflineJson, rememberOnline, scheduleRefresh } from "./offline-data";

/** Errore di una chiamata alle nostre API, con il messaggio già pronto per l'autore. */
export class ClientApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "ClientApiError";
  }
}

/** Dopo quanto una lettura senza risposta si considera «senza rete». */
const READ_TIMEOUT_MS = 8000;
/** Dopo una lettura appesa, per quanto tempo le altre si arrendono subito (si azzera al ritorno della rete). */
const STALLED_FOR_MS = 20000;
let stalledUntil = 0;
if (typeof window !== "undefined") window.addEventListener("online", () => (stalledUntil = 0));

/**
 * Chiamata alle nostre API. Le letture (GET) tengono al passo la copia scaricata «per il
 * viaggio» e, senza rete, rispondono con quella copia se c'è; le scritture non si fanno
 * mai senza rete e, riuscite, fanno rileggere la copia degli stessi dati.
 */
export async function api<T>(url: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const { json, ...rest } = init ?? {};
  const isRead = (rest.method ?? "GET").toUpperCase() === "GET";
  // Su iPad, con il wifi staccato, `fetch` a volte non fallisce: resta in attesa senza fine
  // (e `navigator.onLine` può dire di sì). Una lettura che non risponde entro READ_TIMEOUT_MS
  // si considera senza rete, così si passa alla copia scaricata invece di restare su «Caricamento…».
  const controller = isRead && !rest.signal ? new AbortController() : null;
  // Appena una lettura è rimasta appesa, le successive non aspettano altri 8 secondi ciascuna.
  const stalled = isRead && Date.now() < stalledUntil;
  const timer = controller ? setTimeout(
        () => {
          if (!stalled) stalledUntil = Date.now() + STALLED_FOR_MS;
          controller.abort();
        },
        stalled ? 0 : READ_TIMEOUT_MS,
      ) : null;
  let res: Response;
  let data: unknown;
  try {
    res = await fetch(url, {
      ...rest,
      headers: { ...(json !== undefined ? { "Content-Type": "application/json" } : {}), ...rest.headers },
      body: json !== undefined ? JSON.stringify(json) : rest.body,
      cache: "no-store",
      ...(controller ? { signal: controller.signal } : {}),
    });
    // Il timer resta attivo anche mentre si legge il corpo: l'attesa può bloccarsi pure lì.
    data = await res.json().catch(() => ({}));
  } catch {
    if (isRead) {
      const copy = await readOfflineJson<T>(url);
      if (copy !== undefined) return copy;
    }
    throw new ClientApiError(0, "Connessione assente: le modifiche restano salvate in questo browser.");
  } finally {
    if (timer) clearTimeout(timer);
  }
  if (!res.ok) {
    throw new ClientApiError(res.status, (data as { error?: string }).error ?? `Errore ${res.status}`);
  }
  if (isRead) void rememberOnline(url, data);
  else scheduleRefresh(url);
  return data as T;
}

export function projectApi(owner: string, repo: string) {
  return `/api/progetti/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
}
