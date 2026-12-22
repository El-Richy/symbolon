import { expect, test } from 'vitest';
import { buildMessages, type Answer, type Turn } from './turn';

const answer = (id: string, text: string): Answer => ({
  id,
  model: 'demo',
  text,
  status: 'done',
  cutShort: false,
  error: null,
});
const turn = (question: string, answers: Answer[], chosenId = answers[0]?.id ?? ''): Turn => ({
  id: question,
  question,
  answers,
  chosenId,
});

test('solo la respuesta elegida entra en el historial', () => {
  const previous = [turn('¿capital?', [answer('a', 'Lima'), answer('b', 'Quito')], 'b')];
  expect(buildMessages(previous, '¿y su río?')).toEqual([
    { role: 'user', content: '¿capital?' },
    { role: 'assistant', content: 'Quito' },
    { role: 'user', content: '¿y su río?' },
  ]);
});

test('omite los turnos que fallaron sin respuesta', () => {
  expect(buildMessages([turn('hola', [answer('a', '')])], 'otra vez')).toEqual([
    { role: 'user', content: 'otra vez' },
  ]);
});
