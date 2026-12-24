// Lettura dell'estratto conto ING in PDF. Il file resta nel browser.
import { parseAmount, EXPENSES } from './calc.js';

const AMOUNT = /^-?\d{1,3}(\.\d{3})*,\d\d\s*€$/;
const DATE = /^\d\d\/\d\d\/\d{4}$/;
const iso = (d) => d.split('/').reverse().join('-');
const cents = (s) => (s.startsWith('-') ? -1 : 1) * parseAmount(s.replace(/[€\s-]/g, ''));

function lines(items) {
  const out = [];
  for (const i of items.filter((x) => x.str.trim())) {
    const y = i.transform[5];
    let line = out.find((l) => Math.abs(l.y - y) < 2);
    if (!line) out.push((line = { y, items: [] }));
    line.items.push({ str: i.str.trim(), x: i.transform[4], mid: i.transform[4] + i.width / 2 });
  }
  return out.sort((a, b) => b.y - a.y).map((l) => l.items.sort((a, b) => a.x - b.x));
}

// pages: per ogni pagina, gli elementi di testo di pdf.js.
export function parseStatement(pages) {
  const movements = [];
  let inColumn = null, descColumn = null, start = null, end = null;
  for (const items of pages) {
    let current = null;
    for (const line of lines(items)) {
      const find = (s) => line.find((i) => i.str === s);
      if (find('USCITE') && find('ENTRATE')) {
        inColumn = find('ENTRATE').x;
        descColumn = (find('DESCRIZIONE')?.x ?? inColumn + 66) - 10;
        current = null;
        continue;
      }
      const amount = line.find((i) => AMOUNT.test(i.str));
      const text = line.filter((i) => i.x >= (descColumn ?? Infinity)).map((i) => i.str).join(' ');
      if (amount && /^SALDO (INIZIALE|FINALE)/.test(text)) {
        if (text.startsWith('SALDO INIZIALE')) start = cents(amount.str); else end = cents(amount.str);
        current = null;
      } else if (amount && inColumn != null && DATE.test(line[0].str) && DATE.test(line[1]?.str)) {
        current = { date: iso(line[0].str), value: iso(line[1].str), amount: Math.abs(cents(amount.str)), out: amount.mid < inColumn, text };
        movements.push(current);
      } else if (current && line.every((i) => i.x >= descColumn)) {
        current.text += ` ${text}`;
      } else current = null;
    }
  }
  if (start == null || end == null || !movements.length) throw new Error('Il file non sembra un estratto conto ING.');
  const total = movements.reduce((t, m) => t + (m.out ? -m.amount : m.amount), start);
  if (total !== end) throw new Error('I saldi non tornano: il file non è stato letto per intero.');
  return { movements, start, end };
}

export function merchantOf(text) {
  const pick = (re) => re.exec(text)?.[1];
  const name = text.startsWith('PRELIEVO') ? 'Prelievo contanti'
    : text.startsWith('BOLLI') ? 'Imposta di bollo'
      : text.startsWith('COMMISSIONE') ? 'Commissioni bancarie'
        : pick(/CREDITOR ID\.\s+\S+\s+(.*?)\s+ID MANDATO/) ?? pick(/A FAVORE DI\s+(.*?)(?:\s+(?:C\. BENEF|IBAN|NOTE).*)?$/)
          ?? pick(/PRESSO\s+(.*?)(?:\s+-\s+TRANSAZIONE.*)?$/) ?? text.slice(0, 40);
  // senza i numeri di filiale o di pratica, per riconoscere lo stesso esercente
  return name.replace(/\*?\b(?=[A-Z]*\d)[A-Z0-9]{3,}\b/g, ' ').replace(/\s+/g, ' ').replace(/^[\s-]+/, '').trim() || name;
}

