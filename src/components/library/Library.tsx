"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import Modal from "@/components/ui/Modal";
import { api, ClientApiError } from "@/lib/client/api";
import { useInstalledApp } from "@/lib/client/app-mode";
import { listTravelProjects, type TravelInfo } from "@/lib/client/offline";
import { PROJECT_TYPES, type ProjectType } from "@/lib/project/format";
import { slugify } from "@/lib/project/slug";
import type { RepoSummary } from "@/lib/server/github";

interface LibraryData {
  progetti: RepoSummary[];
  candidati: RepoSummary[];
}

const TYPE_LABEL: Record<ProjectType, string> = { racconto: "Racconto", romanzo: "Romanzo", saga: "Saga", webnovel: "Web novel (a puntate)" };

interface LibraryEntry {
  owner: string;
  repo: string;
  title: string;
  online?: RepoSummary;
  copy?: TravelInfo;
}

function formatDate(iso: string | null) {
  if (!iso) return "";
  return new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "long", year: "numeric" }).format(new Date(iso));
}

export default function Library() {
  const router = useRouter();
  const [data, setData] = useState<LibraryData | null>(null);
  const [error, setError] = useState<ClientApiError | null>(null);
  const [dialog, setDialog] = useState<"crea" | "collega" | null>(null);
  // I progetti scaricati su questo dispositivo (si vedono sempre, anche con la rete).
  const [copies, setCopies] = useState<TravelInfo[]>([]);
  const installed = useInstalledApp();

  const load = useCallback(async () => {
    setError(null);
    try {
      setData(await api<LibraryData>("/api/progetti"));
    } catch (err) {
      setError(err as ClientApiError);
    }
    setCopies(await listTravelProjects());
  }, []);

  useEffect(() => {
    let cancelled = false;
    listTravelProjects().then((found) => !cancelled && setCopies(found));
    api<LibraryData>("/api/progetti")
      .then((d) => !cancelled && setData(d))
      .catch((err: ClientApiError) => !cancelled && setError(err));
    return () => {
      cancelled = true;
    };
  }, []);

  // Quando la rete torna, la libreria si rilegge da sola.
  useEffect(() => {
    const onOnline = () => void load();
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [load]);

  const open = (owner: string, repo: string) => router.push(`/progetto/${owner}/${repo}`);

  // Un solo elenco: ogni progetto con l'indicazione di dove si trova (online, sul dispositivo, tutti e due).
  const entries = useMemo(() => {
    const map = new Map<string, LibraryEntry>();
    for (const p of data?.progetti ?? []) map.set(`${p.owner}/${p.repo}`, { owner: p.owner, repo: p.repo, title: p.description?.replace(/ — progetto Writly.*$/, "") || p.repo, online: p });
    for (const c of copies) {
      const key = `${c.project.owner}/${c.project.repo}`;
      const found = map.get(key);
      if (found) found.copy = c;
      else map.set(key, { owner: c.project.owner, repo: c.project.repo, title: c.project.manifest.titolo, copy: c });
    }
    return [...map.values()];
  }, [data, copies]);

  return (
    <main className="page">
      <div className="page-head">
        <div>
          <div className="small muted">I tuoi progetti di scrittura</div>
          <h1>Libreria</h1>
        </div>
        <div className="row">
          <button type="button" className="btn" onClick={() => setDialog("collega")} disabled={!data}>
            Collega repository
          </button>
          <button type="button" className="btn btn-primary" onClick={() => setDialog("crea")}>
            Nuovo progetto
          </button>
        </div>
      </div>

      {error && error.status === 0 && copies.length > 0 && (
        <div className="notice notice-warn" role="status">
          Senza connessione: puoi aprire i progetti scaricati su questo dispositivo.
        </div>
      )}
      {error && !(error.status === 0 && copies.length > 0) && (
        <div className="notice notice-error" role="alert">
          {error.message}{" "}
          {error.status === 401 ? (
            <Link href="/api/auth/signin" prefetch={false}>Accedi di nuovo</Link>
          ) : (
            <button type="button" className="btn btn-small" onClick={() => void load()}>
              Riprova
            </button>
          )}
        </div>
      )}

      {!data && !error && <p className="muted">Carico i progetti da GitHub…</p>}

      {data && entries.length === 0 && (
        <div className="card">
          <h2 style={{ marginTop: 0 }} className="serif">
            Nessun progetto, per ora
          </h2>
          <p className="muted">
            Crea un nuovo progetto (Writly crea per te un repository GitHub privato) oppure collega un repository che
            hai già.
          </p>
        </div>
      )}

      {entries.length > 0 && (
        <div className="grid-cards">
          {entries.map((e) => (
            <Link key={`${e.owner}/${e.repo}`} href={`/progetto/${e.owner}/${e.repo}`} className="card project-card">
              <div className="row" style={{ gap: 6 }}>
                {e.online && e.copy && <span className="badge">Online e sul dispositivo</span>}
                {e.online && !e.copy && <span className="badge">Solo online</span>}
                {!e.online && e.copy && <span className="badge">Sul dispositivo</span>}
                {e.online && <span className="badge">{e.online.private ? "Privato" : "Pubblico"}</span>}
              </div>
              <h2>{e.title}</h2>
              <span className="small muted">
                {e.owner}/{e.repo}
              </span>
              {e.online?.updatedAt && <span className="small muted">Ultima modifica: {formatDate(e.online.updatedAt)}</span>}
              {e.copy && <span className="small muted">Copia scaricata il {new Intl.DateTimeFormat("it-IT", { dateStyle: "long", timeStyle: "short" }).format(e.copy.scaricatoIl)}</span>}
              {installed && !e.copy && <span className="small muted">Per scriverlo da qui, aprilo e scaricalo sul dispositivo.</span>}
            </Link>
          ))}
        </div>
      )}

      <CreateDialog open={dialog === "crea"} onClose={() => setDialog(null)} onDone={open} />
      <ConnectDialog
        open={dialog === "collega"}
        candidates={data?.candidati ?? []}
        onClose={() => setDialog(null)}
        onDone={open}
      />
    </main>
  );
}

function TypeSelect({ value, onChange, id }: { value: ProjectType; onChange: (t: ProjectType) => void; id: string }) {
  return (
    <select id={id} className="select" value={value} onChange={(e) => onChange(e.target.value as ProjectType)}>
      {PROJECT_TYPES.map((t) => (
        <option key={t} value={t}>
          {TYPE_LABEL[t]}
        </option>
      ))}
    </select>
  );
}

function CreateDialog({
  open,
  onClose,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  onDone: (owner: string, repo: string) => void;
}) {
  const [titolo, setTitolo] = useState("");
  const [tipo, setTipo] = useState<ProjectType>("romanzo");
  const [nomeRepo, setNomeRepo] = useState("");
  const [repoEdited, setRepoEdited] = useState(false);
  const [titoloOpera, setTitoloOpera] = useState("");
  const [privato, setPrivato] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const repoName = repoEdited ? nomeRepo : titolo ? slugify(titolo, 90) : "";

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const ref = await api<{ owner: string; repo: string }>("/api/progetti", {
        method: "POST",
        json: { azione: "crea", titolo, tipo, nomeRepo: repoName, privato, titoloOpera: tipo === "saga" ? titoloOpera : undefined },
      });
      onDone(ref.owner, ref.repo);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Nuovo progetto">
      <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <div className="field">
          <label htmlFor="np-titolo">Titolo</label>
          <input id="np-titolo" className="input" required maxLength={200} value={titolo} onChange={(e) => setTitolo(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="np-tipo">Tipo</label>
          <TypeSelect id="np-tipo" value={tipo} onChange={setTipo} />
        </div>
        {tipo === "saga" && (
          <div className="field">
            <label htmlFor="np-opera">Titolo del primo libro</label>
            <input id="np-opera" className="input" maxLength={200} value={titoloOpera} onChange={(e) => setTitoloOpera(e.target.value)} placeholder="Puoi aggiungere altri libri in seguito" />
          </div>
        )}
        <div className="field">
          <label htmlFor="np-repo">Nome del repository GitHub</label>
          <input
            id="np-repo"
            className="input"
            required
            maxLength={90}
            pattern="[A-Za-z0-9._\-]+"
            value={repoName}
            onChange={(e) => {
              setRepoEdited(true);
              setNomeRepo(e.target.value);
            }}
          />
          <span className="hint">Solo lettere, numeri, trattini. Viene creato nel tuo account.</span>
        </div>
        <label className="row small">
          <input type="checkbox" checked={privato} onChange={(e) => setPrivato(e.target.checked)} /> Repository privato
        </label>
        {error && (
          <div className="notice notice-error" role="alert">
            {error}
          </div>
        )}
        <div className="modal-actions">
          <button type="button" className="btn" onClick={onClose} disabled={busy}>
            Annulla
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy || !titolo.trim()}>
            {busy ? "Creo il repository…" : "Crea progetto"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function ConnectDialog({
  open,
  candidates,
  onClose,
  onDone,
}: {
  open: boolean;
  candidates: RepoSummary[];
  onClose: () => void;
  onDone: (owner: string, repo: string) => void;
}) {
  const [selected, setSelected] = useState("");
  const [titolo, setTitolo] = useState("");
  const [tipo, setTipo] = useState<ProjectType>("romanzo");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: FormEvent) {
    e.preventDefault();
    const [owner, repo] = selected.split("/");
    setBusy(true);
    setError("");
    try {
      await api("/api/progetti", { method: "POST", json: { azione: "collega", owner, repo, titolo: titolo || repo, tipo } });
      onDone(owner, repo);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Collega un repository esistente">
      <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {candidates.length === 0 ? (
          <p className="muted">Non ci sono altri repository su cui hai permesso di scrittura.</p>
        ) : (
          <>
            <div className="field">
              <label htmlFor="cr-repo">Repository</label>
              <select id="cr-repo" className="select" required value={selected} onChange={(e) => setSelected(e.target.value)}>
                <option value="">Scegli…</option>
                {candidates.map((c) => (
                  <option key={`${c.owner}/${c.repo}`} value={`${c.owner}/${c.repo}`}>
                    {c.owner}/{c.repo}
                  </option>
                ))}
              </select>
              <span className="hint">
                Se il repository non contiene già un progetto Writly, vengono aggiunti writly.yaml, un&apos;opera e un primo
                capitolo. Nessun file esistente viene modificato.
              </span>
            </div>
            <div className="field">
              <label htmlFor="cr-titolo">Titolo del progetto</label>
              <input id="cr-titolo" className="input" maxLength={200} value={titolo} onChange={(e) => setTitolo(e.target.value)} placeholder="Se vuoto, il nome del repository" />
            </div>
            <div className="field">
              <label htmlFor="cr-tipo">Tipo</label>
              <TypeSelect id="cr-tipo" value={tipo} onChange={setTipo} />
            </div>
          </>
        )}
        {error && (
          <div className="notice notice-error" role="alert">
            {error}
          </div>
        )}
        <div className="modal-actions">
          <button type="button" className="btn" onClick={onClose} disabled={busy}>
            Annulla
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy || !selected}>
            {busy ? "Collego…" : "Collega"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
