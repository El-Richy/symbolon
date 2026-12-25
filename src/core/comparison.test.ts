import { expect, test } from 'vitest';
import { labelledAnswers, sawLess, summaryPrompt, withUsableChoice } from './comparison';
import { NO_MEMORY } from './memory';
import { NO_ERRAND } from './note-taking';
import type { Answer, Turn } from './turn';

const answer = (id: string, change: Partial<Answer> = {}): Answer => ({
  id,
  model: `modelo-${id}`,
  baseUrl: null,
  text: `texto ${id}`,
  reasoning: '',
  status: 'done',
  cutShort: false,
  error: null,
  context: null,
  usage: null,
  price: null,
  ...change,
});
const turnWith = (...answers: Answer[]): Turn => ({
  id: 't',
  question: '¿Qué hora es?',
  answers,
  chosenId: answers[0]!.id,
  summary: null,
  includeOthers: false,
});
const missing = (count: number, fromFiles = 0): Answer['context'] => ({
  contextSize: 1_000,
  answerTokens: 250,
  instructions: { text: '', tokens: 0 },
  memory: NO_MEMORY,
  errand: NO_ERRAND,
  filesFirst: true,
  history: [],
  omitted: Array.from({ length: count }, (_, index) => ({ turnId: `${index}`, reason: 'no-space' })),
  questionTokens: 1,
  files: [{ fileId: 'f', name: 'f', status: 'partial', tokens: fromFiles, ranges: [] }],
});

test('señala solo a quien vio menos que otro', () => {
  const short = answer('b', { context: missing(2) });
  expect(sawLess([answer('a', { context: missing(0) }), short])).toEqual([short]);
  expect(sawLess([answer('a', { context: missing(2) }), short])).toEqual([]);
  expect(sawLess([answer('a', { context: missing(2, 50) }), short])).toEqual([short]);
});

test('si la elegida falló, sigue con la primera que respondió', () => {
  const failed = answer('a', { status: 'failed', text: '' });
  expect(withUsableChoice(turnWith(failed, answer('b'), answer('c'))).chosenId).toBe('b');
  expect(withUsableChoice(turnWith(failed)).chosenId).toBe('a');
});

test('no cambia la elegida si aún llega, o si dejó algo escrito', () => {
  for (const change of [
    { status: 'streaming', text: '' },
    { status: 'cancelled', text: 'A med' },
  ] as const) {
    expect(withUsableChoice(turnWith(answer('a', change), answer('b'))).chosenId).toBe('a');
  }
});

test('el resumen usa letras, sin nombres de modelos ni respuestas a medias', () => {
  const turn = turnWith(answer('a'), answer('b', { status: 'cancelled' }), answer('c'));
  expect(labelledAnswers(turn).map(({ letter, answer: { id } }) => letter + id)).toEqual(['Aa', 'Bc']);
  const prompt = summaryPrompt(turn);
  expect(prompt).toContain('¿Qué hora es?');
  expect(prompt).toContain('<respuesta letra="B">\ntexto c');
  expect(prompt).not.toContain('modelo-');
  expect(prompt).not.toContain('texto b');
});
