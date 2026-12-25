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

// Altre spese con detrazione (istruzioni 730/2026): tutte richiedono il pagamento tracciabile.
export const OTHER = {
  transport: { label: 'Abbonamento al trasporto pubblico', code: 40, rate: 0.19, max: 25000 },
  life: { label: 'Assicurazione vita o infortuni (rischio morte o invalidità)', code: '36 o 51', rate: 0.19, max: 53000 },
  vet: { label: 'Spese veterinarie', code: 29, rate: 0.19, max: 55000, over: 12911 },
  funeral: { label: 'Spese funebri (una voce per ogni decesso)', code: 14, rate: 0.19, each: 155000 },
  school: { label: 'Donazione a scuole o università', code: 31, rate: 0.19 },
  sportdon: { label: 'Donazione a società sportive dilettantistiche', code: 21, rate: 0.19, max: 150000 },
  ets: { label: 'Donazione a ONLUS, APS o enti del terzo settore', code: 71, rate: 0.3, max: 3000000 },
  odv: { label: 'Donazione a organizzazioni di volontariato', code: 76, rate: 0.35, max: 3000000 },
  party: { label: 'Donazione a partiti politici', code: 62, rate: 0.26, max: 3000000, min: 3000 },
};

export function otherDeductions(entries, year) {
  const list = inYear(entries, year, 'other');
  const rows = Object.entries(OTHER).map(([id, r]) => {
    const valid = list.filter((e) => e.category === id && e.traceable && e.amount >= (r.min ?? 0));
    const total = valid.reduce((t, e) => t + Math.min(e.amount, r.each ?? Infinity), 0);
    const eligible = Math.min(total, r.max ?? Infinity);
    return { id, ...r, eligible, deduction: Math.round(Math.max(0, eligible - (r.over ?? 0)) * r.rate) };
  }).filter((r) => r.eligible > 0);
  return { rows, deduction: sum(rows, 'deduction'), excluded: sum(list.filter((e) => !e.traceable), 'amount') };
}

// Confronto tra le cifre dell'app e quelle di Certificazione Unica o precompilata (che arrotondano all'euro).
export function checkRows(entries, year, profile = {}, yours = {}) {
  const e = irpefEstimate(entries, year, profile);
  const known = (v) => (e.missing ? null : v);
  return [
    ['income', 'Reddito da lavoro dipendente (C1-C3, CU punto 1)', known(e.income)],
    ['withheld', 'IRPEF trattenuta (C9, CU punto 21)', known(e.withheld)],
    ['advances', 'Acconti IRPEF versati (F1)', known(e.advances)],
    ['health', 'Spese sanitarie (E1)', healthDeduction(entries, year).eligible],
    ['other', 'Altre spese detraibili (E8-E10)', sum(otherDeductions(entries, year).rows, 'eligible')],
  ].map(([id, label, app]) => {
    const value = yours[id] ?? null;
    const diff = value == null || app == null ? null : value - app;
    return { id, label, app, yours: value, diff, ok: diff != null && Math.abs(diff) <= 100 };
  });
}

// Coefficienti di trasformazione 2027-2028 (decreto 16 ottobre 2026), in percentuale per età.
export const COEFFICIENTS = { 64: 5.009, 67: 5.514, 69: 5.914, 71: 6.382 };

// Punto di partenza: 33% delle retribuzioni della scuola fino a oggi (senza rivalutazione) più la Gestione Separata.
export function simulationInput(inps) {
  const full = inps.public.filter((r) => r.to.endsWith('-12-31')).map((r) => Number(r.from.slice(0, 4)));
  const year = full.length ? Math.max(...full) : null;
  const pay = (list) => list.reduce((t, r) => t + r.pay, 0);
  return {
    montante: Math.round(pay(inps.public) * 0.33) + inps.separata,
    annual: year == null ? null : Math.round(pay(inps.public.filter((r) => r.from.startsWith(String(year)))) * 0.33),
    year,
  };
}

