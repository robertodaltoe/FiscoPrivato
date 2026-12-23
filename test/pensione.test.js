import test from 'node:test';
import assert from 'node:assert/strict';
import { pension } from '../app/js/calc.js';

test('accredito pensionistico: 33% dell\'imponibile previdenziale', () => {
  const p = pension([
    { type: 'payslip', date: '2026-01-23', baseInps: 200000, espero: 1000 },
    { type: 'school', date: '2026-01-28', taxable: 90850, inps: 9150 },
    { type: 'payslip', date: '2026-02-23', baseInps: 100000 },
    { type: 'payslip', date: '2025-02-23', baseInps: 999999 },
  ], 2026);
  assert.equal(p.months[0].base, 300000);
  assert.equal(p.months[0].credit, 99000);
  assert.equal(p.base, 400000);
  assert.equal(p.credit, 132000);
  assert.equal(p.espero, 1000);
  assert.equal(p.withoutBase, 0);
  assert.equal(pension([{ type: 'payslip', date: '2026-03-01', inps: 500 }], 2026).withoutBase, 1);
});
