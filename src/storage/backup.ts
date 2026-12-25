import type { BackupData } from '../core/backup';
import { findSame } from '../core/memory';
import { toConversation, toTurn, turnsOf } from './conversations';
import { openSymbolonDb } from './db';
import { toMemory } from './memories';
import { toProject } from './projects';

export async function exportEverything(): Promise<BackupData> {
  const tx = (await openSymbolonDb()).transaction([
    'conversations',
    'turns',
    'projects',
    'files',
    'memories',
  ]);
  const [conversations, turns, projects, files, memories] = await Promise.all([
    tx.objectStore('conversations').getAll(),
    tx.objectStore('turns').getAll(),
    tx.objectStore('projects').getAll(),
    tx.objectStore('files').getAll(),
    tx.objectStore('memories').getAll(),
  ]);
  const byConversation = Map.groupBy(turns, ({ conversationId }) => conversationId);
  const byProject = Map.groupBy(files, ({ projectId }) => projectId);
  return {
    conversations: conversations.map((conversation) => ({
      ...toConversation(conversation),
      turns: (byConversation.get(conversation.id) ?? []).map(toTurn),
    })),
    projects: projects.map((project) => ({ ...toProject(project), files: byProject.get(project.id) ?? [] })),
    memories: memories.map(toMemory),
  };
}

/** Lo que cambió al importar. */
export interface Imported {
  conversations: string[];
  projects: string[];
  memories: string[];
}

/**
 * Añade lo de una copia a lo que ya hay, todo o nada. Si algo existe, gana lo usado más
 * recientemente: importar una copia vieja no borra mensajes nuevos.
 */
export async function importEverything(incoming: BackupData): Promise<Imported> {
  const tx = (await openSymbolonDb()).transaction(
    ['conversations', 'turns', 'projects', 'files', 'memories'],
    'readwrite',
  );
  const conversations = tx.objectStore('conversations');
  const turns = tx.objectStore('turns');
  const projects = tx.objectStore('projects');
  const files = tx.objectStore('files');
  const memories = tx.objectStore('memories');
  const imported: Imported = { conversations: [], projects: [], memories: [] };

  for (const { files: newFiles, ...project } of incoming.projects) {
    const saved = await projects.get(project.id);
    if (saved && saved.updatedAt >= project.updatedAt) continue;
    for (const key of await files.index('projectId').getAllKeys(project.id)) await files.delete(key);
    await projects.put(project);
    for (const file of newFiles) await files.put(file);
    imported.projects.push(project.id);
  }

  for (const { turns: newTurns, ...conversation } of incoming.conversations) {
    const saved = await conversations.get(conversation.id);
    if (saved && saved.updatedAt >= conversation.updatedAt) continue;
    const { projectId } = conversation;
    const inProject = projectId !== null && (await projects.getKey(projectId)) !== undefined;
    await turns.delete(turnsOf(conversation.id));
    await conversations.put({ ...conversation, projectId: inProject ? projectId : null });
    for (const [position, turn] of newTurns.entries()) {
      await turns.put({ ...turn, conversationId: conversation.id, position });
    }
    imported.conversations.push(conversation.id);
  }
  const known = new Map((await memories.getAll()).map((memory) => [memory.id, memory]));
  for (const memory of incoming.memories) {
    const saved = known.get(memory.id);
    if (saved && saved.updatedAt >= memory.updatedAt) continue;
    // Uno de un proyecto que no existe no puede pasar a valer en todas partes.
    if (memory.projectId !== null && !(await projects.getKey(memory.projectId))) continue;
    // Aquí no cuenta el tope de recuerdos: descartar algunos en silencio sería peor.
    if (findSame([...known.values()], memory)) continue;
    known.set(memory.id, memory);
    await memories.put(memory);
    imported.memories.push(memory.id);
  }
  await tx.done;
  return imported;
}
