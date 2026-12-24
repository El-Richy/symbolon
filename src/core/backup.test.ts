import { expect, test } from 'vitest';
import { readBackup, writeBackup, type FullConversation } from './backup';

const conversation: FullConversation = {
  id: 'c1',
  title: 'Capitales',
  createdAt: 1,
  updatedAt: 2,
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
    },
  ],
};
const backup = (change: (copy: FullConversation) => void) => {
  const copy = structuredClone(conversation);
  change(copy);
  return writeBackup([copy], new Date(0));
};

test('lo que se exporta se puede volver a leer igual', () => {
  expect(readBackup(writeBackup([conversation], new Date(0)))).toEqual([conversation]);
});

test('la copia no dice a qué proveedor se preguntó', () => {
  const baseUrl = 'http://192.0.2.1:8080/v1';
  const text = backup((copy) => (copy.turns[0]!.answers[0]!.baseUrl = baseUrl));
  expect(text).not.toContain('192.0.2.1');
  expect(readBackup(text)).toEqual([conversation]);
});

test('una copia de la 1.0, sin precios ni resumen, se sigue leyendo', () => {
  const text = backup((copy) => {
    Reflect.deleteProperty(copy.turns[0]!, 'summary');
    Reflect.deleteProperty(copy.turns[0]!.answers[0]!, 'price');
  });
  expect(readBackup(text)[0]?.turns[0]).toMatchObject({ summary: null, answers: [{ price: null }] });
});

test('una respuesta que estaba llegando se lee como interrumpida', () => {
  const text = backup((copy) => (copy.turns[0]!.answers[0]!.status = 'streaming'));
  expect(readBackup(text)[0]?.turns[0]?.answers[0]?.status).toBe('cancelled');
});

test('descarta los campos que no conoce', () => {
  const text = backup((copy) => Object.assign(copy, { apiKey: 'sk-ajena' }));
  expect(readBackup(text)[0]).not.toHaveProperty('apiKey');
});

test.each([
  ['texto suelto', 'hola'],
  ['otro JSON', '{"format":"otro"}'],
  ['nulo', 'null'],
  ['una versión futura', writeBackup([], new Date(0)).replace('"version":1', '"version":2')],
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
  history: [{ turnId: 't0', answerId: 'a0', tokens: 20 }],
  omitted: [{ turnId: 't-1', reason: 'no-space' as const }],
  questionTokens: 12,
};

test('conserva lo que vio el modelo y los tokens que contó el proveedor', () => {
  const text = backup((copy) =>
    Object.assign(copy.turns[0]!.answers[0]!, {
      context,
      reasoning: 'mmm',
      usage: { input: 9, output: 5, reasoning: 4 },
    }),
  );
  expect(readBackup(text)[0]?.turns[0]?.answers[0]).toMatchObject({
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
  expect(readBackup(text)).toEqual([conversation]);
});

test('rechaza un informe de contexto que no cuadra', () => {
  const text = backup((copy) => (copy.turns[0]!.answers[0]!.context = { ...context, contextSize: -1 }));
  expect(() => readBackup(text)).toThrow('no es una copia válida');
});
