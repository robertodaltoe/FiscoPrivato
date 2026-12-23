import test from 'node:test';
import assert from 'node:assert/strict';
import { addizionali } from '../app/js/calc.js';

test('Lombardia a scaglioni, comunale con saldo e acconto', () => {
  const r = addizionali(3000000, { region: 'lombardia', comRate: 60 }, 4000);
  assert.equal(r.regional, 42430); // 184,50 + 205,40 + 34,40
  assert.equal(r.municipal, 18000);
  assert.equal(r.balance, 14000);
  assert.equal(r.advance, 5400);
  assert.equal(r.total, 42430 + 14000 + 5400);
});
test('dati mancanti ed esenzione', () => {
  assert.equal(addizionali(3000000, {}, 0).regional, null);
  assert.equal(addizionali(3000000, { region: 'lombardia' }, 0).total, null);
  const e = addizionali(1500000, { region: 'lombardia', comRate: 60, comExempt: 1500000 }, 0);
  assert.equal(e.municipal, 0);
  assert.equal(e.advance, 0);
});
