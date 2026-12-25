import { openSymbolonDb } from './db';
import { clearDrafts } from './drafts';

/** Borra todo lo guardado en este navegador, claves incluidas. */
export async function clearEverything(): Promise<void> {
  clearDrafts();
  const db = await openSymbolonDb();
  const tx = db.transaction(db.objectStoreNames, 'readwrite');
  await Promise.all([...[...db.objectStoreNames].map((name) => tx.objectStore(name).clear()), tx.done]);
}
