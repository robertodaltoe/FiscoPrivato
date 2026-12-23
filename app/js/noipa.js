// Lettura del cedolino NoiPA. Il PDF viene letto nel browser e non lascia il dispositivo.
import { parseAmount } from './calc.js';

const MONTHS = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
const AMT = '(\\d{1,3}(?:\\.\\d{3})*,\\d{2})';

export function itemsToText(items) {
  const lines = [];
  for (const i of items.filter((x) => x.str.trim())) {
    const y = i.transform[5];
    let line = lines.find((l) => Math.abs(l.y - y) < 2);
    if (!line) lines.push((line = { y, items: [] }));
    line.items.push(i);
  }
  return lines.sort((a, b) => b.y - a.y)
    .map((l) => l.items.sort((a, b) => a.transform[4] - b.transform[4]).map((i) => i.str.trim()).join('   '))
    .join('\n');
}

export function parseNoipa(text) {
  const find = (re) => new RegExp(re, 'm').exec(text);
  const id = find('ID\\s+CEDOLINO:\\s*(\\w+)');
  const day = find('Valuta/Esigibilità:\\s*(\\d{1,2})\\s+(\\p{L}+)\\s+(\\d{4})'.replace('\\p{L}', '[A-Za-z]'));
  const totals = find(`Totale:\\s+${AMT}\\s+${AMT}`);
  const net = find(`Totale\\s+netto:\\s+${AMT}`);
  const month = day ? MONTHS.indexOf(day[2].toLowerCase()) + 1 : 0;
  if (!id || !month || !totals || !net) throw new Error('Il file non sembra un cedolino NoiPA.');

  const one = (label) => { const m = find(`${label}\\s+${AMT}`); return m ? parseAmount(m[1]) : 0; };
  const lines = (re) => text.split('\n').filter((l) => re.test(l))
    .reduce((t, l) => t + (parseAmount(new RegExp(`${AMT}\\s*$`).exec(l)?.[1]) ?? 0), 0);
  const [withheld, earned] = [parseAmount(totals[1]), parseAmount(totals[2])];
  if (earned - withheld !== parseAmount(net[1])) throw new Error('I totali del cedolino non tornano: inseriscilo a mano.');

  const ac = find(`Imponibile\\s+AC:\\s+${AMT}\\s+IRPEF\\s+AC:\\s+${AMT}`);
  const rimb730 = lines(/MOD\.\s?730 - RIMB/);
  const rata = find('RATA:\\s*([A-Za-z]+\\s+\\d{4}|[A-Za-z]+)');
  return {
    id: `noipa-${id[1]}`, type: 'payslip',
    date: `${day[3]}-${String(month).padStart(2, '0')}-${day[1].padStart(2, '0')}`,
    note: `NoiPA, ${rata?.[1].replace(/\s+/g, ' ') ?? ''}`.trim(),
    gross: earned - rimb730, net: parseAmount(net[1]),
    irpef: one('Totale ritenute fiscali al netto delle detrazioni'),
    addiz: lines(/800\/\w+.*ADDIZ/), accCom: lines(/800\/\w+.*ADDIZIONALE COMUNALE - ACCONTO/), inps: one('Totale ritenute previdenziali'),
    espero: lines(/800\/\w+.*ESPERO/), acconto: lines(/MOD\.\s?730 - .*ACCONTO IRPEF/), rimb730,
    stip: one('(?:^|\\s)Stipendio'), altri: one('(?:^|\\s)Altri\\s+assegni'),
    impAC: ac ? parseAmount(ac[1]) : 0, irpefAC: ac ? parseAmount(ac[2]) : 0,
  };
}

export async function readPdfText(bytes) {
  const pdfjs = await import('../vendor/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdf.worker.min.mjs', import.meta.url).href;
  const task = pdfjs.getDocument({ data: bytes.slice(), isEvalSupported: false });
  try {
    const pdf = await task.promise;
    const pages = [];
    for (let n = 1; n <= pdf.numPages; n++) pages.push(itemsToText((await (await pdf.getPage(n)).getTextContent()).items));
    return pages.join('\n');
  } finally {
    await task.destroy();
  }
}
