import { openSymbolonDb } from './db';
import { clearDrafts } from './drafts';

/** Borra todo lo guardado en este navegador, claves incluidas. */
export async function clearEverything(): Promise<void> {
  clearDrafts();
  const tx = (await openSymbolonDb()).transaction(
    ['conversations', 'turns', 'connections', 'settings'],
    'readwrite',
  );
  await Promise.all([
    tx.objectStore('conversations').clear(),
    tx.objectStore('turns').clear(),
    tx.objectStore('connections').clear(),
    tx.objectStore('settings').clear(),
    tx.done,
  ]);
}
