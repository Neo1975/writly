/*
 * Service worker di Writly: tiene in cache l'app per aprirla anche senza rete.
 *
 * - Script, stili, dizionario, font e icone (contenuto che non cambia a parità di nome):
 *   prima la cache, poi la rete, e si ricorda quel che arriva.
 * - Pagine: prima la rete (se risponde entro pochi secondi, anche con rete lenta in treno),
 *   altrimenti l'ultima copia vista. Una pagina in cache porta con sé la sua CSP e il suo nonce.
 * - Le chiamate alle API (tranne le immagini delle mappe) non passano da qui: capitoli, schede e
 *   struttura stanno nella copia scaricata nel browser (IndexedDB), non nella cache delle pagine.
 * - I dati di navigazione di Next.js passano da qui solo per un limite di tempo: con la rete appesa
 *   falliscono dopo pochi secondi e Next ricarica la pagina intera, servita dalla cache.
 *
 * Le cache si chiamano «writly-…»: l'uscita dall'account le svuota (clearOfflineData).
 */
const STATIC = "writly-static-v1";
const LOG = "writly-log-v1";
const PAGES = "writly-pages-v1";
const PAGE_WAIT_MS = 3500;
const RSC_WAIT_MS = 5000;
// Pagina non in cache e rete appesa: dopo questo tempo si mostra la pagina «Senza connessione».
const PAGE_GIVE_UP_MS = 9000;

/** Come fetch, ma se non arrivano le intestazioni entro `ms` la richiesta fallisce (il corpo non ha limite). */
async function fetchWithin(request, ms) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(request, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name.startsWith("writly-") && name !== STATIC && name !== PAGES && name !== LOG) await caches.delete(name);
      }
      await self.clients.claim();
    })(),
  );
});

/** Registro per la pagina «Diagnostica»: cosa ha deciso il service worker per le pagine (ultime 60 righe). */
async function swLog(line) {
  try {
    const cache = await caches.open(LOG);
    const old = await cache.match("/__diag");
    const lines = old ? await old.json() : [];
    lines.push(new Date().toLocaleTimeString("it-IT") + " " + line);
    await cache.put("/__diag", new Response(JSON.stringify(lines.slice(-60)), { headers: { "Content-Type": "application/json" } }));
  } catch {
    // il registro è solo un aiuto
  }
}

/** Una pagina presa dalla copia, senza le intestazioni che descrivono il corpo com'era in rete (compressione, lunghezza). */
async function plainCopy(res) {
  const headers = new Headers(res.headers);
  headers.delete("content-encoding");
  headers.delete("content-length");
  headers.delete("transfer-encoding");
  return new Response(await res.blob(), { status: res.status, statusText: res.statusText, headers });
}

const isStaticPath = (path) =>
  path.startsWith("/_next/static/") || path.startsWith("/fonts/") || path.startsWith("/dictionaries/") || path.startsWith("/icons/");

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // Solo le immagini delle mappe, di sola lettura, si tengono: rete prima, copia se manca la rete.
  if (/^\/api\/progetti\/[^/]+\/[^/]+\/immagine$/.test(url.pathname)) {
    event.respondWith(imageNetworkFirst(request));
    return;
  }
  if (url.pathname.startsWith("/api/")) return;

  // Navigazione «dentro l'app» di Next.js (dati RSC): con la rete appesa (iPad col wifi staccato) la
  // richiesta non fallisce e Next resterebbe in attesa per sempre. Dopo RSC_WAIT_MS la si fa fallire:
  // Next passa allora a una navigazione vera, che sotto serve la pagina in cache.
  if (request.headers.get("rsc") === "1" || request.headers.has("next-router-prefetch")) {
    event.respondWith(
      fetchWithin(request, RSC_WAIT_MS).catch((err) => {
        event.waitUntil(swLog("dati di navigazione " + url.pathname + " non arrivati (rete assente o più lenta di " + RSC_WAIT_MS / 1000 + " s)"));
        throw err;
      }),
    );
    return;
  }

  if (isStaticPath(url.pathname)) {
    event.respondWith(staticFirst(request));
    return;
  }
  const wantsPage = request.mode === "navigate" || (request.headers.get("accept") || "").includes("text/html");
  if (wantsPage) event.respondWith(pageFirstNetwork(event, request));
});

async function staticFirst(request) {
  const cache = await caches.open(STATIC);
  // Nomi con impronta del contenuto: l'eventuale ?dpl=… non conta.
  const hit = await cache.match(request, { ignoreSearch: true });
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok && res.type === "basic") await cache.put(request, res.clone());
  return res;
}

async function imageNetworkFirst(request) {
  const cache = await caches.open(STATIC);
  try {
    const res = await fetch(request);
    if (res.ok && res.type === "basic") await cache.put(request, res.clone());
    return res;
  } catch {
    const hit = await cache.match(request);
    return hit ?? Response.error();
  }
}

async function pageFirstNetwork(event, request) {
  const cache = await caches.open(PAGES);
  const controller = new AbortController();
  const network = fetch(request, { signal: controller.signal }).then(async (res) => {
    // Niente pagine che rimandano altrove (accesso richiesto): non sono la pagina.
    if (res.ok && !res.redirected && res.type === "basic") {
      // Può arrivare dopo che la risposta è già partita (copia in cache): `waitUntil` non sarebbe più permesso.
      try {
        await cache.put(request, res.clone());
      } catch {
        // la copia è solo di scorta
      }
    }
    return res;
  });
  network.catch(() => {});
  const timeout = new Promise((resolve) => setTimeout(() => resolve(null), PAGE_WAIT_MS));
  const path = new URL(request.url).pathname;
  try {
    const first = await Promise.race([network, timeout]);
    if (first) {
      if (request.mode === "navigate") event.waitUntil(swLog("pagina " + path + ": dalla rete (" + first.status + (first.redirected ? ", con rimando" : "") + ")"));
      return first;
    }
  } catch {
    // rete assente: si prova la copia
  }
  const cached = await cache.match(request, { ignoreVary: true });
  if (cached) {
    event.waitUntil(swLog("pagina " + path + ": dalla copia sul dispositivo"));
    return plainCopy(cached);
  }
  event.waitUntil(swLog("pagina " + path + ": NON è nella copia (aspetto la rete)"));
  // Niente copia: si aspetta ancora un po' la rete, poi la pagina di cortesia invece di restare appesi.
  const giveUp = setTimeout(() => controller.abort(), PAGE_GIVE_UP_MS);
  try {
    return await network;
  } catch {
    event.waitUntil(swLog("pagina " + path + ": mostro «Senza connessione»"));
    return offlinePage();
  } finally {
    clearTimeout(giveUp);
  }
}

function offlinePage() {
  const html =
    '<!doctype html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Senza connessione · Writly</title>' +
    "<style>body{font:18px/1.5 system-ui,sans-serif;max-width:34rem;margin:15vh auto;padding:0 1rem;color:#222;background:#fff}@media(prefers-color-scheme:dark){body{color:#eee;background:#111}a{color:#8ab4ff}}</style></head>" +
    '<body><h1>Senza connessione</h1><p>Questa pagina non è stata scaricata su questo dispositivo. Torna alla <a href="/">libreria</a> e apri un progetto già scaricato, oppure riprova quando torna la rete.</p></body></html>';
  return new Response(html, { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } });
}
