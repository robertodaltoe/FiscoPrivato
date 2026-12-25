// Scadenze e documenti per la dichiarazione sui redditi 2026.
// Le date 2027 seguono il calendario abituale: vanno confermate dall'Agenzia delle Entrate.
export const DEADLINES = [
  { date: '2026-12-31', title: 'Ultimo giorno per versamenti deducibili 2026', note: 'Per esempio un versamento extra a Espero.' },
  { date: '2027-03-16', title: 'Certificazioni Uniche', note: 'Scarica quella di NoiPA e chiedi le altre (scuola, associazioni sportive).' },
  { date: '2027-04-30', title: 'Precompilata disponibile', note: 'Accedi con SPID o CIE e confronta i numeri con l\'app.' },
  { date: '2027-09-30', title: 'Scadenza invio 730', note: 'Meglio inviare entro giugno: il conguaglio in busta arriva prima.' },
  { date: '2027-10-25', title: 'Ultimo giorno per il 730 integrativo', note: 'Solo per correzioni a tuo favore.' },
];

const escapeText = (s) => s.replace(/[\\;,]/g, '\\$&').replace(/\n/g, '\\n');
// Le righe di un file ics non possono superare 75 byte.
function fold(line) {
  const bytes = (s) => new TextEncoder().encode(s).length;
  let out = '', current = '';
  for (const ch of line) {
    if (bytes(current + ch) > 74) { out += `${current}\r\n`; current = ' '; }
    current += ch;
  }
  return out + current;
}

// Il 27 di ogni mese, dopo lo stipendio.
export function monthlyReminder(today) {
  const [y, m, d] = today.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1 + (d > 27 ? 1 : 0), 27)).toISOString().slice(0, 10).replaceAll('-', '');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//fisco-app//IT', 'BEGIN:VEVENT', 'UID:mensile@fisco-app', `DTSTAMP:${first}T000000Z`,
    `DTSTART;VALUE=DATE:${first}`, 'RRULE:FREQ=MONTHLY', 'SUMMARY:Fisco: cedolino e backup',
    fold(`DESCRIPTION:${escapeText('Importa il cedolino, aggiungi le spese detraibili e crea il backup.')}`),
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Fisco: cedolino e backup', 'TRIGGER:PT18H', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n') + '\r\n';
}

export function toIcs(events) {
  const day = (d) => d.replaceAll('-', '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//fisco-app//IT'];
  for (const e of events) {
    lines.push('BEGIN:VEVENT', `UID:${e.id ?? day(e.date)}@fisco-app`, `DTSTAMP:${day(e.date)}T000000Z`, `DTSTART;VALUE=DATE:${day(e.date)}`,
      ...(e.repeat === 'monthly' ? ['RRULE:FREQ=MONTHLY'] : e.repeat === 'yearly' ? ['RRULE:FREQ=YEARLY'] : []),
      `SUMMARY:${escapeText(e.title)}`, `DESCRIPTION:${escapeText(e.note)}`,
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escapeText(e.title)}`, 'TRIGGER:-P7D', 'END:VALARM', 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}

export function checklist({ entries, documents, profile }, year) {
  const has = (type) => entries.some((e) => e.type === type && e.date.startsWith(`${year}-`));
  const doc = (kind) => documents.some((d) => d.year === year && d.kind === kind);
  const items = [
    { id: 'cu', label: 'Certificazione Unica NoiPA', how: 'Area riservata NoiPA, da marzo.', kind: 'Certificazione Unica' },
    has('school') && { id: 'school', label: 'Certificazione dei compensi della scuola', how: 'Chiedi in segreteria se li certifica la scuola o se sono già nella CU NoiPA.' },
    has('sport') && { id: 'sport', label: 'Certificazione dei compensi sportivi', how: 'Da ogni associazione o società.', kind: 'Compenso sportivo' },
    has('health') && { id: 'health', label: 'Fatture e scontrini sanitari', how: 'Con prova del pagamento tracciabile dove serve. Controlla anche il Sistema Tessera Sanitaria.' },
    has('other') && { id: 'other', label: 'Ricevute delle altre spese detraibili', how: 'Con la prova del pagamento tracciabile.', kind: 'Altra spesa detraibile' },
    { id: 'previous', label: 'Dichiarazione dell\'anno scorso', how: 'Serve per acconti e crediti.', kind: 'Dichiarazione precedente' },
    { id: 'espero', label: 'Comunicazione annuale Espero e ricevute dei versamenti extra', how: 'Area riservata del fondo.', kind: 'Fondo pensione' },
    { id: 'rent', label: 'Contratto di affitto registrato', how: 'Serve solo se il reddito complessivo non supera 30.987,41 €.', kind: 'Contratto di affitto' },
    { id: 'id', label: 'Documento d\'identità, tessera sanitaria e codici fiscali dei familiari', how: 'Per il quadro dei familiari.' },
  ].filter(Boolean);
  return items.map((i) => ({ ...i, fromFile: !!(i.kind && doc(i.kind)), done: !!(profile.checks?.[`${year}:${i.id}`] || (i.kind && doc(i.kind))) }));
}
