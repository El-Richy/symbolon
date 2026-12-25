import { expect, test } from 'vitest';
import { composeContext, messagesOf, pickMemory, sentTokens } from './context';
import {
  BY_HAND,
  cleanMemory,
  MAX_MEMORIES,
  MAX_MEMORY,
  MAX_MEMORY_TOKENS,
  memoriesFor,
  relatedMemories,
  whyNotRemember,
  type Memory,
} from './memory';

let clock = 0;
const memory = (text: string, projectId: string | null = null): Memory => ({
  ...BY_HAND,
  id: `m${++clock}`,
  text,
  projectId,
  createdAt: clock,
  updatedAt: clock,
});
const LINUX = memory('Uso Linux Mint');
const many = Array.from({ length: 90 }, (_, index) => memory(`Dato cualquiera número ${index}, sin más`));

const pick = (memories: Memory[], question: string, sizes = [32_000], instructions = '') =>
  pickMemory(sizes, { memories, instructions, previous: [], question });

test('va aunque la pregunta no comparta ninguna palabra', () => {
  expect(pick([LINUX], '¿Cómo instalo un editor de video?')).toMatchObject({
    texts: ['Uso Linux Mint'],
    left: 0,
  });
});

test('si no caben todos, van los relacionados y los más recientes, sin pasar del tope', () => {
  const sent = pick([LINUX, ...many], '¿Qué versión de Linux tengo?');
  expect(sent.texts[0]).toBe('Uso Linux Mint');
  expect(sent.texts.at(-1)).toBe(many.at(-1)!.text);
  expect(sent.texts).not.toContain(many[0]!.text);
  expect(sent.tokens).toBeLessThanOrEqual(MAX_MEMORY_TOKENS);
  expect(sent.texts.length + sent.left).toBe(91);
});

test('en un modelo pequeño ocupan como mucho una décima parte', () => {
  const sent = pick(many, 'Hola', [128_000, 4_000]);
  expect(sent.tokens).toBeGreaterThan(0);
  expect(sent.tokens).toBeLessThanOrEqual(400);
});

test('nunca dejan sin sitio a la pregunta', () => {
  const contextSize = 1_000;
  const question = 'abc'.repeat(700);
  const memorySent = pick([LINUX], question, [contextSize]);
  expect(memorySent).toMatchObject({ texts: [], left: 1 });
  expect(
    composeContext({ instructions: '', previous: [], question, contextSize, memory: memorySent }).fits,
  ).toBe(true);
});

test('van detrás de las instrucciones, y el informe dice lo que se envió', () => {
  const instructions = 'Sé breve.';
  const input = { instructions, previous: [], question: 'Hola' };
  const sent = pickMemory([8_000], { ...input, memories: [LINUX] });
  const composed = composeContext({ ...input, contextSize: 8_000, memory: sent });
  if (!composed.fits) throw new Error('no cabe');
  const [system, question] = composed.messages;
  expect(system?.role).toBe('system');
  expect(system?.content).toMatch(/^Sé breve\.\n\nLo que la persona[^]*\n- Uso Linux Mint$/);
  expect(question?.content).toBe('Hola');
  expect(messagesOf(composed.report, [], 'Hola')).toEqual(composed.messages);

  const without = composeContext({ ...input, contextSize: 8_000 });
  if (!without.fits) throw new Error('no cabe');
  expect(sentTokens(composed.report) - sentTokens(without.report)).toBe(sent.tokens);
  expect(without.messages[0]?.content).toBe('Sé breve.');
});

test('lo de un proyecto no sale de él', () => {
  const own = memory('Aquí usamos Postgres', 'p1');
  const all = [LINUX, own, memory('Otra cosa', 'p2')];
  expect(memoriesFor(all, 'p1')).toEqual([LINUX, own]);
  expect(memoriesFor(all, null)).toEqual([LINUX]);
});

test('no guarda vacíos, repetidos ni más de la cuenta', () => {
  const fits = (text: string, projectId: string | null = null, id?: string) =>
    whyNotRemember([LINUX], { text: cleanMemory(text), projectId, ...(id && { id }) });
  expect(fits('  \n ')).toContain('Escribe');
  expect(fits('uso  LINUX mint.')).toContain('Ya estaba');
  expect(fits('Uso Linux Mint', 'p1')).toContain('Ya estaba');
  expect(fits('uso Linux Mint', null, LINUX.id)).toBeNull();
  expect(fits('Uso Linux Mint y Windows')).toBeNull();
  expect(whyNotRemember([memory('Programo en C')], { text: 'Programo en C++', projectId: null })).toBeNull();
  const full = Array.from({ length: MAX_MEMORIES }, (_, index) => memory(`Dato ${index}`));
  expect(whyNotRemember(full, { text: 'Uno más', projectId: null })).toContain('Borra alguno');
  expect(cleanMemory(`uno\n- dos ${'x'.repeat(300)}`)).toHaveLength(MAX_MEMORY);
  expect(cleanMemory('uno\n- dos')).toBe('uno - dos');
});

test('sabe qué recuerdos tienen que ver con la pregunta', () => {
  const linux = { ...LINUX, topics: 'instalar, programas, terminal' };
  const related = (question: string) => relatedMemories([linux], question).length > 0;
  expect(related('¿Cómo instalo un editor de video?')).toBe(true);
  expect(related('¿Qué programa me sirve?')).toBe(true);
  expect(related('¿Funciona en Linux?')).toBe(true);
  // Palabras que están en cualquier frase.
  expect(related('¿Cómo uso esto para cocinar?')).toBe(false);
  expect(related('Hola')).toBe(false);
});

test('uno por confirmar no se envía, y escribirlo a mano vale', () => {
  const waiting = { ...LINUX, pending: true };
  expect(memoriesFor([waiting], null)).toEqual([]);
  expect(whyNotRemember([waiting], { text: 'Uso Linux Mint', projectId: null })).toBeNull();
});
