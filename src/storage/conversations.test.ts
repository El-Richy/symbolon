import 'fake-indexeddb/auto';
import { beforeEach, expect, test } from 'vitest';
import type { Conversation } from '../core/conversation';
import type { Turn } from '../core/turn';
import { clearEverything } from './clear';
import {
  addTurn,
  deleteConversation,
  exportConversations,
  importConversations,
  listConversations,
  loadTurns,
  updateTurn,
} from './conversations';

const conversation = (id: string, updatedAt = 1): Conversation => ({
  id,
  title: id,
  createdAt: 1,
  updatedAt,
});
const turn = (question: string, status: 'streaming' | 'done' = 'done'): Turn => ({
  id: question,
  question,
  chosenId: 'a',
  summary: null,
  answers: [
    {
      id: 'a',
      model: 'demo',
      baseUrl: null,
      text: 'ok',
      reasoning: '',
      status,
      cutShort: false,
      error: null,
      context: null,
      usage: null,
      price: null,
    },
  ],
});
const questions = async (id: string) => (await loadTurns(id)).map(({ question }) => question);

beforeEach(clearEverything);

test('devuelve los turnos en orden y sin mezclar conversaciones', async () => {
  await addTurn(conversation('c1'), 1, turn('segunda'));
  await addTurn(conversation('c10'), 0, turn('ajena'));
  await addTurn(conversation('c1', 5), 0, turn('primera'));
  expect(await questions('c1')).toEqual(['primera', 'segunda']);
  expect((await listConversations()).map(({ id }) => id)).toEqual(['c1', 'c10']);
});

test('una respuesta que llega después de borrar no deja mensajes sueltos', async () => {
  await addTurn(conversation('c1'), 0, turn('hola'));
  await deleteConversation('c1');
  await updateTurn('c1', 0, turn('hola'));
  expect(await loadTurns('c1')).toEqual([]);
});

test('lo que quedó a medias al cerrar se abre como interrumpido', async () => {
  await addTurn(conversation('c1'), 0, turn('hola', 'streaming'));
  expect((await loadTurns('c1'))[0]?.answers[0]?.status).toBe('cancelled');
});

test('una copia exportada se restaura en un navegador vacío', async () => {
  await addTurn(conversation('c1'), 0, turn('hola'));
  const copy = await exportConversations();
  await clearEverything();
  expect(await importConversations(copy)).toEqual(['c1']);
  expect(await exportConversations()).toEqual(copy);
});

test('importar una copia vieja no pisa una conversación más reciente', async () => {
  await addTurn(conversation('c1', 1), 0, turn('hola'));
  const old = await exportConversations();
  await addTurn(conversation('c1', 9), 1, turn('nueva'));
  expect(await importConversations(old)).toEqual([]);
  expect(await questions('c1')).toEqual(['hola', 'nueva']);
});
