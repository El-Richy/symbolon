import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { DEFAULT_CONTEXT_SIZE } from '../core/context';
import type { Price } from '../core/cost';
import type { Conversation } from '../core/conversation';
import type { Memory } from '../core/memory';
import type { Project, ProjectFile } from '../core/project';
import type { Turn } from '../core/turn';

export interface SavedConnection {
  baseUrl: string;
  apiKey: string;
  model: string;
  contextSize: number;
  /** `null` si el proveedor no lo informa. */
  price: Price | null;
  /** Si el modelo admite imágenes, o `null` si no se sabe. */
  images: boolean | null;
  usedAt: number;
}

/** Un modelo que responde junto al activo. Usa la clave guardada de su proveedor, no una copia. */
export type ComparedModel = Omit<SavedConnection, 'apiKey' | 'usedAt'>;

export interface Comparison {
  on: boolean;
  models: ComparedModel[];
}

/** Si Bolo anota, y cómo lo cuenta. */
export interface NoteSettings {
  on: boolean;
  /** Ya lo ofreció: solo lo hace una vez. */
  offered: boolean;
  /** Sin avisos junto al cuadro de texto. */
  quiet: boolean;
}

export type SavedTurn = Turn & { conversationId: string; position: number };

interface SymbolonDb extends DBSchema {
  conversations: { key: string; value: Conversation };
  /** La clave junta conversación y posición: así salen ordenados y no chocan entre conversaciones. */
  turns: { key: [conversationId: string, position: number]; value: SavedTurn };
  /** Una por URL: una clave guardada queda atada al proveedor al que pertenece. */
  connections: { key: string; value: SavedConnection };
  projects: { key: string; value: Project };
  files: { key: string; value: ProjectFile; indexes: { projectId: string } };
  memories: { key: string; value: Memory };
  settings: {
    key: 'instructions' | 'comparison' | 'memory' | 'notes';
    value: string | Comparison | boolean | NoteSettings;
  };
}

let connection: Promise<IDBPDatabase<SymbolonDb>> | undefined;

/** Los datos de esta persona. Viven en su navegador y no salen de él. */
export function openSymbolonDb(): Promise<IDBPDatabase<SymbolonDb>> {
  connection ??= openDB<SymbolonDb>('symbolon', 4, {
    async upgrade(db, oldVersion, _newVersion, tx) {
      if (oldVersion < 1) {
        db.createObjectStore('conversations', { keyPath: 'id' });
        db.createObjectStore('turns', { keyPath: ['conversationId', 'position'] });
        db.createObjectStore('connections', { keyPath: 'baseUrl' });
      }
      if (oldVersion < 2) {
        db.createObjectStore('settings');
        const connections = tx.objectStore('connections');
        for (const saved of await connections.getAll()) {
          await connections.put({ ...saved, contextSize: DEFAULT_CONTEXT_SIZE });
        }
      }
      if (oldVersion < 3) {
        db.createObjectStore('projects', { keyPath: 'id' });
        db.createObjectStore('files', { keyPath: 'id' }).createIndex('projectId', 'projectId');
      }
      if (oldVersion < 4) db.createObjectStore('memories', { keyPath: 'id' });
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

/**
 * Pide al navegador que no borre estos datos por su cuenta. Safari lo hace tras una semana sin
 * abrir la página, y otros cuando falta espacio. Puede negarse: por eso existe la copia.
 */
export function askToKeepData(): void {
  void navigator.storage?.persist?.().catch(() => false);
}

/** Explica un fallo al guardar o leer. */
export function describeStorageError(error: unknown): string {
  if (error instanceof DOMException && error.name === 'QuotaExceededError') {
    return 'No queda espacio en este navegador. Exporta tus conversaciones y borra las que no necesites.';
  }
  if (error instanceof DOMException && error.name === 'VersionError') {
    return 'Symbolon se actualizó en otra pestaña y esta quedó con la versión anterior. Copia lo que no quieras perder y recarga la página.';
  }
  return 'Este navegador no deja guardar datos. Puedes seguir, pero lo nuevo se perderá al cerrar la pestaña.';
}
