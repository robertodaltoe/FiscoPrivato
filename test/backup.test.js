import test from 'node:test';
import assert from 'node:assert/strict';
import { exportBackup, importBackup } from '../app/js/backup.js';

const data = { entries: [{ id: 'a', type: 'health', date: '2026-01-01', amount: 100 }], profile: { income: 1 },
  documents: [{ id: 'd', name: 'x.pdf', mime: 'application/pdf', bytes: new Uint8Array(100000).fill(7) }] };

test('andata e ritorno, cifrato', async () => {
  const text = await exportBackup(data, 'segreta123');
  assert.ok(!text.includes('x.pdf'));
  assert.deepEqual(await importBackup(text, 'segreta123'), data);
});
test('password errata o file estraneo', async () => {
  const text = await exportBackup(data, 'segreta123');
  await assert.rejects(importBackup(text, 'altra1234'), /Password errata/);
  await assert.rejects(importBackup('ciao', 'x'), /non è un backup/);
  await assert.rejects(importBackup('{"app":"altro"}', 'x'), /non è un backup/);
});