// Valori in euro di oggi: growth è la crescita oltre l'inflazione. Si conta da fine 2026 a metà dell'anno di uscita.
export function simulatePension({ montante, annual, birthYear, age, growth }) {
  const years = Math.max(0, birthYear + age + 0.5 - 2026.75);
  const factor = (1 + growth) ** years;
  const total = Math.round(montante * factor + annual * (growth ? (factor - 1) / growth : years));
  const yearly = Math.round(total * COEFFICIENTS[age] / 100);
  return { montante: total, yearly, monthly: Math.round(yearly / 13), year: birthYear + age };
}

// Bilancio di casa: non entra nei calcoli fiscali.
const EXPENSE_GROUPS = {
  fixed: { rent: 'Affitto', bills: 'Bollette e telefono', carloan: 'Rata auto', insurance: 'Assicurazione auto', subs: 'Abbonamenti', bank: 'Banca e bolli' },
  variable: { food: 'Spesa alimentare', bar: 'Bar e tabacchi', leisure: 'Ristoranti e tempo libero', transport: 'Ricariche, pedaggi e soste', sport: 'Sport', shopping: 'Acquisti', wellness: 'Farmacia e benessere', child: 'Famiglia' },
  extra: { carservice: 'Manutenzione auto', travel: 'Viaggi', public: 'Enti pubblici e scuola', cash: 'Contanti', misc: 'Altro' },
};
export const EXPENSES = Object.assign({}, ...Object.values(EXPENSE_GROUPS));
const groupOf = (label) => Object.keys(EXPENSE_GROUPS).find((g) => Object.values(EXPENSE_GROUPS[g]).includes(label)) ?? 'variable';

export function repeatMonthly(date) {
  const [y, m, d] = date.split('-').map(Number);
  const later = Array.from({ length: 12 - m }, (_, i) => `${y}-${String(m + i + 1).padStart(2, '0')}-${String(Math.min(d, 28)).padStart(2, '0')}`);
  return [date, ...later];
}

// Spese ripetute arrivate a dicembre e non ancora presenti nel nuovo anno. Gli id sono fissi: due dispositivi non le raddoppiano.
export function carryOver(entries, year) {
  const present = new Set(inYear(entries, year, 'expense').map((e) => e.series));
  return inYear(entries, year - 1, 'expense')
    .filter((e) => e.series && e.date.slice(5, 7) === '12' && !present.has(e.series))
    .flatMap((e) => repeatMonthly(`${year}-01-${e.date.slice(8, 10)}`).map((date) => ({ ...e, id: `${e.series}-${date}`, date })));
}

// Spese dell'anno che contengono tutte le parole cercate, nella nota o nella categoria.
export function search(entries, year, query) {
  const plain = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const words = plain(query).split(/\s+/).filter(Boolean);
  if (!words.length) return { rows: [], total: 0 };
  const label = (e) => (e.type === 'expense' ? EXPENSES[e.category] : e.type === 'health' ? 'Salute spesa sanitaria' : OTHER[e.category]?.label ?? '');
  const rows = inYear(entries, year).filter((e) => ['expense', 'health', 'other'].includes(e.type))
    .filter((e) => { const text = plain(`${e.note ?? ''} ${label(e)}`); return words.every((w) => text.includes(w)); })
    .sort((a, b) => b.date.localeCompare(a.date));
  return { rows, total: rows.reduce((t, e) => t + e.amount, 0) };
}

