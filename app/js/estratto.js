// Legge l'estratto conto contributivo scaricato in XML dal sito INPS. I dati anagrafici non vengono letti.
const blocks = (xml, tag) => [...xml.matchAll(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'g'))].map((m) => m[1]);
const text = (xml, tag) => (blocks(xml, tag)[0] || '').trim();
const cents = (s) => Math.round(Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s) * 100) || 0;
const iso = (d) => d.split('/').reverse().join('-');

export function parseEstratto(xml) {
  if (!xml.includes('<EstrattoConto>')) throw new Error('Non è un estratto conto INPS in formato XML.');
  const d = text(xml, 'DataEmissioneEstratto');
  const montanti = blocks(xml, 'RigaMontanteParasubordinati')
    .map((r) => ({ year: Number(text(r, 'Anno')), value: cents(text(r, 'MontanteContributivo')) }))
    .sort((a, b) => a.year - b.year);
  return {
    date: `${text(d, 'Anno')}-${text(d, 'Mese')}-${text(d, 'Giorno')}`,
    public: blocks(xml, 'RigaContributiGestionePubblica').map((r) => ({
      from: iso(text(r, 'Dal')), to: iso(text(r, 'Al')), pay: cents(text(r, 'RetribuzioneEuro')),
      days: 360 * Number(text(r, 'AnniContribUtiliDiritto')) + 30 * Number(text(r, 'MesiContribUtiliDiritto')) + Number(text(r, 'GiorniContribUtiliDiritto')),
      note: text(text(r, 'Nota'), 'Codice'),
    })).sort((a, b) => a.from.localeCompare(b.from)),
    private: blocks(xml, 'RigaContributi').map((r) => ({
      unit: text(r, 'TipoContributo'), quantity: Number(text(r, 'ContributiUtiliDiritto')), pay: cents(text(r, 'RetribuzioneEuro')),
    })),
    separata: montanti.at(-1)?.value || 0,
    separataYear: montanti.at(-1)?.year || null,
  };
}

// Durata di un periodo con mesi di 30 giorni, come conta l'INPS.
function span(from, to) {
  const [a, b] = [from, to].map((s) => s.split('-').map(Number));
  const last = new Date(Date.UTC(b[0], b[1], 0)).getUTCDate();
  return (b[0] - a[0]) * 360 + (b[1] - a[1]) * 30 + (b[2] === last ? 30 : b[2]) - a[2] + 1;
}

export function summarizeEstratto(e) {
  const years = new Map();
  for (const r of e.public) {
    const y = Number(r.from.slice(0, 4));
    years.set(y, (years.get(y) || 0) + r.pay);
  }
  const publicPay = e.public.reduce((t, r) => t + r.pay, 0);
  return {
    years: [...years], publicPay, publicCredit: Math.round(publicPay * 0.33),
    serviceDays: e.public.reduce((t, r) => t + Math.min(r.days, span(r.from, r.to)), 0),
    notes: e.public.filter((r) => r.note).length,
  };
}

export function baseUntil(e, year, months) {
  const rows = e.public.filter((r) => r.from.startsWith(String(year)));
  if (!rows.length) return null;
  const month = Math.max(...rows.map((r) => Number(r.to.slice(5, 7))));
  return { inps: rows.reduce((t, r) => t + r.pay, 0), month, base: months.slice(0, month).reduce((t, m) => t + m.base, 0) };
}
