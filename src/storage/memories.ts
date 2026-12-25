import { BY_HAND, type Memory } from '../core/memory';
import { openSymbolonDb } from './db';

/** A lo guardado antes de que Bolo anotara le falta casi todo lo demás. */
export const toMemory = (saved: Memory): Memory => ({ ...BY_HAND, ...saved });

/** Listar, guardar y borrar: lo único que tendría que ofrecer otro sitio donde guardar la memoria. */
export async function listMemories(): Promise<Memory[]> {
  return (await (await openSymbolonDb()).getAll('memories')).map(toMemory);
}

export async function saveMemory(memory: Memory): Promise<void> {
  await (await openSymbolonDb()).put('memories', memory);
}

export async function deleteMemories(ids: string[]): Promise<void> {
  const tx = (await openSymbolonDb()).transaction('memories', 'readwrite');
  await Promise.all([...ids.map((id) => tx.store.delete(id)), tx.done]);
}
