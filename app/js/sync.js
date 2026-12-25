// Sincronizzazione tra dispositivi: unione dei dati e copia cifrata in un repository GitHub privato.
import { exportBackup, importBackup } from './backup.js';

// Testo stabile (chiavi ordinate, senza i byte) per confronti uguali su ogni dispositivo.
const stable = (v) => JSON.stringify(v, (k, x) => (k === 'bytes' || k === 'file' ? undefined
  : x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));

function newer(a, b) {
  const [ta, tb] = [a.updated ?? 0, b.updated ?? 0];
  if (ta !== tb) return ta > tb ? a : b;
  return stable(a) >= stable(b) ? a : b;
}

function mergeRecords(a, b) {
  const out = new Map(a.map((x) => [x.id, x]));
  for (const y of b) {
    const x = out.get(y.id);
    if (!x) { out.set(y.id, y); continue; }
    const win = newer(x, y);
    const bytes = win.bytes ?? ((x.updated ?? 0) === (y.updated ?? 0) ? x.bytes ?? y.bytes : undefined);
    out.set(y.id, bytes && !win.deleted ? { ...win, bytes } : win);
  }
  return [...out.values()].sort((x, y) => (x.id < y.id ? -1 : 1));
}

const ADDITIVE = ['bankRules', 'checks'];
function mergeProfile(a, b) {
  const out = { id: 'me' }, stamps = {};
  const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => k !== 'id' && k !== 'stamps').sort();
  for (const k of keys) {
    const [ta, tb] = [a.stamps?.[k] ?? 0, b.stamps?.[k] ?? 0];
    const pickA = ta !== tb ? ta > tb : b[k] === undefined || (a[k] !== undefined && stable(a[k]) >= stable(b[k]));
    const [win, lose] = pickA ? [a[k], b[k]] : [b[k], a[k]];
    const value = ADDITIVE.includes(k) ? { ...lose, ...win } : win;
    if (value !== undefined) out[k] = value;
    if (Math.max(ta, tb)) stamps[k] = Math.max(ta, tb);
  }
  if (Object.keys(stamps).length) out.stamps = stamps;
  return out;
}

export const mergeSnapshot = (a, b) => ({
  entries: mergeRecords(a.entries, b.entries),
  documents: mergeRecords(a.documents, b.documents),
  profile: mergeProfile(a.profile, b.profile),
});

async function fileName(doc) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${doc.id}:${doc.updated ?? 0}`));
  return `documenti-${[...new Uint8Array(hash)].slice(0, 16).map((n) => n.toString(16).padStart(2, '0')).join('')}.json`;
}

const EMPTY = { entries: [], documents: [], profile: { id: 'me' } };

// local: { read(), apply(dati) }. remote: { read(nome) → {text, version} | null, write(nome, testo, version) }.
export async function syncOnce({ local, remote, password }) {
  for (let attempt = 1; ; attempt++) {
    const file = await remote.read('dati.json');
    const theirs = file ? await importBackup(file.text, password) : EMPTY;
    const mine = await local.read();
    const merged = mergeSnapshot(mine, theirs);

    // I documenti stanno in file separati: si scaricano solo quelli che mancano, si caricano solo i nuovi.
    const documents = [];
    const listed = new Set(theirs.documents.map((d) => d.file));
    for (const doc of merged.documents) {
      if (doc.deleted) { documents.push(doc); continue; }
      const name = await fileName(doc);
      let bytes = doc.bytes;
      if (!bytes) {
        const stored = await remote.read(name);
        if (!stored) throw new Error(`Manca online il documento "${doc.name}": sincronizza prima dal dispositivo che lo ha.`);
        bytes = (await importBackup(stored.text, password)).documents[0].bytes;
      } else if (!listed.has(name)) {
        const text = await exportBackup({ entries: [], profile: {}, documents: [{ id: doc.id, bytes }] }, password);
        await remote.write(name, text, null).catch((e) => { if (!e.conflict) throw e; }); // c'è già
      }
      documents.push({ ...doc, bytes, file: name });
    }
    merged.documents = documents;

    const changed = stable(mergeSnapshot(mine, EMPTY)) !== stable(merged);
    if (changed) await local.apply(merged);
    if (file && stable(mergeSnapshot(theirs, EMPTY)) === stable(merged)) return { changed };

    const meta = { ...merged, documents: documents.map(({ bytes, ...d }) => d) };
    try {
      await remote.write('dati.json', await exportBackup(meta, password), file?.version ?? null);
      return { changed };
    } catch (e) {
      if (!e.conflict || attempt >= 3) throw e;
    }
  }
}

export function githubRemote({ repo, token, fetch: http = (...args) => fetch(...args) }) {
  const call = (path, options = {}) => http(`https://api.github.com/repos/${repo}${path}`, { cache: 'no-store', ...options,
    headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}` } });
  const fail = (res) => {
    if (res.status === 401) return new Error('Chiave di accesso non valida o scaduta.');
    if (res.status === 403) return new Error('GitHub rifiuta l\'accesso: la chiave deve avere il permesso "Contents: Read and write".');
    if (res.status === 404) return new Error('Repository non trovato: controlla il nome e che la chiave possa accedervi.');
    return new Error(`GitHub non risponde come previsto (errore ${res.status}).`);
  };
  return {
    async check() {
      const res = await call('');
      if (!res.ok) throw fail(res);
      if ((await res.json()).private !== true) throw new Error('Il repository è pubblico: per i tuoi dati ne serve uno privato.');
    },
    async read(name) {
      const res = await call(`/contents/${name}`);
      if (res.status === 404) return null;
      if (!res.ok) throw fail(res);
      let { sha, content } = await res.json();
      if (!content) { // oltre 1 MB il contenuto va chiesto a parte
        const blob = await call(`/git/blobs/${sha}`);
        if (!blob.ok) throw fail(blob);
        ({ content } = await blob.json());
      }
      return { text: atob(content.replace(/\s/g, '')), version: sha };
    },
    async write(name, text, version) {
      const res = await call(`/contents/${name}`, { method: 'PUT',
        body: JSON.stringify({ message: 'sincronizzazione', content: btoa(text), ...(version ? { sha: version } : {}) }) });
      if (res.status === 409 || res.status === 422) throw Object.assign(new Error('La copia online è cambiata: riprova.'), { conflict: true });
      if (!res.ok) throw fail(res);
    },
  };
}
