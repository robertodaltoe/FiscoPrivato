// Scheda Andamento: RAL, scaglione, grafici dell'anno e imposta per scaglione.
import * as c from './calc.js';

const SHORT = ['Gen', 'Feb', 'Mar', 'Apr', 'Mag', 'Giu', 'Lug', 'Ago', 'Set', 'Ott', 'Nov', 'Dic'];
const W = 340, H = 180, LEFT = 34, RIGHT = 6, TOP = 14, BOTTOM = 20;

function svg(tag, attrs = {}, text) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  if (text != null) el.textContent = text;
  return el;
}

// Grafico a 12 mesi con lettura del valore al tocco o al passaggio del mouse.
function chart({ h }, { values, kind, label, limits = [] }) {
  const top = Math.max(...values, ...limits.map((l) => l.value), 1) * 1.08;
  const step = (W - LEFT - RIGHT) / 12;
  const x = (i) => LEFT + step * (i + 0.5);
  const y = (v) => H - BOTTOM - (v / top) * (H - TOP - BOTTOM);
  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': label });
  const unit = [1000, 2000, 5000, 10000, 20000, 50000].find((u) => top / 100 / u <= 4) ?? 100000;
  for (let v = 0; v <= top / 100; v += unit) {
    root.append(svg('line', { class: 'grid', x1: LEFT, x2: W - RIGHT, y1: y(v * 100), y2: y(v * 100) }),
      svg('text', { x: LEFT - 4, y: y(v * 100) + 4, 'text-anchor': 'end' }, v >= 1000 ? `${v / 1000}k` : String(v)));
  }
  SHORT.forEach((m, i) => root.append(svg('text', { x: x(i), y: H - 5, 'text-anchor': 'middle' }, m)));
  for (const l of limits) {
    root.append(svg('line', { class: 'limit', x1: LEFT, x2: W - RIGHT, y1: y(l.value), y2: y(l.value) }),
      svg('text', { x: LEFT + 4, y: y(l.value) - 3 }, l.text));
  }
  if (kind === 'bar') {
    values.forEach((v, i) => {
      if (!v) return;
      const w = step - 6, r = Math.min(4, y(0) - y(v)), x0 = x(i) - w / 2;
      root.append(svg('path', { class: 'bar', d: `M${x0} ${y(0)}V${y(v) + r}q0 ${-r} ${r} ${-r}h${w - 2 * r}q${r} 0 ${r} ${r}V${y(0)}z` }));
    });
  } else {
    const last = values.reduce((n, v, i) => (v ? i : n), -1);
    const shown = values.slice(0, last + 1);
    if (shown.length) {
      root.append(svg('path', { class: 'series', d: shown.map((v, i) => `${i ? 'L' : 'M'}${x(i)} ${y(v)}`).join('') }),
        svg('circle', { class: 'dot', cx: x(last), cy: y(shown[last]), r: 4 }));
    }
  }
  const readout = h('p', { className: 'readout' }, 'Tocca un mese per vedere il valore.');
  values.forEach((v, i) => {
    const hit = svg('rect', { class: 'hit', x: LEFT + step * i, y: TOP, width: step, height: H - TOP });
    const show = () => { readout.textContent = `${SHORT[i]}: ${c.formatEuro(v)}`; };
    hit.addEventListener('pointerenter', show);
    hit.addEventListener('click', show);
    root.append(hit);
  });
  return h('div', {}, readout, root);
}

export function meter(ratio) {
  const root = svg('svg', { class: 'meter', viewBox: '0 0 100 10', preserveAspectRatio: 'none', 'aria-hidden': 'true' });
  root.append(svg('rect', { class: 'track', width: 100, height: 10 }), svg('rect', { class: 'fill', width: Math.min(1, ratio) * 100, height: 10 }));
  return root;
}

function addizionaliCard(entries, profile, year, income, partial, { h, card, stat, eur }) {
  const paid = entries.filter((e) => e.type === 'payslip' && e.date.startsWith(`${year}-`)).reduce((t, e) => t + (e.accCom || 0), 0);
  const a = c.addizionali(income, profile, paid);
  const title = `Addizionali: cosa ti tratterranno nel ${year + 1}`;
  if (a.total == null) return card(title, h('p', {}, 'Scegli la regione e scrivi l\'aliquota comunale nella scheda Profilo.'));
  const line = (label, value) => h('tr', {}, h('td', {}, label), h('td', {}, value));
  return card(title,
    h('div', { className: 'stats' }, stat('Totale stimato', eur(a.total))),
    h('table', {},
      line(`Regionale ${year}`, eur(a.regional)),
      line(`Comunale ${year}, saldo`, eur(a.balance)),
      line(`Comunale ${year + 1}, acconto 30%`, eur(a.advance))),
    h('p', { className: 'note' }, `Comunale ${year} totale ${eur(a.municipal)}, meno ${eur(paid)} di acconto già trattenuto. Di solito escono a rate in busta fino a novembre: circa ${eur(Math.round(a.total / 9))} al mese su 9 rate.`,
      partial ? ' Calcolo provvisorio: l\'anno non è completo.' : ''));
}

