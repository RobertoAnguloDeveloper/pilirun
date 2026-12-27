import { createServer, request as forward } from 'node:http';
import { once } from 'node:events';
import { test, expect } from '@playwright/test';
test('mobile family story, local restore and offline assets', async ({
  page,
  context,
  browserName,
  baseURL,
}, info) => {
  // Windows WebKit can reject navigation before dispatching a service worker
  // fetch when setOffline is used. Disconnect the origin itself for this case.
  const offlineServer = createServer((req, res) => {
    const upstream = forward(new URL(req.url!, baseURL), { headers: req.headers }, (r) => {
      res.writeHead(r.statusCode ?? 500, r.headers);
      r.pipe(res);
    });
    upstream.on('error', () => res.destroy());
    req.pipe(upstream);
  });
  let origin = baseURL!;
  if (browserName === 'webkit') {
    offlineServer.listen(0, '127.0.0.1');
    await once(offlineServer, 'listening');
    const addr = offlineServer.address();
    if (!addr || typeof addr === 'string') throw Error('Missing test origin');
    origin = 'http://127.0.0.1:' + addr.port;
    offlineServer.unref();
  }
  try {
    test.setTimeout(110000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(origin);
    const button = page.getByRole('button', { name: /Historia y reparto/ });
    await expect(button).toBeVisible({ timeout: 25000 });
    await expect(page.getByText('Juego listo sin conexión')).toBeVisible({ timeout: 30000 });
    await page.screenshot({ path: info.outputPath('home.png'), scale: 'css' });
    await button.click();
    const hero = page.getByRole('combobox', { name: 'Protagonista' });
    await hero.selectOption('kuro');
    await expect(hero).toHaveValue('kuro');
    await page.getByLabel(/Ayuda ·/).check();
    await page.screenshot({ path: info.outputPath('cast.png'), scale: 'css' });
    await page.getByLabel('Cerrar historia').click();
    await page.getByLabel('Ajustes de juego').click();
    const file = page.waitForEvent('download');
    await page.getByText('Exportar copia privada').click();
    const path = await (await file).path();
    await page.getByLabel('Perfil en este equipo').selectOption('star');
    await expect(page.getByRole('heading', { name: 'A tu manera.' })).toBeHidden();
    await button.click();
    await expect(hero).toHaveValue('pili');
    await page.getByLabel('Cerrar historia').click();
    await page.getByLabel('Ajustes de juego').click();
    page.once('dialog', (d) => d.accept());
    await page.getByLabel('Recuperar copia de PiliRun').setInputFiles(path);
    await expect(button).toBeVisible({ timeout: 45000 });
    await expect(page.locator('.family-panel')).toBeHidden({ timeout: 45000 });
    await expect(page.getByText('Juego listo sin conexión')).toBeVisible({ timeout: 30000 });
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    if (browserName === 'webkit') {
      offlineServer.close();
      offlineServer.closeAllConnections();
      await expect(fetch(origin)).rejects.toThrow();
    } else await context.setOffline(true);
    await page.goto(origin + '/?installed=1');
    await button.click();
    await expect(hero).toHaveValue('kuro');
    await expect(page.getByLabel(/Ayuda ·/)).toBeChecked();
    await page.getByText('Jugar capítulo').click();
    await expect(page.getByText('El salto de la luz', { exact: false }).first()).toBeVisible();
    await page.getByRole('button', { name: '¡Comenzar Carrera!', exact: true }).click();
    await expect(page.locator('.game-canvas')).toBeVisible();
    expect(errors).toEqual([]);
  } finally {
    if (offlineServer.listening) {
      offlineServer.close();
      offlineServer.closeAllConnections();
    }
  }
});
test('cloud is closed without an invitation', async ({ request }) => {
  expect((await request.post('/api/family?op=head&profile=star')).status()).toBe(403);
});
