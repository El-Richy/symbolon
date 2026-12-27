import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { ask, connect, replyEnd, settled, slowFrames } from './helpers.ts';

/** En qué capa está Bolo: sobre el cuadro de texto o dentro de la conversación. */
const boloIsUp = (page: Page) => page.locator('.chat-scroll .bolo-host');
const boloIsDown = (page: Page) => page.locator('.chat > div > .bolo-host');

test('Bolo sube con la pregunta, encaja y vuelve al cuadro', async ({ page }) => {
  await connect(page, { model: 'demo-piensa' });
  await expect(boloIsDown(page)).toHaveCount(1);
  await ask(page, 'Hola');
  await expect(boloIsUp(page)).toHaveCount(1);
  await expect(page.locator('.strip[data-bolo][data-phase=writing]')).toBeVisible();
  await expect(replyEnd(page)).toBeVisible();
  await expect(boloIsDown(page)).toHaveCount(1);
  await expect(page.locator('.strip[data-bolo]')).toHaveCount(0);
});

test('Bolo vuelve si se cancela, y se queda junto a un fallo', async ({ page }) => {
  await connect(page, { model: 'demo-lento' });
  await ask(page, 'Hola');
  await expect(boloIsUp(page)).toHaveCount(1);
  await page.getByRole('button', { name: 'Cancelar' }).click();
  await expect(boloIsDown(page)).toHaveCount(1);

  await connect(page, { key: 'mala' });
  await ask(page, 'Hola');
  await expect(page.getByText('No encajó')).toBeVisible();
  await expect(boloIsUp(page)).toHaveCount(1);
  await page.getByLabel('Mensaje').fill('Otra cosa');
  await expect(boloIsDown(page)).toHaveCount(1);
});

test('en un equipo que dibuja despacio, Bolo llega a la vez', async ({ page }) => {
  await slowFrames(page, 250);
  await connect(page, { model: 'demo-lento' });
  await ask(page, 'Hola');
  await expect(boloIsUp(page)).toHaveCount(1);
  await page.getByRole('button', { name: 'Cancelar' }).click();
  await expect(boloIsDown(page)).toHaveCount(1);
  // Ya está de pie en el cuadro, no de camino.
  await expect(page.locator('.chat:not([data-bolo-away])')).toHaveCount(1);
});

test('Bolo se agacha si tapa texto por leer', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 640 });
  await connect(page, { model: 'demo-chico' });
  await ask(page, 'Hola');
  await expect(replyEnd(page)).toBeVisible();
  await expect(boloIsDown(page)).toHaveCount(1);
  const ducking = page.locator('[data-behind] .bolo-host');
  await expect(ducking).toHaveCount(0);

  await page.getByRole('button', { name: 'Qué vio el modelo' }).click();
  await expect(ducking).toHaveCount(1);
  await page.getByText('Texto enviado').hover();
  await page.mouse.wheel(0, 5_000);
  await expect(ducking).toHaveCount(0);
});

test('se puede quitar a Bolo y elegir el tema, y se recuerda', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await connect(page);
  await page.getByRole('link', { name: 'Apariencia' }).click();
  await page.getByLabel('Oscuro').check();
  await page.getByLabel('Mostrar a Bolo').uncheck();
  await page.reload();
  await expect(page.getByLabel('Oscuro')).toBeChecked();
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(0, 15, 27)');

  await page.getByRole('link', { name: 'Volver al chat' }).click();
  await ask(page, 'Hola');
  await expect(replyEnd(page)).toBeVisible();
  await expect(page.locator('.bolo-host')).toHaveCount(0);
});

test('con movimiento reducido el chat funciona igual', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await connect(page, { model: 'demo-piensa' });
  await ask(page, 'Hola');
  await expect(boloIsUp(page)).toHaveCount(1);
  await expect(replyEnd(page)).toBeVisible();
  await expect(boloIsDown(page)).toHaveCount(1);
});

test('una pregunta nueva queda arriba, con sitio para la respuesta', async ({ page }) => {
  await connect(page);
  for (const question of ['Uno', 'Dos', 'Tres']) {
    await ask(page, question);
    await expect(replyEnd(page).last()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Cancelar' })).toBeHidden();
  }
  const box = await page.getByRole('article').last().boundingBox();
  expect(box?.y).toBeLessThan(100);
});

test('incluye las licencias de terceros, también las de los estilos', async ({ page }) => {
  await page.goto('/#/datos');
  const href = await page.getByRole('link', { name: 'otros proyectos' }).getAttribute('href');
  const text = await (await page.request.get(`/${href}`)).text();
  for (const name of ['react-markdown', 'tailwindcss', 'SIL Open Font License']) expect(text).toContain(name);
});

const SCREENS = ['', 'conversaciones', 'conexion', 'instrucciones', 'apariencia', 'datos', 'no-existe'];

for (const colorScheme of ['light', 'dark'] as const) {
  test(`cabe en un teléfono y es accesible, en ${colorScheme}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 780 });
    await page.emulateMedia({ colorScheme });
    await connect(page, { model: 'demo-chico' });
    await ask(page, 'Hola');
    await expect(replyEnd(page)).toBeVisible();
    await page.getByRole('button', { name: 'Qué vio el modelo' }).click();
    await expect(boloIsDown(page)).toHaveCount(1);
    await check(page, 'conversación');
    for (const screen of SCREENS) {
      await page.goto(`/#/${screen}`);
      await expect(page.getByRole('main')).toBeVisible();
      await check(page, screen);
    }
  });
}

async function check(page: Page, screen: string) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(overflow, `${screen}: se sale de la pantalla`).toBe(0);
  await settled(page);
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(
    violations.map(({ id, nodes }) => `${screen}: ${id} en ${nodes.map(({ html }) => html).join(' ')}`),
  ).toEqual([]);
}
