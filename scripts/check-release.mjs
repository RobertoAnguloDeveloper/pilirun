import assert from 'node:assert/strict';
import { chromium, devices } from 'playwright';

// Fixed verified domain. No tracing, credentials in URLs or personal saves.
const origin = process.argv.includes('--local') ? 'http://localhost:3188' : 'https://pilirun.vercel.app';
const invite = process.env.PILIRUN_INVITE;
assert.ok(invite);
const browser = await chromium.launch();
try {
  const context = await browser.newContext(devices['Pixel 5']);
  const page = await context.newPage();
  context.on('response', r => {
    if (r.status() >= 400) console.log(r.status(), new URL(r.url()).pathname);
  });
  const failures = [];
  let offline = false;
  context.on('requestfailed', r => {
    const path = new URL(r.url()).pathname;
    const error = r.failure()?.errorText;
    // The worker attempts an online navigation before serving its offline copy.
    if (offline && r.serviceWorker() && path === '/' && error === 'net::ERR_INTERNET_DISCONNECTED') return;
    if (error !== 'net::ERR_ABORTED') failures.push(path);
  });
  const first = await page.goto(origin);
  assert.equal(first.status(), 401);
  assert.equal(page.url(), origin + '/');
  const api = origin + '/api/family?op=head&profile=star';
  const head = () => context.request.post(api, { headers: { origin }, maxRedirects: 0 });
  assert.equal((await head()).status(), 403);
  assert.equal(await page.locator('form').getAttribute('action'), '/api/invite');
  console.log('OK · acceso anónimo denegado');
  await page.getByLabel('Invitación del adulto').fill(invite);
  await page.getByRole('button', { name: 'Autorizar este dispositivo' }).click();
  assert.equal((await head()).status(), 200);
  console.log('OK · autorización y consulta privada de Estrella');
  const story = page.getByRole('button', { name: /Historia y reparto/ });
  await story.waitFor();
  await page.locator('.arcade-hero-centerpiece.sunrise').waitFor();
  console.log('OK · menú');
  const timer = setInterval(async () => {
    const status = await page.getByRole('status').allTextContents().catch(() => []);
    console.log(status.join(' ').match(/Preparando \d+ %|Juego listo sin conexión|Descarga interrumpida|Descarga incompleta/)?.[0] ?? 'Esperando descarga');
  }, 15000);
  try {
    await page.getByText(/Juego listo sin conexión|interrumpida|incompleta/).waitFor({ timeout: 180000 });
  } finally {
    clearInterval(timer);
  }
  assert.ok(await page.getByText('Juego listo sin conexión').isVisible(), 'Descarga incompleta');
  // Simulate an outdated cached document in this isolated browser.
  await page.evaluate(async () => {
    const name = (await caches.keys()).find((key) => key.startsWith('pilirun-shell-'));
    if (!name) throw new Error('No hay caché de PiliRun');
    const cache = await caches.open(name);
    const entry = await cache.match('/');
    if (!entry) throw new Error('No hay portada en caché');
    await cache.put('/__qa_original', entry);
    await cache.put('/', new Response('<h1>Portada anterior</h1>', {
      headers: { 'Content-Type': 'text/html' },
    }));
  });
  await page.reload();
  await page.locator('.arcade-hero-centerpiece.sunrise').waitFor();
  await page.evaluate(async () => {
    const copy = await caches.match('/__qa_original');
    if (!copy) throw new Error('No hay copia para restaurar');
    const name = (await caches.keys()).find((key) => key.startsWith('pilirun-shell-'));
    if (!name) throw new Error('No hay caché para restaurar');
    const cache = await caches.open(name);
    await cache.put('/', copy);
    await cache.delete('/__qa_original');
  });
  console.log('OK · una portada antigua en caché no bloquea la nueva versión');
  const hero = page.getByRole('combobox', { name: 'Protagonista' });
  await story.click();
  const initial = await hero.inputValue();
  assert.notEqual(initial, 'kuro');
  await hero.selectOption('kuro');
  await page.getByLabel('Cerrar historia').click();
  await page.waitForTimeout(1500);
  offline = true;
  await context.setOffline(true);
  await page.reload();
  await story.click();
  await page.getByLabel('Protagonista').waitFor();
  console.log('OK · arranque y reparto sin conexión en Chromium móvil emulado');
  assert.equal(await hero.inputValue(), 'kuro');
  await hero.selectOption(initial);
  await page.getByLabel('Cerrar historia').click();
  await page.waitForTimeout(1500);
  await page.reload();
  await story.click();
  assert.equal(await hero.inputValue(), initial);
  assert.deepEqual(failures, []);
  console.log('OK · personaje conservado al recargar sin conexión');
} finally {
  await browser.close();
}
