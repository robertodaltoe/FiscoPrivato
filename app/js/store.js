// Archivio locale (IndexedDB). Nulla lascia il dispositivo.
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

export async function all(store) {
  return done((await open()).transaction(store).objectStore(store).getAll());
}
export async function put(store, value) {
  const tx = (await open()).transaction(store, 'readwrite');
  tx.objectStore(store).put(value);
  await finished(tx);
}
export async function remove(store, id) {
  const tx = (await open()).transaction(store, 'readwrite');
  tx.objectStore(store).delete(id);
  await finished(tx);
}
export const getProfile = async () => (await all('profile'))[0] ?? { id: 'me' };

export async function dump() {
  return { entries: await all('entries'), documents: await all('documents'), profile: await getProfile() };
}
// Sostituzione in un'unica transazione: se qualcosa fallisce, restano i dati di prima.
export async function replaceAll(data) {
  const tx = (await open()).transaction(STORES, 'readwrite');
  STORES.forEach((s) => tx.objectStore(s).clear());
  data.entries.forEach((e) => tx.objectStore('entries').put(e));
  data.documents.forEach((d) => tx.objectStore('documents').put(d));
  tx.objectStore('profile').put({ ...data.profile, id: 'me' });
  await finished(tx);
}
