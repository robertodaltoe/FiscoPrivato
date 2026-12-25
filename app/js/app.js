import * as c from './calc.js';
import * as db from './store.js';
import { viewAndamento, meter } from './andamento.js';
import { monthlyReminder } from './scadenze.js';
import { viewRinnovi, reminderWarning } from './rinnovi.js';
import { viewDichiarazione } from './dichiarazione.js';
import { viewGuida } from './guida.js';
import { parseEstratto, summarizeEstratto, baseUntil } from './estratto.js';
import { parseNoipa, parsePayslip, readPdfPages, readPdfText } from './noipa.js';
import { parseStatement, bankRows, parseRules } from './banca.js';
import { exportBackup, importBackup } from './backup.js';
import { syncOnce, githubRemote } from './sync.js';

const MONTHS = ['Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno', 'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'];
const DOC_TYPES = ['Cedolino', 'Certificazione Unica', 'Compenso sportivo', 'Spesa sanitaria', 'Altra spesa detraibile', 'Contratto di affitto', 'Fondo pensione', 'Estratto INPS', 'Estratto conto bancario', 'Dichiarazione precedente', 'Altro'];
const FIELDS = {
  payslip: { label: 'Cedolino', amounts: { gross: 'Lordo', net: 'Netto pagato', irpef: 'IRPEF trattenuta', addiz: 'Addizionali trattenute', inps: 'Contributi previdenziali (quota tua)', espero: 'Contributo Espero (quota tua)' } },
  sport: { label: 'Compenso sportivo', amounts: { amount: 'Importo ricevuto' } },
  school: { label: 'Compenso dalla scuola (progetti)', amounts: { amount: 'Netto ricevuto con bonifico', taxable: 'Imponibile fiscale (se lo sai)', withheld: 'IRPEF trattenuta (se la sai)', inps: 'Contributi previdenziali trattenuti (se li sai)' } },
  refund: { label: 'Rimborso spese dalla scuola', amounts: { amount: 'Importo rimborsato' } },
  health: { label: 'Spesa sanitaria', amounts: { amount: 'Importo' } },
  other: { label: 'Altra spesa detraibile', amounts: { amount: 'Importo' } },
  expense: { label: 'Uscita di casa', amounts: { amount: 'Importo' } },
};

const today = new Date();
// L'app parte dall'anno e dal mese in corso. I dati iniziano dal 2026.
const lastYear = Math.max(2027, today.getFullYear());
const monthFor = (year) => (year === today.getFullYear() ? today.getMonth() + 1 : 12);
const startYear = Math.max(2026, today.getFullYear());
const state = { tab: 'mese', year: startYear, month: monthFor(startYear), entryType: 'payslip' };
function setYear(value) {
  state.year = value;
  state.month = monthFor(value);
  document.getElementById('year').value = value;
  render();
}

// Tutto il testo passa da textContent: niente HTML costruito con i dati.
function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el) el[k] = v;
    else el.setAttribute(k, v);
  }
  el.append(...children.flat().filter((x) => x != null && x !== false));
  return el;
}
let msgTimer;
const say = (text, bad = false) => {
  const m = document.getElementById('msg');
  m.textContent = text;
  m.className = bad ? 'bad' : '';
  clearTimeout(msgTimer);
  if (!bad && !text.endsWith('…')) msgTimer = setTimeout(() => { m.textContent = ''; }, 4000);
};
const eur = c.formatEuro;
const isBank = (e) => e.id.startsWith('banca-');
const card = (title, ...body) => h('section', {}, h('h2', {}, title), ...body);
const empty = (emoji, text) => h('p', { className: 'empty' }, h('b', { 'aria-hidden': 'true' }, emoji), text);
const CATEGORY_ICONS = { Affitto: '🏠', 'Bollette e telefono': '💡', 'Rata auto': '🚗', 'Assicurazione auto': '🛡️', Abbonamenti: '🔁', 'Banca e bolli': '🏦',
  'Spesa alimentare': '🛒', 'Bar e tabacchi': '☕', 'Ristoranti e tempo libero': '🍽️', 'Ricariche, pedaggi e soste': '🅿️', Sport: '⚽', Acquisti: '🛍️',
  'Farmacia e benessere': '💊', Famiglia: '🧸', 'Manutenzione auto': '🔧', Viaggi: '✈️', 'Enti pubblici e scuola': '🏛️', Contanti: '💶', Altro: '📦', Salute: '🩺', 'Spese detraibili': '🧾', 'Altre categorie': '➕' };
const stat = (label, value) => h('div', { className: 'stat' }, h('span', {}, label), h('strong', {}, value));
const row = (label, control) => h('label', { className: 'row' }, h('span', {}, label), control);
const select = (name, options, value) => h('select', { name },
  options.map(([v, t]) => h('option', { value: v, selected: String(v) === String(value) }, t)));
