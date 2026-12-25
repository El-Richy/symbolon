import { readFile } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { docx, pdf } from './files.ts';
import { ask, connect, replyEnd, settled } from './helpers.ts';

const text = (name: string, content: string | Buffer) => ({
  name,
  mimeType: 'application/octet-stream',
  buffer: Buffer.from(content),
});
const filler = Array.from(
  { length: 80 },
  (_, i) => `Página ${i}. ${'Relleno que no dice nada. '.repeat(40)}`,
);
const manual = text('manual.md', [...filler, 'La garantía dura dos años.', ...filler].join('\n\n'));

async function newProject(page: Page, name: string) {
  await page.getByRole('button', { name: 'Nuevo proyecto' }).click();
  await page.getByLabel('Nombre').fill(name);
  await page.getByRole('button', { name: 'Crear' }).click();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
}

async function send(page: Page, question: string) {
  const requesting = page.waitForRequest('**/chat/completions');
  await ask(page, question);
  const body = (await requesting).postDataJSON() as { messages: { role: string; content: unknown }[] };
  return JSON.stringify(body.messages);
}

test('lee PDF, Word, texto e imágenes, y va con cada pregunta lo que hace falta', async ({ page }) => {
  await connect(page, { model: 'demo-piensa' });
  const photo = await page.screenshot();
  await newProject(page, 'Taller');
  const add = page.getByLabel('Añadir archivos');
  await add.setInputFiles([
    text('horario.pdf', pdf('Abrimos a las nueve')),
    text('carta.docx', docx('Firma: Ana Ruiz')),
    text('foto.png', photo),
  ]);
  await expect(page.getByRole('button', { name: 'Quitar foto.png' })).toBeVisible();
  await page.getByLabel('Instrucciones del proyecto').fill('Cita el archivo.');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('Guardado.')).toBeVisible();

  await page.getByRole('link', { name: 'Conversar en este proyecto' }).click();
  await expect(page.getByText('En Taller, con 3 archivos')).toBeVisible();
  const first = await send(page, 'Hola');
  for (const part of ['Cita el archivo.', 'Abrimos a las nueve', 'Ana Ruiz', 'data:image/jpeg;base64,']) {
    expect(first).toContain(part);
  }
  await expect(replyEnd(page)).toBeVisible();

  // Con un documento largo, solo lo que tiene que ver. También después de recargar.
  await page.getByRole('link', { name: 'Proyecto Taller' }).click();
  await add.setInputFiles(manual);
  await expect(page.getByRole('button', { name: 'Quitar manual.md' })).toBeVisible();
  await page.getByRole('link', { name: 'Volver al chat' }).click();
  await expect(replyEnd(page)).toBeVisible();
  await page.reload();
  const second = await send(page, '¿Cuánto dura la garantía?');
  expect(second).toContain('dos años');
  expect(second.length - first.length).toBeLessThan(10_000);
  await expect(page.getByText('De «manual.md» leyó solo algunas partes')).toBeVisible();

  const panels = page.getByRole('button', { name: 'Qué vio el modelo' });
  await expect(panels).toHaveCount(2);
  await panels.last().click();
  await expect(page.getByText(/manual.md: un trozo, el \d+ %/)).toBeVisible();
  await expect(page.getByText('horario.pdf: nada: no comparte palabras')).toBeVisible();
  // Lo largo empieza cerrado, para no tapar lo demás.
  const image = page.getByRole('img', { name: 'Imagen enviada' });
  await expect(image).toBeHidden();
  await page.locator('summary', { hasText: 'Documentos adjuntos' }).click();
  await expect(image).toBeVisible();
});

async function useModel(page: Page, model: string) {
  await page.goto('/#/conexion');
  await page.getByRole('button', { name: 'Cargar modelos' }).click();
  await expect(page.getByText('6 modelos')).toBeVisible();
  await page.getByLabel('Modelo', { exact: true }).fill(model);
  await page.getByRole('button', { name: 'Empezar' }).click();
}

test('en Amplio un documento largo entra entero, y se puede apagar en una conversación', async ({ page }) => {
  await connect(page);
  await useModel(page, 'demo-grande');
  await newProject(page, 'Taller');
  await page.getByLabel('Añadir archivos').setInputFiles(manual);
  await expect(
    page.getByText(/Con demo-grande entran .* hasta unos 16.000: hasta US\$\s0,048/),
  ).toBeVisible();
  await page.getByRole('radio', { name: 'Amplio' }).check();
  await expect(page.getByText(/Con demo-grande van enteros en cada pregunta/)).toBeVisible();
  await page.reload();
  await expect(page.getByRole('radio', { name: 'Amplio' })).toBeChecked();

  await page.getByRole('link', { name: 'Conversar en este proyecto' }).click();
  await page.getByLabel('Mensaje').fill('¿Cuánto dura la garantía?');
  await expect(page.getByText(/Se envían unos .* tokens · cuesta hasta US\$\s0,\d+/)).toBeVisible();
  const whole = await send(page, '¿Cuánto dura la garantía?');
  expect(whole).toContain('Página 0.');
  expect(whole).toContain('Página 79.');
  expect(whole).toContain('dos años');
  await expect(replyEnd(page)).toBeVisible();
  await expect(page.getByText('leyó solo algunas partes')).toHaveCount(0);

  // La conversación sigue sin archivos, también después de recargar.
  await page.getByRole('button', { name: 'Qué se envía' }).click();
  await page.getByRole('checkbox', { name: 'Archivos' }).uncheck();
  // Recargar antes de que el navegador termine de guardar lo perdería.
  await expect.poll(() => page.evaluate(savedWithoutFiles)).toBe(true);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Qué se envía: sin archivos' })).toBeVisible();
  const without = await send(page, '¿Y sin ellos?');
  expect(without).not.toContain('dos años');
  expect(without).toContain('¿Cuánto dura la garantía?');
  await expect(replyEnd(page)).toHaveCount(2);

  // Las demás los siguen usando.
  await page.getByRole('link', { name: 'Proyecto Taller' }).click();
  await page.getByRole('link', { name: 'Conversar en este proyecto' }).click();
  await expect(page.getByText('En Taller, con un archivo')).toBeVisible();
  expect(await send(page, 'Hola')).toContain('dos años');
});

