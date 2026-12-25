import test from 'node:test';
import assert from 'node:assert/strict';
import { carryOver } from '../app/js/calc.js';

const e = (id, date, series, extra) => ({ id, type: 'expense', date, amount: 1000, category: 'rent', note: 'x', series, ...extra });

test('riporta nel nuovo anno le spese ripetute arrivate a dicembre', () => {
  const list = carryOver([e('a', '2026-11-05', 's1'), e('b', '2026-12-05', 's1'), e('c', '2026-11-05', 's2'), e('d', '2026-12-09')], 2027);
  assert.equal(list.length, 12);
  assert.deepEqual([list[0].date, list[11].date], ['2027-01-05', '2027-12-05']);
  assert.equal(list[0].id, 's1-2027-01-05');
  assert.equal(list[0].series, 's1');
  assert.equal(list[0].amount, 1000);
});

test('non riporta due volte', () => {
  const old = e('b', '2026-12-05', 's1');
  assert.deepEqual(carryOver([old, e('s1-2027-03-05', '2027-03-05', 's1')], 2027), []);
});
