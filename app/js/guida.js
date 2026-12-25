// Guida alla dichiarazione. Righi dalle istruzioni ufficiali del modello 730/2026.
import * as c from './calc.js';

const SOURCE = 'https://www.agenziaentrate.gov.it/portale/documents/d/guest/730_2026_istruzioni_-agg-28-05-2026';

export function viewGuida({ entries, profile }, year, { h, card, eur, setYear }) {
  if (year !== c.RULES.year) return [card('Guida',
    h('p', {}, `La guida riguarda la dichiarazione sui redditi ${c.RULES.year}, da presentare nel 2027.`),
    h('button', { onclick: () => setYear(c.RULES.year) }, `Vai ai redditi ${c.RULES.year}`))];
  const e = c.irpefEstimate(entries, year, profile);
  const health = c.healthDeduction(entries, year);
  const sport = c.sportStatus(entries, year);
  const known = !e.missing;
  const other = c.otherDeductions(entries, year);
  const open = (title, ...body) => h('details', {}, h('summary', {}, title), ...body);
  const p = (...t) => h('p', {}, ...t);
  const step = (title, ...body) => h('li', {}, h('div', {}, h('strong', {}, title), ...body));
  const row = (code, what, value) => h('tr', {}, h('td', {}, h('strong', {}, code), ' ', what), h('td', {}, value ?? ''));

  return [
    card('Le parole da sapere',
      open('Reddito complessivo', p('La somma dei redditi tassati con l\'IRPEF.', known ? ` Il tuo, stimato dai dati inseriti: ${eur(e.income)}.` : '')),
      open('Scaglioni', p('23% fino a 28.000 €, 33% fino a 50.000 €, 43% oltre. Ogni percentuale vale solo per la parte di reddito dentro quella fascia: passare al 33% non aumenta l\'imposta sui primi 28.000 €.')),
      open('Deduzione e detrazione', p('La deduzione toglie dal reddito (per esempio i contributi a Espero). La detrazione toglie dall\'imposta (per esempio il 19% delle spese sanitarie oltre 129,11 €).')),
      open('Ritenute, acconti, conguaglio', p('La ritenuta è l\'IRPEF trattenuta in busta. L\'acconto è un anticipo sull\'anno in corso. Il conguaglio è la differenza finale: rimborso o trattenuta.'))),
    card('I passi', h('ol', {},
      step('Fino al 31 dicembre', p('Paga in modo tracciabile le spese detraibili e conserva fatture e ricevute.')),
      step('Marzo: raccogli le Certificazioni Uniche', p('NoiPA, più quelle di scuola e associazioni se le emettono. Confrontale con la scheda 730.')),
      step('Dal 30 aprile (previsto): apri la precompilata', p('Sul sito dell\'Agenzia delle Entrate, con SPID o CIE.')),
      step('Controlla i familiari e i redditi', p('Devono esserci tutte le Certificazioni Uniche. Se ne manca una, aggiungila tu.')),
      step('Controlla le spese', p('La precompilata ha già molte spese sanitarie: confrontale con le tue e togli quelle rimborsate.')),
      step('Aggiungi quello che manca', p('Per esempio un bonifico extra a Espero.')),
      step('Verifica il risultato e invia', p('Scegli NoiPA, cioè il Ministero, come sostituto d\'imposta: rimborso o trattenuta arrivano in busta.')))),
    card('Dove stanno i tuoi numeri nel 730',
      h('table', {},
        row('C1-C3', 'redditi di lavoro dipendente (CU punto 1)', known ? eur(e.income) : ''),
        row('C9', 'IRPEF trattenuta (CU punto 21)', known ? eur(e.withheld) : ''),
        row('C10', 'addizionale regionale trattenuta (CU punto 22)'),
        row('C11-C13', 'addizionale comunale (CU punti 26, 27, 29)'),
        row('F1', 'acconti IRPEF già versati', known ? eur(e.advances) : ''),
        row('E1', 'spese sanitarie, importo pieno', health.eligible ? eur(health.eligible) : ''),
        other.rows.map((r) => row('E8-E10', `codice ${r.code}: ${r.label.toLowerCase()}`, eur(r.eligible))),
        row('E27', 'previdenza complementare: colonna 1 dalla CU (punto 412); colonna 2 il punto 413 più i bonifici diretti'),
        row('E71', 'affitto, codice 1 per il canone libero: solo se il reddito non supera 30.987,41 €')),
      sport.total > 0 && p(`Compensi sportivi (${eur(sport.total)}): vanno in C1-C3 con codice 8, per intero, anche se esenti fino a 15.000 €.`),
      h('p', { className: 'note' }, 'Gli importi sono stime dell\'app: nella dichiarazione valgono quelli delle Certificazioni Uniche. I righi sono del modello 730/2026 e nel 2027 possono cambiare. ',
        h('a', { href: SOURCE, target: '_blank', rel: 'noopener' }, 'Istruzioni ufficiali'))),
    card('Quando farti aiutare',
      p('Chiedi a un CAF se un numero non torna e non capisci perché, se ricevi una comunicazione dall\'Agenzia o se cambia la tua situazione (casa, mutuo, partita IVA, redditi esteri).')),
  ];
}
