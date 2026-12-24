import test from 'node:test';
import assert from 'node:assert/strict';
import { capStatus } from '../app/js/calc.js';

const e = (date, category, amount, type = 'expense') => ({ date, category, amount, type });
const list = [e('2026-03-01', 'bar', 4000), e('2026-03-20', 'bar', 4000), e('2026-03-02', 'food', 30001),
  e('2026-03-03', 'shopping', 1000), e('2026-02-01', 'bar', 99999), e('2026-03-04', 'bar', 500, 'health')];

test('tetti: speso del mese, quasi dall\'80%, superato solo oltre il tetto', () => {
  const s = capStatus(list, 2026, 3, { bar: 10000, food: 30000, shopping: 5000, leisure: 8000 });
  assert.deepEqual(s.map((x) => [x.id, x.spent, x.left, x.level]), [
    ['food', 30001, -1, 'over'], ['bar', 8000, 2000, 'near'], ['shopping', 1000, 4000, 'ok'], ['leisure', 0, 8000, 'ok']]);
  assert.equal(s[0].label, 'Spesa alimentare');
  assert.equal(capStatus(list, 2026, 3, { bar: 8000 })[0].level, 'near');
});

test('tetti: ignora importi vuoti, zero e categorie sconosciute', () => {
  assert.deepEqual(capStatus(list, 2026, 3, { bar: 0, food: null, inventata: 100 }), []);
  assert.deepEqual(capStatus(list, 2026, 3), []);
});
