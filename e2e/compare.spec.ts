import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { ask, connect, reloadOnceSaved } from './helpers.ts';

/** Conecta el primer modelo y añade los demás a la comparación. */
async function compare(page: Page, model: string, ...others: string[]) {
  await connect(page, { model });
  await page.getByRole('link', { name: 'Comparar modelos' }).click();
  for (const other of others) {
    await page.getByRole('button', { name: 'Cargar modelos' }).click();
    await expect(page.getByText('6 modelos')).toBeVisible();
    await page.getByLabel('Modelo', { exact: true }).fill(other);
    await page.getByRole('button', { name: 'Añadir' }).click();
    await expect(page.getByRole('button', { name: `Quitar ${other}` })).toBeVisible();
  }
  await page.getByRole('link', { name: 'Volver al chat' }).click();
}

const reply = (page: Page, model: string) =>
  page.getByRole('group', { name: `Respuesta de ${model}`, exact: true });
const done = (page: Page, model: string) => reply(page, model).getByRole('link', { name: 'rastro' });

test('pregunta a tres a la vez, y si uno falla los otros siguen', async ({ page }) => {
  await compare(page, 'demo', 'demo-chico', 'no-existe');
  await page.getByLabel('Mensaje').fill('Hola');
  await expect(
    page.getByText(/3 modelos · se envían unos \d+ tokens · cuesta hasta US\$\s.* sin contar 2/),
  ).toBeVisible();
  await page.getByLabel('Mensaje').press('Enter');

  await expect(done(page, 'demo')).toBeVisible();
  await expect(done(page, 'demo-chico')).toBeVisible();
  await expect(reply(page, 'no-existe').getByRole('alert')).toBeVisible();
  await reply(page, 'no-existe').getByRole('button', { name: 'Reintentar' }).click();
  await expect(reply(page, 'no-existe').getByRole('alert')).toBeVisible();
  await expect(done(page, 'demo')).toBeVisible();

  await reply(page, 'demo-chico').getByRole('button', { name: 'Qué vio el modelo' }).click();
  await expect(page.getByText(/Costo aproximado: US\$\s0,0004/)).toBeVisible();
});

test('se cancela una sin parar las demás', async ({ page }) => {
  await compare(page, 'demo-lento', 'demo-piensa');
  await ask(page, 'Hola');
  await reply(page, 'demo-lento').getByRole('button', { name: 'Cancelar esta' }).click();
  await expect(reply(page, 'demo-lento').getByText('Respuesta cancelada.')).toBeVisible();
  await expect(done(page, 'demo-piensa')).toBeVisible();
});

test('la conversación sigue solo con la elegida', async ({ page }) => {
  await compare(page, 'demo', 'demo-corto');
  await ask(page, 'Hola');
  await expect(done(page, 'demo')).toBeVisible();
  // Cambiar el modelo desde aquí vuelve a esta conversación, no a una nueva.
  await page.getByRole('link', { name: 'demo + 1' }).click();
  await page.getByRole('link', { name: 'Cambiar' }).click();
  await page.getByRole('button', { name: 'Empezar' }).click();
  await page.getByRole('link', { name: 'Volver al chat' }).click();
  await reply(page, 'demo-corto').getByRole('button', { name: 'Seguir con esta' }).click();
  await expect(reply(page, 'demo').getByRole('button', { name: 'Seguir con esta' })).toBeVisible();
  await expect(reply(page, 'demo-corto').getByRole('button', { name: 'Seguir con esta' })).toBeHidden();

  await page.getByRole('button', { name: 'Comparar modelos' }).click();
  const requesting = page.waitForRequest('**/chat/completions');
  await ask(page, '¿Y qué más?');
  const { messages } = (await requesting).postDataJSON() as { messages: unknown[] };
  expect(messages).toHaveLength(3);

  // El turno anterior se recoge, y las otras respuestas siguen a mano. También al recargar.
  await expect(done(page, 'demo')).toHaveCount(1);
  await reloadOnceSaved(page);
  await expect(done(page, 'demo-corto')).toHaveCount(1);
  await page.getByRole('button', { name: 'Ver las 2 respuestas' }).click();
  await expect(done(page, 'demo')).toHaveCount(2);
});

