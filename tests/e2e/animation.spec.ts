import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test('custom animation review, reorder, replace and individual save survive reload', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.getByRole('button', { name: /Vamos a correr|JUGAR AHORA/i })).toBeEnabled({ timeout: 30000 });
  await page.getByRole('button', { name: 'Personajes', exact: true }).click();
  await page.getByRole('button', { name: /Nuevo personaje/ }).click();
  await page.getByRole('button', { name: /Generador SVG\/PNG/i }).click();
  await page.getByLabel('Nombre del personaje').fill('Frames QA');
  const editor = page.getByRole('region', { name: 'Editor de animaciones para niños' });
  const upload = editor.getByLabel('Añadir fotograma', { exact: true });
  const sprite = (color: string) => ({
    name: 'frame.svg',
    mimeType: 'image/svg+xml',
    buffer: Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="100"><rect x="30" y="10" width="20" height="60" fill="${color}"/></svg>`,
    ),
  });
  await upload.setInputFiles(sprite('#ff0000'));
  await expect(editor.getByRole('button', { name: 'Foto número 1', exact: true })).toBeVisible();
  await upload.setInputFiles(sprite('#0000ff'));
  const frames = editor.locator('.kid-filmstrip-track img');
  await expect(frames).toHaveCount(2);
  const original = await frames.evaluateAll((images) =>
    images.map((image) => image.getAttribute('src')),
  );
  await editor.getByRole('button', { name: 'Mover antes', exact: true }).click();
  await expect(frames.first()).toHaveAttribute('src', original[1]!);
  await editor.locator('.kid-advanced-summary').click();
  await editor.locator('.kid-advanced-content input[type="file"]').setInputFiles(sprite('#00ff00'));
  await expect(frames.first()).not.toHaveAttribute('src', original[1]!);
  await editor.getByRole('button', { name: 'Foto número 1', exact: true }).click();
  // The padded sprite's opaque feet finish at the preview's ground boundary.
  await expect
    .poll(() =>
      editor.locator('canvas').evaluate((canvas: HTMLCanvasElement) => {
        const ctx = canvas.getContext('2d')!;
        const feet = ctx.getImageData(80, 144, 1, 1).data;
        const below = ctx.getImageData(80, 146, 1, 1).data;
        return feet[1] > 200 && feet[0] < 20 && below[3] === 0;
      }),
    )
    .toBe(true);
  await editor.getByLabel('Altura de apoyo de los pies (%):').fill('70');
  for (let i = 0; i < 5; i++) {
    await editor.getByRole('button', { name: /Más grande/ }).click();
  }
  await expect(editor.locator('.kid-size-label')).toContainText('150%');
  await editor.getByRole('button', { name: /Guardar animación de Correr/ }).click();
  await expect(
    page.getByText('Animación guardada. Los otros movimientos conservan su secuencia.'),
  ).toBeVisible();
  const saved = await frames.first().getAttribute('src');
  // Keep a draft change in Correr; saving Saltar must not persist it.
  await editor.getByRole('button', { name: 'Mover después', exact: true }).click();
  await editor.getByRole('tab', { name: /Saltar/ }).click();
  await upload.setInputFiles(sprite('#ffff00'));
  await editor.getByRole('button', { name: /Guardar animación de Saltar/ }).click();
  await expect(
    page.getByText('Animación guardada. Los otros movimientos conservan su secuencia.'),
  ).toBeVisible();
  for (const [tabName, saveLabel] of [
    ['Parado', 'Parado'],
    ['Deslizar', 'Deslizar'],
  ]) {
    await editor.getByRole('tab', { name: new RegExp(tabName) }).click();
    await upload.setInputFiles(sprite('#ff00ff'));
    await editor.getByRole('button', { name: new RegExp(`Guardar animación de ${saveLabel}`) }).click();
    await expect(
      page.getByText('Animación guardada. Los otros movimientos conservan su secuencia.'),
    ).toBeVisible();
  }
  await page.reload();
  await expect(page.getByRole('button', { name: /Vamos a correr|JUGAR AHORA/i })).toBeEnabled({ timeout: 30000 });
  await page.getByRole('button', { name: 'Personajes', exact: true }).click();
  await page.getByRole('button', { name: 'Editar Frames QA', exact: true }).click();
  await expect(frames).toHaveCount(2);
  await expect(frames.first()).toHaveAttribute('src', saved!);
  await expect(editor.locator('.kid-size-label')).toContainText('150%');
  await editor.getByRole('button', { name: 'Foto número 2', exact: true }).click();
  await expect(editor.locator('.kid-size-label')).toContainText('100%');
  await editor.getByRole('button', { name: 'Foto número 1', exact: true }).click();
  await editor.locator('.kid-advanced-summary').click();
  await expect(editor.getByLabel('Altura de apoyo de los pies (%):')).toHaveValue('70');
  for (const tabName of ['Parado', 'Deslizar', 'Saltar']) {
    await editor.getByRole('tab', { name: new RegExp(tabName) }).click();
    await expect(frames).toHaveCount(1);
  }
  await editor.getByRole('tab', { name: /Correr/ }).click();
  await editor.getByRole('heading', { name: /Crea cómo se mueve tu personaje/ }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'test-results/animation-editor-desktop.png', fullPage: true });
  const accessibility = await new AxeBuilder({ page }).include('.kid-animation-editor').analyze();
  expect(accessibility.violations).toEqual([]);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await editor.getByRole('heading', { name: /Crea cómo se mueve tu personaje/ }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'test-results/animation-editor-mobile.png', fullPage: true });
  expect(errors).toEqual([]);
});