const dateIt = (d) => d.split('-').reverse().join('/');
const download = (blob, name) => {
  const a = h('a', { href: URL.createObjectURL(blob), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
};

async function save(action, ok) {
  try { await action(); await render(); say(ok); scheduleSync(); } catch (e) { say(e.message || 'Operazione non riuscita.', true); }
}

// Sincronizzazione: le chiavi stanno solo su questo dispositivo, fuori dai dati e dal backup.
const syncSettings = () => JSON.parse(localStorage.getItem('sync') ?? 'null');
const setSync = (value) => (value ? localStorage.setItem('sync', JSON.stringify(value)) : localStorage.removeItem('sync'));
let syncing = null, syncTimer, typing = false;

function scheduleSync(delay = 4000) {
  clearTimeout(syncTimer);
  if (syncSettings()) syncTimer = setTimeout(() => runSync(), delay);
}

async function runSync() {
  if (!syncSettings() || !navigator.onLine) return;
  if (syncing) { scheduleSync(); return syncing; }
  syncing = (async () => {
    const config = syncSettings();
    try {
      const { changed } = await syncOnce({ local: { read: db.snapshot, apply: db.applyRemote }, remote: githubRemote(config), password: config.password });
      if (!syncSettings()) return;
      setSync({ ...config, last: Date.now(), error: '' });
      // Non si ridisegna mentre stai scrivendo: perderesti quello che hai scritto.
      if (changed && typing) say('Arrivati dati da un altro dispositivo: li vedi cambiando scheda.');
      else if (changed || state.tab === 'profilo' && !typing) await render();
      if (changed && !typing) say('Dati aggiornati dagli altri dispositivi.');
    } catch (e) {
      if (!syncSettings()) return;
      const error = e instanceof TypeError ? 'Connessione non riuscita.' : e.message;
      setSync({ ...config, error });
      say(`Sincronizzazione non riuscita: ${error}`, true);
    }
  })().finally(() => { syncing = null; });
  return syncing;
}

function syncCard() {
  const config = syncSettings();
  if (config) {
    return card('Sincronizzazione tra dispositivi',
      h('p', {}, `Attiva su "${config.repo}". `, config.last ? `Ultima volta: ${new Date(config.last).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' })}.` : 'Non ancora eseguita.'),
      config.error && h('p', { className: 'warn' }, config.error),
      h('button', { onclick: () => { typing = false; say('Sincronizzo…'); runSync().then(() => { if (!syncSettings()?.error) say('Sincronizzato.'); }); } }, 'Sincronizza ora'),
      h('button', { className: 'ghost', onclick: () => confirm('Disattivare la sincronizzazione su questo dispositivo? I dati restano qui.') && save(async () => setSync(null), 'Sincronizzazione disattivata.') }, 'Disattiva'));
  }
  const repo = h('input', { name: 'syncRepo', placeholder: 'nomeutente/fisco-dati', autocapitalize: 'off', autocomplete: 'off', spellcheck: false });
  const token = h('input', { name: 'syncToken', type: 'password', autocomplete: 'off', placeholder: 'github_pat_…' });
  const password = h('input', { name: 'syncPassword', type: 'password', autocomplete: 'off', placeholder: 'almeno 10 caratteri' });
  const enable = () => save(async () => {
    const next = { repo: repo.value.trim().replace(/^https:\/\/github\.com\//, '').replace(/(\.git|\/)$/, ''), token: token.value.trim(), password: password.value };
    if (!/^[\w.-]+\/[\w.-]+$/.test(next.repo)) throw new Error('Scrivi il repository come nomeutente/nome.');
    if (!next.token) throw new Error('Incolla la chiave di accesso.');
    if (next.password.length < 10) throw new Error('La password deve avere almeno 10 caratteri.');
    const remote = githubRemote(next);
    await remote.check();
    // Prima sincronizzazione subito: se la password è sbagliata non si attiva nulla.
    await syncOnce({ local: { read: db.snapshot, apply: db.applyRemote }, remote, password: next.password });
    setSync({ ...next, last: Date.now() });
  }, 'Sincronizzazione attivata.');
  return card('Sincronizzazione tra dispositivi',
    h('p', {}, 'Copia cifrata dei dati in un tuo repository GitHub privato. Si fa una volta su ogni dispositivo, con la stessa password.'),
    h('details', {}, h('summary', {}, 'Come preparare repository e chiave'),
      h('ol', {},
        h('li', {}, h('a', { href: 'https://github.com/new', target: '_blank', rel: 'noopener' }, 'Crea un repository'), ' e chiamalo fisco-dati. Scegli "Private".'),
        h('li', {}, h('a', { href: 'https://github.com/settings/personal-access-tokens/new', target: '_blank', rel: 'noopener' }, 'Crea una chiave di accesso'), ' (fine-grained). In "Repository access" scegli "Only select repositories" e solo fisco-dati.'),
        h('li', {}, 'In "Permissions", alla voce "Contents", scegli "Read and write". Scegli la scadenza più lunga.'),
        h('li', {}, 'Copia la chiave e incollala qui sotto. Salvala anche nel gestore delle password: GitHub la mostra una sola volta.'))),
    row('Repository privato', repo), row('Chiave di accesso', token), row('Password di cifratura', password),
    h('button', { onclick: enable }, 'Attiva la sincronizzazione'),
    h('p', { className: 'note' }, 'Se dimentichi la password la copia online non si apre più: i dati sui dispositivi restano. Attivala solo su dispositivi tuoi.'));
}

function viewMese({ entries, profile }) {
  const m = c.monthlySummary(entries, state.year, state.month);
  const y = c.yearSummary(entries, state.year);
  const health = c.healthDeduction(entries, state.year);
  const other = c.otherDeductions(entries, state.year);
  const sport = c.sportStatus(entries, state.year);
  // Il mese in corso conta come mancante solo dopo il 24, quando lo stipendio è arrivato.
  const upTo = state.year < today.getFullYear() ? 12 : state.year > today.getFullYear() ? 0 : today.getMonth() + (today.getDate() > 24 ? 1 : 0);
  const known = state.year === c.RULES.year;
  const missing = c.missingPayslips(entries, state.year, upTo);
  const stats = (s) => h('div', { className: 'stats' },
    stat('Entrate nette', eur(s.income)), stat('Spese sanitarie', eur(s.expenses)),
    stat('IRPEF e addizionali trattenute', eur(s.tax)), stat('Contributi previdenziali', eur(s.inps)));
  const month = select('month', MONTHS.map((t, i) => [i + 1, t]), state.month);
  month.addEventListener('change', () => { state.month = Number(month.value); render(); });
  const step = (delta, sign, label) => h('button', { 'aria-label': label, disabled: state.month + delta < 1 || state.month + delta > 12,
    onclick: () => { state.month += delta; render(); } }, sign);
  return [
    h('div', { className: 'stepper' }, step(-1, '‹', 'Mese precedente'), month, step(1, '›', 'Mese successivo')),
    budgetCard(entries),
    capsCard(entries, profile),
    carryCard(entries),
    card(`Busta paga e tasse di ${MONTHS[state.month - 1].toLowerCase()}`, stats(m)),
    card(`Totale ${state.year}`, stats(y)),
    card('Cose da sapere',
      h('ul', {},
        h('li', {}, missing.length ? `Cedolini mancanti: ${missing.map((i) => MONTHS[i - 1]).join(', ')}.` : 'Cedolini: nessun mese mancante.'),
        h('li', {}, `Spese sanitarie: detrazione stimata ${eur(health.deduction)} (19% oltre 129,11 €).`,
          health.excluded ? ` Escluse ${eur(health.excluded)} pagate in contanti.` : ''),
        h('li', {}, sport.irpefDue ? 'Compensi sportivi oltre 15.000 €: la parte eccedente è tassata.'
          : `Compensi sportivi ${eur(sport.total)}: esenti IRPEF, ancora ${eur(sport.toIrpef)} di margine.` + (sport.inpsDue ? ' Oltre 5.000 € sono dovuti contributi INPS.' : '')),
        known && h('li', {}, rentText(entries, profile)),
        !known && h('li', {}, `Le soglie e le detrazioni qui sopra usano le regole ${c.RULES.year}: saranno confermate con l'aggiornamento per il ${state.year}.`),
        other.rows.length > 0 && h('li', {}, `Altre spese detraibili: detrazione stimata ${eur(other.deduction)}.`),
        other.excluded > 0 && h('li', {}, `Altre spese per ${eur(other.excluded)} senza pagamento tracciabile: non si detraggono.`),
        duplicated(entries) && h('li', {}, 'Attenzione: in qualche mese ci sono sia un cedolino NoiPA sia uno inserito a mano. Controlla in "Voci" di non contarlo due volte.'),
      ),
      h('button', { className: 'ghost', onclick: () => download(new Blob([monthlyReminder(new Date().toLocaleDateString('sv'))], { type: 'text/calendar' }), 'promemoria-mensile.ics') }, 'Promemoria mensile nel calendario'),
      h('p', { className: 'note' }, 'Apri il file scaricato con Calendario, una volta sola: ti avvisa il 27 di ogni mese.')),
    saldoCard(entries, profile),
  ];
}

function rentText(entries, p) {
  const fromSlips = Math.max(0, ...entries.filter((e) => e.date.startsWith(`${state.year}-`)).map((e) => e.impAC || 0));
  const d = c.rentDeduction({ contract: p.contract, income: p.income ?? (fromSlips || null), days: p.days ?? 365, share: p.share ?? NaN });
  if (d == null) return 'Affitto: per stimare la detrazione completa tipo di contratto e quota nel Profilo.';
  return d === 0 ? 'Affitto: nessuna detrazione, il reddito supera 30.987,41 €.' : `Affitto: detrazione stimata ${eur(d)}.`;
}

function duplicated(entries) {
  const pays = entries.filter((e) => e.type === 'payslip' && e.date.startsWith(`${state.year}-`));
  const auto = new Set(pays.filter((e) => e.id.startsWith('noipa-')).map((e) => e.date.slice(0, 7)));
  return pays.some((e) => !e.id.startsWith('noipa-') && auto.has(e.date.slice(0, 7)));
}

function saldoCard(entries, profile) {
  const r = c.irpefEstimate(entries, state.year, profile);
  if (state.year !== c.RULES.year) return card('Saldo IRPEF di fine anno', h('p', {}, `La stima del ${state.year} arriva con l'aggiornamento delle regole. Entrate, uscite e contributi sono già registrati.`));
  if (r.missing) return card('Saldo IRPEF di fine anno', h('p', {}, r.missing));
  const line = (label, value) => h('tr', {}, h('td', {}, label), h('td', {}, value));
  return card('Saldo IRPEF di fine anno (stima)',
    h('div', { className: 'stats' }, stat((r.balance > 0 ? 'A debito' : 'A credito') + (r.unknown ? ' (incompleta)' : ''), eur(Math.abs(r.balance)))),
    h('table', {},
      line('Reddito tassabile', eur(r.income)),
      line('IRPEF lorda', eur(r.gross)),
      line('Detrazione lavoro dipendente', `- ${eur(r.work)}`),
      line('Ulteriore detrazione', `- ${eur(r.wedge)}`),
      line('Spese sanitarie', `- ${eur(r.health)}`),
      line('Altre spese detraibili', `- ${eur(r.other)}`),
      line('Affitto', r.rent == null ? 'manca un dato' : `- ${eur(r.rent)}`),
      line('IRPEF dovuta', eur(r.net)),
      line('Già trattenuta in busta', `- ${eur(r.withheld)}`),
      line('Acconti 730 trattenuti', `- ${eur(r.advances)}`)),
    r.unknown > 0 && h('p', { className: 'warn' }, `Stima incompleta: mancano ${eur(r.unknown)} netti di compensi dalla scuola senza imponibile. Il credito può ridursi o diventare un debito: chiedi il prospetto alla segreteria.`),
    h('p', { className: 'note' }, 'Vale se non hai altri redditi tassati oltre a quelli registrati. Non comprende addizionali e arretrati di anni precedenti. NoiPA può trattenere parte della differenza con il conguaglio di inizio anno: in quel caso aggiorna caricando quel cedolino, e il dato definitivo resta la Certificazione Unica.'));
}

function carryCard(entries) {
  const list = c.carryOver(entries, state.year);
  if (!list.length) return null;
  const monthly = list.filter((e) => e.date.startsWith(`${state.year}-01-`));
  return card(`Spese fisse ${state.year}`,
    h('p', {}, `Nel ${state.year - 1} avevi spese ripetute ogni mese. Puoi riportarle da gennaio a dicembre ${state.year}.`),
    h('ul', {}, monthly.map((e) => h('li', {}, `${c.EXPENSES[e.category]}${e.note ? ` · ${e.note}` : ''}: ${eur(e.amount)} al mese`))),
    h('button', { onclick: () => save(async () => { for (const e of list) await db.put('entries', e); }, `Voci riportate: ${list.length}.`) }, `Riporta nel ${state.year}`),
    h('p', { className: 'note' }, 'Se un importo è cambiato, elimina la voce in "Voci" con le ripetizioni e inseriscila di nuovo.'));
}

// Il testo cercato resta anche quando la pagina si ridisegna.
let query = '';
function searchCard(entries) {
  if (!entries.length) return null;
  const out = h('div');
  const show = () => {
    const { rows, total } = c.search(entries, state.year, query);
    out.replaceChildren(...(!query.trim() ? [] : !rows.length ? [h('p', {}, `Nessuna spesa trovata nel ${state.year}.`)] : [
      h('div', { className: 'stats' }, stat(`Totale ${state.year}`, eur(total)), stat('Movimenti', String(rows.length))),
      h('ul', { className: 'list' }, rows.slice(0, 50).map((e) => h('li', {},
        h('div', {}, h('strong', {}, e.note || (c.EXPENSES[e.category] ?? 'Spesa')), h('br'),
          h('span', { className: 'note' }, `${dateIt(e.date)}${e.type === 'expense' ? ` · ${c.EXPENSES[e.category]}` : ''}`)),
        h('span', {}, eur(e.amount))))),
      ...(rows.length > 50 ? [h('p', { className: 'note' }, `Mostrati i 50 più recenti su ${rows.length}. Il totale li comprende tutti.`)] : []),
    ]));
  };
  const input = h('input', { type: 'search', id: 'cerca', value: query, placeholder: 'es. farmacia', oninput: () => { query = input.value; show(); } });
  show();
  return card('Cerca nelle spese', row('Negozio o categoria', input), out);
}

function removeEntry(entry, entries) {
  if (!confirm('Eliminare questa voce?')) return;
  const next = entry.series ? entries.filter((x) => x.series === entry.series && x.date > entry.date) : [];
  const all = next.length && confirm(`Eliminare anche le ${next.length} ripetizioni nei mesi successivi?`) ? [entry, ...next] : [entry];
  save(async () => { for (const x of all) await db.remove('entries', x.id); }, all.length > 1 ? `Voci eliminate: ${all.length}.` : 'Voce eliminata.');
}

// Ultimo mese con dati veri: l'ultimo estratto conto, altrimenti il mese in corso. Le spese ripetute future non contano.
function recordedUpTo(entries) {
  const bank = entries.filter((e) => isBank(e) && e.date.startsWith(`${state.year}-`)).map((e) => Number(e.date.slice(5, 7)));
  return bank.length ? Math.max(...bank) : state.year < today.getFullYear() ? 12 : today.getMonth() + 1;
}

function budgetCard(entries) {
  const upTo = recordedUpTo(entries);
  const b = c.budget(entries, state.year, upTo);
  const groups = { fixed: 'Spese fisse', variable: 'Spese variabili', extra: 'Occasionali' };
  const m = b.months[state.month - 1];
  const max = Math.max(...m.byCategory.map(([, v]) => v), 1);
  return card(`Bilancio di ${MONTHS[state.month - 1].toLowerCase()}`,
    h('div', { className: 'hero' }, h('span', {}, 'Rimanenza'), h('strong', { className: m.left < 0 ? 'bad-text' : 'good' }, eur(m.left))),
    h('div', { className: 'stats' }, stat('Entrate', eur(m.income)), stat('Uscite registrate', eur(m.out))),
    m.byCategory.length > 0 && h('ul', { className: 'cats' }, [...m.byCategory].sort((x, y) => y[1] - x[1]).map(([label, v]) => h('li', {},
      h('span', { className: 'icon', 'aria-hidden': 'true' }, CATEGORY_ICONS[label] ?? '📦'), h('span', {}, label), h('span', { className: 'amount' }, eur(v)), meter(v / max)))),
    b.out === 0 && empty('🧾', 'Importa l\'estratto conto da "Voci", oppure aggiungi le spese con il tipo "Uscita di casa".'),
    b.counted > 0 && h('details', {}, h('summary', {}, `Spese ricorrenti: media di ${b.counted} ${b.counted === 1 ? 'mese' : 'mesi'}`),
      Object.entries(groups).map(([g, title]) => {
        const list = b.categories.filter((x) => x[3] === g);
        return list.length > 0 && h('table', {},
          h('tr', {}, h('th', {}, title), h('th', {}, 'Totale'), h('th', {}, 'Al mese')),
          list.map(([label, total, avg]) => h('tr', {}, h('td', {}, label), h('td', {}, eur(total)), h('td', {}, eur(avg)))),
          h('tr', {}, h('th', {}, 'Somma'), h('th', {}, eur(list.reduce((t, x) => t + x[1], 0))), h('th', {}, eur(list.reduce((t, x) => t + x[2], 0)))));
      })),
    b.out > 0 && h('details', {}, h('summary', {}, `Tutto il ${state.year}`), h('table', {},
      h('tr', {}, h('th', {}, 'Mese'), h('th', {}, 'Entrate'), h('th', {}, 'Uscite'), h('th', {}, 'Resto')),
      b.months.map((x, i) => h('tr', {}, h('td', {}, MONTHS[i].slice(0, 3)), h('td', {}, eur(x.income)), h('td', {}, eur(x.out)), h('td', {}, eur(x.left)))),
      h('tr', {}, h('th', {}, 'Totale'), h('th', {}, eur(b.income)), h('th', {}, eur(b.out)), h('th', {}, eur(b.left))))));
}

function viewVoci({ entries }) {
  const type = select('type', Object.entries(FIELDS).map(([k, f]) => [k, f.label]), state.entryType);
  type.addEventListener('change', () => { state.entryType = type.value; render(); });
  const f = FIELDS[state.entryType];
  const form = h('form', { onsubmit: (ev) => {
    ev.preventDefault();
    const data = new FormData(form);
    const entry = { id: crypto.randomUUID(), type: state.entryType, date: data.get('date'), note: data.get('note') };
    for (const [key, label] of Object.entries(f.amounts)) {
      const text = data.get(key).trim();
      const value = text === '' && !['gross', 'net', 'amount'].includes(key) ? 0 : c.parseAmount(text);
      if (value == null) return say(`Controlla il campo "${label}": scrivi un importo come 1.234,56.`, true);
      entry[key] = value;
    }
    if (state.entryType === 'school') entry.included = data.has('included');
    if (state.entryType === 'health') { entry.traceable = data.has('traceable'); entry.exempt = data.has('exempt'); }
    if (state.entryType === 'other') { entry.category = data.get('category'); entry.traceable = data.has('traceable'); }
    if (state.entryType === 'expense') entry.category = data.get('category');
    if (state.entryType === 'expense' && data.has('repeat')) {
      const series = entry.id;
      const dates = c.repeatMonthly(entry.date);
      return save(async () => {
        for (const date of dates) await db.put('entries', { ...entry, id: crypto.randomUUID(), series, date });
      }, `Voce salvata in ${dates.length} mesi.`);
    }
    save(() => db.put('entries', entry), 'Voce salvata.');
  } },
    row('Tipo', type),
    state.entryType === 'other' && row('Categoria', select('category', Object.entries(c.OTHER).map(([k, r]) => [k, r.label]))),
    state.entryType === 'expense' && row('Categoria', select('category', Object.entries(c.EXPENSES))),
    row(state.entryType === 'payslip' ? 'Data di pagamento' : 'Data', h('input', { type: 'date', name: 'date', required: true })),
    Object.entries(f.amounts).map(([k, label]) => row(label, h('input', { name: k, inputMode: 'decimal', placeholder: '0,00' }))),
    state.entryType === 'health' && [
      h('label', { className: 'check' }, h('input', { type: 'checkbox', name: 'traceable', checked: true }), ' Pagata con carta, bancomat o bonifico'),
      h('label', { className: 'check' }, h('input', { type: 'checkbox', name: 'exempt' }), ' Farmaco, dispositivo medico o struttura pubblica/accreditata'),
    ],
    state.entryType === 'other' && [
      h('label', { className: 'check' }, h('input', { type: 'checkbox', name: 'traceable', checked: true }), ' Pagata con carta, bancomat o bonifico'),
      h('p', { className: 'note' }, 'Limiti e percentuali sono applicati dall\'app. Non registrare le spese già rimborsate.'),
    ],
    state.entryType === 'expense' && [
      h('label', { className: 'check' }, h('input', { type: 'checkbox', name: 'repeat' }), ' Ripeti ogni mese fino a dicembre'),
      h('p', { className: 'note' }, 'Registra solo la parte che paghi tu. Le spese sanitarie e detraibili hanno il loro tipo: non inserirle anche qui.'),
    ],
    state.entryType === 'school' && [
      h('label', { className: 'check' }, h('input', { type: 'checkbox', name: 'included' }), ' Già compreso nei totali di un cedolino NoiPA'),
      h('p', { className: 'note' }, 'Imponibile e IRPEF sono nel prospetto della scuola. Senza imponibile il compenso entra nelle entrate ma non nel saldo.'),
    ],
    state.entryType === 'refund' && h('p', { className: 'note' }, 'Solo rimborsi di spese documentate: non sono reddito e non entrano nel saldo.'),
    row('Nota', h('input', { name: 'note' })),
    h('button', {}, 'Salva'));

  const list = entries.filter((e) => e.date.startsWith(`${state.year}-`) && !isBank(e)).sort((a, b) => b.date.localeCompare(a.date));
  const slips = h('input', { type: 'file', accept: 'application/pdf', multiple: true });
  const preview = h('div');
  slips.addEventListener('change', () => readSlips([...slips.files], preview, entries));
  const statements = h('input', { type: 'file', accept: 'application/pdf', multiple: true, id: 'estratti' });
  const bankPreview = h('div');
  statements.addEventListener('change', () => readStatements([...statements.files], bankPreview, entries));
  const rulesFile = h('input', { type: 'file', accept: '.json,application/json', id: 'regole' });
  rulesFile.addEventListener('change', () => save(async () => {
    const rules = parseRules(await rulesFile.files[0].text());
    const profile = await db.getProfile();
    await db.put('profile', { ...profile, bankRules: { ...profile.bankRules, ...rules } });
    // applica le regole anche ai movimenti già importati
    for (const e of entries.filter(isBank)) if (rules[e.note]) await db.put('entries', { ...e, category: rules[e.note] });
  }, 'Regole caricate.'));
  return [
    carryCard(entries),
    searchCard(entries),
    card('Nuova voce', form),
    card('Importa cedolini (NoiPA e scuola)', row('Scegli uno o più PDF', slips), preview),
    card('Importa estratto conto (ING)', row('Scegli uno o più PDF', statements), bankPreview,
      h('details', {}, h('summary', {}, 'Ho un file di regole'), row('File JSON', rulesFile)),
      h('p', { className: 'note' }, 'Il file è letto solo su questo dispositivo. Si importano le uscite: le entrate vengono dai cedolini e dalle voci che registri.')),
    card(`Voci ${state.year}`, list.length ? h('ul', { className: 'list' }, list.map((e) => h('li', {},
      h('div', {}, h('strong', {}, `${dateIt(e.date)} · ${e.type === 'other' ? c.OTHER[e.category].label : e.type === 'expense' ? c.EXPENSES[e.category] : FIELDS[e.type].label}`), h('br'),
        e.type === 'payslip' ? `Netto ${eur(e.net)} · lordo ${eur(e.gross)}` : eur(e.amount), e.note ? ` · ${e.note}` : ''),
      h('button', { className: 'ghost', onclick: () => removeEntry(e, entries) }, 'Elimina'),
    ))) : empty('✍️', 'Ancora nessuna voce per questo anno.')),
    movementsCard(entries),
  ].filter(Boolean);
}

const categoryOptions = Object.entries(c.EXPENSES);

const capText = (x) => x.level === 'over' ? `⚠ Superato di ${eur(-x.left)}`
  : x.level === 'near' ? `⚠ Quasi al limite: restano ${eur(x.left)}` : `Restano ${eur(x.left)}`;

function capsCard(entries, profile) {
  const caps = profile.caps ?? {};
  const list = c.capStatus(entries, state.year, state.month, caps);
  const averages = new Map(c.budget(entries, state.year, recordedUpTo(entries)).categories.map((x) => [x[0], x[2]]));
  const inputs = Object.entries(c.EXPENSES).map(([id, label]) => [id, label,
    h('input', { name: `cap-${id}`, inputMode: 'decimal', value: caps[id] ? (caps[id] / 100).toFixed(2).replace('.', ',') : '' })]);
  const submit = () => {
    const next = {};
    for (const [id, label, input] of inputs) {
      const text = input.value.trim();
      if (!text) continue;
      const value = c.parseAmount(text);
      if (value == null || value < 0) return say(`Controlla il tetto di "${label}": scrivi per esempio 150 oppure 150,50.`, true);
      if (value > 0) next[id] = value;
    }
    save(async () => db.put('profile', { ...await db.getProfile(), caps: next }), 'Tetti salvati.');
  };
  return card(`Tetti di spesa di ${MONTHS[state.month - 1].toLowerCase()}`,
    list.map((x) => {
      const bar = meter(x.spent / x.cap);
      if (x.level === 'over') bar.classList.add('over');
      return h('div', { className: 'cap' }, h('strong', {}, `${CATEGORY_ICONS[x.label] ?? ''} ${x.label}`), h('br'),
        `${eur(x.spent)} di ${eur(x.cap)} · ${capText(x)}`, bar);
    }),
    !list.length && h('p', { className: 'note' }, 'Nessun tetto impostato: scegli quanto vuoi spendere al mese per categoria.'),
    h('details', {}, h('summary', {}, 'Imposta i tetti'),
      h('p', { className: 'note' }, 'Importo massimo al mese. Lascia vuoto per non avere un tetto.'),
      inputs.map(([, label, input]) => row(averages.has(label) ? `${label} (in media ${eur(averages.get(label))})` : label, input)),
      h('button', { onclick: submit }, 'Salva i tetti')),
    h('p', { className: 'note' }, 'Il conto usa le uscite registrate: è aggiornato fino all\'ultimo estratto conto importato o all\'ultima spesa inserita.'));
}

function capWarning({ entries, profile }) {
  const over = c.capStatus(entries, today.getFullYear(), today.getMonth() + 1, profile.caps).filter((x) => x.level === 'over');
  return over.length > 0 && h('p', { className: 'warn' },
    `⚠ Tetto di spesa superato questo mese: ${over.map((x) => `${x.label} (+${eur(-x.left)})`).join(', ')}.`);
}

function movementsCard(entries) {
  const year = entries.filter((e) => isBank(e) && e.date.startsWith(`${state.year}-`));
  if (!year.length) return null;
  const month = select('bankMonth', MONTHS.map((t, i) => [i + 1, t]), state.month);
  month.addEventListener('change', () => { state.month = Number(month.value); render(); });
  const list = year.filter((e) => Number(e.date.slice(5, 7)) === state.month).sort((x, y) => y.date.localeCompare(x.date));
  return card(`Movimenti dalla banca (${year.length})`, row('Mese', month),
    list.length ? h('ul', { className: 'list' }, list.map((e) => {
      const category = select('category', categoryOptions, e.category);
      category.addEventListener('change', () => save(() => db.put('entries', { ...e, category: category.value }), 'Categoria aggiornata.'));
      return h('li', {},
        h('div', {}, h('strong', {}, `${dateIt(e.date)} · ${eur(e.amount)}`), h('br'), e.note, category),
        h('button', { className: 'ghost', onclick: () => confirm('Eliminare questo movimento?') && save(() => db.remove('entries', e.id), 'Voce eliminata.') }, 'Elimina'));
    })) : h('p', {}, 'Nessun movimento in questo mese.'));
}

async function readStatements(files, preview, saved) {
  if (!files.length) return;
  say('Leggo gli estratti conto…');
  const good = [], bad = [];
  for (const file of files) {
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      good.push({ file, bytes, ...parseStatement(await readPdfPages(bytes)) });
    } catch (e) { bad.push(`${file.name}: ${e.message}`); }
  }
  say('');
  const problems = bad.map((t) => h('p', { className: 'warn' }, t));
  if (!good.length) return preview.replaceChildren(...problems);
  const rules = (await db.getProfile()).bankRules;
  // lo stesso file scelto due volte non raddoppia le righe
  const rows = [...new Map(bankRows(good.flatMap((g) => g.movements), saved, rules).map((r) => [r.id, r])).values()];
  const known = new Set(saved.map((e) => e.id));
  const groups = new Map();
  for (const r of rows) {
    const g = groups.get(r.merchant) ?? { rows: [], total: 0, category: r.category };
    g.rows.push(r);
    g.total += r.amount;
    groups.set(r.merchant, g);
  }
  const ordered = [...groups].sort(([, x], [, y]) => (y.category === 'misc') - (x.category === 'misc') || y.total - x.total);
  const changed = {};
  const duplicates = rows.filter((r) => r.duplicate && !known.has(r.id));
  const also = h('input', { type: 'checkbox' });
  const confirmImport = () => save(async () => {
    for (const r of rows) {
      const category = changed[r.merchant] ?? r.category;
      if (!category || (r.duplicate && !known.has(r.id) && !also.checked)) {
        if (known.has(r.id)) await db.remove('entries', r.id);
        continue;
      }
      await db.put('entries', { id: r.id, type: 'expense', date: r.date, amount: r.amount, category, note: r.merchant });
    }
    const profile = await db.getProfile();
    await db.put('profile', { ...profile, bankRules: { ...profile.bankRules, ...changed } });
    for (const g of good) {
      const year = Number(g.movements.at(-1).date.slice(0, 4));
      await db.put('documents', { id: `estratto-banca-${g.movements[0].date}-${g.movements.at(-1).date}`, year, kind: 'Estratto conto bancario', name: g.file.name, mime: 'application/pdf', bytes: g.bytes });
    }
  }, 'Estratto conto salvato.');
  preview.replaceChildren(...problems,
    h('p', {}, `Uscite lette: ${rows.length}, per ${eur(rows.reduce((t, r) => t + r.amount, 0))}. Saldi controllati. Correggi le categorie e conferma: la scelta vale per tutti i movimenti dello stesso esercente e viene ricordata.`),
    duplicates.length > 0 && h('details', {}, h('summary', {}, `Già inserite a mano, escluse: ${duplicates.length}`),
      h('ul', {}, duplicates.map((r) => h('li', {}, `${dateIt(r.date)} · ${r.merchant} · ${eur(r.amount)}`))),
      h('label', { className: 'check' }, also, ' Importale lo stesso')),
    h('ul', { className: 'list' }, ordered.map(([merchant, g]) => {
      const category = select('merchant', [...categoryOptions, ['', 'Non registrare']], g.category);
      category.addEventListener('change', () => { changed[merchant] = category.value; });
      return h('li', {}, h('div', {}, h('strong', {}, merchant), h('br'), `${g.rows.length} mov. · ${eur(g.total)}`, category));
    })),
    h('button', { onclick: confirmImport }, 'Conferma e salva le uscite'));
}

async function readSlips(files, preview, saved) {
  say('Leggo i cedolini…');
  const good = [], bad = [];
  for (const file of files) {
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      good.push({ file, bytes, entry: parsePayslip(await readPdfText(bytes)) });
    } catch (e) { bad.push(`${file.name}: ${e.message}`); }
  }
  say('');
  good.sort((a, b) => a.entry.date.localeCompare(b.entry.date));
  markIncluded(good.map((g) => g.entry), saved);
  const describe = (e) => (e.type === 'school'
    ? `Netto ${eur(e.amount)} · imponibile ${eur(e.taxable)} · IRPEF ${eur(e.withheld)} · contributi ${eur(e.inps)}`
    : `Netto ${eur(e.net)} · lordo ${eur(e.gross)} · IRPEF ${eur(e.irpef)} · addizionali ${eur(e.addiz)} · contributi ${eur(e.inps)} · Espero ${eur(e.espero)}`
      + (e.acconto ? ` · acconto 730 ${eur(e.acconto)}` : '') + (e.rimb730 ? ` · rimborso 730 ${eur(e.rimb730)}` : ''));
  const twin = (e) => e.type === 'school' && saved.some((x) => x.type === 'school' && !x.id.startsWith('scuola-') && x.amount === e.amount);
  preview.replaceChildren(
    ...bad.map((t) => h('p', { className: 'warn' }, t)),
    good.length ? h('div', {},
      h('p', {}, `Controlla i numeri, poi conferma. Letti: ${good.length}.`),
      h('ul', { className: 'list' }, good.map(({ entry: e }) => h('li', {}, h('div', {},
        h('strong', {}, `${dateIt(e.date)} · ${e.note}`), h('br'), describe(e),
        e.type === 'school' && h('label', { className: 'check' },
          h('input', { type: 'checkbox', checked: e.included, onchange: (ev) => { e.included = ev.target.checked; } }),
          ' Già compreso nei totali NoiPA'),
        twin(e) && h('p', { className: 'warn' }, 'Hai già inserito a mano un compenso con lo stesso netto: eliminalo da "Voci" per non contarlo due volte.'))))),
      h('button', { onclick: () => save(async () => {
        for (const { file, bytes, entry } of good) {
          await db.put('entries', entry);
          await db.put('documents', { id: entry.id, year: Number(entry.date.slice(0, 4)), kind: 'Cedolino', name: file.name, mime: 'application/pdf', bytes });
        }
      }, `Cedolini salvati: ${good.length}.` + otherYears(good.map((g) => g.entry.date))) }, 'Conferma e salva')) : h('span'));
}

// Avvisa se i dati salvati finiscono in un anno diverso da quello aperto.
function otherYears(dates) {
  const years = [...new Set(dates.map((d) => Number(d.slice(0, 4))))].filter((y) => y !== state.year);
  return years.length ? ` Li trovi scegliendo in alto ${years.join(' e ')}.` : '';
}

// Un compenso della scuola è "già compreso" se i progressivi NoiPA lo contengono.
function markIncluded(batch, saved) {
  const ids = new Set(batch.map((e) => e.id));
  const known = [...saved.filter((e) => !ids.has(e.id)), ...batch.filter((e) => e.type === 'payslip')];
  const room = new Map();
  for (const e of batch.filter((x) => x.type === 'school')) {
    const year = Number(e.date.slice(0, 4));
    if (!room.has(year)) room.set(year, c.includedRoom(known, year));
    e.included = e.taxable <= room.get(year) + 2;
    if (e.included) room.set(year, room.get(year) - e.taxable);
  }
}

function viewDocumenti({ documents }) {
  const years = Array.from({ length: lastYear - 2025 }, (_, i) => [2026 + i, String(2026 + i)]);
  const docYear = select('docYear', years, state.year);
  const kind = select('kind', DOC_TYPES.map((t) => [t, t]));
  // Le certificazioni arrivano l'anno dopo quello a cui si riferiscono.
  kind.addEventListener('change', () => {
    const past = ['Certificazione Unica', 'Compenso sportivo'].includes(kind.value) && state.year === today.getFullYear() && state.year > 2026;
    docYear.value = past ? state.year - 1 : state.year;
  });
  const form = h('form', { onsubmit: (ev) => {
    ev.preventDefault();
    const data = new FormData(form);
    const files = form.elements.file.files;
    save(async () => {
      for (const file of files) {
        if (file.name.toLowerCase().endsWith('.xml')) { await storeEstratto(file); continue; }
        await db.put('documents', { id: crypto.randomUUID(), year: Number(data.get('docYear')), kind: data.get('kind'), name: file.name,
          mime: file.type, bytes: new Uint8Array(await file.arrayBuffer()) });
      }
    }, 'Documenti salvati.');
  } },
    row('Tipo', kind),
    row('Anno a cui si riferisce', docYear),
    row('File (PDF, foto o XML dell\'INPS)', h('input', { type: 'file', name: 'file', accept: 'application/pdf,image/*,.xml,text/xml,application/xml', multiple: true, required: true })),
    h('button', {}, 'Carica'));
  const list = documents.filter((d) => d.year === state.year).sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name));
  return [
    card('Carica documento', form, h('p', { className: 'note' }, 'I cedolini NoiPA si importano dalla scheda "Voci": i numeri vengono letti da soli e il PDF è salvato qui.')),
    card(`Documenti ${state.year}`, list.length ? h('ul', { className: 'list' }, list.map((d) => h('li', {},
      h('div', {}, h('strong', {}, d.kind), h('br'), d.name),
      h('span', {},
        h('button', { className: 'ghost', onclick: () => download(new Blob([d.bytes], { type: 'application/octet-stream' }), d.name) }, 'Scarica'),
        h('button', { className: 'ghost', onclick: () => confirm('Eliminare questo documento?') && save(() => db.remove('documents', d.id), 'Documento eliminato.') }, 'Elimina')),
    ))) : empty('🗂️', 'Ancora nessun documento per questo anno.')),
  ];
}

