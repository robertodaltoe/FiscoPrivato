import test from 'node:test';
import assert from 'node:assert/strict';
import { parseEstratto, summarizeEstratto, baseUntil } from '../app/js/estratto.js';

const gp = (dal, al, anni, mesi, giorni, pay, nota = '') => `<RigaContributiGestionePubblica><Dal>${dal}</Dal><Al>${al}</Al>
  <TipoDiContribuzione>Contratto a tempo determinato</TipoDiContribuzione>
  <AnniContribUtiliDiritto>${anni}</AnniContribUtiliDiritto><MesiContribUtiliDiritto>${mesi}</MesiContribUtiliDiritto><GiorniContribUtiliDiritto>${giorni}</GiorniContribUtiliDiritto>
  <RetribuzioneEuro>${pay}</RetribuzioneEuro>${nota}</RigaContributiGestionePubblica>`;
// Dati inventati, nella forma del file scaricato dal sito INPS.
const xml = `<?xml version="1.0"?><EstrattoConto>
<Aggiornamento><DataEmissioneEstratto><Giorno>05</Giorno><Mese>11</Mese><Anno>2026</Anno></DataEmissioneEstratto></Aggiornamento>
<RegimeGenerale><Contributi><RigaContributi><TipoContributo>Settimane</TipoContributo><ContributiUtiliDiritto>7</ContributiUtiliDiritto><RetribuzioneEuro>1000.0</RetribuzioneEuro></RigaContributi></Contributi></RegimeGenerale>
<RegimeParasubordinati><MontanteParasubordinati>
<RigaMontanteParasubordinati><Anno>2024</Anno><MontanteContributivo>500.0</MontanteContributivo></RigaMontanteParasubordinati>
<RigaMontanteParasubordinati><Anno>2025</Anno><MontanteContributivo>800.5</MontanteContributivo></RigaMontanteParasubordinati>
</MontanteParasubordinati></RegimeParasubordinati>
<GestionePubblica><ContributiGestionePubblica>
${gp('01/11/2025', '31/12/2025', 0, 4, 16, '1.000,00', '<Nota><Codice>C</Codice></Nota>')}
${gp('01/01/2026', '30/09/2026', 0, 9, 0, '20.000,50')}
</ContributiGestionePubblica></GestionePubblica></EstrattoConto>`;

test('legge date, retribuzioni e montante', () => {
  const e = parseEstratto(xml);
  assert.equal(e.date, '2026-11-05');
  assert.deepEqual(e.public.map((r) => [r.from, r.to, r.pay, r.note]),
    [['2025-11-01', '2025-12-31', 100000, 'C'], ['2026-01-01', '2026-09-30', 2000050, '']]);
  assert.equal(e.separata, 80050);
  assert.equal(e.separataYear, 2025);
  assert.deepEqual(e.private, [{ unit: 'Settimane', quantity: 7, pay: 100000 }]);
});

test('riassunto: il servizio non supera la durata del periodo', () => {
  const s = summarizeEstratto(parseEstratto(xml));
  assert.equal(s.serviceDays, 60 + 270);
  assert.equal(s.publicPay, 2100050);
  assert.equal(s.publicCredit, Math.round(2100050 * 0.33));
  assert.deepEqual(s.years, [[2025, 100000], [2026, 2000050]]);
  assert.equal(s.notes, 1);
});

test('confronto limitato ai mesi coperti dall\'estratto', () => {
  const months = Array.from({ length: 12 }, () => ({ base: 100 }));
  assert.deepEqual(baseUntil(parseEstratto(xml), 2026, months), { inps: 2000050, month: 9, base: 900 });
  assert.equal(baseUntil(parseEstratto(xml), 2027, months), null);
});

test('rifiuta un file diverso', () => {
  assert.throws(() => parseEstratto('<xml/>'), /estratto conto/);
});
