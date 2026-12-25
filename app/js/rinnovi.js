// Scadenze e rinnovi personali: abbonamenti, assicurazione, contratti.
import { toIcs } from './scadenze.js';

export const REPEATS = { once: 'Una volta', monthly: 'Ogni mese', yearly: 'Ogni anno' };

// Prima data da oggi in poi. Il giorno resta quello scelto, o l'ultimo del mese se il mese è più corto.
export function nextDate({ date, repeat }, today) {
  if (date >= today || !['monthly', 'yearly'].includes(repeat)) return date;
  const [y, m, d] = date.split('-').map(Number);
  const step = repeat === 'yearly' ? 12 : 1;
  for (let n = step; ; n += step) {
    const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
    const next = new Date(Date.UTC(y, m - 1 + n, Math.min(d, last))).toISOString().slice(0, 10);
    if (next >= today) return next;
  }
}

export const daysLeft = (date, today) => Math.round((Date.parse(date) - Date.parse(today)) / 864e5);

// Elenco in ordine di data, con la prossima ricorrenza.
export function upcoming(reminders = [], today) {
  return reminders.map((r) => ({ ...r, next: nextDate(r, today) }))
    .map((r) => ({ ...r, days: daysLeft(r.next, today) }))
    .sort((a, b) => a.next.localeCompare(b.next));
}

const when = (days) => (days < 0 ? 'passata' : days === 0 ? 'oggi' : days === 1 ? 'domani' : `tra ${days} giorni`);

export function reminderWarning(profile, today, h) {
  const due = upcoming(profile.reminders, today).filter((r) => r.days >= 0 && r.days <= 30);
  return due.length > 0 && h('p', { className: 'warn' }, `⏰ In scadenza: ${due.map((r) => `${r.title} ${when(r.days)}`).join(', ')}.`);
}

export function viewRinnovi({ profile }, today, { h, card, row, select, empty, eur, dateIt, parseAmount, download, say, saveReminders }) {
  const list = upcoming(profile.reminders, today);
  const form = h('form', { onsubmit: (ev) => {
    ev.preventDefault();
    const data = new FormData(form);
    const text = data.get('amount').trim();
    const amount = text ? parseAmount(text) : null;
    if (text && amount == null) return say('Controlla l\'importo: scrivi per esempio 12,99.', true);
    saveReminders((all) => [...all, { id: crypto.randomUUID(), title: data.get('title').trim(), date: data.get('date'), repeat: data.get('repeat'), amount }], 'Scadenza salvata.');
  } },
    row('Cosa', h('input', { name: 'title', required: true, pattern: '.*\\S.*', placeholder: 'es. Rinnovo assicurazione' })),
    row('Data', h('input', { type: 'date', name: 'date', required: true })),
    row('Si ripete', select('repeat', Object.entries(REPEATS))),
    row('Importo (facoltativo)', h('input', { name: 'amount', inputMode: 'decimal', placeholder: '0,00' })),
    h('button', {}, 'Aggiungi'));
  const future = list.filter((r) => r.days >= 0);
  return [
    card('Scadenze e rinnovi', list.length ? h('ul', { className: 'list' }, list.map((r) => h('li', {},
      h('div', {}, h('strong', {}, r.title), h('br'), `${dateIt(r.next)} · ${when(r.days)}`,
        h('br'), h('span', { className: 'note' }, `${REPEATS[r.repeat] ?? REPEATS.once}${r.amount ? ` · ${eur(r.amount)}` : ''}`)),
      h('button', { className: 'ghost', onclick: () => confirm('Eliminare questa scadenza?') && saveReminders((all) => all.filter((x) => x.id !== r.id), 'Scadenza eliminata.') }, 'Elimina'),
    ))) : empty('⏰', 'Aggiungi abbonamenti, assicurazione, contratti: l\'app avvisa 30 giorni prima.'),
    future.length > 0 && h('button', { onclick: () => download(new Blob([toIcs(future.map((r) => ({ id: r.id, date: r.next, title: r.title, repeat: r.repeat, note: r.amount ? eur(r.amount) : '' })))], { type: 'text/calendar' }), 'rinnovi.ics') }, 'Aggiungi al calendario')),
    card('Nuova scadenza', form),
  ];
}
