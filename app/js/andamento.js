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

// Grafico a 12 mesi: una linea, oppure barre per una o più serie. Il valore si legge toccando un mese.
function chart({ h }, { series, kind, label, limits = [], describe }) {
  const all = series.flatMap((x) => x.values);
  const top = Math.max(...all, ...limits.map((l) => l.value), 1) * 1.08;
  const step = (W - LEFT - RIGHT) / 12;
  const x = (i) => LEFT + step * (i + 0.5);
  const y = (v) => H - BOTTOM - (v / top) * (H - TOP - BOTTOM);
  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': label });
  const unit = [500, 1000, 2000, 5000, 10000, 20000, 50000].find((u) => top / 100 / u <= 4) ?? 100000;
  for (let v = 0; v <= top / 100; v += unit) {
    root.append(svg('line', { class: 'grid', x1: LEFT, x2: W - RIGHT, y1: y(v * 100), y2: y(v * 100) }),
      svg('text', { x: LEFT - 4, y: y(v * 100) + 4, 'text-anchor': 'end' }, v >= 1000 ? `${String(v / 1000).replace('.', ',')}k` : String(v)));
  }
  const names = SHORT.map((m, i) => svg('text', { x: x(i), y: H - 5, 'text-anchor': 'middle' }, m));
  root.append(...names);
  for (const l of limits) {
    root.append(svg('line', { class: 'limit', x1: LEFT, x2: W - RIGHT, y1: y(l.value), y2: y(l.value) }),
      svg('text', { x: LEFT + 4, y: y(l.value) - 3 }, l.text));
  }
  const last = series[0].values.reduce((n, _, i) => (series.some((x) => x.values[i]) ? i : n), -1);
  if (kind === 'bar') {
    const w = (step - 6 - 2 * (series.length - 1)) / series.length;
    series.forEach((one, k) => one.values.forEach((v, i) => {
      if (v <= 0) return;
      const r = Math.min(3, y(0) - y(v), w / 2), x0 = LEFT + step * i + 3 + k * (w + 2);
      root.append(svg('path', { class: `bar s${k + 1}`, d: `M${x0} ${y(0)}V${y(v) + r}q0 ${-r} ${r} ${-r}h${w - 2 * r}q${r} 0 ${r} ${r}V${y(0)}z` }));
    }));
  } else if (last >= 0) {
    const shown = series[0].values.slice(0, last + 1);
    root.append(svg('path', { class: 'series', d: shown.map((v, i) => `${i ? 'L' : 'M'}${x(i)} ${y(v)}`).join('') }),
      svg('circle', { class: 'dot', cx: x(last), cy: y(shown[last]), r: 4 }));
  }
  const readout = h('p', { className: 'readout' });
  const show = (i) => {
    readout.textContent = `${SHORT[i]}: ${describe ? describe(i) : c.formatEuro(series[0].values[i])}`;
    names.forEach((n, j) => n.classList.toggle('on', i === j));
  };
  SHORT.forEach((_, i) => {
    const hit = svg('rect', { class: 'hit', x: LEFT + step * i, y: TOP, width: step, height: H - TOP });
    hit.addEventListener('pointerenter', () => show(i));
    hit.addEventListener('click', () => show(i));
    root.append(hit);
  });
  show(Math.max(last, 0));
  return h('div', {}, series.length > 1 && h('p', { className: 'legend' }, series.map((one, k) => h('span', { className: `s${k + 1}` }, one.name))), readout, root);
}

