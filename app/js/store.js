// Archivio locale (IndexedDB). I dati escono dal dispositivo solo cifrati, se attivi la sincronizzazione.
// Ogni voce ricorda quando è cambiata; le eliminate restano come traccia, per propagarle agli altri dispositivi.
import { mergeSnapshot } from './sync.js';
const STORES = ['entries', 'documents', 'profile'];
const done = (req) => new Promise((ok, ko) => { req.onsuccess = () => ok(req.result); req.onerror = () => ko(req.error); });
const finished = (tx) => new Promise((ok, ko) => { tx.oncomplete = ok; tx.onerror = tx.onabort = () => ko(tx.error); });

let db;
async function open() {
  if (db) return db;
  const req = indexedDB.open('fisco', 1);
  req.onupgradeneeded = () => STORES.forEach((s) => req.result.createObjectStore(s, { keyPath: 'id' }));
  return (db = await done(req));
}

const raw = async (store) => done((await open()).transaction(store).objectStore(store).getAll());
export const all = async (store) => (await raw(store)).filter((x) => !x.deleted);

// Mai indietro nel tempo, anche se l'orologio di un altro dispositivo è avanti.
const stamp = (previous = 0) => Math.max(Date.now(), previous + 1);

function stampProfile(old = {}, next) {
  const stamps = { ...old.stamps };
  for (const k of new Set([...Object.keys(old), ...Object.keys(next)])) {
    if (k !== 'id' && k !== 'stamps' && JSON.stringify(old[k]) !== JSON.stringify(next[k])) stamps[k] = stamp(stamps[k]);
  }
  return { ...next, id: 'me', stamps };
}

export async function put(store, value) {
  const tx = (await open()).transaction(store, 'readwrite');
  const table = tx.objectStore(store);
  const req = table.get(value.id);
  req.onsuccess = () => table.put(store === 'profile' ? stampProfile(req.result, value) : { ...value, updated: stamp(req.result?.updated) });
  await finished(tx);
}
export async function remove(store, id) {
  const tx = (await open()).transaction(store, 'readwrite');
  const table = tx.objectStore(store);
  const req = table.get(id);
  req.onsuccess = () => table.put({ id, deleted: true, updated: stamp(req.result?.updated) });
  await finished(tx);
}
export const getProfile = async () => (await all('profile'))[0] ?? { id: 'me' };

export async function dump() {
  return { entries: await all('entries'), documents: await all('documents'), profile: await getProfile() };
}

// Legge tutto, lo trasforma e lo riscrive in un'unica transazione: se qualcosa fallisce restano i dati di prima.
async function rewrite(change) {
  const tx = (await open()).transaction(STORES, 'readwrite');
  const current = {};
  let left = STORES.length;
  for (const s of STORES) {
    const req = tx.objectStore(s).getAll();
    req.onsuccess = () => {
      current[s] = req.result;
      if (--left) return;
      const next = change({ entries: current.entries, documents: current.documents, profile: current.profile[0] ?? { id: 'me' } });
      next.entries.forEach((e) => tx.objectStore('entries').put(e));
      next.documents.forEach(({ file, ...d }) => tx.objectStore('documents').put(d));
      tx.objectStore('profile').put({ ...next.profile, id: 'me' });
    };
  }
  await finished(tx);
}

// Tutto il contenuto, tracce delle eliminazioni comprese: serve alla sincronizzazione.
export async function snapshot() {
  return { entries: await raw('entries'), documents: await raw('documents'), profile: (await raw('profile'))[0] ?? { id: 'me' } };
}
export const applyRemote = (data) => rewrite((current) => mergeSnapshot(current, data));

// Ripristino da backup: vale il file, anche sugli altri dispositivi.
export const replaceAll = (data) => rewrite((current) => {
  const replace = (old, list) => {
    const before = new Map(old.map((x) => [x.id, x]));
    const kept = new Set(list.map((x) => x.id));
    return [...list.map((x) => ({ ...x, updated: stamp(before.get(x.id)?.updated) })),
      ...old.filter((x) => !kept.has(x.id)).map((x) => ({ id: x.id, deleted: true, updated: stamp(x.updated) }))];
  };
  const { stamps, ...profile } = data.profile;
  return { entries: replace(current.entries, data.entries), documents: replace(current.documents, data.documents), profile: stampProfile(current.profile, profile) };
});