export function budget(entries, year, upTo = 12) {
  const groups = [...Object.entries(EXPENSES).map(([id, label]) => [label, (e) => e.type === 'expense' && e.category === id]),
    ['Salute', (e) => e.type === 'health'], ['Spese detraibili', (e) => e.type === 'other']];
  const months = Array.from({ length: 12 }, (_, i) => {
    const of = entries.filter((e) => e.date.startsWith(`${year}-${String(i + 1).padStart(2, '0')}-`));
    const byCategory = groups.map(([label, is]) => [label, sum(of.filter(is), 'amount')]).filter(([, v]) => v > 0);
    const income = summarize(of).income;
    const out = byCategory.reduce((t, [, v]) => t + v, 0);
    return { income, out, left: income - out, byCategory };
  });
  // Medie sui soli mesi con uscite, fino a upTo: le ripetizioni future non le falsano.
  const counted = months.slice(0, upTo).filter((m) => m.out > 0);
  const totals = new Map();
  for (const [label, v] of counted.flatMap((m) => m.byCategory)) totals.set(label, (totals.get(label) ?? 0) + v);
  const categories = [...totals].map(([label, v]) => [label, v, Math.round(v / counted.length), groupOf(label)]).sort((a, b) => b[1] - a[1]);
  return { months, categories, counted: counted.length, income: sum(months, 'income'), out: sum(months, 'out'), left: sum(months, 'left') };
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
  const { gross, work, wedge } = irpefBase(R);
  const health = healthDeduction(entries, year).deduction;
  const rent = rentDeduction({ contract: profile.contract, income: profile.income ?? R, days: profile.days ?? 365, share: profile.share ?? NaN });
  const other = otherDeductions(entries, year).deduction;
  const net = Math.max(0, gross - work - wedge - health - other - (rent ?? 0));
  const withheld = Math.max(...pays.map((e) => e.irpefAC || 0)) + sum(known, 'withheld');
  const advances = sum(pays, 'acconto');
  return { unknown, income: R, gross, work, wedge, health, other, rent, net, withheld, advances, balance: net - withheld - advances };
}

function irpefBase(R) {
  const part = (a, b) => Math.trunc((a / b) * 10000) / 10000;
  const gross = brackets(R).reduce((t, x) => t + x.tax, 0);
  let work = R <= 2800000 ? 191000 + 119000 * part(2800000 - R, 1300000) : R <= 5000000 ? 191000 * part(5000000 - R, 2200000) : 0;
  if (R > 2500000 && R <= 3500000) work += 6500;
  const wedge = R <= 3200000 ? 100000 : R <= 4000000 ? Math.round(100000 * part(4000000 - R, 800000)) : 0;
  return { gross, work: Math.round(work), wedge };
}

export function brackets(R) {
  return [[0, 2800000, 0.23], [2800000, 5000000, 0.33], [5000000, Infinity, 0.43]].map(([from, to, rate]) => {
    const amount = Math.max(0, Math.min(R, to) - from);
    return { from, to, rate, amount, tax: Math.round(amount * rate) };
  });
}

// Quanta IRPEF in più si paga sui prossimi 1.000 €, detrazioni che calano comprese.
export function marginalRate(R) {
  const net = (x) => { const b = irpefBase(x); return Math.max(0, b.gross - b.work - b.wedge); };
  return (net(R + 100000) - net(R)) / 100000;
}

export function ral(entries, year) {
  const last = inYear(entries, year, 'payslip').filter((e) => e.stip).sort((a, b) => a.date.localeCompare(b.date)).pop();
  return last ? last.stip * 13 + (last.altri || 0) * 12 : null;
}

export function trend(entries, year) {
  const list = inYear(entries, year);
  const month = (e) => Number(e.date.slice(5, 7));
  return Array.from({ length: 12 }, (_, i) => {
    const m = i + 1;
    const of = list.filter((e) => month(e) === m);
    const upTo = list.filter((e) => month(e) <= m);
    const net = of.reduce((t, e) => t + (e.type === 'payslip' ? e.net - (e.rimb730 || 0) : e.type === 'sport' || e.type === 'school' ? e.amount : 0), 0);
    const taxable = Math.max(0, ...upTo.filter((e) => e.type === 'payslip').map((e) => e.impAC || 0))
      + sum(upTo.filter((e) => e.type === 'school' && !e.included), 'taxable');
    return { month: m, net, taxable };
  });
}