// L'ordine conta: vince la prima regola che corrisponde.
const RULES = [
  ['cash', /^Prelievo contanti/],
  ['bank', /^(Imposta di bollo|Commissioni bancarie)/],
  ['public', /PAGOPA|\bF24\b|CBILL|AGENZIA (DELLE )?ENTRATE|COMUNE DI/],
  ['carloan', /AUTO BANK|FINANZIAR|FINDOMESTIC|COMPASS|AGOS/],
  ['insurance', /ASSICURA|UNIPOL|GENERALI|ALLIANZ/],
  ['carservice', /CARGLASS|BELRON|CARROZZ|OFFICINA|AUTOFFICINA|GOMM|TESLA ITALY/],
  ['subs', /SUBSCRIPTION|NETFLIX|SPOTIFY|APPLE\.COM|ITUNES|PRIMEVIDEO|DISNEY|DAZN|ELUV|YOUTUBE|GOOGLE|OPENAI\b|ANTHROPIC|CLAUDE|SATISPAY/],
  ['transport', /TESLA INC|MOONEY|ENEL X|EASYPARK|TELEPASS|AUTOSTRAD|CARBUR|\bQ8\b|\bESSO\b|\bENI\b|NEXTMOVE|PARCHEGG/],
  ['bills', /SORGENIA|ENEL|A2A|IREN|EDISON|HERA|ACEL|FASTWEB|\bTIM\b|VODAFONE|WINDTRE|ILIAD/],
  ['travel', /RYANAIR|EASYJET|TRENITALIA|TRENORD|ITALO|BOOKING|AIRBNB|HOTEL|AIRP|SACBO|ORIO|AMSTERDAM|NLOV|TRANZER/],
  ['sport', /RUGBY|SPORT|DECATHLON|PALESTRA|A ?S ?D\b|DILETTANT|\bFIR\b/],
  ['food', /IPERAL|LIDL|EUROSPIN|CONAD|COOP|CARREFOUR|ESSELUNGA|\bALDI\b|SUPERMERC|PANIFICIO|FORNI?O?\b|MACELL|BUTCHER|MARKET|BAKERY|REWE|ALBERT HEIJN/],
  ['wellness', /FARMACIA|TERME|OTTICA|DENTIST/],
  ['bar', /TABACC|\bBAR\b|CAFF|CAFE|PASTICC|GELATER|EDICOLA|COFFEE|SFOGLIAT/],
  ['leisure', /RISTOR|PIZZ|SUSHI|POKE|MC ?DONALD|BURGER|AUTOGRILL|\bPUB\b|BIRR|OSTERIA|TRATTORIA|KARAOKE|CINEMA|RESTAURANT|LOUNGE|BRAUHAUS|PANINAR/],
  ['shopping', /AMAZON|AMZN|BACK MARKET|ZALANDO|NIKE|BRICO|IKEA|MEDIAWORLD|UNIEURO|GIUNTI|LIBRERIA/],
];

export function categorize(text, merchant, rules = {}) {
  if (rules[merchant] !== undefined) return rules[merchant];
  if (/^BONIFICO/.test(text) && /AFFITTO|LOCAZIONE|CANONE/.test(text)) return 'rent';
  return RULES.find(([, re]) => re.test(merchant.toUpperCase()) || re.test(merchant))?.[0] ?? 'misc';
}

// File di regole facoltativo: { "ESERCENTE": "categoria" }. Scarta le categorie sconosciute.
export function parseRules(text) {
  let data;
  try { data = JSON.parse(text); } catch { /* gestito sotto */ }
  const list = Object.entries(data?.bankRules ?? {}).filter(([, v]) => v === '' || Object.hasOwn(EXPENSES, v));
  if (!list.length) throw new Error('Il file non contiene regole valide.');
  return Object.fromEntries(list);
}

// Impronta corta e stabile: ricaricando lo stesso file non si creano doppioni.
function hash(text) {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ ch.codePointAt(0), 16777619);
  return (h >>> 0).toString(36);
}

const days = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / 864e5;

// Le uscite da proporre. "duplicate": c'è già una voce inserita a mano che sembra la stessa.
export function bankRows(movements, saved, rules) {
  const manual = saved.filter((e) => ['expense', 'health', 'other'].includes(e.type) && !e.id.startsWith('banca-'));
  const used = new Set();
  const seen = new Map();
  return movements.filter((m) => m.out).map((m) => {
    const base = `banca-${m.date}-${m.amount}-${hash(m.value + m.text)}`;
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    const merchant = merchantOf(m.text);
    const category = categorize(m.text, merchant, rules);
    const match = manual.filter((e) => !used.has(e.id) && e.amount === m.amount
      && (days(e.date, m.date) <= 10 || (e.category === category && e.date.slice(0, 7) === m.date.slice(0, 7))))
      .sort((a, b) => days(a.date, m.date) - days(b.date, m.date))[0];
    if (match) used.add(match.id);
    return { id: `${base}-${n}`, date: m.date, amount: m.amount, merchant, category, duplicate: Boolean(match) };
  });
}
