import test from 'node:test';
import assert from 'node:assert/strict';
import { DEADLINES, toIcs, checklist } from '../app/js/scadenze.js';

test('calendario ics', () => {
  const ics = toIcs(DEADLINES);
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n') && ics.endsWith('END:VCALENDAR\r\n'));
  assert.equal(ics.split('BEGIN:VEVENT').length - 1, DEADLINES.length);
  assert.match(ics, /DTSTART;VALUE=DATE:20270930/);
  assert.match(toIcs([{ date: '2027-01-02', title: 'a, b; c', note: '' }]), /SUMMARY:a\\, b\\; c/);
  assert.ok(ics.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75));
});

test('documenti: compaiono e si spuntano in base ai dati', () => {
  const base = checklist({ entries: [], documents: [], profile: {} }, 2026);
  const ids = (l) => l.map((i) => i.id);
  assert.ok(!ids(base).includes('sport') && !ids(base).includes('health') && !ids(base).includes('school'));
  const l = checklist({ profile: { checks: { '2026:id': true } }, documents: [{ year: 2026, kind: 'Certificazione Unica' }, { year: 2025, kind: 'Contratto di affitto' }],
    entries: [{ type: 'sport', date: '2026-01-01' }, { type: 'health', date: '2026-01-01' }, { type: 'school', date: '2026-01-01' }] }, 2026);
  for (const id of ['sport', 'health', 'school']) assert.ok(ids(l).includes(id));
  assert.equal(l.find((i) => i.id === 'cu').done, true);
  assert.equal(l.find((i) => i.id === 'id').done, true);
  assert.equal(l.find((i) => i.id === 'rent').done, false);
});