// Legge l'XML dell'INPS, aggiorna la pensione e archivia il file tra i documenti.
async function storeEstratto(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const inps = parseEstratto(new TextDecoder().decode(bytes));
  const current = await db.getProfile();
  await db.put('profile', { ...current, inps });
  await db.put('documents', { id: `estratto-inps-${inps.date}`, year: Number(inps.date.slice(0, 4)), kind: 'Estratto INPS', name: file.name, mime: 'text/xml', bytes });
}

async function importEstratto(file) {
  if (file) await save(() => storeEstratto(file), 'Estratto INPS importato.');
}

function estrattoCards(inps, months) {
  if (!inps) return [];
  const s = summarizeEstratto(inps);
  const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const service = [count(Math.floor(s.serviceDays / 360), 'anno', 'anni'), count(Math.floor((s.serviceDays % 360) / 30), 'mese', 'mesi'), count(s.serviceDays % 30, 'giorno', 'giorni')].join(', ');
  const check = baseUntil(inps, state.year, months);
  const gap = check && check.inps - check.base;
  return [
    card(`Estratto INPS del ${dateIt(inps.date)}`, h('div', { className: 'stats' },
      stat('Servizio nella scuola', service),
      stat('Accreditato dalla scuola, senza rivalutazione (stima)', eur(s.publicCredit)),
      stat(`Montante Gestione Separata${inps.separataYear ? ` al ${inps.separataYear}` : ''}`, eur(inps.separata))),
      (inps.separata > 0 || inps.private.length > 0) && h('p', { className: 'note' }, 'Hai contributi in più gestioni. Per sommarli alla pensione esiste il cumulo, gratuito: non serve fare nulla ora.'),
      s.notes > 0 && h('p', { className: 'warn' }, `${s.notes} periodi della scuola hanno una nota dell'INPS (di solito contratti sovrapposti). Falli controllare a un patronato.`)),
    card('Retribuzioni della scuola per anno', h('table', {},
      h('tr', {}, h('th', {}, 'Anno'), h('th', {}, 'Imponibile'), h('th', {}, 'Accredito 33%')),
      s.years.map(([y, pay]) => h('tr', {}, h('td', {}, String(y)), h('td', {}, eur(pay)), h('td', {}, eur(Math.round(pay * 0.33))))))),
    check && card(`Controllo ${state.year}`,
      h('p', {}, `Fino a ${MONTHS[check.month - 1].toLowerCase()}: nell'estratto ${eur(check.inps)}, nei tuoi cedolini ${eur(check.base)}.`),
      h('p', { className: Math.abs(gap) > check.inps * 0.01 ? 'warn' : '' }, Math.abs(gap) > check.inps * 0.01
        ? `Differenza di ${eur(Math.abs(gap))}. Può dipendere da pagamenti registrati in un mese diverso o da cedolini mancanti.`
        : 'I due dati coincidono, a meno di piccole differenze.')),
  ];
}

