import test from 'node:test';
import assert from 'node:assert/strict';
import { simulatePension, simulationInput } from '../app/js/calc.js';
import { monthlyReminder } from '../app/js/scadenze.js';

const base = { montante: 10000000, annual: 1000000, birthYear: 2000, growth: 0 };

test('senza rivalutazione: montante, contributi futuri e coefficiente', () => {
  // Da fine 2026 ai 67 anni di chi nasce nel 2000 (metà 2067) passano 40,75 anni.
  const s = simulatePension({ ...base, age: 67 });
  assert.equal(s.montante, 10000000 + 1000000 * 40.75);
  assert.equal(s.yearly, Math.round(s.montante * 0.05514));
  assert.equal(s.monthly, Math.round(s.yearly / 13));
});

test('con rivalutazione e più anni l\'assegno cresce', () => {
  const at = (age, growth) => simulatePension({ ...base, age, growth }).yearly;
  assert.ok(at(67, 0.01) > at(67, 0));
  assert.ok(at(71, 0) > at(67, 0));
});

test('dati di partenza dall\'estratto INPS', () => {
  const row = (y, to, pay) => ({ from: `${y}-01-01`, to, pay });
  const inps = { separata: 500000, public: [row(2025, '2025-12-31', 3000000), row(2026, '2026-09-30', 2000000)] };
  assert.deepEqual(simulationInput(inps), { montante: 5000000 * 0.33 + 500000, annual: 990000, year: 2025 });
});

test('promemoria mensile ricorrente', () => {
  const ics = monthlyReminder('2026-12-24');
  assert.match(ics, /DTSTART;VALUE=DATE:20261227\r\n/);
  assert.match(ics, /RRULE:FREQ=MONTHLY\r\n/);
  assert.match(monthlyReminder('2026-12-28'), /DTSTART;VALUE=DATE:20270127\r\n/);
});
