// Due dispositivi (contesti separati) e un GitHub simulato.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const root = path.join(__dirname, '../app');
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const files = new Map();
let version = 0, isPrivate = true;

async function github(route) {
  const req = route.request();
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,PUT' };
  const reply = (status, body = {}) => route.fulfill({ status, headers: cors, contentType: 'application/json', body: JSON.stringify(body) });
  if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
  const [, name] = new URL(req.url()).pathname.match(/\/contents\/(.+)$/) ?? [];
  if (!name) return reply(200, { private: isPrivate });
  const file = files.get(name);
  if (req.method() === 'GET') return file ? reply(200, { sha: file.sha, content: file.content }) : reply(404);
  const body = req.postDataJSON();
  if ((file?.sha) !== body.sha) return reply(422);
  files.set(name, { sha: String(++version), content: body.content });
  return reply(200);
}

(async () => {
  const server = http.createServer((q, r) => {
    const f = path.join(root, q.url.split('?')[0] === '/' ? 'index.html' : q.url.split('?')[0]);
    if (!fs.existsSync(f)) return r.writeHead(404).end();
    r.writeHead(200, { 'content-type': mime[path.extname(f)] || 'text/plain' }).end(fs.readFileSync(f));
  }).listen(0);
  const browser = await chromium.launch();
  const errors = [];
  const device = async () => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
    await context.route('https://api.github.com/**', github);
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && !m.text().startsWith('Failed to load resource') && errors.push(m.text()));
    page.on('dialog', (d) => d.accept());
    await page.goto(`http://localhost:${server.address().port}/`);
    await page.waitForSelector('#view section');
    page.tab = async (n) => {
      const b = page.locator('nav').getByRole('button', { name: n, exact: true });
      if (!(await b.isVisible())) await page.locator('nav').getByRole('button', { name: 'Altro' }).click();
      await b.click();
      // il disegno della scheda è asincrono: si aspetta quello nuovo
      await page.waitForTimeout(400);
    };
    page.msg = (t) => page.locator('#msg', { hasText: t }).waitFor({ timeout: 15000 }).catch(async (e) => { console.log('MSG:', await page.locator('#msg').innerText(), errors, [...files.keys()]); throw e; });
    page.addExpense = async (note, amount) => {
      await page.tab('Voci');
      await page.locator('select[name=type]').selectOption('expense');
      await page.locator('[name=date]').fill('2026-12-10');
      await page.locator('[name=amount]').fill(amount);
      await page.locator('[name=note]').fill(note);
      await page.getByRole('button', { name: 'Salva', exact: true }).click();
      await page.msg('Voce salvata');
    };
    page.enable = async (password) => {
      await page.tab('Profilo');
      await page.locator('[name=syncRepo]').fill('https://github.com/prova/fisco-dati');
      await page.locator('[name=syncToken]').fill('chiave-finta');
      await page.locator('[name=syncPassword]').fill(password);
      await page.getByRole('button', { name: 'Attiva la sincronizzazione' }).click();
    };
    page.syncNow = async () => {
      await page.tab('Profilo');
      await page.getByRole('button', { name: 'Sincronizza ora' }).click();
      await page.msg('Sincronizzato.');
    };
    page.list = async () => { await page.tab('Voci'); return page.locator('#view .list').first().innerText().catch(() => ''); };
    return page;
  };

  const mac = await device();
  await mac.addExpense('spesa dal mac', '10');
  await mac.tab('Documenti');
  await mac.locator('[name=file]').setInputFiles({ name: 'ricevuta.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 prova') });
  await mac.getByRole('button', { name: 'Carica', exact: true }).click();
  await mac.msg('Documenti salvati');

  isPrivate = false;
  await mac.enable('password-lunga-1');
  await mac.msg('pubblico');
  assert.equal(files.size, 0);
  isPrivate = true;
  await mac.enable('password-lunga-1');
  await mac.msg('Sincronizzazione attivata');
  assert.equal(files.size, 2); // dati e un documento

  const phone = await device();
  await phone.addExpense('spesa dal telefono', '20');
  await phone.enable('password-sbagliata');
  await phone.msg('Password errata');
  await phone.enable('password-lunga-1');
  await phone.msg('Sincronizzazione attivata');
  let list = await phone.list();
  assert(list.includes('spesa dal mac') && list.includes('spesa dal telefono'), list);
  await phone.tab('Documenti');
  assert((await phone.locator('#view').innerText()).includes('ricevuta.pdf'));

  await mac.syncNow();
  assert((await mac.list()).includes('spesa dal telefono'));

  // eliminazione sul telefono: si propaga da sola, senza premere nulla
  await phone.tab('Voci');
  await phone.locator('#view .list li', { hasText: 'spesa dal mac' }).getByRole('button', { name: 'Elimina' }).click();
  await phone.msg('Voce eliminata');
  await phone.waitForTimeout(7000);
  await mac.syncNow();
  list = await mac.list();
  assert(!list.includes('spesa dal mac') && list.includes('spesa dal telefono'), list);

  for (const f of files.values()) assert(!Buffer.from(f.content, 'base64').toString().includes('ricevuta'));
  await mac.tab('Profilo');
  await mac.screenshot({ path: process.env.SHOTS || '/dev/null', type: 'png' });
  await mac.getByRole('button', { name: 'Disattiva' }).click();
  await mac.msg('disattivata');
  assert.deepStrictEqual(errors, []);
  console.log('E2E SYNC OK');
  await browser.close(); server.close();
})().catch((e) => { console.error(e); process.exit(1); });
