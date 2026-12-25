import 'fake-indexeddb/auto';
import { beforeEach, expect, test } from 'vitest';
import type { Conversation } from '../core/conversation';
import { BY_HAND, type Memory } from '../core/memory';
import type { Project, ProjectFile } from '../core/project';
import type { Turn } from '../core/turn';
import { exportEverything, importEverything } from './backup';
import { clearEverything } from './clear';
import { addTurn, listConversations, loadTurns } from './conversations';
import { listMemories, saveMemory } from './memories';
import { addFile, deleteProject, listProjects, loadFiles, saveProject } from './projects';

const conversation = (updatedAt: number, projectId: string | null = null): Conversation => ({
  id: 'c1',
  title: 'c1',
  createdAt: 1,
  updatedAt,
  projectId,
  memory: true,
  files: true,
});
const turn = (question: string): Turn => ({
  id: question,
  question,
  answers: [],
  chosenId: '',
  summary: null,
  includeOthers: false,
});
const project = (updatedAt: number): Project => ({
  id: 'p1',
  name: 'Tesis',
  instructions: '',
  reading: 'normal',
  createdAt: 1,
  updatedAt,
});
const file = (id: string): ProjectFile => ({
  id,
  projectId: 'p1',
  name: `${id}.md`,
  kind: 'text',
  content: id,
  tokens: 1,
  addedAt: 1,
});

const memory = (id: string, text: string, projectId: string | null = null, updatedAt = 1): Memory => ({
  ...BY_HAND,
  id,
  text,
  projectId,
  createdAt: 1,
  updatedAt,
});

beforeEach(clearEverything);

test('una copia se restaura en un navegador vacío, con proyectos, archivos y recuerdos', async () => {
  await addFile(project(1), file('f1'));
  await saveMemory(memory('m1', 'Aquí usamos Postgres', 'p1'));
  await addTurn(conversation(1, 'p1'), 0, turn('hola'));
  const copy = await exportEverything();
  await clearEverything();
  expect(await importEverything(copy)).toEqual({
    conversations: ['c1'],
    projects: ['p1'],
    memories: ['m1'],
  });
  expect(await exportEverything()).toEqual(copy);
  expect(await loadFiles('p1')).toEqual([file('f1')]);
});

test('una copia vieja no pisa lo más reciente', async () => {
  await addTurn(conversation(1), 0, turn('hola'));
  await addFile(project(1), file('f1'));
  const old = await exportEverything();
  await addTurn(conversation(9), 1, turn('nueva'));
  await addFile(project(9), file('f2'));
  expect(await importEverything(old)).toEqual({ conversations: [], projects: [], memories: [] });
  expect((await loadTurns('c1')).map(({ question }) => question)).toEqual(['hola', 'nueva']);
  expect((await loadFiles('p1')).map(({ id }) => id)).toEqual(['f1', 'f2']);
});

test('una conversación de un proyecto que no viene en la copia queda suelta', async () => {
  await importEverything({
    conversations: [{ ...conversation(1, 'perdido'), turns: [] }],
    projects: [],
    memories: [],
  });
  expect((await listConversations())[0]?.projectId).toBeNull();
});

test('al importar recuerdos gana el más reciente, sin repetir ni sacar los de un proyecto', async () => {
  await saveMemory(memory('m1', 'Uso Mac', null, 5));
  await saveMemory(memory('m2', 'Hablo español'));
  const incoming = [
    memory('m1', 'Uso Linux', null, 1),
    memory('m2', 'Hablo español y francés', null, 2),
    memory('m3', 'uso mac.'),
    memory('m4', 'Aquí usamos Postgres', 'perdido'),
  ];
  await importEverything({ conversations: [], projects: [], memories: incoming });
  expect((await listMemories()).map(({ text }) => text)).toEqual(['Uso Mac', 'Hablo español y francés']);
});

test('un recuerdo de antes de que Bolo anotara es de la persona', async () => {
  const { id, text, projectId, createdAt, updatedAt } = memory('m1', 'Uso Linux');
  await saveMemory({ id, text, projectId, createdAt, updatedAt } as Memory);
  expect(await listMemories()).toEqual([memory('m1', 'Uso Linux')]);
  expect((await exportEverything()).memories).toEqual([memory('m1', 'Uso Linux')]);
});

test('borrar un proyecto quita sus archivos y sus recuerdos, y deja sus conversaciones', async () => {
  await addFile(project(1), file('f1'));
  await addTurn(conversation(1, 'p1'), 0, turn('hola'));
  await saveMemory(memory('m1', 'Uso Linux'));
  await saveMemory(memory('m2', 'Aquí usamos Postgres', 'p1'));
  await deleteProject('p1');
  expect((await listMemories()).map(({ id }) => id)).toEqual(['m1']);
  expect(await listProjects()).toEqual([]);
  expect(await loadFiles('p1')).toEqual([]);
  expect(await listConversations()).toMatchObject([{ id: 'c1', projectId: null }]);
});

test('un proyecto de antes de la 1.3 lee lo normal de sus archivos', async () => {
  const { reading, ...old } = { ...project(9), id: 'viejo' };
  expect(reading).toBe('normal');
  await saveProject(old as Project);
  const find = (projects: Project[]) => projects.find(({ id }) => id === 'viejo');
  expect(find(await listProjects())?.reading).toBe('normal');
  expect(find((await exportEverything()).projects)?.reading).toBe('normal');
});