test('el resumen avisa antes y no dice de quién es cada respuesta', async ({ page }) => {
  await compare(page, 'demo', 'demo-corto');
  await ask(page, 'Hola');
  await page.getByRole('button', { name: 'Resumir en qué coinciden' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Es una llamada más.')).toBeVisible();
  await expect(dialog.getByText(/unos \d+ tokens/)).toBeVisible();

  const requesting = page.waitForRequest('**/chat/completions');
  await dialog.getByRole('button', { name: 'Resumir' }).click();
  const { messages } = (await requesting).postDataJSON() as { messages: { content: string }[] };
  expect(JSON.stringify(messages)).not.toContain('demo');
  const summary = page.getByRole('region', { name: 'Resumen' });
  await expect(summary.getByText('A: demo · B: demo-corto')).toBeVisible();
  await expect(summary.getByRole('link', { name: 'rastro' })).toBeInViewport();
});

test('archivos, resumen y otras respuestas van en su sitio, y «Qué vio» lo enseña igual', async ({
  page,
}) => {
  await compare(page, 'demo', 'demo-piensa');
  await page.getByRole('button', { name: 'Nuevo proyecto' }).click();
  await page.getByLabel('Nombre').fill('Taller');
  await page.getByRole('button', { name: 'Crear' }).click();
  await page
    .getByLabel('Añadir archivos')
    .setInputFiles({ name: 'nota.txt', mimeType: 'text/plain', buffer: Buffer.from('Kiwi come fruta') });
  await expect(page.getByRole('button', { name: 'Quitar nota.txt' })).toBeVisible();
  await page.getByRole('link', { name: 'Conversar en este proyecto' }).click();

  await ask(page, 'Primera');
  await page.getByRole('button', { name: 'Resumir en qué coinciden' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Resumir' }).click();
  await expect(page.getByText('Va con tus próximos mensajes, marcado como resumen.')).toBeVisible();
  await page.getByLabel('Incluir la otra respuesta').check();
  await expect(page.getByText(/Suma unos \d+ tokens a cada mensaje/)).toBeVisible();

  await page.getByRole('button', { name: 'Comparar modelos' }).click();
  const requesting = page.waitForRequest('**/chat/completions');
  await ask(page, 'Segunda');
  const { messages } = (await requesting).postDataJSON() as { messages: { role: string; content: string }[] };
  expect(messages.map(({ role }) => role)).toEqual(['user', 'assistant', 'user']);
  expect(messages[0]!.content).toMatch(/^Documentos adjuntos\.[^]*Kiwi come fruta[^]*Primera$/);
  expect(messages[2]!.content).toMatch(/sigue con la A[^]*letra="B"[^]*<resumen>[^]*Segunda$/);

  // Recogido el turno, el interruptor sigue a la vista: cuesta en cada mensaje.
  await expect(page.getByRole('button', { name: 'Ver las 2 respuestas' })).toBeVisible();
  await expect(page.getByLabel('Incluir la otra respuesta')).toBeChecked();
  await reloadOnceSaved(page);
  await page.getByRole('button', { name: 'Qué vio el modelo' }).last().click();
  const panel = page.getByRole('region', { name: 'Qué vio el modelo' });
  await expect(panel.locator('details > summary')).toHaveText([
    'Documentos adjuntos',
    'Conversación (un turno)',
    'Tu mensaje',
  ]);
  const shown = await panel.locator('[data-sent]').allTextContents();
  const joined = [shown.slice(0, 2), shown.slice(2, 3), shown.slice(3)].map((texts) => texts.join('\n\n'));
  expect(joined).toEqual(messages.map(({ content }) => content));
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  await page.getByLabel('Incluir la otra respuesta').uncheck();
  await expect(page.getByLabel('Incluir la otra respuesta')).toBeFocused();
  const next = page.waitForRequest('**/chat/completions');
  await ask(page, 'Tercera');
  const later = (await next).postData();
  expect(later).toContain('<resumen>');
  expect(later).not.toContain('letra=');
});

test('en el teléfono van en pestañas, también con el teclado', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await compare(page, 'demo', 'demo-corto', 'demo-piensa');
  await ask(page, 'Hola');
  const tabs = page.getByRole('tab');
  await expect(tabs).toHaveCount(3);
  await expect(tabs.nth(2)).toContainText('lista');
  await expect(done(page, 'demo')).toBeVisible();
  await tabs.nth(0).focus();
  await page.keyboard.press('ArrowRight');
  await expect(tabs.nth(1)).toBeFocused();
  await expect(done(page, 'demo-corto')).toBeVisible();
  await expect(done(page, 'demo')).toBeHidden();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

for (const scheme of ['light', 'dark'] as const) {
  test(`comparar es accesible en ${scheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    await compare(page, 'demo', 'demo-corto');
    const violations = async () => (await new AxeBuilder({ page }).analyze()).violations.map(({ id }) => id);
    await ask(page, 'Hola');
    await expect(done(page, 'demo-corto')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Resumir en qué coinciden' })).toBeVisible();
    expect(await violations()).toEqual([]);
    await page.getByRole('button', { name: 'Resumir en qué coinciden' }).click();
    expect(await violations()).toEqual([]);
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width: 390, height: 800 });
    await expect(page.getByRole('tab')).toHaveCount(2);
    expect(await violations()).toEqual([]);
    await page.getByRole('link', { name: /demo \+ 1/ }).click();
    await expect(page.getByRole('heading', { name: 'Comparar modelos' })).toBeVisible();
    expect(await violations()).toEqual([]);
  });
}

test('mezcla proveedores: la clave del otro se pone ahí mismo', async ({ page }) => {
  const sent: string[] = [];
  await page.route('https://api.cerebras.ai/**', async (route) => {
    sent.push((await route.request().headerValue('authorization')) ?? '');
    await route.fulfill({
      headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
      contentType: 'text/event-stream',
      body: 'data: {"choices":[{"delta":{"content":"Otra voz."},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n',
    });
  });
  await connect(page);
  await page.getByRole('link', { name: 'Comparar modelos' }).click();
  await page.getByLabel('Proveedor').selectOption('Cerebras');
  await page.getByLabel('Clave de API').fill('sk-otra');
  await page.getByLabel('Modelo', { exact: true }).fill('demo');
  await page.getByRole('button', { name: 'Añadir' }).click();
  await page.getByRole('link', { name: 'Volver al chat' }).click();
  await ask(page, 'Hola');
  await expect(done(page, 'demo · 127.0.0.1:8165')).toBeVisible();
  await expect(reply(page, 'demo · Cerebras').getByText('Otra voz.')).toBeVisible();
  expect(sent.at(-1)).toBe('Bearer sk-otra');
});
