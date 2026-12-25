import { expect, test } from 'vitest';
import { groupByDate, MAX_TITLE, searchByTitle, titleFrom, type Conversation } from './conversation';

const conversation = (title: string, updatedAt = 0): Conversation => ({
  id: title,
  title,
  createdAt: 0,
  updatedAt,
  projectId: null,
  memory: true,
  files: true,
});

test('el título sale de la pregunta, en una línea y sin partir palabras', () => {
  expect(titleFrom('  ¿Qué es\n\nun índice? ')).toBe('¿Qué es un índice?');
  const long = titleFrom('palabra '.repeat(30));
  expect(long.length).toBeLessThanOrEqual(MAX_TITLE);
  expect(long).toMatch(/palabra…$/);
});

test('busca sin mirar acentos ni mayúsculas', () => {
  const all = [conversation('Índices en SQL'), conversation('Receta de pan')];
  expect(searchByTitle(all, ' indices ').map(({ title }) => title)).toEqual(['Índices en SQL']);
  expect(searchByTitle(all, '')).toHaveLength(2);
});

test('agrupa por día del calendario, no por horas transcurridas', () => {
  const now = new Date(2026, 11, 22, 0, 30);
  const groups = groupByDate(
    [
      conversation('vieja', new Date(2026, 10, 1).getTime()),
      conversation('hace una hora, pero ayer', new Date(2026, 11, 21, 23, 30).getTime()),
      conversation('semana', new Date(2026, 11, 16, 12).getTime()),
      conversation('hoy', new Date(2026, 11, 22, 0, 10).getTime()),
    ],
    now,
  );
  expect(groups.map(({ label, conversations }) => [label, conversations.map(({ title }) => title)])).toEqual([
    ['Hoy', ['hoy']],
    ['Ayer', ['hace una hora, pero ayer']],
    ['Últimos 7 días', ['semana']],
    ['Antes', ['vieja']],
  ]);
});