function simulationCard(profile) {
  if (!profile.inps) return card('Simulazione della pensione', h('p', {}, 'Carica l\'estratto conto INPS in XML per avere una stima.'));
  const start = c.simulationInput(profile.inps);
  const birth = h('input', { inputMode: 'numeric', value: profile.birthYear ?? '', placeholder: 'es. 1980', onchange: () => {
    const year = Number(birth.value);
    if (!(year >= 1950 && year <= 2010)) return say('Scrivi l\'anno di nascita, per esempio 1980.', true);
    save(async () => db.put('profile', { ...(await db.getProfile()), birthYear: year }), 'Salvato.');
  } });
  const ready = profile.birthYear && start.annual != null;
  const rates = [0, 0.005, 0.01];
  return card('Simulazione della pensione',
    h('p', { className: 'warn' }, 'È un ordine di grandezza, non una previsione: mancano decenni e le regole cambieranno.'),
    row('Anno di nascita', birth),
    start.annual == null && h('p', {}, 'Nell\'estratto non c\'è un anno completo di stipendio.'),
    ready && h('p', {}, 'Lordo al mese, per 13 mensilità, in euro di oggi:'),
    ready && h('table', {},
      h('tr', {}, h('th', {}, 'Età di uscita'), rates.map((r) => h('th', {}, `+${String(r * 100).replace('.', ',')}%`))),
      [67, 69, 71].map((age) => h('tr', {}, h('td', {}, `${age} anni (${profile.birthYear + age})`),
        rates.map((growth) => h('td', {}, eur(c.simulatePension({ ...start, birthYear: profile.birthYear, age, growth }).monthly).replace(/,\d\d/, '')))))),
    ready && h('p', { className: 'note' }, `Le colonne sono la rivalutazione del montante oltre l'inflazione ogni anno. Partenza: ${eur(start.montante)} accreditati finora, poi ${eur(start.annual)} l'anno (come nel ${start.year}), senza aumenti di stipendio. Coefficienti 2027-2028, che in futuro probabilmente caleranno. Non comprende Espero, altri lavori e futuri contributi sportivi. L'IRPEF va ancora tolta.`),
    ready && h('p', { className: 'note' }, 'L\'età per la pensione di vecchiaia è 67 anni e 1 mese nel 2027 e sale con la speranza di vita: per chi è giovane oggi sarà probabilmente più alta di 67.'));
}

