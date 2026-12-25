import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeSnapshot, syncOnce, githubRemote } from '../app/js/sync.js';

const snap = (entries = [], documents = [], profile = { id: 'me' }) => ({ entries, documents, profile });
const e = (id, updated, extra = {}) => ({ id, updated, type: 'expense', amount: 1, ...extra });
const byId = (list) => [...list].sort((a, b) => a.id.localeCompare(b.id));

test('unione: resta la versione più recente, anche se è un\'eliminazione', () => {
  const m = mergeSnapshot(snap([e('a', 1), e('b', 5, { amount: 2 }), e('c', 1)]), snap([e('a', 2, { amount: 9 }), e('b', 3), { id: 'c', deleted: true, updated: 4 }, e('d', 1)]));
  assert.deepEqual(byId(m.entries).map((x) => [x.id, x.amount ?? 'via']), [['a', 9], ['b', 2], ['c', 'via'], ['d', 1]]);
});

test('unione: stesso risultato in entrambi i versi', () => {
  const a = snap([e('a', 0, { amount: 1 })], [], { id: 'me', days: 100, stamps: {} });
  const b = snap([e('a', 0, { amount: 2 })], [], { id: 'me', days: 200, share: 50 });
  assert.deepEqual(mergeSnapshot(a, b), mergeSnapshot(b, a));
});

test('unione del profilo: per singolo campo, regole e spunte si sommano', () => {
  const a = { id: 'me', caps: { bar: 1 }, income: 5, bankRules: { X: 'bar' }, stamps: { caps: 10, income: 1, bankRules: 2 } };
  const b = { id: 'me', caps: { food: 2 }, income: 7, bankRules: { Y: 'food' }, stamps: { caps: 3, income: 9, bankRules: 4 } };
  const p = mergeSnapshot(snap([], [], a), snap([], [], b)).profile;
  assert.deepEqual([p.caps, p.income, p.bankRules], [{ bar: 1 }, 7, { X: 'bar', Y: 'food' }]);
});

// Repository e dispositivo finti.
function cloud() {
  const files = new Map();
  let n = 0;
  return { files,
    read: async (name) => files.get(name) ?? null,
    write: async (name, text, version) => {
      if ((files.get(name)?.version ?? null) !== (version ?? null)) throw Object.assign(new Error('conflitto'), { conflict: true });
      files.set(name, { text, version: String(++n) });
    } };
}
function device(initial = snap()) {
  let data = initial;
  return { read: async () => data, apply: async (next) => { data = mergeSnapshot(data, next); }, get data() { return data; }, set data(v) { data = v; } };
}
const sync = (d, remote) => syncOnce({ local: d, remote, password: 'prova-lunga-1' });

test('due dispositivi arrivano agli stessi dati, documenti compresi', async () => {
  const remote = cloud();
  const mac = device(snap([e('a', 1)], [{ id: 'doc', updated: 1, name: 'x.pdf', bytes: new Uint8Array([1, 2, 3]) }]));
  const phone = device(snap([e('b', 1)]));
  await sync(mac, remote);
  assert.equal((await sync(phone, remote)).changed, true);
  await sync(mac, remote);
  for (const d of [mac, phone]) {
    assert.deepEqual(byId(d.data.entries).map((x) => x.id), ['a', 'b']);
    assert.deepEqual([...d.data.documents[0].bytes], [1, 2, 3]);
  }
  for (const f of remote.files.values()) assert.ok(!f.text.includes('x.pdf'), 'niente in chiaro');

  // senza novità non si scrive nulla
  const before = [...remote.files.values()].map((f) => f.version);
  assert.equal((await sync(mac, remote)).changed, false);
  assert.deepEqual([...remote.files.values()].map((f) => f.version), before);

  // l'eliminazione si propaga
  phone.data = { ...phone.data, entries: phone.data.entries.map((x) => (x.id === 'a' ? { id: 'a', deleted: true, updated: 9 } : x)) };
  await sync(phone, remote);
  await sync(mac, remote);
  assert.equal(mac.data.entries.find((x) => x.id === 'a').deleted, true);
});

test('password diversa: errore e la copia online resta com\'è', async () => {
  const remote = cloud();
  await sync(device(snap([e('a', 1)])), remote);
  const before = remote.files.get('dati.json').text;
  await assert.rejects(syncOnce({ local: device(snap([e('b', 1)])), remote, password: 'sbagliata-99' }), /Password errata/);
  assert.equal(remote.files.get('dati.json').text, before);
});

test('se nel frattempo scrive un altro dispositivo, si riprova senza perdere nulla', async () => {
  const remote = cloud();
  await sync(device(snap([e('a', 1)])), remote);
  const mac = device(snap([e('m', 1)]));
  let once = true;
  const racing = { ...remote, write: async (name, text, v) => {
    if (once && name === 'dati.json') { once = false; await sync(device(snap([e('p', 1)])), remote); }
    return remote.write(name, text, v);
  } };
  await sync(mac, racing);
  assert.deepEqual(byId(mac.data.entries).map((x) => x.id), ['a', 'm', 'p']);
});

test('rifiuta un repository pubblico', async () => {
  const reply = (status, body) => async () => ({ ok: status < 300, status, json: async () => body });
  await assert.rejects(githubRemote({ repo: 'a/b', token: 't', fetch: reply(200, { private: false }) }).check(), /pubblico/);
  await assert.rejects(githubRemote({ repo: 'a/b', token: 't', fetch: reply(401, {}) }).check(), /Chiave/);
  await githubRemote({ repo: 'a/b', token: 't', fetch: reply(200, { private: true }) }).check();
});
