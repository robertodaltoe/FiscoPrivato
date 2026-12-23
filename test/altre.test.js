import test from 'node:test';
import assert from 'node:assert/strict';
import { otherDeductions, irpefEstimate, yearSummary } from '../app/js/calc.js';

const o = (category, amount, more = {}) => ({ type: 'other', date: '2026-05-10', category, amount, traceable: true, ...more });
const by = (list) => Object.fromEntries(otherDeductions(list, 2026).rows.map((r) => [r.id, [r.eligible, r.deduction]]));

test('limiti e franchigie per categoria', () => {
  assert.deepEqual(by([o('transport', 20000), o('transport', 20000)]), { transport: [25000, 4750] });
  assert.deepEqual(by([o('life', 60000)]), { life: [53000, 10070] });
  assert.deepEqual(by([o('vet', 60000)]), { vet: [55000, 7997] });
  assert.deepEqual(by([o('funeral', 200000), o('funeral', 100000)]), { funeral: [255000, 48450] });
  assert.deepEqual(by([o('sportdon', 200000)]), { sportdon: [150000, 28500] });
});

test('donazioni: percentuali diverse e soglia minima per i partiti', () => {
  assert.deepEqual(by([o('ets', 10000), o('odv', 10000), o('school', 10000), o('party', 2000), o('party', 5000)]),
    { school: [10000, 1900], ets: [10000, 3000], odv: [10000, 3500], party: [5000, 1300] });
});

test('senza pagamento tracciabile non si detrae; altri anni ignorati', () => {
  const r = otherDeductions([o('life', 10000, { traceable: false }), o('life', 10000, { date: '2025-01-01' })], 2026);
  assert.equal(r.deduction, 0);
  assert.equal(r.excluded, 10000);
});

test('entra nel saldo IRPEF e non nelle spese sanitarie', () => {
  const pay = { type: 'payslip', date: '2026-12-23', impAC: 3000000, irpefAC: 500000, gross: 0, net: 0 };
  const a = irpefEstimate([pay], 2026), b = irpefEstimate([pay, o('ets', 10000)], 2026);
  assert.equal(b.other, 3000);
  assert.equal(a.balance - b.balance, 3000);
  assert.equal(yearSummary([o('ets', 10000)], 2026).expenses, 0);
});
