import 'fake-indexeddb/auto';
import { openDB } from 'idb';
import { expect, test } from 'vitest';
import { listConnections } from './connections';
import { listConversations, loadTurns } from './conversations';
import { describeStorageError } from './db';
import { listProjects } from './projects';
import { loadInstructions } from './settings';

test('una base de una versión anterior se actualiza sin perder nada', async () => {
  const old = await openDB('symbolon', 1, {
    upgrade(db) {
      db.createObjectStore('conversations', { keyPath: 'id' });
      db.createObjectStore('turns', { keyPath: ['conversationId', 'position'] });
      db.createObjectStore('connections', { keyPath: 'baseUrl' });
    },
  });
  const saved = { baseUrl: 'https://proveedor.test/v1', apiKey: 'sk-demo', model: 'demo', usedAt: 1 };
  await old.put('connections', saved);
  const conversation = { id: 'c1', title: 'Pregunta vieja', createdAt: 1, updatedAt: 1 };
  const turn = { id: 't1', conversationId: 'c1', position: 0, question: 'Pregunta vieja', answers: [] };
  await old.put('conversations', conversation);
  await old.put('turns', turn);
  old.close();

  expect(await listConnections()).toEqual([{ ...saved, contextSize: 8_192, price: null, images: null }]);
  expect(await listConversations()).toEqual([
    { ...conversation, projectId: null, memory: true, files: true },
  ]);
  expect(await loadTurns('c1')).toMatchObject([{ id: 't1', question: 'Pregunta vieja' }]);
  expect(await loadInstructions()).toBe('');
  expect(await listProjects()).toEqual([]);
});

test('si otra pestaña abrió una versión más nueva, pide recargar en vez de culpar al navegador', async () => {
  await listProjects();
  const newer = await openDB('symbolon', 99);
  const error: unknown = await listProjects().catch((reason: unknown) => reason);
  newer.close();
  expect(describeStorageError(error)).toContain('recarga la página');
});