// Il reddito sulla scala degli scaglioni, con le soglie segnate.
function scale(income) {
  const end = Math.max(6000000, income * 1.1);
  const at = (v) => (v / end) * W;
  const root = svg('svg', { class: 'scale', viewBox: `0 0 ${W} 44`, role: 'img', 'aria-label': `Reddito ${c.formatEuro(income)} sulla scala degli scaglioni IRPEF` });
  root.append(svg('rect', { class: 'track', y: 8, width: W, height: 14, rx: 7 }),
    svg('rect', { class: 'fill', y: 8, width: Math.max(14, at(income)), height: 14, rx: 7 }));
  [[0, '23%'], [2800000, '33% da 28k'], [5000000, '43% da 50k']].forEach(([v, text], i) => {
    if (i) root.append(svg('line', { class: 'limit', x1: at(v), x2: at(v), y1: 2, y2: 28 }));
    root.append(svg('text', { x: i === 2 ? W : i ? at(v) + 3 : 0, y: 40, 'text-anchor': i === 2 ? 'end' : 'start' }, text));
  });
  return root;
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
  const { h, card, stat, eur, icons, upTo } = ui;
  // Senza le regole dell'anno restano entrate, uscite e reddito; niente scaglioni né imposte.
  const known = year === c.RULES.year;
  const months = c.trend(entries, year);
  const budget = c.budget(entries, year, upTo);
  const saved = c.savings(budget.months, upTo);
  const estimate = c.irpefEstimate(entries, year, profile);
  const income = estimate.missing ? months[11].taxable : estimate.income;
  const parts = c.brackets(income);
  const current = [...parts].reverse().find((p) => p.amount > 0) ?? parts[0];
  const gross = parts.reduce((t, p) => t + p.tax, 0);
  const annual = c.ral(entries, year);
  const pct = (r) => `${Math.round(r * 100)}%`;
  const paid = budget.months.filter((m) => m.income > 0);
  if (!income && !budget.income && !budget.out) return [card('Andamento', h('p', {}, 'Importa i cedolini dalla scheda "Voci" per vedere i grafici.'))];

  const top = budget.categories.slice(0, 6);
  const rest = budget.categories.slice(6).reduce((t, x) => t + x[1], 0);
  const rows = rest ? [...top, ['Altre categorie', rest, Math.round(rest / budget.counted)]] : top;
  const max = Math.max(...rows.map((x) => x[1]), 1);

  return [
    card(`Il tuo ${year}`,
      saved.count > 0 && h('div', { className: 'hero' }, h('span', {}, `Messo da parte in ${saved.count} ${saved.count === 1 ? 'mese' : 'mesi'}`),
        h('strong', { className: saved.left < 0 ? 'bad-text' : 'good' }, eur(saved.left)),
        saved.income > 0 && h('span', {}, `${pct(saved.left / saved.income)} delle entrate, in media ${eur(Math.round(saved.left / saved.count))} al mese`)),
      h('div', { className: 'stats' },
        stat('Entrate dell\'anno', eur(budget.income)),
        stat('Entrate medie al mese', paid.length ? eur(Math.round(budget.income / paid.length)) : '—'),
        saved.count > 0 && stat('Uscite medie al mese', eur(Math.round(saved.out / saved.count)))),
      saved.count > 0 && h('p', { className: 'note' }, 'Il risparmio conta solo i mesi in cui hai registrato uscite.')),

    card('Entrate e uscite', chart(ui, { kind: 'bar', label: 'Entrate e uscite mese per mese',
      series: [{ name: 'Entrate', values: budget.months.map((m) => m.income) }, { name: 'Uscite', values: budget.months.map((m, i) => (i < upTo ? m.out : 0)) }],
      describe: (i) => { const m = budget.months[i]; return m.out && i < upTo ? `entrate ${eur(m.income)}, uscite ${eur(m.out)}, resto ${eur(m.left)}` : `entrate ${eur(m.income)}`; } }),
      h('details', {}, h('summary', {}, 'Vedi i numeri'),
        h('table', {}, h('tr', {}, h('th', {}, 'Mese'), h('th', {}, 'Entrate'), h('th', {}, 'Uscite'), h('th', {}, 'Resto')),
          budget.months.map((m, i) => h('tr', {}, h('td', {}, SHORT[i]), h('td', {}, eur(m.income)), h('td', {}, i < upTo && m.out ? eur(m.out) : '—'), h('td', {}, i < upTo && m.out ? eur(m.left) : '—')))))),

    rows.length > 0 && card('Dove vanno i soldi', h('ul', { className: 'cats' }, rows.map(([label, total, avg]) => h('li', {},
      h('span', { className: 'icon', 'aria-hidden': 'true' }, icons[label] ?? '📦'),
      h('span', {}, label, h('small', {}, `${eur(avg)} al mese`)),
      h('span', { className: 'amount' }, eur(total)), meter(total / max))))),

    !known && card('La tua IRPEF', h('p', {}, `Scaglioni, imposta e addizionali del ${year} arrivano con l'aggiornamento delle regole.`)),
    known && income > 0 && card('La tua IRPEF',
      h('div', { className: 'stats' },
        stat('Reddito tassabile', eur(income)),
        stat('Scaglione', pct(current.rate)),
        estimate.missing ? stat('Aliquota media lorda', pct(gross / income)) : stat('IRPEF dovuta / reddito', pct(estimate.net / income)),
        stat('RAL (stipendio fisso annuo)', annual ? eur(annual) : '—')),
      scale(income),
      h('p', {}, current.to === Infinity ? 'Sei nello scaglione più alto.'
        : `Ti mancano ${eur(current.to - income)} di reddito per arrivare allo scaglione successivo.`,
      income > 2000000 && ` Sul prossimo reddito in più paghi circa il ${pct(c.marginalRate(income))} di IRPEF, perché salendo calano anche le detrazioni.`),
      h('table', {},
        parts.filter((p) => p.amount > 0).map((p) => h('tr', {}, h('td', {}, `${pct(p.rate)} su ${eur(p.amount)}`), h('td', {}, eur(p.tax)))),
        h('tr', { className: 'total' }, h('td', {}, 'IRPEF lorda'), h('td', {}, eur(gross))),
        !estimate.missing && h('tr', {}, h('td', {}, 'Detrazioni'), h('td', {}, `- ${eur(gross - estimate.net)}`)),
        !estimate.missing && h('tr', { className: 'total' }, h('td', {}, 'IRPEF dovuta'), h('td', {}, eur(estimate.net)))),
      h('p', { className: 'note' }, 'RAL: stipendio mensile per 13 più assegni fissi per 12, dall\'ultimo cedolino. Addizionali escluse: sono qui sotto.')),

    income > 0 && card('Reddito tassabile accumulato', chart(ui, { kind: 'line', label: 'Reddito tassabile accumulato mese per mese',
      series: [{ values: months.map((m) => m.taxable) }],
      limits: known ? [{ value: 2800000, text: '28.000: da qui 33%' }, ...(income > 4500000 ? [{ value: 5000000, text: '50.000: da qui 43%' }] : [])] : [] })),
    known && addizionaliCard(entries, profile, year, income, estimate.missing, ui),
  ].filter(Boolean);
}
