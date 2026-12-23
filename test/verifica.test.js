import test from 'node:test';
import assert from 'node:assert/strict';
import { checkRows } from '../app/js/calc.js';

const pay = { type: 'payslip', date: '2026-12-23', impAC: 3000000, irpefAC: 500000, acconto: 10000, gross: 0, net: 0 };
const get = (rows, id) => rows.find((r) => r.id === id);

test('confronta con tolleranza di un euro', () => {
  const rows = checkRows([pay], 2026, {}, { income: 3000050, withheld: 510000 });
  assert.deepEqual([get(rows, 'income').app, get(rows, 'income').diff, get(rows, 'income').ok], [3000000, 50, true]);
  assert.deepEqual([get(rows, 'withheld').diff, get(rows, 'withheld').ok], [10000, false]);
  assert.equal(get(rows, 'advances').diff, null);
});

test('senza cedolino di dicembre le cifre dell\'app mancano', () => {
  const rows = checkRows([], 2026, {}, { income: 3000000 });
  assert.deepEqual([get(rows, 'income').app, get(rows, 'income').diff], [null, null]);
  assert.equal(get(rows, 'health').app, 0);
});
