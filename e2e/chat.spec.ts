import { expect, test, type Page } from '@playwright/test';

async function connect(page: Page, { key = 'sk-demo', model = 'demo' } = {}) {
  await page.getByLabel('Proveedor').selectOption({ label: 'Otro, o un modelo en este equipo' });
  await page.getByLabel('URL de la API').fill('http://127.0.0.1:8165/v1');
  await page.getByLabel('Clave de API').fill(key);
  await page.getByLabel('Modelo', { exact: true }).fill(model);
  await page.getByRole('button', { name: 'Empezar' }).click();
}

async function ask(page: Page, question: string) {
  await page.getByLabel('Mensaje').fill(question);
  await page.getByRole('button', { name: 'Enviar' }).click();
}

test('conecta, carga modelos y chatea sin errores ni conexiones ajenas', async ({ page }) => {
  const problems: string[] = [];
  const hosts = new Set<string>();
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  page.on('request', (request) => hosts.add(new URL(request.url()).host));

  await page.goto('/');
  await page.getByLabel('Proveedor').selectOption({ label: 'Otro, o un modelo en este equipo' });
  await page.getByLabel('URL de la API').fill('http://127.0.0.1:8165/v1');
  await page.getByLabel('Clave de API').fill('sk-demo');
  await page.getByRole('button', { name: 'Cargar modelos' }).click();
  await expect(page.getByText('3 modelos')).toBeVisible();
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
  await page.goto('/');
  await connect(page, { model: 'demo-lento' });
  await ask(page, 'Hola');
  await expect(page.getByText('Hola. Soy')).toBeVisible();
  await page.getByRole('button', { name: 'Cancelar' }).click();
  await expect(page.getByText('Respuesta cancelada.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reintentar' })).toBeVisible();
});

test('se recupera de una clave mala sin perder la pregunta', async ({ page }) => {
  await page.goto('/');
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
  await page.goto('/');
  await connect(page, { model: 'demo-corto' });
  await ask(page, 'Hola');
  await expect(page.getByText(/límite de longitud/)).toBeVisible();
});

test('sin conexión no se pierde el texto', async ({ page, context }) => {
  await page.goto('/');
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
