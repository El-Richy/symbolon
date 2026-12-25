import type { Project, ProjectFile } from '../core/project';
import { openSymbolonDb } from './db';

/** A lo guardado antes de la 1.3 le falta cuánto leer. */
export function toProject(saved: Project): Project {
  return { ...saved, reading: saved.reading ?? 'normal' };
}

export async function listProjects(): Promise<Project[]> {
  return (await (await openSymbolonDb()).getAll('projects')).map(toProject);
}

export async function saveProject(project: Project): Promise<void> {
  await (await openSymbolonDb()).put('projects', project);
}

export async function loadFiles(projectId: string): Promise<ProjectFile[]> {
  const files = await (await openSymbolonDb()).getAllFromIndex('files', 'projectId', projectId);
  return files.sort((a, b) => a.addedAt - b.addedAt);
}

/** Guarda el archivo y la fecha del proyecto, o ninguno de los dos. */
export async function addFile(project: Project, file: ProjectFile): Promise<void> {
  const tx = (await openSymbolonDb()).transaction(['projects', 'files'], 'readwrite');
  await Promise.all([tx.objectStore('projects').put(project), tx.objectStore('files').put(file), tx.done]);
}

export async function deleteFile(project: Project, fileId: string): Promise<void> {
  const tx = (await openSymbolonDb()).transaction(['projects', 'files'], 'readwrite');
  await Promise.all([
    tx.objectStore('projects').put(project),
    tx.objectStore('files').delete(fileId),
    tx.done,
  ]);
}

/** Borra el proyecto, sus archivos y sus recuerdos. Las conversaciones se quedan, sin proyecto. */
export async function deleteProject(id: string): Promise<void> {
  const tx = (await openSymbolonDb()).transaction(
    ['projects', 'files', 'memories', 'conversations'],
    'readwrite',
  );
  await tx.objectStore('projects').delete(id);
  const files = tx.objectStore('files');
  for (const key of await files.index('projectId').getAllKeys(id)) await files.delete(key);
  const memories = tx.objectStore('memories');
  for (const memory of await memories.getAll()) {
    if (memory.projectId === id) await memories.delete(memory.id);
  }
  const conversations = tx.objectStore('conversations');
  for (const conversation of await conversations.getAll()) {
    if (conversation.projectId === id) await conversations.put({ ...conversation, projectId: null });
  }
  await tx.done;
}
