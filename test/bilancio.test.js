import test from 'node:test';
import assert from 'node:assert/strict';
import { budget, repeatMonthly, yearSummary, healthDeduction } from '../app/js/calc.js';

test('ripete fino a dicembre, con giorno al massimo 28 nei mesi successivi', () => {
  assert.deepEqual(repeatMonthly('2026-10-31'), ['2026-10-31', '2026-11-28', '2026-12-28']);
  assert.deepEqual(repeatMonthly('2026-12-05'), ['2026-12-05']);
});

test('uscite per categoria e rimanenza, senza toccare i conti fiscali', () => {
  const list = [
    { type: 'payslip', date: '2026-03-23', net: 200000 },
    { type: 'expense', date: '2026-03-01', category: 'rent', amount: 50000 },
    { type: 'expense', date: '2026-03-10', category: 'food', amount: 30000 },
    { type: 'expense', date: '2026-04-10', category: 'food', amount: 10000 },
    { type: 'health', date: '2026-03-15', amount: 5000, traceable: true },
  ];
  const b = budget(list, 2026);
  assert.deepEqual(b.months[2], { income: 200000, out: 85000, left: 115000, byCategory: [['Affitto', 50000], ['Spesa alimentare', 30000], ['Salute', 5000]] });
  assert.deepEqual([b.income, b.out, b.left], [200000, 95000, 105000]);
  assert.equal(yearSummary(list, 2026).income, 200000);
  assert.equal(healthDeduction(list, 2026).total, 5000);
});
