import { readFile } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { ask, connect, reloadOnceSaved, replyEnd, settled } from './helpers.ts';

async function remember(page: Page, text: string) {
  await page.getByRole('link', { name: 'Memoria' }).click();
  await page.getByLabel('Algo que recordar').fill(text);
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('Guardado.')).toBeVisible();
}

async function send(page: Page, question: string) {
  const requesting = page.waitForRequest('**/chat/completions');
  await ask(page, question);
  const sent = (await requesting).postData();
  await expect(replyEnd(page)).toBeVisible();
  return sent;
}

test('lo que recuerda va en otra conversación, y «Qué vio» lo enseña', async ({ page }) => {
  await connect(page);
  // Sin recuerdos no hay nada que apagar.
  const button = page.getByRole('button', { name: 'Qué se envía' });
  await expect(button).toHaveCount(0);
  await remember(page, 'Uso Linux Mint');
  await page.reload();
  await page.getByRole('link', { name: 'Volver al chat' }).click();
  expect(await send(page, '¿Cómo instalo un editor de video?')).toContain('- Uso Linux Mint');
  await page.getByRole('button', { name: 'Qué vio el modelo' }).click();
  await expect(page.getByRole('rowheader', { name: 'Instrucciones y memoria' })).toBeVisible();
  await expect(page.getByText('- Uso Linux Mint')).toBeVisible();

  // Apagarla vale solo para una conversación, y se recuerda.
  await page.getByRole('link', { name: 'Nueva conversación' }).first().click();
  await button.click();
  // Fuera de un proyecto no hay archivos que apagar.
  await expect(page.getByRole('checkbox')).toHaveCount(1);
  await page.getByRole('checkbox', { name: 'Memoria' }).uncheck();
  await page.keyboard.press('Escape');
  const off = page.getByRole('button', { name: 'Qué se envía: sin memoria' });
  await expect(off).toBeFocused();
  expect(await send(page, 'Sin memoria')).not.toContain('Linux');
  await reloadOnceSaved(page);
  await expect(off).toBeVisible();
  await page.getByRole('link', { name: 'Nueva conversación' }).first().click();
  await expect(button).toBeVisible();
  await expect(off).toHaveCount(0);
});

test('edita, avisa de los repetidos, borra y apaga toda la memoria', async ({ page }) => {
  await connect(page);
  await remember(page, 'Uso Windows');
  await remember(page, 'Hablo español');
  await page.getByLabel('Algo que recordar').fill('hablo ESPAÑOL.');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('alert')).toContainText('Ya estaba en la memoria: «Hablo español»');

  await page.getByRole('button', { name: 'Editar Uso Windows' }).click();
  await page.getByLabel('Recuerdo', { exact: true }).fill('Uso Linux');
  await page.getByRole('dialog').getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('Uso Linux', { exact: true })).toBeVisible();
  await expect(page.getByText('Uso Windows')).toHaveCount(0);

  await page.getByRole('button', { name: 'Borrar Hablo español' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Borrar' }).click();
  await expect(page.getByText('Hablo español', { exact: true })).toHaveCount(0);

  await page.getByLabel('Usar la memoria').uncheck();
  await page.getByRole('link', { name: 'Volver al chat' }).click();
  expect(await send(page, 'Hola')).not.toContain('Linux');
});

test('lo de un proyecto se queda en él, y la memoria va en la copia', async ({ page }) => {
  await connect(page);
  await page.getByRole('button', { name: 'Nuevo proyecto' }).click();
  await page.getByLabel('Nombre').fill('Tienda');
  await page.getByRole('button', { name: 'Crear' }).click();
  await page.getByRole('link', { name: 'Memoria' }).click();
  await page.getByLabel('Dónde vale').selectOption('Solo en Tienda');
  await remember(page, 'Aquí usamos Postgres');
  await expect(page.getByRole('heading', { name: 'Solo en Tienda' })).toBeVisible();

  await page.getByRole('link', { name: 'Tus datos' }).click();
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exportar' }).click();
  const copy = await readFile(await (await downloading).path());
  await page.getByRole('button', { name: 'Borrar todo…' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Borrar todo' }).click();
  await expect(page.getByText('Se borró todo')).toBeVisible();
  await page.getByLabel('Copia para importar').setInputFiles({ name: 'c.json', mimeType: '', buffer: copy });
  await expect(page.getByText('Proyectos: 1. Recuerdos: 1.')).toBeVisible();

  await connect(page);
  expect(await send(page, 'Fuera')).not.toContain('Postgres');
  await page.getByRole('link', { name: 'Tienda' }).click();
  await page.getByRole('link', { name: 'Conversar en este proyecto' }).click();
  expect(await send(page, 'Dentro')).toContain('Postgres');
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`la memoria cabe en un teléfono y es accesible, en ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await connect(page);
    await page.getByRole('button', { name: 'Nuevo proyecto' }).click();
    await page.getByLabel('Nombre').fill('Tienda');
    await page.getByRole('button', { name: 'Crear' }).click();
    await remember(page, `Trabajo en ${'x'.repeat(150)}`);
    await remember(page, 'Uso Linux Mint');
    const check = async () => {
      await settled(page);
      expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
      const overflow = () => document.documentElement.scrollWidth - document.documentElement.clientWidth;
      expect(await page.evaluate(overflow)).toBe(0);
    };
    await page.setViewportSize({ width: 390, height: 780 });
    await check();
    await page.getByRole('button', { name: 'Editar Uso Linux Mint' }).click();
    await check();
    await page.keyboard.press('Escape');
    await page.getByRole('link', { name: 'Volver al chat' }).click();
    await page.getByRole('button', { name: 'Qué se envía' }).click();
    await expect(page.getByRole('checkbox', { name: 'Memoria' })).toBeInViewport({ ratio: 1 });
    await check();
    await page.getByRole('checkbox', { name: 'Memoria' }).uncheck();
    await check();
  });
}
