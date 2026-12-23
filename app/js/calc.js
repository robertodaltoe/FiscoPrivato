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
  const school = entries.filter((e) => e.type === 'school');
  return {
    income: sum(pay, 'net') + sum(entries.filter((e) => ['sport', 'school', 'refund'].includes(e.type)), 'amount'),
    gross: sum(pay, 'gross'),
    expenses: sum(entries.filter((e) => e.type === 'health'), 'amount'),
    tax: sum(pay, 'irpef') + sum(pay, 'addiz') + sum(school, 'withheld'),
    inps: sum(pay, 'inps') + sum(school, 'inps'),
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

// Stima del saldo IRPEF 2026 per un lavoro dipendente (art. 13 TUIR, L. 207/2024 art. 1 c. 6).
export function irpefEstimate(entries, year, profile = {}) {
  if (year !== RULES.year) return { missing: `Le regole caricate valgono solo per il ${RULES.year}.` };
  const pays = inYear(entries, year, 'payslip');
  if (!pays.some((e) => e.impAC && e.date.slice(5, 7) === '12'))
    return { missing: 'Serve il cedolino NoiPA di dicembre: la stima usa i totali dell\'intero anno.' };
  // Compensi pagati dalla scuola e non ancora nei progressivi NoiPA.
  const outside = inYear(entries, year, 'school').filter((e) => !e.included);
  const known = outside.filter((e) => e.taxable);
  const unknown = sum(outside.filter((e) => !e.taxable), 'amount');
  const R = Math.max(...pays.map((e) => e.impAC || 0)) + sum(known, 'taxable');
  if (R <= 2000000) return { missing: 'Con un reddito fino a 20.000 € valgono regole che l\'app non calcola ancora.' };
  const part = (a, b) => Math.trunc((a / b) * 10000) / 10000;
  const gross = Math.round(Math.min(R, 2800000) * 0.23 + Math.max(0, Math.min(R, 5000000) - 2800000) * 0.33 + Math.max(0, R - 5000000) * 0.43);
  let work = R <= 2800000 ? 191000 + 119000 * part(2800000 - R, 1300000) : R <= 5000000 ? 191000 * part(5000000 - R, 2200000) : 0;
  if (R > 2500000 && R <= 3500000) work += 6500;
  work = Math.round(work);
  const wedge = R <= 3200000 ? 100000 : R <= 4000000 ? Math.round(100000 * part(4000000 - R, 800000)) : 0;
  const health = healthDeduction(entries, year).deduction;
  const rent = rentDeduction({ contract: profile.contract, income: profile.income ?? R, days: profile.days ?? 365, share: profile.share ?? NaN });
  const net = Math.max(0, gross - work - wedge - health - (rent ?? 0));
  const withheld = Math.max(...pays.map((e) => e.irpefAC || 0)) + sum(known, 'withheld');
  const advances = sum(pays, 'acconto');
  return { unknown, income: R, gross, work, wedge, health, rent, net, withheld, advances, balance: net - withheld - advances };
}
