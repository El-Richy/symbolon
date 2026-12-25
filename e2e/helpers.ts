import type { Page } from '@playwright/test';

export async function connect(page: Page, { key = 'sk-demo', model = 'demo' } = {}) {
  await page.goto('/#/conexion');
  await page.getByLabel('Proveedor').selectOption({ label: 'Otro, o un modelo en este equipo' });
  await page.getByLabel('URL de la API').fill('http://127.0.0.1:8165/v1');
  await page.getByLabel('Clave de API').fill(key);
  await page.getByLabel('Modelo', { exact: true }).fill(model);
  await page.getByRole('button', { name: 'Empezar' }).click();
}

export async function ask(page: Page, question: string) {
  await page.getByLabel('Mensaje').fill(question);
  await page.getByLabel('Mensaje').press('Enter');
}

/** El final de la respuesta del proveedor falso. */
export const replyEnd = (page: Page) => page.getByRole('link', { name: 'rastro' });

/** Espera a que terminen las entradas: a medio aparecer, el contraste sale mal medido. */
export const settled = (page: Page) =>
  page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((animation) => animation.effect?.getTiming().iterations !== Infinity)
        .map((animation) => animation.finished.catch(() => {})),
    ),
  );
