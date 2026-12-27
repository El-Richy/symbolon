import { expect, test, type Page } from '@playwright/test';
import { ask, connect, reloadOnceSaved, replyEnd } from './helpers.ts';

/** Conecta el modelo pequeño dejando que el proveedor diga su tamaño. */
async function connectSmall(page: Page) {
  await connect(page);
  await page.getByRole('link', { name: 'demo', exact: true }).click();
  await page.getByRole('button', { name: 'Cargar modelos' }).click();
  await expect(page.getByText('6 modelos')).toBeVisible();
  await page.getByLabel('Modelo', { exact: true }).fill('demo-chico');
  await expect(page.getByLabel('Tamaño de contexto')).toHaveValue('1000');
  await page.getByRole('button', { name: 'Empezar' }).click();
}

const long = (start: string) => `${start} ${'palabra '.repeat(160)}`.trim();

test('avisa de lo que no cabe y enseña justo lo que se envió', async ({ page }) => {
  await connectSmall(page);
  await page.getByRole('link', { name: 'Instrucciones' }).click();
  await page.getByLabel('Instrucciones generales').fill('Responde en verso.');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('status')).toHaveText('Guardado.');
  await page.getByRole('link', { name: 'Volver al chat' }).click();

  await ask(page, long('Primera'));
  await expect(replyEnd(page)).toHaveCount(1);
  await ask(page, long('Segunda'));
  await expect(replyEnd(page)).toHaveCount(2);
  const requesting = page.waitForRequest('**/chat/completions');
  await ask(page, 'Tercera');
  const { messages } = (await requesting).postDataJSON() as { messages: { content: string }[] };
  await expect(replyEnd(page)).toHaveCount(3);
  await expect(page.getByText('Un turno anterior no cabía y el modelo no lo vio.').last()).toBeVisible();

  // También después de recargar: el informe se guarda con la respuesta.
  await reloadOnceSaved(page);
  await page.getByRole('button', { name: 'Qué vio el modelo' }).last().click();
  await expect(page.getByText('el proveedor contó 321')).toBeVisible();
  await expect(
    page.getByText('Respuesta: 60, de ellos 40 de razonamiento (el texto no está disponible)'),
  ).toBeVisible();
  await expect(page.getByText('No cabía: Primera')).toBeVisible();
  expect(messages[0]?.content).toBe('Responde en verso.');
  expect(messages.map(({ content }) => content).join()).not.toContain('Primera');
  expect(await page.locator('[data-sent]').allTextContents()).toEqual(messages.map(({ content }) => content));
});

test('un mensaje que no cabe no se envía ni se pierde', async ({ page }) => {
  await connectSmall(page);
  const question = 'palabra '.repeat(400).trim();
  await ask(page, question);
  await expect(page.getByRole('alert')).toContainText('No se envió');
  await expect(page.getByLabel('Mensaje')).toHaveValue(question);
});