function viewPensione({ entries, profile }) {
  const p = c.pension(entries, state.year);
  const saved = profile.inpsBase?.[state.year];
  const input = h('input', { inputMode: 'decimal', value: saved != null ? String(saved / 100).replace('.', ',') : '' });
  const compare = h('button', { onclick: () => {
    const value = input.value.trim() === '' ? null : c.parseAmount(input.value);
    if (input.value.trim() !== '' && value == null) return say('Controlla l\'importo: scrivi per esempio 30.000.', true);
    save(async () => {
      const current = await db.getProfile();
      await db.put('profile', { ...current, inpsBase: { ...current.inpsBase, [state.year]: value } });
    }, 'Salvato.');
  } }, 'Confronta');
  const diff = saved == null ? null : saved - p.base;
  return [
    card(`Pensione ${state.year}`, h('div', { className: 'stats' },
      stat('Accreditato nel conto pensione (stima)', eur(p.credit)),
      stat('Imponibile previdenziale', eur(p.base)),
      stat('Versato da te a Espero', eur(p.espero))),
      h('p', { className: 'note' }, 'L\'accredito è il 33% dell\'imponibile: una parte la trattengono a te (8,8%), il resto è a carico dello Stato. Non è l\'importo della futura pensione.'),
      p.withoutBase > 0 && h('p', { className: 'warn' }, `${p.withoutBase} cedolini inseriti a mano non hanno l'imponibile previdenziale: il totale è incompleto.`)),
    card('Mese per mese', h('table', {},
      h('tr', {}, h('th', {}, 'Mese'), h('th', {}, 'Imponibile'), h('th', {}, 'Accredito'), h('th', {}, 'Espero')),
      p.months.map((m, i) => h('tr', {}, h('td', {}, MONTHS[i].slice(0, 3)), h('td', {}, eur(m.base)), h('td', {}, eur(m.credit)), h('td', {}, eur(m.espero)))))),
    card('Estratto conto INPS',
      h('p', {}, 'Sul sito INPS, con SPID o CIE, apri l\'estratto conto contributivo, scaricalo in formato XML e caricalo qui.'),
      row('File XML', h('input', { type: 'file', accept: '.xml,text/xml,application/xml', onchange: (ev) => importEstratto(ev.target.files[0]) }))),
    ...estrattoCards(profile.inps, p.months),
    simulationCard(profile),
    !profile.inps && card('Confronto scritto a mano',
      h('p', {}, `Senza il file, scrivi qui la retribuzione imponibile del ${state.year} che leggi nell'estratto.`),
      row('Imponibile nell\'estratto', input), compare,
      diff != null && h('p', { className: Math.abs(diff) > p.base * 0.01 ? 'warn' : '' },
        Math.abs(diff) > p.base * 0.01 ? `Differenza di ${eur(Math.abs(diff))} (${diff > 0 ? 'in più' : 'in meno'} nell'INPS): controlla che ci siano tutti i cedolini.` : 'I due dati coincidono, a meno di piccole differenze.'),
      h('p', { className: 'note' }, 'Controlla anche che risultino i periodi di supplenza prima del ruolo e gli altri lavori: se mancano, si possono segnalare all\'INPS.')),
  ].filter(Boolean);
}

