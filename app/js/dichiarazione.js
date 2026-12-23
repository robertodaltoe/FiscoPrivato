import * as c from './calc.js';
import { DEADLINES, toIcs, checklist } from './scadenze.js';

export function viewDichiarazione(data, year, ui) {
  const { h, card, eur, dateIt, download, setCheck } = ui;
  if (year !== c.RULES.year) return [card('Dichiarazione', h('p', {}, `Scadenze e documenti sono pronti solo per i redditi ${c.RULES.year}.`))];
  const today = new Date().toLocaleDateString('sv');
  const items = checklist(data, year);
  const e = c.irpefEstimate(data.entries, year, data.profile);
  const health = c.healthDeduction(data.entries, year);
  const other = c.otherDeductions(data.entries, year);
  const line = (label, value) => h('tr', {}, h('td', {}, label), h('td', {}, value));
  return [
    card('Scadenze', h('ul', { className: 'list' }, DEADLINES.map((d) => h('li', {}, h('div', {},
      h('strong', {}, `${dateIt(d.date)} · ${d.title}`), h('br'), d.note, d.date < today ? ' (passata)' : '')))),
      h('button', { onclick: () => download(new Blob([toIcs(DEADLINES.filter((d) => d.date >= today))], { type: 'text/calendar' }), 'scadenze-fiscali.ics') }, 'Aggiungi al calendario'),
      h('p', { className: 'note' }, 'Apri il file scaricato con Calendario: ogni scadenza ha un avviso 7 giorni prima. Le date del 2027 sono previste in base al calendario abituale, da confermare.')),
    card(`Documenti (${items.filter((i) => i.done).length} di ${items.length})`, h('ul', { className: 'list' }, items.map((i) => h('li', {},
      h('label', { className: 'check' },
        h('input', { type: 'checkbox', checked: i.done, disabled: i.fromFile, onchange: (ev) => setCheck(`${year}:${i.id}`, ev.target.checked) }),
        ' ', h('strong', {}, i.label), h('br'), h('span', { className: 'note' }, i.fromFile ? 'Caricato in Documenti.' : i.how)))))),
    card('Da confrontare con la precompilata',
      e.missing ? h('p', {}, e.missing) : h('table', {},
        line('Reddito da lavoro dipendente', eur(e.income)),
        line('IRPEF trattenuta', eur(e.withheld)),
        line('Acconti versati', eur(e.advances)),
        line('Spese sanitarie valide', eur(health.eligible)),
        other.rows.map((r) => line(r.label, eur(r.eligible))),
        line(e.balance > 0 ? 'Saldo stimato a debito' : 'Saldo stimato a credito', eur(Math.abs(e.balance)))),
      !e.missing && e.unknown > 0 && h('p', { className: 'warn' }, `Mancano ${eur(e.unknown)} netti di compensi senza imponibile: questi numeri sono incompleti.`),
      h('p', { className: 'note' }, 'Se la precompilata riporta cifre diverse, fa fede la Certificazione Unica: cerca la voce che non torna prima di inviare.')),
  ];
}
