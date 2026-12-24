import { expect, test } from 'vitest';
import { composeContext, messagesOf, sentTokens, type ContextInput } from './context';
import type { Answer, Turn } from './turn';

const answer = (id: string, text: string): Answer => ({
  id,
  model: 'demo',
  baseUrl: null,
  text,
  reasoning: '',
  status: 'done',
  cutShort: false,
  error: null,
  context: null,
  usage: null,
  price: null,
});
const turn = (id: string, question: string, text: string): Turn => ({
  id,
  question,
  answers: [answer(`${id}-a`, text)],
  chosenId: `${id}-a`,
  summary: null,
});

/** Un turno que ocupa unos `tokens` tokens. */
const filler = (id: string, tokens: number) => turn(id, 'sigue', 'abc'.repeat(tokens));

function compose(input: Partial<ContextInput>) {
  const composed = composeContext({
    instructions: '',
    previous: [],
    question: '¿y entonces?',
    contextSize: 8_000,
    ...input,
  });
  if (!composed.fits) throw new Error('no cabe');
  return composed;
}
const sentText = (input: Partial<ContextInput>) =>
  compose(input)
    .messages.map(({ content }) => content)
    .join('\n');

const FACT = turn('dato', 'Mi perro se llama Kiwi', 'Anotado.');

test('un dato reciente llega al modelo', () => {
  expect(sentText({ previous: [filler('t1', 3_000), FACT] })).toContain('Kiwi');
});

test('un dato de hace muchos turnos llega si todo cabe', () => {
  const previous = [FACT, ...Array.from({ length: 50 }, (_, index) => filler(`t${index}`, 50))];
  expect(sentText({ previous })).toContain('Kiwi');
});

test('un modelo grande ve lo que a uno pequeño no le cabe', () => {
  const previous = [FACT, filler('t1', 4_000), filler('t2', 4_000)];
  expect(sentText({ previous, contextSize: 8_000 })).not.toContain('Kiwi');
  expect(sentText({ previous, contextSize: 128_000 })).toContain('Kiwi');
});

test('lo que no cabe queda anotado como omitido', () => {
  const { report } = compose({ previous: [FACT, filler('t1', 4_000), filler('t2', 4_000)] });
  expect(report.history.map(({ turnId }) => turnId)).toEqual(['t2']);
  expect(report.omitted).toEqual([
    { turnId: 'dato', reason: 'no-space' },
    { turnId: 't1', reason: 'no-space' },
  ]);
});

test('no deja huecos: tras un turno que no cabe, no entra otro más antiguo', () => {
  const { report } = compose({ previous: [FACT, filler('enorme', 9_000), filler('t2', 100)] });
  expect(report.history.map(({ turnId }) => turnId)).toEqual(['t2']);
});

test('los turnos entran enteros, nunca media respuesta', () => {
  const long = turn('t1', 'sigue', 'xyz'.repeat(5_000));
  const { messages } = compose({ previous: [long, filler('t2', 2_000)] });
  expect(messages.some(({ content }) => long.answers[0]!.text.startsWith(content))).toBe(false);
});

test('las instrucciones llegan siempre, aunque el historial se recorte', () => {
  const { messages } = compose({
    instructions: ' Responde en verso. ',
    previous: [filler('t1', 5_900), filler('t2', 5_900)],
  });
  expect(messages[0]).toEqual({ role: 'system', content: 'Responde en verso.' });
});

test('solo la respuesta elegida entra en el historial', () => {
  const compared: Turn = {
    ...FACT,
    answers: [answer('a', 'Lima'), answer('b', 'Quito')],
    chosenId: 'b',
    summary: null,
  };
  expect(compose({ previous: [compared] }).messages.map(({ content }) => content)).toEqual([
    FACT.question,
    'Quito',
    '¿y entonces?',
  ]);
});

test('un turno sin respuesta no entra, y no corta los anteriores', () => {
  const { report, messages } = compose({ previous: [FACT, turn('fallido', 'hola', '')] });
  expect(report.omitted).toEqual([{ turnId: 'fallido', reason: 'no-answer' }]);
  expect(messages.map(({ role }) => role)).toEqual(['user', 'assistant', 'user']);
});

test('si la pregunta sola no cabe, lo dice en vez de recortarla', () => {
  const question = 'abc'.repeat(7_000);
  expect(composeContext({ instructions: '', previous: [], question, contextSize: 8_000 })).toMatchObject({
    fits: false,
    available: 6_000,
  });
});

test('deja sitio para la respuesta: un cuarto, hasta 4.096', () => {
  expect(compose({ contextSize: 8_000 }).report.answerTokens).toBe(2_000);
  expect(compose({ contextSize: 128_000 }).report.answerTokens).toBe(4_096);
});

test('nunca pasa del límite y el informe describe justo lo enviado', () => {
  for (const contextSize of [1_000, 8_000, 32_000]) {
    for (let count = 0; count < 40; count += 3) {
      const previous = Array.from({ length: count }, (_, index) =>
        filler(`t${index}`, (index * 397) % 1_500),
      );
      const { messages, report } = compose({ previous, contextSize, instructions: 'Sé breve.' });
      expect(sentTokens(report) + report.answerTokens).toBeLessThanOrEqual(contextSize);
      expect(messagesOf(report, previous, '¿y entonces?')).toEqual(messages);
      expect(report.history.length + report.omitted.length).toBe(count);
    }
  }
});
