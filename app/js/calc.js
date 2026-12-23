// Regole per l'anno d'imposta 2026. Importi in centesimi.
export const RULES = {
  year: 2026,
  health: { threshold: 12911, rate: 0.19 },
  sport: { inps: 500000, irpef: 1500000 },
  rent: { low: 1549371, high: 3098741, libero: [30000, 15000], concordato: [49580, 24790] },
};

export function parseAmount(text) {
  const s = String(text ?? '').replace(/[€\s]/g, '');
  let n;
  if (/^(\d{1,3}(\.\d{3})+|\d+)(,\d{1,2})?$/.test(s)) n = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d+\.\d{1,2}$/.test(s)) n = s;
  else return null;
  return Math.round(Number(n) * 100);
}

export const formatEuro = (cents) =>
  (cents / 100).toLocaleString('it-IT', { style: 'currency', currency: 'EUR', useGrouping: 'always' });

const inYear = (entries, year, type) =>
  entries.filter((e) => e.date.startsWith(`${year}-`) && (!type || e.type === type));
const sum = (list, key) => list.reduce((t, e) => t + (e[key] || 0), 0);

function summarize(entries) {
  const pay = entries.filter((e) => e.type === 'payslip');
  return {
    income: sum(pay, 'net') + sum(entries.filter((e) => e.type === 'sport'), 'amount'),
    gross: sum(pay, 'gross'),
    expenses: sum(entries.filter((e) => e.type === 'health'), 'amount'),
    tax: sum(pay, 'irpef') + sum(pay, 'addiz'),
    inps: sum(pay, 'inps'),
    espero: sum(pay, 'espero'),
  };
}

export const yearSummary = (entries, year) => summarize(inYear(entries, year));
export const monthlySummary = (entries, year, month) =>
  summarize(entries.filter((e) => e.date.startsWith(`${year}-${String(month).padStart(2, '0')}-`)));

export function healthDeduction(entries, year) {
  const list = inYear(entries, year, 'health');
  const total = sum(list, 'amount');
  const eligible = sum(list.filter((e) => e.traceable || e.exempt), 'amount');
  const over = Math.max(0, eligible - RULES.health.threshold);
  return { total, eligible, excluded: total - eligible, over, deduction: Math.round(over * RULES.health.rate) };
}

export function sportStatus(entries, year) {
  const total = sum(inYear(entries, year, 'sport'), 'amount');
  const { inps, irpef } = RULES.sport;
  return {
    total, inpsDue: total > inps, irpefDue: total > irpef,
    toInps: Math.max(0, inps - total), toIrpef: Math.max(0, irpef - total),
  };
}

// null = manca un dato, non si stima.
export function rentDeduction({ contract, income, days, share }) {
  const r = RULES.rent;
  if (!r[contract] || income == null || !(days >= 0) || !(share >= 0)) return null;
  if (income > r.high) return 0;
  const base = r[contract][income <= r.low ? 0 : 1];
  return Math.round(base * Math.min(days, 365) / 365 * Math.min(share, 100) / 100);
}

export function missingPayslips(entries, year, upToMonth) {
  const have = new Set(inYear(entries, year, 'payslip').map((e) => Number(e.date.slice(5, 7))));
  return Array.from({ length: upToMonth }, (_, i) => i + 1).filter((m) => !have.has(m));
}
