import test from 'node:test';
import assert from 'node:assert/strict';
import { nextDate, upcoming } from '../app/js/rinnovi.js';
import { toIcs } from '../app/js/scadenze.js';

test('prossima ricorrenza', () => {
  assert.equal(nextDate({ date: '2027-03-10', repeat: 'once' }, '2027-05-01'), '2027-03-10');
  assert.equal(nextDate({ date: '2027-01-09', repeat: 'yearly' }, '2027-05-01'), '2028-01-09');
  assert.equal(nextDate({ date: '2027-01-31', repeat: 'monthly' }, '2027-02-10'), '2027-02-28');
  assert.equal(nextDate({ date: '2027-01-31', repeat: 'monthly' }, '2027-03-01'), '2027-03-31');
  assert.equal(nextDate({ date: '2027-05-01', repeat: 'monthly' }, '2027-05-01'), '2027-05-01');
});

test('in ordine di data con i giorni mancanti', () => {
  const list = upcoming([{ id: 'b', date: '2027-02-01' }, { id: 'a', date: '2027-01-12' }], '2027-01-10');
  assert.deepEqual(list.map((r) => [r.id, r.days]), [['a', 2], ['b', 22]]);
});

test('calendario: due eventi lo stesso giorno restano distinti e si ripetono', () => {
  const ics = toIcs([{ id: 'x', date: '2027-01-09', title: 'A', note: '', repeat: 'yearly' }, { id: 'y', date: '2027-01-09', title: 'B', note: '' }]);
  assert.match(ics, /UID:x@fisco-app/);
  assert.match(ics, /UID:y@fisco-app/);
  assert.equal(ics.match(/RRULE:FREQ=YEARLY/g).length, 1);
});
