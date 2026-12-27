import { expect, test } from '@playwright/test';
test('two isolated devices exchange a private profile using a simulated storage service', async ({
  browser,
}) => {
  const blocks = new Map<string, Buffer>();
  let head: { version: number; blocks: string[] } | null = null;
  const devices = await Promise.all([browser.newContext(), browser.newContext()]);
  try {
    for (const [i, device] of devices.entries()) {
      await device.route('**/api/family?*', async (route) => {
        const req = route.request(),
          q = new URL(req.url()).searchParams;
        const id = q.get('id') ?? '';
        expect(q.get('profile')).toBe('home');
        switch (q.get('op')) {
          case 'put':
            blocks.set(id, req.postDataBuffer()!);
            return route.fulfill({ json: true });
          case 'read':
            return route.fulfill({ body: blocks.get(id)! });
          case 'commit': {
            const data = JSON.parse(req.postData()!);
            expect(data.version).toEqual(head?.version ?? 0);
            head = { blocks: data.blocks, version: data.version + 1 };
            return route.fulfill({ json: head });
          }
          default:
            return route.fulfill({ body: JSON.stringify(head), contentType: 'application/json' });
        }
      });
      const page = await device.newPage();
      await page.goto('/');
      const book = page.getByRole('button', { name: /Historia y reparto/ });
      await expect(book).toBeVisible({ timeout: 25000 });
      if (!i) {
        await book.click();
        await page.getByLabel('Protagonista').selectOption('mimi');
        await page.getByLabel('Cerrar historia').click();
      }
      await page.getByLabel('Ajustes de juego').click();
      await page.getByLabel(/Sincronizar con la cuenta familiar/).check();
      if (!i)
        await expect(page.locator('.family-panel')).toContainText('Sincronizado', {
          timeout: 15000,
        });
      else {
        await expect(page.locator('.family-panel')).toBeHidden({ timeout: 15000 });
        await book.click();
        await expect(page.getByLabel('Protagonista')).toHaveValue('mimi');
      }
    }
  } finally {
    await Promise.all(devices.map((d) => d.close()));
  }
});