function viewProfilo({ profile }) {
  const form = h('form', { onsubmit: (ev) => {
    ev.preventDefault();
    const d = new FormData(form);
    const text = d.get('income').trim();
    const income = text === '' ? null : c.parseAmount(text);
    if (text !== '' && income == null) return say('Controlla il reddito: scrivi un importo come 25.000.', true);
    const days = Number(d.get('days'));
    const share = Number(d.get('share'));
    const rateText = d.get('comRate').trim();
    const comRate = rateText === '' ? null : c.parseAmount(rateText);
    if (rateText !== '' && (comRate == null || comRate > 120)) return say('Controlla l\'aliquota comunale: scrivi per esempio 0,6.', true);
    const exemptText = d.get('comExempt').trim();
    const comExempt = exemptText === '' ? null : c.parseAmount(exemptText);
    if (exemptText !== '' && comExempt == null) return say('Controlla la soglia di esenzione.', true);
    const taxes = { region: d.get('region'), comRate, comExempt };
    save(() => db.put('profile', { ...profile, ...taxes, id: 'me', contract: d.get('contract'), income, days, share }), 'Profilo salvato.');
  } },
    row('Contratto di affitto', select('contract', [['', 'Non lo so ancora'], ['libero', 'Canone libero (di solito 4+4)'], ['concordato', 'Canone concordato (di solito 3+2)']], profile.contract ?? '')),
    row('Reddito complessivo stimato dell\'anno', h('input', { name: 'income', inputMode: 'decimal', value: profile.income != null ? String(profile.income / 100).replace('.', ',') : '' })),
    row('Giorni dell\'anno in affitto', h('input', { type: 'number', name: 'days', min: 0, max: 365, value: profile.days ?? 365 })),
    row('La tua quota del contratto (%)', h('input', { type: 'number', name: 'share', min: 0, max: 100, step: 'any', required: true, value: profile.share ?? '' })),
    h('h2', {}, 'Addizionali'),
    row('Regione di residenza', select('region', [['', 'Scegli'], ['lombardia', 'Lombardia']], profile.region ?? '')),
    row('Aliquota comunale (%)', h('input', { name: 'comRate', inputMode: 'decimal', placeholder: 'es. 0,6', value: profile.comRate != null ? String(profile.comRate / 100).replace('.', ',') : '' })),
    row('Soglia di esenzione comunale (vuoto se non c\'è)', h('input', { name: 'comExempt', inputMode: 'decimal', value: profile.comExempt != null ? String(profile.comExempt / 100).replace('.', ',') : '' })),
    h('button', {}, 'Salva profilo'));

  const pwd = h('input', { type: 'password', autocomplete: 'off', placeholder: 'almeno 8 caratteri' });
  const file = h('input', { type: 'file', accept: '.json,application/json' });
  const password = () => { if (pwd.value.length < 8) throw new Error('La password deve avere almeno 8 caratteri.'); return pwd.value; };
  return [
    syncCard(),
    card('Affitto e addizionali', form, h('p', { className: 'note' }, 'Nel contratto: "art. 2, comma 1, L. 431/1998" indica il canone libero; "art. 2, comma 3" o un richiamo all\'accordo territoriale indica il concordato. Con due intestatari in parti uguali la quota è 50.')),
    card('Backup',
      h('p', {}, 'I dati sono solo in questo browser. Il backup serve a non perderli e a passarli tra Mac e iPhone. Se dimentichi la password il file non si può aprire.'),
      row('Password del backup', pwd),
      h('button', { onclick: () => save(async () => {
        const text = await exportBackup(await db.dump(), password());
        download(new Blob([text], { type: 'application/json' }), `fisco-backup-${new Date().toISOString().slice(0, 10)}.json`);
        localStorage.setItem('lastBackup', Date.now());
      }, 'Backup creato: controlla di averlo salvato.') }, 'Crea backup'),
      row('Ripristina da file', file),
      h('button', { className: 'ghost', onclick: () => save(async () => {
        if (!file.files[0]) throw new Error('Scegli prima il file di backup.');
        const data = await importBackup(await file.files[0].text(), pwd.value);
        if (!confirm('I dati presenti su questo dispositivo verranno sostituiti. Continuare?')) throw new Error('Ripristino annullato.');
        await db.replaceAll(data);
      }, 'Dati ripristinati.') }, 'Ripristina')),
  ];
}

