import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Conversation } from '../core/conversation';
import type { Turn } from '../core/turn';

export interface SavedConnection {
  baseUrl: string;
  apiKey: string;
  model: string;
  usedAt: number;
}

export type SavedTurn = Turn & { conversationId: string; position: number };

interface SymbolonDb extends DBSchema {
  conversations: { key: string; value: Conversation };
  /** La clave junta conversación y posición: así salen ordenados y no chocan entre conversaciones. */
  turns: { key: [conversationId: string, position: number]; value: SavedTurn };
  /** Una por URL: una clave guardada queda atada al proveedor al que pertenece. */
  connections: { key: string; value: SavedConnection };
}

let connection: Promise<IDBPDatabase<SymbolonDb>> | undefined;

/** Los datos de esta persona. Viven en su navegador y no salen de él. */
export function openSymbolonDb(): Promise<IDBPDatabase<SymbolonDb>> {
  connection ??= openDB<SymbolonDb>('symbolon', 1, {
    upgrade(db) {
      db.createObjectStore('conversations', { keyPath: 'id' });
      db.createObjectStore('turns', { keyPath: ['conversationId', 'position'] });
      db.createObjectStore('connections', { keyPath: 'baseUrl' });
    },
    // Otra pestaña con una versión más nueva de la app pide paso: se suelta la conexión.
    blocking: (_current, _blocked, event) => {
      (event.target as IDBDatabase).close();
      connection = undefined;
    },
    terminated: () => {
      connection = undefined;
    },
  }).catch((error: unknown) => {
    connection = undefined;
    throw error;
  });
  return connection;
}

/** Explica un fallo al guardar o leer. */
export function describeStorageError(error: unknown): string {
  if (error instanceof DOMException && error.name === 'QuotaExceededError') {
    return 'No queda espacio en este navegador. Exporta tus conversaciones y borra las que no necesites.';
  }
  return 'Este navegador no deja guardar datos. Puedes seguir, pero lo nuevo se perderá al cerrar la pestaña.';
}
