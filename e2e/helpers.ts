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

/** Un equipo que dibuja despacio: un fotograma cada tantos milisegundos. Antes de abrir la página. */
export const slowFrames = (page: Page, every: number) =>
  page.addInitScript((every) => {
    const nextFrame = window.requestAnimationFrame.bind(window);
    const waiting = new Map<number, FrameRequestCallback>();
    let ids = 0;
    let last = 0;
    const frame = (now: number) => {
      nextFrame(frame);
      if (now - last < every) return;
      last = now;
      const callbacks = [...waiting.values()];
      waiting.clear();
      for (const callback of callbacks) callback(now);
    };
    nextFrame(frame);
    window.requestAnimationFrame = (callback) => {
      waiting.set(++ids, callback);
      return ids;
    };
    window.cancelAnimationFrame = (id) => void waiting.delete(id);
  }, every);
