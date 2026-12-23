import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePayslip } from '../app/js/noipa.js';
import { includedRoom } from '../app/js/calc.js';

// Cedolino scuola inventato.
const slip = `2026 03   A.1.1 - PROGETTO DI PROVA
INPDAP   1000.00   8.80   88.00
Fondo credito   1000.00   0.35   3.50
IRPEF anno corrente   908.50   23.00   208.96
Netto da pagare
699.54`;

test('cedolino della scuola', () => {
  assert.deepEqual(parsePayslip(slip), { id: 'scuola-2026-03-90850-69954', type: 'school', date: '2026-03-28',
    note: 'A.1.1 - PROGETTO DI PROVA', amount: 69954, taxable: 90850, withheld: 20896, inps: 9150, included: false });
  assert.throws(() => parsePayslip(slip.replace('699.54', '600.00')), /non tornano/);
  assert.throws(() => parsePayslip('altro'), /non sembra/);
});
test('quanto reddito NoiPA non è spiegato dai suoi cedolini', () => {
  const pay = (o) => ({ id: 'noipa-x', type: 'payslip', date: '2026-12-15', gross: 0, inps: 0, espero: 0, ...o });
  const e = [pay({ gross: 120000, inps: 10000, espero: 2000, impAC: 150000, impAP: 30000 }), pay({ gross: 35000, agev: 5000 })]; // 50 € tassati a parte non stanno nel progressivo
  // spiegato: 1.080 + 300 - 300 di arretrati = 1.080; restano 420
  assert.equal(includedRoom(e, 2026), 42000);
  assert.equal(includedRoom([...e, { type: 'school', date: '2026-03-28', taxable: 40000, included: true }], 2026), 2000);
  assert.equal(includedRoom([], 2026), 0);
});