test('explica por qué no se pudo leer un archivo, y añade los demás', async ({ page }) => {
  await connect(page);
  await newProject(page, 'Taller');
  await page
    .getByLabel('Añadir archivos')
    .setInputFiles([
      text('escaneo.pdf', pdf('')),
      text('roto.docx', 'PK\x03\x04 nada'),
      text('programa.exe', 'MZ\0\0'),
      text('nota.txt', 'Hola'),
    ]);
  await expect(page.getByRole('button', { name: 'Quitar nota.txt' })).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('«escaneo.pdf»: no tiene texto');
  await expect(page.getByRole('alert')).toContainText('«roto.docx»: está dañado');
  await expect(page.getByRole('alert')).toContainText('«programa.exe»: no es un tipo');
});

test('avisa de que el modelo no admite imágenes, y no las manda', async ({ page }) => {
  await connect(page);
  await useModel(page, 'demo-chico');
  const photo = await page.screenshot();
  await newProject(page, 'Fotos');
  await page.getByLabel('Añadir archivos').setInputFiles(text('foto.png', photo));
  await expect(page.getByText('no admite imágenes: no las verá')).toBeVisible();
  await page.getByRole('link', { name: 'Conversar en este proyecto' }).click();
  expect(await send(page, 'Hola')).not.toContain('data:image');
  await expect(page.getByText('No vio «foto.png»: este modelo no admite imágenes.')).toBeVisible();
});

test('mueve una conversación, exporta el proyecto y lo recupera', async ({ page }) => {
  await connect(page);
  await ask(page, 'Suelta');
  await expect(replyEnd(page)).toBeVisible();
  await newProject(page, 'Taller');
  await page.getByLabel('Añadir archivos').setInputFiles(text('nota.txt', 'Kiwi'));
  await expect(page.getByRole('button', { name: 'Quitar nota.txt' })).toBeVisible();
  await page.getByRole('button', { name: 'Mover Suelta' }).click();
  await page.getByLabel('Proyecto', { exact: true }).selectOption('Taller');
  await page.getByRole('dialog').getByRole('button', { name: 'Mover' }).click();

  await page.getByRole('link', { name: 'Tus datos' }).click();
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exportar' }).click();
  const copy = await readFile(await (await downloading).path());
  await page.getByRole('button', { name: 'Borrar todo…' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Borrar todo' }).click();
  await expect(page.getByText('Se borró todo')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Taller' })).toHaveCount(0);

  await page.getByLabel('Copia para importar').setInputFiles({ name: 'c.json', mimeType: '', buffer: copy });
  await expect(page.getByText('Conversaciones importadas: 1. Proyectos: 1.')).toBeVisible();
  await connect(page);
  await page.getByRole('link', { name: /Suelta/ }).click();
  expect(await send(page, 'Hola')).toContain('Kiwi');

  await page.getByRole('link', { name: 'Proyecto Taller' }).click();
  await page.getByRole('button', { name: 'Borrar proyecto…' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Borrar' }).click();
  await expect(page.getByRole('link', { name: 'Taller' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: /Suelta/ })).toBeVisible();
});

for (const scheme of ['light', 'dark'] as const) {
  test(`un proyecto cabe en un teléfono y es accesible, en ${scheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    await connect(page);
    await newProject(page, 'Taller');
    const files = [text(`${'nombre-larguisimo'.repeat(5)}.txt`, 'Hola'), text('nada.exe', 'MZ\0\0')];
    await page.getByLabel('Añadir archivos').setInputFiles(files);
    await expect(page.getByRole('alert')).toBeVisible();
    const check = async () => {
      await settled(page);
      expect((await new AxeBuilder({ page }).analyze()).violations.map(({ id }) => id)).toEqual([]);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      expect(overflow).toBeLessThanOrEqual(0);
    };
    await check();
    await page.setViewportSize({ width: 390, height: 800 });
    await check();
    await page.getByRole('link', { name: 'Conversar en este proyecto' }).click();
    await check();
    await page.getByRole('button', { name: 'Qué se envía' }).click();
    await expect(page.getByRole('checkbox', { name: 'Archivos' })).toBeInViewport({ ratio: 1 });
    await check();
    await page.keyboard.press('Escape');
    await page.getByRole('link', { name: 'Conversaciones' }).click();
    await expect(page.getByRole('link', { name: 'Taller' })).toBeVisible();
    await check();
  });
}

/** Se ejecuta en la página. */
function savedWithoutFiles(): Promise<boolean> {
  return new Promise((resolve) => {
    const opening = indexedDB.open('symbolon');
    opening.onsuccess = () => {
      const reading = opening.result.transaction('conversations').objectStore('conversations').getAll();
      reading.onsuccess = () => {
        opening.result.close();
        resolve(reading.result.some(({ files }) => files === false));
      };
    };
  });
}
