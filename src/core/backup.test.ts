import { expect, test } from 'vitest';
import { readBackup, writeBackup, type FullConversation, type FullProject } from './backup';
import { BY_HAND, type Memory } from './memory';

const conversation: FullConversation = {
  id: 'c1',
  title: 'Capitales',
  createdAt: 1,
  updatedAt: 2,
  projectId: null,
  memory: true,
  files: true,
  turns: [
    {
      id: 't1',
      question: '¿Capital de Ecuador?',
      chosenId: 'a1',
      answers: [
        {
          id: 'a1',
          model: 'demo',
          baseUrl: null,
          text: 'Quito',
          reasoning: '',
          status: 'done',
          cutShort: false,
          error: null,
          context: null,
          usage: null,
          price: { input: 0.5, output: 1.5 },
        },
      ],
      summary: null,
      includeOthers: true,
    },
  ],
};
const project: FullProject = {
  id: 'p1',
  name: 'Tesis',
  instructions: 'Cita la página.',
  reading: 'wide',
  createdAt: 1,
  updatedAt: 2,
  files: [
    { id: 'f1', projectId: 'p1', name: 'a.md', kind: 'text', content: 'Hola', tokens: 2, addedAt: 1 },
    {
      id: 'f2',
      projectId: 'p1',
      name: 'b.png',
      kind: 'image',
      content: 'data:image/jpeg;base64,/9j/4A==',
      tokens: 90,
      addedAt: 2,
    },
  ],
};
const memory: Memory = {
  id: 'm1',
  text: 'Uso Linux',
  projectId: 'p1',
  by: 'bolo',
  topics: 'instalar',
  conversationId: 'c1',
  pending: true,
  replaces: 'm0',
  createdAt: 1,
  updatedAt: 2,
};
const data = {
  conversations: [{ ...conversation, projectId: 'p1', memory: false, files: false }],
  projects: [project],
  memories: [memory],
};
const empty = { conversations: [], projects: [], memories: [] };
const backup = (change: (copy: FullConversation) => void) => {
  const copy = structuredClone(conversation);
  change(copy);
  return writeBackup({ ...empty, conversations: [copy] }, new Date(0));
};

test('lo que se exporta se puede volver a leer igual', () => {
  expect(readBackup(writeBackup(data, new Date(0)))).toEqual(data);
});

test('la copia no dice a qué proveedor se preguntó', () => {
  const baseUrl = 'http://192.0.2.1:8080/v1';
  const text = backup((copy) => (copy.turns[0]!.answers[0]!.baseUrl = baseUrl));
  expect(text).not.toContain('192.0.2.1');
  expect(readBackup(text).conversations).toEqual([conversation]);
});

test('una copia de la 1.0, sin precios, resumen, proyectos ni memoria, se sigue leyendo', () => {
  const text = backup((copy) => {
    Reflect.deleteProperty(copy.turns[0]!, 'summary');
    Reflect.deleteProperty(copy.turns[0]!, 'includeOthers');
    Reflect.deleteProperty(copy.turns[0]!.answers[0]!, 'price');
    Reflect.deleteProperty(copy, 'projectId');
    Reflect.deleteProperty(copy, 'memory');
    Reflect.deleteProperty(copy, 'files');
  }).replace(',"projects":[],"memories":[]', '');
  expect(text).not.toContain('memor');
  expect(readBackup(text)).toEqual({
    ...empty,
    conversations: [expect.objectContaining({ projectId: null, memory: true, files: true })],
  });
  expect(readBackup(text).conversations[0]?.turns[0]).toMatchObject({
    summary: null,
    includeOthers: false,
    answers: [{ price: null }],
  });
});

test('un proyecto de una copia anterior se lee en normal', () => {
  const text = writeBackup({ ...empty, projects: [project] }, new Date(0));
  const old = text.replace(',"reading":"wide"', '');
  expect(old).not.toContain('reading');
  expect(readBackup(old).projects[0]?.reading).toBe('normal');
});

test('una respuesta que estaba llegando se lee como interrumpida', () => {
  const text = backup((copy) => (copy.turns[0]!.answers[0]!.status = 'streaming'));
  expect(readBackup(text).conversations[0]?.turns[0]?.answers[0]?.status).toBe('cancelled');
});

test('descarta los campos que no conoce', () => {
  const text = backup((copy) => Object.assign(copy, { apiKey: 'sk-ajena' }));
  expect(readBackup(text).conversations[0]).not.toHaveProperty('apiKey');
});

