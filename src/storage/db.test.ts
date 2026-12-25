import 'fake-indexeddb/auto';
import { openDB } from 'idb';
import { expect, test } from 'vitest';
import { listConnections } from './connections';
import { listProjects } from './projects';
import { loadInstructions } from './settings';

test('una base de la versión anterior se actualiza sin perder la clave', async () => {
  const old = await openDB('symbolon', 1, {
    upgrade(db) {
      db.createObjectStore('conversations', { keyPath: 'id' });
      db.createObjectStore('turns', { keyPath: ['conversationId', 'position'] });
      db.createObjectStore('connections', { keyPath: 'baseUrl' });
    },
  });
  const saved = { baseUrl: 'https://proveedor.test/v1', apiKey: 'sk-demo', model: 'demo', usedAt: 1 };
  await old.put('connections', saved);
  old.close();

  expect(await listConnections()).toEqual([{ ...saved, contextSize: 8_192, price: null, images: null }]);
  expect(await loadInstructions()).toBe('');
  expect(await listProjects()).toEqual([]);
});
