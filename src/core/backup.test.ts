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
      answers: [{ id: 'a1', model: 'demo', text: 'Quito', status: 'done', cutShort: false, error: null }],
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
  ['una respuesta elegida que no existe', backup((copy) => (copy.turns[0]!.chosenId = 'otra'))],
])('rechaza %s', (_name, text) => {
  expect(() => readBackup(text)).toThrow('no es una copia válida');
});