// Cedolini importati con una versione precedente: rilegge dal PDF salvato i campi nuovi.
async function upgradePayslips({ entries, documents }) {
  for (const e of entries.filter((x) => x.id.startsWith('noipa-') && (x.stip === undefined || x.accCom === undefined || x.impAP === undefined || x.agev === undefined || x.baseInps === undefined))) {
    const doc = documents.find((d) => d.id === e.id);
    if (!doc) continue;
    try {
      Object.assign(e, parseNoipa(await readPdfText(doc.bytes)));
      await db.put('entries', e);
    } catch { /* resta com'è */ }
  }
}

const TABS = { andamento: ['Andamento', (data) => viewAndamento(data, state.year, { h, card, stat, eur, icons: CATEGORY_ICONS, upTo: recordedUpTo(data.entries) })], mese: ['Mese', viewMese], voci: ['Voci', viewVoci], documenti: ['Documenti', viewDocumenti], pensione: ['Pensione', viewPensione], dichiarazione: ['730', (data) => viewDichiarazione(data, state.year, { h, card, eur, dateIt, download, setCheck, setVerify, setYear })], guida: ['Guida', (data) => viewGuida(data, state.year, { h, card, eur, setYear })], rinnovi: ['Scadenze', (data) => viewRinnovi(data, todayIso(), { h, card, row, select, empty, eur, dateIt, parseAmount: c.parseAmount, download, say, saveReminders })], profilo: ['Profilo', viewProfilo] };

