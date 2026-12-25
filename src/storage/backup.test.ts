import 'fake-indexeddb/auto';
import { beforeEach, expect, test } from 'vitest';
import type { Conversation } from '../core/conversation';
import type { Project, ProjectFile } from '../core/project';
import type { Turn } from '../core/turn';
import { exportEverything, importEverything } from './backup';
import { clearEverything } from './clear';
import { addTurn, listConversations, loadTurns } from './conversations';
import { addFile, deleteProject, listProjects, loadFiles } from './projects';

const conversation = (updatedAt: number, projectId: string | null = null): Conversation => ({
  id: 'c1',
  title: 'c1',
  createdAt: 1,
  updatedAt,
  projectId,
});
const turn = (question: string): Turn => ({
  id: question,
  question,
  answers: [],
  chosenId: '',
  summary: null,
});
const project = (updatedAt: number): Project => ({
  id: 'p1',
  name: 'Tesis',
  instructions: '',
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

beforeEach(clearEverything);

test('una copia se restaura en un navegador vacío, con proyectos y archivos', async () => {
  await addFile(project(1), file('f1'));
  await addTurn(conversation(1, 'p1'), 0, turn('hola'));
  const copy = await exportEverything();
  await clearEverything();
  expect(await importEverything(copy)).toEqual({ conversations: ['c1'], projects: ['p1'] });
  expect(await exportEverything()).toEqual(copy);
  expect(await loadFiles('p1')).toEqual([file('f1')]);
});

test('una copia vieja no pisa lo más reciente', async () => {
  await addTurn(conversation(1), 0, turn('hola'));
  await addFile(project(1), file('f1'));
  const old = await exportEverything();
  await addTurn(conversation(9), 1, turn('nueva'));
  await addFile(project(9), file('f2'));
  expect(await importEverything(old)).toEqual({ conversations: [], projects: [] });
  expect((await loadTurns('c1')).map(({ question }) => question)).toEqual(['hola', 'nueva']);
  expect((await loadFiles('p1')).map(({ id }) => id)).toEqual(['f1', 'f2']);
});

test('una conversación de un proyecto que no viene en la copia queda suelta', async () => {
  await importEverything({ conversations: [{ ...conversation(1, 'perdido'), turns: [] }], projects: [] });
  expect((await listConversations())[0]?.projectId).toBeNull();
});

test('borrar un proyecto quita sus archivos y deja sus conversaciones', async () => {
  await addFile(project(1), file('f1'));
  await addTurn(conversation(1, 'p1'), 0, turn('hola'));
  await deleteProject('p1');
  expect(await listProjects()).toEqual([]);
  expect(await loadFiles('p1')).toEqual([]);
  expect(await listConversations()).toMatchObject([{ id: 'c1', projectId: null }]);
});