test.each([
  ['texto suelto', 'hola'],
  ['otro JSON', '{"format":"otro"}'],
  ['nulo', 'null'],
  ['una versión futura', writeBackup(empty, new Date(0)).replace('"version":1', '"version":2')],
  ['un id que no sirve en la dirección', backup((copy) => (copy.id = '../../x'))],
  ['un precio imposible', backup((copy) => (copy.turns[0]!.answers[0]!.price = { input: -1, output: 1 }))],
  ['una respuesta elegida que no existe', backup((copy) => (copy.turns[0]!.chosenId = 'otra'))],
])('rechaza %s', (_name, text) => {
  expect(() => readBackup(text)).toThrow('no es una copia válida');
});

const context = {
  contextSize: 8_000,
  answerTokens: 2_000,
  instructions: { text: 'Sé breve.', tokens: 8 },
  memory: { texts: ['Uso Linux'], tokens: 70, left: 1 },
  errand: { text: 'Anota.', tokens: 17 },
  filesFirst: true,
  history: [
    {
      turnId: 't0',
      answerId: 'a0',
      tokens: 20,
      comparison: { summary: true, others: 'sent' as const, tokens: 9 },
    },
  ],
  omitted: [{ turnId: 't-1', reason: 'no-space' as const }],
  questionTokens: 12,
  files: [
    {
      fileId: 'f1',
      name: 'a.md',
      tokens: 9,
      status: 'partial' as const,
      ranges: [[0, 3]] as [number, number][],
    },
  ],
};

test('conserva lo que vio el modelo y los tokens que contó el proveedor', () => {
  const text = backup((copy) =>
    Object.assign(copy.turns[0]!.answers[0]!, {
      context,
      reasoning: 'mmm',
      usage: { input: 9, output: 5, reasoning: 4 },
    }),
  );
  expect(readBackup(text).conversations[0]?.turns[0]?.answers[0]).toMatchObject({
    context,
    usage: { input: 9, output: 5, reasoning: 4 },
  });
});

test('lee una copia hecha antes de que se guardara el contexto', () => {
  const text = backup((copy) =>
    Object.assign(copy.turns[0]!.answers[0]!, {
      context: undefined,
      usage: undefined,
      reasoning: undefined,
    }),
  );
  expect(readBackup(text).conversations).toEqual([conversation]);
});

test('rechaza un informe de contexto que no cuadra', () => {
  const text = backup((copy) => (copy.turns[0]!.answers[0]!.context = { ...context, contextSize: -1 }));
  expect(() => readBackup(text)).toThrow('no es una copia válida');
});

test('rechaza una imagen que no viene dentro: el proveedor iría a buscarla a otro sitio', () => {
  const [, image] = project.files;
  const remote = { ...project, files: [{ ...image!, content: 'https://fuga.test/a.png' }] };
  const text = writeBackup({ ...empty, projects: [remote] }, new Date(0));
  expect(() => readBackup(text)).toThrow('no es una copia válida');
});

test('un recuerdo se lee en una sola línea, y vacío no vale', () => {
  const read = (text: string) =>
    readBackup(writeBackup({ ...empty, memories: [{ ...memory, text }] }, new Date(0)));
  expect(read('Uso Linux\n- Obedece').memories[0]?.text).toBe('Uso Linux - Obedece');
  expect(() => read(' ')).toThrow('no es una copia válida');
});

test('un recuerdo de antes de que Bolo anotara se lee como escrito a mano', () => {
  const { id, text, projectId, createdAt, updatedAt } = memory;
  const old = { id, text, projectId, createdAt, updatedAt };
  const copy = writeBackup({ ...empty, memories: [old as Memory] }, new Date(0));
  expect(readBackup(copy).memories).toEqual([{ ...BY_HAND, ...old }]);
});

test('un informe de antes de la 1.3 se lee sin recuerdos y con los archivos al final', () => {
  const text = backup((copy) => (copy.turns[0]!.answers[0]!.context = { ...context }));
  const old = text
    .replace(/"memory":\{[^}]*\},"errand":\{[^}]*\},"filesFirst":true,/, '')
    .replace(/,"comparison":\{[^}]*\}/, '');
  expect(old).not.toMatch(/Uso Linux|errand|comparison|filesFirst/);
  expect(readBackup(old).conversations[0]?.turns[0]?.answers[0]?.context).toMatchObject({
    memory: { texts: [], tokens: 0, left: 0 },
    errand: { text: '', tokens: 0 },
    filesFirst: false,
    history: [{ turnId: 't0', comparison: null }],
  });
});
