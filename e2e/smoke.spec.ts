import { expect, test } from '@playwright/test';

test('la app abre sin errores', async ({ page }) => {
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });

  await page.goto('/');

  await expect(page.getByRole('heading', { name: 'Symbolon' })).toBeVisible();
  expect(problems).toEqual([]);
});

test('el proveedor falso rechaza una clave mala y responde en streaming con la buena', async ({
  request,
}) => {
  const url = 'http://127.0.0.1:8165/v1/chat/completions';

  const denied = await request.post(url, { headers: { authorization: 'Bearer mala' }, data: {} });
  expect(denied.status()).toBe(401);

  const accepted = await request.post(url, { headers: { authorization: 'Bearer sk-demo' }, data: {} });
  expect(await accepted.text()).toMatch(/modelo[\s\S]*\[DONE\]/);
});
