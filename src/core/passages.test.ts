import { expect, test } from 'vitest';
import { searchPassages, splitPassages } from './passages';
import type { ProjectFile } from './project';

const file = (name: string, ...paragraphs: string[]): ProjectFile => ({
  id: name,
  projectId: 'p',
  name,
  kind: 'text',
  content: paragraphs.join('\n\n'),
  tokens: 0,
  addedAt: 0,
});
/** Un párrafo largo de relleno, para que cada dato quede en su propio fragmento. */
const filler = (index: number) => `Sección ${index}. ${'De la casa que se ve en el camino. '.repeat(32)}`;
const book = file(
  'manual.pdf',
  ...Array.from({ length: 12 }, (_, index) => filler(index)),
  `La garantía cubre las piezas durante dos años. ${filler(12)}`,
  `Para devoluciones, escribe a soporte. ${filler(13)}`,
);
const found = (question: string, previous?: string, files = [book]) =>
  searchPassages(files, question, previous).map(({ file, range }) => file.content.slice(...range));

test('los fragmentos cubren el texto entero, sin huecos, y cortan entre párrafos', () => {
  const ranges = splitPassages(book.content);
  expect(ranges.map(([start, end]) => book.content.slice(start, end)).join('')).toBe(book.content);
  expect(ranges.length).toBeGreaterThan(5);
  expect(book.content.slice(0, ranges[0]![1])).toMatch(/\n\n$/);
});

test('un texto sin espacios también se parte, y sin romper un emoji', () => {
  const text = `a${'🎉'.repeat(2_000)}`;
  const parts = splitPassages(text).map((range) => text.slice(...range));
  expect(parts.length).toBeGreaterThan(2);
  expect(parts.every((part) => part.isWellFormed())).toBe(true);
});

test.each([
  ['sin acentos ni mayúsculas', '¿CUANTO DURA LA GARANTIA?', 'La garantía cubre'],
  ['en plural lo que está en singular', '¿qué garantías hay?', 'La garantía cubre'],
  ['en singular lo que está en plural', '¿cómo hago una devolución?', 'escribe a soporte'],
])('encuentra %s', (_, question, text) => {
  expect(found(question)[0]).toContain(text);
});

test('las palabras que están en todas partes no cuentan', () => {
  expect(found('¿qué se ve en la casa de el camino?')).toEqual([]);
});

test('una pregunta que continúa la anterior sigue encontrando lo mismo', () => {
  expect(found('¿y cuánto es?')).toEqual([]);
  expect(found('¿y cuánto es?', '¿qué cubre la garantía?')[0]).toContain('La garantía cubre');
});

test('nombrar un archivo da preferencia a lo suyo', () => {
  const others = ['uno', 'dos', 'tres'].map((name) => file(`${name}.md`, 'Texto sobre precios.'));
  expect(searchPassages(others, 'precios según dos')[0]?.file.name).toBe('dos.md');
});
