import test from 'node:test';
import assert from 'node:assert/strict';
import { parseNoipa, itemsToText } from '../app/js/noipa.js';
import { irpefEstimate, yearSummary } from '../app/js/calc.js';

// Cedolino inventato.
const slip = `RATA: Agosto 2026   ID CEDOLINO: ABC123
   IRPEF ad aliquota agevolata   50,00   15,00   7,50
   Stipendio   1.000,00
   Altri assegni   100,00
Pagamento ... Valuta/Esigibilità: 21 Agosto 2026
   INPDAP   2.000,00   8,800 su 100   176,00
Totale ritenute previdenziali   200,00
Totale ritenute fiscali al netto delle detrazioni   150,00
800/T07  ESPERO - F.I.P.- AGGIUNTIVA LAV. -5%   80,00
800/T02  ESPERO - F.I.P.- QUOTA BASE LAVORATORE   20,00
800/A03  ADDIZ.REG.IRPEF(COD.FIN.10 LOMBARDIA)  scad. 11/2026   30,00
800/CC0  ADDIZIONALE COMUNALE - ACCONTO  scad. 11/2026   5,00
806/163  MOD.730 - RIMB. SALDO IRPEF   500,00
800/164  MOD.730 - PRIMO ACCONTO IRPEF  scad. 08/2026   100,00
Totale:   580,00   2.500,00
Totale netto:   1.920,00
Imponibile AC:   10.000,00   IRPEF AC:   900,00   Aliquota massima: 23,00`;

test('legge un cedolino', () => {
  assert.deepEqual(parseNoipa(slip), { id: 'noipa-ABC123', type: 'payslip', date: '2026-08-21', note: 'NoiPA, Agosto 2026',
    gross: 200000, net: 192000, irpef: 15000, addiz: 3500, accCom: 500, inps: 20000, baseInps: 200000, espero: 10000, acconto: 10000, rimb730: 50000,
    stip: 100000, altri: 10000, impAC: 1000000, impAP: 0, agev: 5000, irpefAC: 90000 });
});
test('rifiuta file estranei o conti che non tornano', () => {
  assert.throws(() => parseNoipa('fattura qualsiasi'), /non sembra/);
  assert.throws(() => parseNoipa(slip.replace('1.920,00', '1.900,00')), /non tornano/);
});
test('ricostruisce le righe dal PDF', () => {
  const it = (str, x, y) => ({ str, transform: [1, 0, 0, 1, x, y], width: str.length * 5 });
  assert.equal(itemsToText([it('1,00', 200, 500), it('Totale', 10, 500.4), it('sotto', 10, 480)]), 'Totale   1,00\nsotto');
});

const pay = (o) => ({ type: 'payslip', date: '2026-12-15', impAC: 3000000, irpefAC: 400000, ...o });
test('saldo IRPEF', () => {
  const r = irpefEstimate([pay(), pay({ date: '2026-08-20', impAC: 2000000, irpefAC: 200000, acconto: 10000 })], 2026, {});
  // 28.000*23% + 2.000*33% = 7.100; lavoro 1910*0,9090 = 1.736,19; +65; ulteriore 1.000
  assert.equal(r.gross, 710000);
  assert.equal(r.work, 180119);
  assert.equal(r.wedge, 100000);
  assert.equal(r.net, 429881);
  assert.equal(r.balance, 429881 - 400000 - 10000);
  assert.equal(r.rent, null);
});
test('affitto dal reddito dei cedolini; serve dicembre', () => {
  const profile = { contract: 'libero', share: 100, days: 365 };
  assert.equal(irpefEstimate([pay()], 2026, profile).rent, 15000);
  assert.equal(irpefEstimate([pay({ impAC: 3200000 })], 2026, profile).rent, 0);
  assert.match(irpefEstimate([pay({ date: '2026-11-23' })], 2026, {}).missing, /dicembre/);
  assert.match(irpefEstimate([pay()], 2027, {}).missing, /2026/);
});

test('compensi dalla scuola: sommati solo se non già nei cedolini; rimborsi mai tassati', () => {
  const school = (o) => ({ type: 'school', date: '2026-12-22', amount: 50000, taxable: 100000, withheld: 23000, inps: 9000, included: false, ...o });
  const base = irpefEstimate([pay()], 2026, {});
  const plus = irpefEstimate([pay(), school()], 2026, {});
  assert.equal(plus.income, base.income + 100000);
  assert.equal(plus.withheld, base.withheld + 23000);
  assert.equal(irpefEstimate([pay(), school({ included: true })], 2026, {}).balance, base.balance);
  const unknown = irpefEstimate([pay(), school({ taxable: 0, withheld: 0 }), { type: 'refund', date: '2026-12-01', amount: 9000 }], 2026, {});
  assert.equal(unknown.balance, base.balance);
  assert.equal(unknown.unknown, 50000);
  const y = yearSummary([school(), { type: 'refund', date: '2026-12-01', amount: 9000 }], 2026);
  assert.equal(y.income, 59000);
  assert.equal(y.tax, 23000);
  assert.equal(y.inps, 9000);
});
