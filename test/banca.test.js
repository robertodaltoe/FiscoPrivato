import test from 'node:test';
import assert from 'node:assert/strict';
import { parseStatement, merchantOf, categorize, bankRows, parseRules } from '../app/js/banca.js';
import { budget } from '../app/js/calc.js';

// Pagina inventata, con le stesse colonne di un estratto ING.
const it = (str, x, y, width = str.length * 4) => ({ str, width, transform: [1, 0, 0, 1, x, y] });
const header = [it('DATA VALUTA', 120, 486), it('USCITE', 192, 486, 24), it('ENTRATE', 258, 486, 32), it('DESCRIZIONE', 324, 486)];
const tx = (y, date, amount, x, ...desc) => [it(date, 62, y), it(date, 130, y), it(amount, x, y, 26), ...desc.map((d, i) => it(d, 321, y - 10 * i))];
const page = (end) => [...header,
  it('31/12/2025', 62, 463), it('1.000,00 €', 276, 463, 37), it('SALDO INIZIALE', 321, 463),
  ...tx(430, '05/01/2026', '12,50 €', 221, 'PAGAMENTO CARTA - OPERAZIONE DEL', 'PRESSO LIDL 123 - TRANSAZIONE C-LESS'),
  ...tx(380, '07/01/2026', '300,00 €', 221, 'BONIFICO IN USCITA - BONIFICO DA VOI DISPOSTO A FAVORE DI MARIO', 'ROSSI IBAN BENEFICIARIO IT00X NOTE: AFFITTO VIA ROMA 1'),
  ...tx(330, '23/01/2026', '1.500,00 €', 270, 'ACCREDITO STIPENDIO'),
  it('ING BANK N.V. testo legale', 50, 200), it('seguito del testo legale', 330, 190),
  it('31/01/2026', 62, 150), it(end, 276, 150, 37), it('SALDO FINALE', 321, 150)];

test('legge uscite ed entrate e controlla i saldi', () => {
  const s = parseStatement([page('2.187,50 €')]);
  assert.deepEqual(s.movements.map((m) => [m.date, m.amount, m.out]), [['2026-01-05', 1250, true], ['2026-01-07', 30000, true], ['2026-01-23', 150000, false]]);
  assert(!s.movements[2].text.includes('legale'));
  assert.throws(() => parseStatement([page('2.000,00 €')]), /saldi/);
  assert.throws(() => parseStatement([[it('altro', 10, 10)]]), /estratto/);
});

test('esercente e categoria', () => {
  const card = (m) => `PAGAMENTO CARTA - DEL 01/01 PRESSO ${m} - TRANSAZIONE C-LESS`;
  const sdd = (n) => `ADDEBITO DIRETTO - ADDEBITO SDD CORE CREDITOR ID. IT00 ${n} ID MANDATO 1 DEBITORE X`;
  const cat = (t, rules) => categorize(t, merchantOf(t), rules);
  assert.equal(merchantOf(card('LIDL 123')), 'LIDL');
  assert.equal(merchantOf(sdd('FASTWEB SPA')), 'FASTWEB SPA');
  assert.equal(cat(card('LIDL 123')), 'food');
  assert.equal(cat(sdd('TESLA?IT?SUBSCRIPTION')), 'subs');
  assert.equal(cat(card('TESLA INC.')), 'transport');
  assert.equal(cat(card('TESLA ITALY S.R.L.')), 'carservice');
  assert.equal(cat(card('ENEL X WAY 12')), 'transport');
  assert.equal(cat(sdd('ENEL ENERGIA')), 'bills');
  assert.equal(cat(sdd('CA AUTO BANK SPA')), 'carloan');
  assert.equal(cat(card('PAGOPA BANCA X')), 'public');
  assert.equal(cat('PRELIEVO CARTA - PRELIEVO CARTA DEL 01/01 PRESSO BANCA Y'), 'cash');
  assert.equal(cat('BOLLI GOVERNATIVI - RECUPERO IMPOSTA'), 'bank');
  assert.equal(cat('BONIFICO IN USCITA - A FAVORE DI MARIO ROSSI NOTE: AFFITTO'), 'rent');
  assert.equal(cat(card('NEGOZIO IGNOTO')), 'misc');
  assert.equal(cat(card('NEGOZIO IGNOTO'), { 'NEGOZIO IGNOTO': 'sport' }), 'sport');
});

test('solo uscite, chiavi stabili, riconosce quelle inserite a mano', () => {
  const m = (date, amount, text, out = true) => ({ date, value: date, amount, out, text });
  const rent = 'BONIFICO IN USCITA - A FAVORE DI MARIO ROSSI NOTE: AFFITTO';
  const list = [m('2026-03-02', 30000, rent), m('2026-03-31', 30000, rent), m('2026-03-05', 550, 'PAGAMENTO CARTA PRESSO BAR X'), m('2026-03-05', 550, 'PAGAMENTO CARTA PRESSO BAR X'), m('2026-03-06', 9, 'ACCREDITO', false)];
  const rows = bankRows(list, [{ id: 'a', type: 'expense', category: 'rent', date: '2026-04-05', amount: 30000 }]);
  assert.equal(rows.length, 4);
  assert.equal(new Set(rows.map((r) => r.id)).size, 4);
  assert.deepEqual(rows.map((r) => r.duplicate), [false, true, false, false]);
  assert.deepEqual(bankRows(list, []).map((r) => r.id), rows.map((r) => r.id));
  // una voce già importata non conta come inserita a mano
  assert.equal(bankRows(list, [{ ...rows[0], type: 'expense' }]).some((r) => r.duplicate), false);
});

test('media mensile per categoria fino al mese indicato', () => {
  const e = (date, category, amount) => ({ type: 'expense', date, category, amount });
  const b = budget([e('2026-01-02', 'rent', 500), e('2026-02-02', 'rent', 500), e('2026-02-03', 'travel', 100), e('2026-05-02', 'rent', 500)], 2026, 3);
  assert.deepEqual(b.categories, [['Affitto', 1000, 500, 'fixed'], ['Viaggi', 100, 50, 'extra']]);
});

test('file di regole: accetta solo categorie note', () => {
  assert.deepEqual(parseRules('{"bankRules":{"A":"bar","B":"inventata","C":""}}'), { A: 'bar', C: '' });
  assert.throws(() => parseRules('ciao'), /regole/);
  assert.throws(() => parseRules('{"bankRules":{}}'), /regole/);
});

test('"OpenAir" non è OpenAI', () => {
  assert.equal(categorize('PRESSO PAYPAL *OPENAI *CHATGPT', 'OPENAI CHATGPT'), 'subs');
  assert.notEqual(categorize('PRESSO BAR OPENAIR', 'BAR OPENAIR'), 'subs');
});
