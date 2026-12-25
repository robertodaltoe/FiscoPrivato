import test from 'node:test';
import assert from 'node:assert/strict';
import { search } from '../app/js/calc.js';

const list = [
  { id: '1', type: 'expense', date: '2026-02-01', amount: 500, category: 'rent', note: 'Canone' },
  { id: '2', type: 'expense', date: '2026-03-01', amount: 700, category: 'rent', note: 'Caffè Centrale' },
  { id: '3', type: 'health', date: '2026-04-01', amount: 900, note: 'Visita' },
  { id: '4', type: 'expense', date: '2025-04-01', amount: 100, category: 'rent', note: 'Caffè' },
  { id: '5', type: 'payslip', date: '2026-04-27', net: 1000, note: 'Caffè' },
];

test('cerca per nota o categoria, senza badare ad accenti e maiuscole', () => {
  const r = search(list, 2026, 'CAFFE');
  assert.deepEqual([r.rows.map((e) => e.id), r.total], [['2'], 700]);
  assert.deepEqual(search(list, 2026, 'affitto').rows.map((e) => e.id), ['2', '1']);
  assert.equal(search(list, 2026, 'affitto centrale').total, 700);
  assert.equal(search(list, 2026, 'visita').total, 900);
});

test('ricerca vuota: niente', () => {
  assert.deepEqual(search(list, 2026, '  '), { rows: [], total: 0 });
});
