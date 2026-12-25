const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const root = path.join(__dirname, '../app');
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
(async () => {
  // icone generate una volta
  const browser = await chromium.launch();
  for (const size of [180, 192, 512]) {
    const file = path.join(root, `icons/icon-${size}.png`);
    if (fs.existsSync(file)) continue;
    const p = await browser.newPage({ viewport: { width: size, height: size } });
    await p.setContent(`<body style="margin:0;background:#1f5c4a;color:#fff;display:grid;place-items:center;height:100vh;font:bold ${size * 0.6}px system-ui">€</body>`);
    await p.screenshot({ path: file });
    await p.close();
  }
  const server = http.createServer((q, r) => {
    const f = path.join(root, q.url.split('?')[0] === '/' ? 'index.html' : q.url.split('?')[0]);
    if (!f.startsWith(root) || !fs.existsSync(f)) return r.writeHead(404).end();
    r.writeHead(200, { 'content-type': mime[path.extname(f)] || 'text/plain' }).end(fs.readFileSync(f));
  }).listen(0);
  const url = `http://localhost:${server.address().port}/`;
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true });
  const page = await ctx.newPage();
  await page.clock.setFixedTime(new Date('2026-12-28T12:00:00'));
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('dialog', (d) => d.accept());
  await page.goto(url);
  const tab = async (n) => {
    const b = page.locator('nav').getByRole('button', { name: n, exact: true });
    if (!(await b.isVisible())) await page.locator('nav').getByRole('button', { name: 'Altro' }).click();
    await b.click();
  };
  const msg = () => page.locator('#msg');
  const expectMsg = (t) => page.locator('#msg', { hasText: t }).waitFor({ timeout: 5000 });

  await tab('Voci');
  await page.locator('[name=date]').fill('2026-01-23');
  await page.locator('[name=gross]').fill('abc');
  await page.getByRole('button', { name: 'Salva' }).click();
  await expectMsg('Controlla il campo');
  for (const [k, v] of Object.entries({ gross: '2.500,00', net: '1.800,00', irpef: '400', addiz: '30', inps: '250', espero: '50' })) await page.locator(`[name=${k}]`).fill(v);
  await page.locator('[name=note]').fill('<script>alert(1)</script>');
  await page.getByRole('button', { name: 'Salva' }).click();
  await expectMsg('Voce salvata');
  assert((await page.locator('.list').innerText()).includes('<script>alert(1)</script>'));

  await tab('Documenti');
  await page.locator('[name=file]').setInputFiles({ name: 'cedolino.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 prova') });
  await page.getByRole('button', { name: 'Carica', exact: true }).click();
  await expectMsg('Documenti salvati');

  await tab('Profilo');
  await page.locator('[placeholder="almeno 8 caratteri"]').fill('prova-password');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Crea backup' }).click()]);
  const backup = fs.readFileSync(await dl.path());
  await expectMsg('Backup creato');
  await page.locator('input[type=file]').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: backup });
  await page.locator('[placeholder="almeno 8 caratteri"]').fill('sbagliata-123');
  await page.getByRole('button', { name: 'Ripristina', exact: true }).click();
  await expectMsg('Password errata');

  await tab('Voci');
  await page.getByRole('button', { name: 'Elimina' }).click();
  await expectMsg('Voce eliminata');
  await tab('Profilo');
  await page.locator('[placeholder="almeno 8 caratteri"]').fill('prova-password');
  await page.locator('input[type=file]').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: backup });
  await page.getByRole('button', { name: 'Ripristina', exact: true }).click();
  await expectMsg('Dati ripristinati');

  await tab('730');
  const [ics] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Aggiungi al calendario' }).click()]);
  assert(fs.readFileSync(await ics.path(), 'utf8').includes('BEGIN:VEVENT'));
  await page.getByRole('checkbox').last().check();
  await expectMsg('Salvato');
  await tab('Profilo');
  await page.locator('[name=share]').fill('100');
  await page.getByRole('button', { name: 'Salva profilo' }).click();
  await expectMsg('Profilo salvato');
  await tab('730');
  assert(await page.getByRole('checkbox').last().isChecked());
  await page.screenshot({ path: process.env.SHOT730, fullPage: true });
  await tab('Voci');
  await page.locator('select[name=type]').selectOption('expense');
  await page.locator('[name=date]').fill(new Date().toLocaleDateString('sv'));
  await page.locator('[name=amount]').fill('90');
  await page.locator('select[name=category]').first().selectOption('bar');
  await page.getByRole('button', { name: 'Salva', exact: true }).click();
  await expectMsg('Voce salvata');
  await tab('Mese');
  await page.getByText('Imposta i tetti').click();
  await page.locator('[name=cap-bar]').fill('50');
  await page.getByRole('button', { name: 'Salva i tetti' }).click();
  await expectMsg('Tetti salvati');
  await page.locator('.warn', { hasText: 'Tetto di spesa superato' }).waitFor();
  await page.screenshot({ path: process.env.SHOTT || '/dev/null', type: 'png', fullPage: true });
  await tab('Andamento');
  await page.getByText('Entrate e uscite', { exact: true }).waitFor();
  await tab('Guida');
  await page.getByText('Deduzione e detrazione').click();
  await page.getByText('Dove stanno i tuoi numeri').waitFor();
  await page.screenshot({ path: process.env.SHOTG || '/dev/null', type: 'png', fullPage: true });
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await ctx.setOffline(true);
  await page.reload();
  await page.locator('nav').getByRole('button', { name: 'Mese' }).click();
  await page.getByText('Totale 2026').waitFor();
  await page.locator('select[name=month]').selectOption('1');
  const text = await page.locator('main').innerText();
  assert(text.includes('1.800,00'), text);
  await page.screenshot({ path: process.env.SHOT, fullPage: true });
  assert.deepStrictEqual(errors, []);
  console.log('E2E OK');
  await browser.close(); server.close();
})().catch((e) => { console.error(e); process.exit(1); });
