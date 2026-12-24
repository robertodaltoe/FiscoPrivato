import test from 'node:test';
import assert from 'node:assert/strict';
import { brackets, ral, trend, marginalRate, savings } from '../app/js/calc.js';

test('scaglioni', () => {
  assert.deepEqual(brackets(3000000).map((b) => [b.amount, b.tax]), [[2800000, 644000], [200000, 66000], [0, 0]]);
  assert.deepEqual(brackets(6000000).map((b) => b.tax), [644000, 726000, 430000]);
});
const pay = (date, o) => ({ id: 'noipa-' + date, type: 'payslip', date, net: 100000, rimb730: 0, impAC: 0, ...o });
test('RAL dal cedolino ordinario più recente', () => {
  const e = [pay('2026-11-23', { stip: 200000, altri: 10000 }), pay('2026-12-15', { stip: 210000, altri: 20000 }), pay('2026-12-16', { stip: 0, altri: 0 })];
  assert.equal(ral(e, 2026), 210000 * 13 + 20000 * 12);
  assert.equal(ral([pay('2026-01-01')], 2026), null);
});
test('andamento mensile', () => {
  const t = trend([pay('2026-01-23', { impAC: 100000 }), pay('2026-03-23', { impAC: 300000, net: 250000, rimb730: 50000 }),
    { type: 'school', date: '2026-03-01', amount: 7000, taxable: 10000, included: false }, { type: 'refund', date: '2026-03-02', amount: 999 }], 2026);
  assert.equal(t.length, 12);
  assert.deepEqual(t.slice(0, 3).map((m) => [m.net, m.taxable]), [[100000, 100000], [0, 100000], [207000, 310000]]);
});
test('prelievo effettivo sul prossimo euro', () => {
  assert.equal(Math.round(marginalRate(2400000) * 100), 32); // 23% + detrazione che cala
  assert.ok(marginalRate(3300000) > 0.5 && marginalRate(3300000) < 0.56);
});

const month = (income, out) => ({ income, out, left: income - out });

test('risparmio: conta solo i mesi con uscite, fino al mese indicato', () => {
  const months = [month(1000, 0), month(2000, 1500), month(1800, 2000), month(0, 0), month(500, 100)];
  assert.deepEqual(savings(months, 4), { count: 2, income: 3800, out: 3500, left: 300 });
});

test('risparmio: senza uscite non c\'è nulla da mostrare', () => {
  assert.deepEqual(savings([month(1000, 0)]), { count: 0, income: 0, out: 0, left: 0 });
});
