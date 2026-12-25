import 'fake-indexeddb/auto';
import { beforeEach, expect, test } from 'vitest';
import type { Conversation } from '../core/conversation';
import type { Turn } from '../core/turn';
import { clearEverything } from './clear';
import { addTurn, deleteConversation, listConversations, loadTurns, updateTurn } from './conversations';

const conversation = (id: string, updatedAt = 1): Conversation => ({
  id,
  title: id,
  createdAt: 1,
  updatedAt,
  projectId: null,
  memory: true,
  files: true,
});
const turn = (question: string, status: 'streaming' | 'done' = 'done'): Turn => ({
  id: question,
  question,
  chosenId: 'a',
  summary: null,
  includeOthers: false,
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
