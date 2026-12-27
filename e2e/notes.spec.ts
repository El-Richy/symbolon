import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { ask, connect, reloadOnceSaved, replyEnd, settled } from './helpers.ts';

async function takeNotes(page: Page) {
  await page.goto('/#/memoria');
  await page.getByLabel('Que Bolo anote lo importante').check();
  await page.getByRole('link', { name: 'Volver al chat' }).click();
}

async function newConversation(page: Page) {
  await page.getByRole('link', { name: 'Nueva conversación' }).filter({ visible: true }).first().click();
  await expect(page.getByText('Tu pregunta es la mitad')).toBeVisible();
}

test('anota un dato, lo usa en otra conversación y se puede deshacer', async ({ page }) => {
  await connect(page);
  await takeNotes(page);
  await ask(page, 'Uso Linux Mint y no me abre este archivo');
  await expect(page.getByText('Anoté «Uso Linux Mint».')).toBeVisible();
  // La nota no se ve en la respuesta.
  await expect(page.locator('article').getByText('bolo>')).toHaveCount(0);
  // Lo dice en un globo, por encima del cuadro de texto, cuando ya está de vuelta.
  const bubble = page.locator('.bubble');
  await expect(bubble).toHaveCSS('opacity', '1');
  await expect(async () => {
    const said = (await bubble.boundingBox())!;
    const box = (await page.locator('form.composer').boundingBox())!;
    expect(said.y + said.height).toBeLessThan(box.y);
  }).toPass();

  await newConversation(page);
  const requesting = page.waitForRequest('**/chat/completions');
  await ask(page, '¿Cómo instalo un editor de video?');
  expect((await requesting).postData()).toContain('- Uso Linux Mint');
  const told = page.getByText('Le conté al modelo: «Uso Linux Mint».');
  await expect(told).toBeVisible();
  // Un aviso se va solo, y no vuelve.
  await expect(told).toHaveCount(0, { timeout: 15_000 });
  await expect(replyEnd(page)).toBeVisible();
  await page.getByRole('button', { name: 'Qué vio el modelo' }).click();
  await expect(
    page.getByRole('rowheader', { name: 'Instrucciones, memoria y encargo de Bolo' }),
  ).toBeVisible();
  await expect(page.getByText('Ejemplos de esa última línea')).toBeVisible();

  await ask(page, 'Ahora uso Mac');
  await expect(page.getByText('Cambié «Uso Linux Mint» por «Uso Mac».')).toBeVisible();
  await page.getByRole('button', { name: 'Deshacer' }).click();
  await expect(page.getByText('Cambié')).toHaveCount(0);
  await page.getByRole('link', { name: 'Memoria', exact: true }).click();
  await expect(page.getByText('Uso Linux Mint', { exact: true })).toBeVisible();
  await expect(page.getByText('Lo anotó Bolo.')).toBeVisible();
  await page.getByRole('link', { name: 'Uso Linux Mint y no me abre este archivo' }).last().click();
  await expect(replyEnd(page)).toBeVisible();
});

test('pregunta por una preferencia, y sin contestar queda por confirmar', async ({ page }) => {
  await connect(page);
  await takeNotes(page);
  await ask(page, 'Prefiero respuestas cortas');
  await expect(page.getByText('¿Me guardo «Prefiero respuestas cortas»?')).toBeVisible();
  await ask(page, 'Otra cosa');
  await expect(page.getByText('¿Me guardo')).toHaveCount(0);
  await expect(replyEnd(page)).toHaveCount(2);
  await page.getByRole('link', { name: 'Memoria', exact: true }).click();
  await reloadOnceSaved(page);
  await expect(page.getByRole('heading', { name: 'Por confirmar' })).toBeVisible();
  await page.getByRole('button', { name: 'Guardar Prefiero respuestas cortas' }).click();
  await expect(page.getByRole('heading', { name: 'Por confirmar' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'En todas las conversaciones' })).toBeVisible();
});

test('se contesta con el teclado, y tocar a Bolo dice cuánto sabe', async ({ page }) => {
  await connect(page);
  await takeNotes(page);
  await ask(page, 'Prefiero respuestas cortas');
  const yes = page.getByRole('button', { name: 'Sí', exact: true });
  await yes.focus();
  await page.keyboard.press('Enter');
  await expect(yes).toHaveCount(0);
  // El foco sigue junto al cuadro: con un tabulador se llega a lo siguiente.
  await page.keyboard.press('Tab');
  await expect(page.locator('form.composer :focus')).toHaveCount(1);
  const bolo = page.locator('.bolo-touch');
  await expect(async () => {
    await bolo.click({ timeout: 500 });
    await expect(page.getByText('Sé una cosa de ti.')).toBeVisible({ timeout: 500 });
  }).toPass();
});

test('la ofrece una vez, y en silencio avisa bajo la respuesta', async ({ page }) => {
  await connect(page);
  await ask(page, 'Una');
  await expect(replyEnd(page)).toBeVisible();
  await expect(page.getByText('¿Quieres que anote')).toHaveCount(0);
  await newConversation(page);
  await ask(page, 'Dos');
  await expect(page.getByText(/¿Quieres que anote .* Suma unos \d+ tokens/)).toBeVisible();
  await page.getByRole('button', { name: 'Sí, anota' }).click();
  await page.getByRole('link', { name: 'Memoria', exact: true }).click();
  await expect(page.getByLabel('Que Bolo anote lo importante')).toBeChecked();
  await page.getByLabel('Avisar solo con una línea').check();
  await page.getByRole('link', { name: 'Volver al chat' }).click();
  await ask(page, 'Uso Linux Mint');
  const told = page.getByText('Anoté «Uso Linux Mint».');
  await expect(page.locator('article').last().filter({ has: told })).toBeVisible();
  await expect(page.locator('form.composer').filter({ has: told })).toHaveCount(0);
  await page.getByRole('button', { name: 'Deshacer' }).click();
  await expect(told).toHaveCount(0);
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`los avisos caben en un teléfono y son accesibles, en ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 390, height: 780 });
    await connect(page);
    await takeNotes(page);
    const check = async () => {
      await settled(page);
      expect((await new AxeBuilder({ page }).analyze()).violations.map(({ id }) => id)).toEqual([]);
      const overflow = () => document.documentElement.scrollWidth - document.documentElement.clientWidth;
      expect(await page.evaluate(overflow)).toBe(0);
    };
    await ask(page, 'Prefiero respuestas cortas');
    await expect(page.getByRole('button', { name: 'Sí', exact: true })).toBeInViewport({ ratio: 1 });
    await expect(replyEnd(page)).toBeVisible();
    await check();
    await page.getByRole('button', { name: 'Cerrar' }).click();
    await expect(page.getByText('¿Me guardo')).toHaveCount(0);
    await page.goto('/#/memoria');
    await expect(page.getByRole('heading', { name: 'Por confirmar' })).toBeVisible();
    await check();
  });
}
