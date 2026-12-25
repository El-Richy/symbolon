import type { Memory } from '../core/memory';
import { openSymbolonDb } from './db';

/** Listar, guardar y borrar: lo único que tendría que ofrecer otro sitio donde guardar la memoria. */
export async function listMemories(): Promise<Memory[]> {
  return (await openSymbolonDb()).getAll('memories');
}

export async function saveMemory(memory: Memory): Promise<void> {
  await (await openSymbolonDb()).put('memories', memory);
}

export async function deleteMemories(ids: string[]): Promise<void> {
  const tx = (await openSymbolonDb()).transaction('memories', 'readwrite');
  await Promise.all([...ids.map((id) => tx.store.delete(id)), tx.done]);
}
