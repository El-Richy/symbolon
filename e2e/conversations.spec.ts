import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { ask, connect, reloadOnceSaved, replyEnd } from './helpers.ts';

test('recargar conserva la conexión, la conversación y el borrador', async ({ page }) => {
  await connect(page);
  await ask(page, '¿Qué eres?');
  await expect(replyEnd(page)).toBeVisible();
  await page.getByLabel('Mensaje').fill('a medio escribir');

  await reloadOnceSaved(page);
  await expect(replyEnd(page)).toBeVisible();
  await expect(page.getByRole('heading', { name: '¿Qué eres?' })).toBeVisible();
  await expect(page.getByLabel('Mensaje')).toHaveValue('a medio escribir');
  await ask(page, '¿Y qué más?');
  await expect(replyEnd(page)).toHaveCount(2);
});

test('cerrar a mitad de una respuesta conserva la pregunta y deja reintentar', async ({ page }) => {
  await connect(page, { model: 'demo-lento' });
  await ask(page, '¿Qué eres?');
  await expect(page.getByText('Hola. Soy')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Respuesta cancelada.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reintentar' })).toBeVisible();
});

test('una respuesta sigue llegando a su conversación aunque se mire otra', async ({ page }) => {
  await connect(page, { model: 'demo-lento' });
  await ask(page, 'La lenta');
  await expect(page.getByText('Hola.')).toBeVisible();

  await page.getByRole('link', { name: 'Nueva conversación' }).click();
  await expect(page.getByText('Tu pregunta es la mitad')).toBeVisible();
  await expect(page.getByText('Hola.')).toBeHidden();

  await page.getByRole('link', { name: 'La lenta', exact: true }).click();
  await expect(page.getByText('Hola. Soy un')).toBeVisible();
});

test('renombra, busca y borra, también mientras responde', async ({ page }) => {
  await connect(page, { model: 'demo-lento' });
  await ask(page, 'Primera');
  await page.getByRole('button', { name: 'Renombrar Primera' }).click();
  await page.getByLabel('Título', { exact: true }).fill('Índices');
  await page.getByLabel('Título', { exact: true }).press('Enter');
  await expect(page.getByRole('heading', { name: 'Índices' })).toBeVisible();

  await page.getByLabel('Buscar por título').fill('nada');
  await expect(page.getByText('Ningún título coincide.')).toBeVisible();
  await page.getByLabel('Buscar por título').fill('indices');

  const remove = page.getByRole('button', { name: 'Borrar Índices' });
  await remove.click();
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Cancelar' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(remove).toBeFocused();

  await remove.click();
  await page.getByRole('dialog').getByRole('button', { name: 'Borrar' }).click();
  await expect(page.getByText('Tu pregunta es la mitad')).toBeVisible();
  await reloadOnceSaved(page);
  await expect(page.getByRole('link', { name: 'Índices' })).toHaveCount(0);
});

test('exporta sin claves, e importa en un navegador limpio', async ({ page, browser }) => {
  await connect(page);
  await ask(page, '¿Qué eres?');
  await expect(replyEnd(page)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cancelar' })).toBeHidden();

  await page.getByRole('link', { name: 'Tus datos' }).click();
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exportar' }).click();
  const file = await (await downloading).path();
  const copy = await readFile(file, 'utf8');
  expect(copy).toContain('modelo de prueba');
  expect(copy).not.toContain('sk-demo');
  expect(copy).not.toContain('8165');

  const clean = await browser.newPage();
  await connect(clean);
  await clean.getByRole('link', { name: 'Tus datos' }).click();
  await clean.getByLabel('Copia para importar').setInputFiles({
    name: 'rota.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"format":"otro"}'),
  });
  await expect(clean.getByRole('alert')).toContainText('no es una copia válida');
  await clean.getByLabel('Copia para importar').setInputFiles(file);
  await expect(clean.getByRole('status')).toContainText('importadas: 1');
  await clean.getByRole('link', { name: '¿Qué eres?', exact: true }).click();
  await expect(replyEnd(clean)).toBeVisible();
  await clean.close();
});

test('borrar todo quita conversaciones y claves', async ({ page }) => {
  await connect(page);
  await ask(page, '¿Qué eres?');
  await expect(replyEnd(page)).toBeVisible();
  await page.getByRole('link', { name: 'Tus datos' }).click();
  await page.getByRole('button', { name: 'Borrar todo…' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Borrar todo' }).click();
  await expect(page.getByRole('status')).toContainText('Se borró todo');
  await page.goto('/');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Conecta un modelo' })).toBeVisible();
  await expect(page.getByLabel('Clave de API')).toHaveValue('');
});

test('en el móvil la lista tiene su propia pantalla', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await connect(page);
  await ask(page, '¿Qué eres?');
  await page.getByRole('link', { name: 'Conversaciones' }).click();
  await page.getByRole('main').getByRole('link', { name: '¿Qué eres?', exact: true }).click();
  await expect(replyEnd(page)).toBeVisible();
});