const todayIso = () => new Date().toLocaleDateString('sv');
function saveReminders(change, message) {
  save(async () => {
    const profile = await db.getProfile();
    await db.put('profile', { ...profile, reminders: change(profile.reminders ?? []) });
  }, message);
}

function setVerify(year, id, text) {
  const value = text.trim() === '' ? null : c.parseAmount(text);
  if (text.trim() !== '' && value == null) return say('Controlla l\'importo: scrivi per esempio 1.234,56.', true);
  save(async () => {
    const profile = await db.getProfile();
    await db.put('profile', { ...profile, verify: { ...profile.verify, [year]: { ...profile.verify?.[year], [id]: value } } });
  }, 'Salvato.');
}

function setCheck(key, value) {
  save(async () => {
    const profile = await db.getProfile();
    await db.put('profile', { ...profile, checks: { ...profile.checks, [key]: value } });
  }, 'Salvato.');
}

const ICONS = {
  mese: 'M4 6h16v14H4zM4 10h16M8 3v5M16 3v5',
  andamento: 'M4 20h16M7 16v-4M12 16V6M17 16v-7',
  voci: 'M12 5v14M5 12h14',
  documenti: 'M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6',
  pensione: 'M12 3l8 4H4zM6 10v7M12 10v7M18 10v7M4 21h16',
  dichiarazione: 'M5 4h14v17H5zM9 4V3h6v1M8 12l3 3 5-6',
  rinnovi: 'M12 21a8 8 0 100-16 8 8 0 000 16zM12 9v4l3 2M9 2h6',
  guida: 'M12 6C9 4 6 4 3 5v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1zM12 6v14',
  profilo: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c0-4 4-6 8-6s8 2 8 6',
  altro: 'M5 12h.01M12 12h.01M19 12h.01',
};
const MAIN_TABS = ['mese', 'andamento', 'voci', 'documenti'];

function icon(name) {
  const ns = 'http://www.w3.org/2000/svg';
  const root = document.createElementNS(ns, 'svg');
  root.setAttribute('viewBox', '0 0 24 24');
  root.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', ICONS[name]);
  if (name === 'altro') path.setAttribute('stroke-width', '3');
  root.append(path);
  return root;
}

// Quattro schede principali in barra; le altre stanno sotto "Altro".
function renderTabs() {
  const button = (k) => h('button', { className: k === state.tab ? 'on' : '', 'aria-current': k === state.tab ? 'page' : 'false',
    onclick: () => { state.tab = k; render(); window.scrollTo(0, 0); } }, icon(k), TABS[k][0]);
  const others = Object.keys(TABS).filter((k) => !MAIN_TABS.includes(k));
  const sheet = h('div', { className: 'sheet', hidden: true }, others.map(button));
  const more = h('button', { className: others.includes(state.tab) ? 'more on' : 'more', 'aria-expanded': 'false',
    onclick: () => { sheet.hidden = !sheet.hidden; more.setAttribute('aria-expanded', String(!sheet.hidden)); } }, icon('altro'), 'Altro');
  document.getElementById('tabs').replaceChildren(...MAIN_TABS.map(button), more, sheet);
}

document.addEventListener('click', (ev) => {
  const sheet = document.querySelector('nav .sheet');
  if (sheet && !sheet.hidden && !ev.target.closest('nav')) sheet.hidden = true;
});

async function render() {
  say('');
  const data = await db.dump();
  await upgradePayslips(data);
  renderTabs();
  const last = Number(localStorage.getItem('lastBackup'));
  const synced = Date.now() - (syncSettings()?.last ?? 0) < 7 * 864e5;
  const stale = !synced && (data.entries.length || data.documents.length) && Date.now() - last > 30 * 864e5;
  typing = false;
  document.getElementById('view').replaceChildren(
    ...(stale ? [h('p', { className: 'warn' }, 'Non hai un backup recente: crealo dalla scheda Profilo.')] : []),
    ...[state.tab === 'mese' && reminderWarning(data.profile, todayIso(), h), capWarning(data), ...TABS[state.tab][1](data)].filter(Boolean));
}

const year = document.getElementById('year');
year.append(...Array.from({ length: lastYear - 2025 }, (_, i) => h('option', { value: 2026 + i }, String(2026 + i))));
year.value = state.year;
year.addEventListener('change', () => setYear(Number(year.value)));

render().then(() => runSync()).catch(() => say('Non riesco ad aprire l\'archivio locale. Non usare la navigazione privata.', true));
document.getElementById('view').addEventListener('input', () => { typing = true; });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') runSync(); });
window.addEventListener('online', () => runSync());
navigator.storage?.persist?.();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