// Addizionali sul reddito 2026, trattenute nel 2027. Aliquota comunale in centesimi di punto (60 = 0,60%).
export const REGIONS = { lombardia: [[1500000, 0.0123], [2800000, 0.0158], [5000000, 0.0172], [Infinity, 0.0173]] };

export function addizionali(income, { region, comRate, comExempt } = {}, advancePaid = 0) {
  const steps = REGIONS[region];
  let from = 0, regional = steps ? 0 : null;
  for (const [to, rate] of steps ?? []) {
    regional += Math.max(0, Math.min(income, to) - from) * rate;
    from = to;
  }
  if (regional != null) regional = Math.round(regional);
  const municipal = comRate == null ? null : comExempt && income <= comExempt ? 0 : Math.round(income * comRate / 10000);
  const balance = municipal == null ? null : Math.max(0, municipal - advancePaid);
  const advance = municipal == null ? null : Math.round(municipal * 0.3);
  const total = regional == null || municipal == null ? null : regional + balance + advance;
  return { regional, municipal, balance, advance, total };
}

// Imponibile presente nei progressivi NoiPA ma non nei suoi cedolini: compensi comunicati dalla scuola.
export function includedRoom(entries, year) {
  const pays = inYear(entries, year, 'payslip').filter((e) => e.id?.startsWith('noipa-'));
  if (!pays.length) return 0;
  const explained = pays.reduce((t, e) => t + e.gross - e.inps - e.espero - (e.agev || 0), 0) - Math.max(...pays.map((e) => e.impAP || 0));
  const used = sum(inYear(entries, year, 'school').filter((e) => e.included), 'taxable');
  return Math.max(0, Math.max(...pays.map((e) => e.impAC || 0)) - explained - used);
}

// Sistema contributivo: ogni anno si accredita il 33% dell'imponibile previdenziale (L. 335/1995).
export function pension(entries, year) {
  const baseOf = (e) => (e.type === 'payslip' ? e.baseInps || 0 : e.type === 'school' && e.inps ? e.taxable + e.inps : 0);
  const list = inYear(entries, year);
  const months = Array.from({ length: 12 }, (_, i) => {
    const of = list.filter((e) => Number(e.date.slice(5, 7)) === i + 1);
    const base = of.reduce((t, e) => t + baseOf(e), 0);
    return { base, credit: Math.round(base * 0.33), espero: sum(of.filter((e) => e.type === 'payslip'), 'espero') };
  });
  const base = sum(months, 'base');
  return { months, base, credit: Math.round(base * 0.33), espero: sum(months, 'espero'),
    withoutBase: list.filter((e) => e.type === 'payslip' && e.inps && e.baseInps === undefined).length };
}

// Tetti mensili scelti dall'utente, per categoria di uscita. Il più consumato per primo.
export function capStatus(entries, year, month, caps = {}) {
  const prefix = `${year}-${String(month).padStart(2, '0')}-`;
  return Object.entries(caps).filter(([id, cap]) => EXPENSES[id] && cap > 0).map(([id, cap]) => {
    const spent = sum(entries.filter((e) => e.type === 'expense' && e.category === id && e.date.startsWith(prefix)), 'amount');
    return { id, label: EXPENSES[id], cap, spent, left: cap - spent, level: spent > cap ? 'over' : spent >= cap * 0.8 ? 'near' : 'ok' };
  }).sort((a, b) => b.spent / b.cap - a.spent / a.cap);
}

// Entrate, uscite e resto sui soli mesi con uscite registrate: gli altri gonfierebbero il risparmio.
export function savings(months, upTo = 12) {
  const counted = months.slice(0, upTo).filter((x) => x.out > 0);
  return { count: counted.length, income: sum(counted, 'income'), out: sum(counted, 'out'), left: sum(counted, 'left') };
}
