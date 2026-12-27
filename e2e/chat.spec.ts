import { expect, test } from '@playwright/test';
import { ask, connect, reloadOnceSaved, replyEnd } from './helpers.ts';

/**
 * WebKit todavía no conoce esta parte del `<meta name="viewport">`, que en Android encoge la página
 * al salir el teclado. Se la salta y aplica las demás, pero lo anota como error en la consola.
 */
const WEBKIT_SKIPS = 'Viewport argument key "interactive-widget" not recognized and ignored.';

test('conecta, carga modelos y chatea sin errores ni conexiones ajenas', async ({ page, browserName }) => {
  const problems: string[] = [];
  const hosts = new Set<string>();
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => {
    if (browserName === 'webkit' && message.text() === WEBKIT_SKIPS) return;
    if (message.type() === 'error') problems.push(message.text());
  });
  page.on('request', (request) => hosts.add(new URL(request.url()).host));

  await page.goto('/');
  await page.getByLabel('Proveedor').selectOption({ label: 'Otro, o un modelo en este equipo' });
  await page.getByLabel('URL de la API').fill('http://127.0.0.1:8165/v1');
  await page.getByLabel('Clave de API').fill('sk-demo');
  await page.getByRole('button', { name: 'Cargar modelos' }).click();
  await expect(page.getByText('6 modelos')).toBeVisible();
  await page.getByLabel('Modelo', { exact: true }).fill('demo');
  await page.getByRole('button', { name: 'Empezar' }).click();

  await ask(page, 'Hola');
  await expect(page.locator('strong', { hasText: 'modelo de prueba' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cancelar' })).toBeHidden();
  await expect(page.getByLabel('Mensaje')).toHaveValue('');

  expect(problems).toEqual([]);
  expect([...hosts].sort()).toEqual(['127.0.0.1:8164', '127.0.0.1:8165']);
});

test('cancela una respuesta y puede seguir', async ({ page }) => {
  await connect(page, { model: 'demo-lento' });
  await ask(page, 'Hola');
  await expect(page.getByText('Hola. Soy')).toBeVisible();
  await page.getByRole('button', { name: 'Cancelar' }).click();
  await expect(page.getByText('Respuesta cancelada.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reintentar' })).toBeVisible();
});

test('se recupera de una clave mala sin perder la pregunta', async ({ page }) => {
  await connect(page, { key: 'mala' });
  await ask(page, 'Hola');
  await expect(page.getByRole('alert')).toContainText('rechazó la clave');

  await page.getByRole('link', { name: 'Cambiar la conexión' }).click();
  await page.getByLabel('Clave de API').fill('sk-demo');
  await page.getByRole('button', { name: 'Empezar' }).click();
  await page.getByRole('button', { name: 'Reintentar' }).click();
  await expect(page.locator('strong', { hasText: 'modelo de prueba' })).toBeVisible();
});

test('avisa si la respuesta quedó a medias por longitud', async ({ page }) => {
  await connect(page, { model: 'demo-corto' });
  await ask(page, 'Hola');
  await expect(page.getByText(/límite de longitud/)).toBeVisible();
});

test('sin conexión no se pierde el texto', async ({ page, context }) => {
  await connect(page);
  await context.setOffline(true);
  await ask(page, 'No me pierdas');
  await expect(page.getByRole('alert')).toContainText('No hay conexión');
  await expect(page.getByLabel('Mensaje')).toHaveValue('No me pierdas');
});

test('la política de seguridad bloquea un script ajeno', async ({ page }) => {
  await page.goto('/');
  const ran = await page.evaluate(() => {
    const script = document.createElement('script');
    script.textContent = 'document.title = "colado"';
    document.body.append(script);
    return document.title === 'colado';
  });
  expect(ran).toBe(false);
});

test('enseña el razonamiento aparte, mientras llega y después de recargar', async ({ page }) => {
  await connect(page, { model: 'demo-piensa' });
  await ask(page, 'Hola');
  await expect(page.getByText('Razonando…')).toBeVisible();
  await page.getByRole('button', { name: 'Razonamiento' }).click();
  const panel = page.getByRole('region', { name: 'Razonamiento' });
  await expect(panel).toContainText('La persona saluda.');
  await expect(replyEnd(page)).toBeVisible();
  await expect(page.getByText('Razonando…')).toBeHidden();

  await reloadOnceSaved(page);
  await expect(replyEnd(page)).toBeVisible();
  await expect(panel).toBeHidden();
  await page.getByRole('button', { name: 'Razonamiento' }).click();
  await expect(panel).toContainText('Le contesto con otro saludo.');
});
