import test from 'node:test';
import assert from 'node:assert/strict';
import * as c from '../app/js/calc.js';

test('parseAmount', () => {
  assert.equal(c.parseAmount('1.234,56'), 123456);
  assert.equal(c.parseAmount('1234.56'), 123456);
  assert.equal(c.parseAmount('1.234'), 123400);
  assert.equal(c.parseAmount('€ 12,5'), 1250);
  assert.equal(c.parseAmount('0'), 0);
  for (const bad of ['', 'abc', '12,3,4', '-5', '1,234.56']) assert.equal(c.parseAmount(bad), null, bad);
});

const pay = (date, extra) => ({ type: 'payslip', date, gross: 250000, net: 180000, irpef: 40000, addiz: 3000, inps: 25000, espero: 5000, ...extra });
const health = (date, amount, extra) => ({ type: 'health', date, amount, traceable: true, exempt: false, ...extra });

test('riepilogo mese e anno, anni separati', () => {
  const e = [pay('2026-01-23'), pay('2026-02-23'), pay('2025-01-23'), health('2026-01-05', 10000), { type: 'sport', date: '2026-01-10', amount: 50000 }];
  const m = c.monthlySummary(e, 2026, 1);
  assert.equal(m.income, 230000);
  assert.equal(m.expenses, 10000);
  assert.equal(m.tax, 43000);
  assert.equal(m.inps, 25000);
  assert.equal(c.yearSummary(e, 2026).inps, 50000);
  assert.equal(c.yearSummary(e, 2026).espero, 10000);
});

test('sanità: franchigia e pagamenti non tracciabili', () => {
  const r = c.healthDeduction([health('2026-03-01', 20000), health('2026-04-01', 5000, { traceable: false }),
    health('2026-05-01', 1000, { traceable: false, exempt: true }), health('2025-05-01', 99999)], 2026);
  assert.deepEqual(r, { total: 26000, eligible: 21000, excluded: 5000, over: 8089, deduction: 1537 });
  assert.equal(c.healthDeduction([health('2026-03-01', 1000)], 2026).deduction, 0);
});

test('sport: soglie', () => {
  const s = (amount) => c.sportStatus([{ type: 'sport', date: '2026-01-01', amount }], 2026);
  assert.deepEqual(s(300000), { total: 300000, inpsDue: false, irpefDue: false, toInps: 200000, toIrpef: 1200000 });
  assert.equal(s(500001).inpsDue, true);
  assert.equal(s(1500001).irpefDue, true);
});

test('affitto', () => {
  const r = (o) => c.rentDeduction({ contract: 'libero', income: 2500000, days: 365, share: 100, ...o });
  assert.equal(r(), 15000);
  assert.equal(r({ contract: 'concordato' }), 24790);
  assert.equal(r({ income: 1549371 }), 30000);
  assert.equal(r({ income: 3098742 }), 0);
  assert.equal(r({ share: 50 }), 7500);
  assert.equal(r({ income: null }), null);
  assert.equal(r({ contract: '' }), null);
});

test('cedolini mancanti', () => {
  assert.deepEqual(c.missingPayslips([pay('2026-02-23')], 2026, 3), [1, 3]);
});