export function viewAndamento({ entries, profile }, year, ui) {
  const { h, card, stat, eur } = ui;
  if (year !== c.RULES.year) return [card('Andamento', h('p', {}, `Le regole caricate valgono solo per il ${c.RULES.year}.`))];
  const months = c.trend(entries, year);
  const estimate = c.irpefEstimate(entries, year, profile);
  const income = estimate.missing ? months[11].taxable : estimate.income;
  const parts = c.brackets(income);
  const current = [...parts].reverse().find((p) => p.amount > 0) ?? parts[0];
  const gross = parts.reduce((t, p) => t + p.tax, 0);
  const annual = c.ral(entries, year);
  const pct = (r) => `${Math.round(r * 100)}%`;
  if (!income && !months.some((m) => m.net)) return [card('Andamento', h('p', {}, 'Importa i cedolini dalla scheda "Voci" per vedere i grafici.'))];
  return [
    card(`Il tuo ${year}`,
      h('div', { className: 'stats' },
        stat('RAL (stipendio fisso annuo)', annual ? eur(annual) : '—'),
        stat('Reddito tassabile', eur(income)),
        stat('Scaglione IRPEF', pct(current.rate)),
        estimate.missing ? stat('Aliquota media lorda', income ? pct(gross / income) : '—') : stat('IRPEF dovuta / reddito', pct(estimate.net / income))),
      h('p', { className: 'note' }, 'RAL: stipendio mensile per 13 più assegni fissi per 12, dall\'ultimo cedolino. Esclude progetti e arretrati.'),
      income > 2000000 && h('p', {}, `Sul prossimo reddito in più paghi circa il ${pct(c.marginalRate(income))} di IRPEF, perché salendo calano anche le detrazioni.`)),
    card('Reddito tassabile accumulato', chart(ui, { kind: 'line', label: 'Reddito tassabile accumulato mese per mese',
      values: months.map((m) => m.taxable),
      limits: [{ value: 2800000, text: '28.000: da qui 33%' }, ...(income > 4500000 ? [{ value: 5000000, text: '50.000: da qui 43%' }] : [])] })),
    card('Netto incassato ogni mese', chart(ui, { kind: 'bar', label: 'Netto incassato mese per mese', values: months.map((m) => m.net) }),
      h('p', { className: 'note' }, 'Stipendi, compensi della scuola e sportivi. Esclusi rimborsi spese e rimborso 730.'),
      h('details', {}, h('summary', {}, 'Vedi i numeri'),
        h('table', {}, h('tr', {}, h('th', {}, 'Mese'), h('th', {}, 'Netto'), h('th', {}, 'Tassabile accumulato')),
          months.map((m, i) => h('tr', {}, h('td', {}, SHORT[i]), h('td', {}, eur(m.net)), h('td', {}, eur(m.taxable))))))),
    card('Quanto paghi su ogni scaglione',
      parts.map((p) => h('div', {},
        h('strong', {}, `${pct(p.rate)} · ${p.to === Infinity ? 'oltre 50.000 €' : `da ${eur(p.from)} a ${eur(p.to)}`}`),
        h('div', {}, `${eur(p.amount)} di reddito → ${eur(p.tax)} di IRPEF`),
        meter(p.amount / (p.to === Infinity ? Math.max(p.amount, 1) : p.to - p.from)))),
      h('table', {},
        h('tr', {}, h('td', {}, 'IRPEF lorda'), h('td', {}, eur(gross))),
        !estimate.missing && h('tr', {}, h('td', {}, 'Detrazioni'), h('td', {}, `- ${eur(gross - estimate.net)}`)),
        !estimate.missing && h('tr', {}, h('td', {}, 'IRPEF dovuta'), h('td', {}, eur(estimate.net)))),
      h('p', { className: 'note' }, 'Addizionali regionale e comunale escluse: sono qui sotto.')),
    addizionaliCard(entries, profile, year, income, estimate.missing, ui),
  ];
}
