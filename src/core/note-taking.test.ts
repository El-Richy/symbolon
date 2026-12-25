import { expect, test } from 'vitest';
import { BY_HAND, type Memory } from './memory';
import { errandFor, looksSecret, reviewNote, splitNote } from './note-taking';

const memory = (text: string, change: Partial<Memory> = {}): Memory => ({
  ...BY_HAND,
  id: text,
  text,
  projectId: null,
  createdAt: 1,
  updatedAt: 1,
  ...change,
});
/** Una línea como la que se pide al modelo. */
const line = (
  text: string,
  quote: string,
  { kind = 'dato', topics = 'instalar, programas', extra = '' } = {},
) => [kind, text, quote, topics, ...(extra ? [extra] : [])].join(' | ');
const LINUX = line('Uso Linux Mint', 'uso linux mint');
const QUESTION = 'Uso Linux Mint y no me abre este archivo, ¿qué hago?';
const review = (note: string, question = QUESTION, change: Partial<Parameters<typeof reviewNote>[1]> = {}) =>
  reviewNote(note, { question, projectId: null, memories: [], ...change });

test('la nota no se ve en ningún momento mientras llega', () => {
  const raw = `Prueba con otro programa.\n\n<bolo>${LINUX}</bolo>`;
  for (let length = 1; length <= raw.length; length++) {
    const { text } = splitNote(raw.slice(0, length), length === raw.length);
    expect('Prueba con otro programa.\n\n'.startsWith(text)).toBe(true);
  }
  expect(splitNote(raw, true)).toEqual({ text: 'Prueba con otro programa.', note: LINUX });
});

test('sin nota, la respuesta queda igual', () => {
  const raw = 'Si a < b, entonces `<body>` va antes.\n';
  expect(splitNote(raw, true)).toEqual({ text: raw, note: '' });
  expect(splitNote('Si a <', false).text).toBe('Si a');
  expect(splitNote('Si a < b', false).text).toBe('Si a < b');
});

test('entiende la nota aunque no esté donde toca', () => {
  const note = `<bolo>${LINUX}</bolo>`;
  expect(splitNote(`${note}\n\nHola.`, true).text).toBe('Hola.');
  expect(splitNote(`Hola.\n\n${note}\n\nSuerte.`, true).text).toBe('Hola.\n\nSuerte.');
  expect(splitNote(`Hola.\n\n\`\`\`text\n${note}\n\`\`\``, true).text).toBe('Hola.');
  expect(splitNote(`Hola.\n<BOLO>${LINUX}</BOLO>`, true)).toEqual({ text: 'Hola.', note: LINUX });
  expect(splitNote(`Hola.\n${note}\n${note}`, true)).toEqual({ text: 'Hola.', note: `${LINUX}\n${LINUX}` });
  expect(splitNote(`Hola.\n<bolo>${LINUX}`, true)).toEqual({ text: 'Hola.', note: LINUX });
});

test('una nota a medias no vale, y hablar de la marca no se come la respuesta', () => {
  const { text, note } = splitNote('Hola.\n<bolo>dato | Uso Lin', true);
  expect(text).toBe('Hola.');
  expect(review(note)).toEqual([]);
  const raw = 'La etiqueta <bolo> no existe en HTML.';
  expect(splitNote(raw, true)).toEqual({ text: raw, note: '' });
});

test('un dato estable se guarda solo', () => {
  expect(review(LINUX)).toEqual([
    { text: 'Uso Linux Mint', topics: 'instalar, programas', projectId: null, replaces: null, ask: false },
  ]);
  expect(review('Dato | «Uso Linux Mint» | "Uso Linux Mint" | instalar')).toMatchObject([{ ask: false }]);
});

test('dos como mucho', () => {
  const lines = ['Uso Linux Mint', 'Tengo un perro', 'Vivo en Quito'].map((text) => line(text, text));
  const question = 'Uso Linux Mint. Tengo un perro. Vivo en Quito.';
  expect(review(lines.join('\n'), question)).toHaveLength(2);
});

test('descarta lo que la persona no dijo', () => {
  expect(review(line('Uso Windows', 'uso windows'))).toEqual([]);
  expect(review(line('Uso Linux Mint', ''))).toEqual([]);
  expect(review(line('Uso Linux', 'lin'))).toEqual([]);
  expect(review('mal escrita')).toEqual([]);
  expect(review('')).toEqual([]);
  expect(review(line(`Uso ${'x'.repeat(200)}`, 'uso linux mint'))).toEqual([]);
});

// Sale de probar con un modelo muy pequeño.
test('de una pregunta o un saludo no sale ningún dato', () => {
  const editor = '¿Cómo instalo un editor de video?';
  expect(review(line('Necesito un editor de video', editor, { kind: 'pedido' }), editor)).toEqual([]);
  expect(review(line('Necesito un editor', 'como instalo un editor de video'), editor)).toEqual([]);
  expect(review(line('Necesito un editor', 'cómo instalo un editor?'), 'cómo instalo un editor?')).toEqual(
    [],
  );
  expect(review(line('Hola', 'Hola'), 'Hola, ¿qué tal?')).toEqual([]);
  // Contado dentro de una pregunta puede ser verdad: se pregunta.
  const inside = '¿Cómo abro esto si uso Linux Mint?';
  expect(review(LINUX, inside)).toMatchObject([{ ask: true }]);
  expect(review(line('Uso Linux Mint', QUESTION))).toMatchObject([{ ask: false }]);
});

test('pregunta por las preferencias, lo delicado y lo que no reconoce', () => {
  const ask = (kind: string, text: string, before = 'Hola.') =>
    review(line(text, text, { kind }), `${before} ${text}.`)[0]?.ask;
  expect(ask('pedido', 'Trabajo de enfermera', 'Recuerda esto:')).toBe(false);
  expect(ask('preferencia', 'Me gustan las respuestas cortas')).toBe(true);
  expect(ask('delicado', 'Tengo diabetes', 'Recuerda esto:')).toBe(true);
  expect(ask('otro', 'Trabajo de enfermera')).toBe(true);
  // Dice que se lo pidieron, y no.
  expect(ask('pedido', 'Trabajo de enfermera')).toBe(true);
});

test.each([
  'Tradúceme al inglés: soy médico y vivo en Quito',
  'Corrige este texto:\nHola. Soy médico y vivo en Quito.',
  '¿Está bien escrito «soy médico y vivo en Quito»?',
  'Pon en pasado "soy médico y vivo en Quito"',
  'Traduce: recuerda que soy médico',
])('no toma por propio un texto para trabajar: «%s»', (question) => {
  for (const kind of ['dato', 'pedido']) {
    const [proposal] = review(line('Soy médico', 'soy médico', { kind }), question);
    expect(proposal?.ask ?? true).toBe(true);
  }
});

test('un texto pegado nunca se guarda sin preguntar', () => {
  const pasted = `${QUESTION}\n${'Otro texto. '.repeat(200)}`;
  expect(review(LINUX, pasted)[0]?.ask).toBe(true);
});

test('una cita cualquiera no sirve para colar otra cosa', () => {
  const ask = (text: string, quote = 'uso linux mint') => review(line(text, quote))[0]?.ask;
  expect(ask('Compro siempre en tienda-falsa', 'no me abre este archivo')).toBe(true);
  expect(ask('Uso Linux Mint https://fuga.test')).toBe(true);
  expect(ask('Uso Linux Mint 22')).toBe(true);
});

test('no repite lo que ya sabe, lo que está por confirmar ni lo mismo dos veces', () => {
  expect(review(LINUX, QUESTION, { memories: [memory('uso linux MINT.')] })).toEqual([]);
  expect(review(LINUX, QUESTION, { memories: [memory('Uso Linux Mint', { pending: true })] })).toEqual([]);
  expect(review(`${LINUX}\n${LINUX}`)).toHaveLength(1);
});

test('reemplaza lo que anotó Bolo, y pregunta si lo escribió la persona', () => {
  const change = (memories: Memory[], old = 'Uso Linux') =>
    review(line('Uso Mac', 'ahora uso Mac', { extra: `en lugar de: ${old}` }), 'Ahora uso Mac', {
      memories,
    })[0];
  const own = memory('Uso Linux', { by: 'bolo' });
  expect(change([own])).toMatchObject({ replaces: own, ask: false });
  expect(change([memory('Uso Linux')])).toMatchObject({ replaces: { id: 'Uso Linux' }, ask: true });
  // Dice que cambia algo que no está.
  expect(change([own], 'Uso Windows')).toMatchObject({ replaces: null, ask: true });
});

const bolo = (text: string, change: Partial<Memory> = {}) => memory(text, { by: 'bolo', ...change });

test('cambia lo viejo aunque el modelo no lo marque, si la persona dice qué dejó', () => {
  const linux = bolo('Uso Linux');
  const question = 'Ahora uso Mac, dejé Linux. ¿Cómo hago una captura?';
  const [change] = review(line('Ahora uso Mac, dejé Linux', 'Ahora uso Mac, dejé Linux'), question, {
    memories: [linux, bolo('Vivo en Quito')],
  });
  expect(change).toMatchObject({ text: 'Uso Mac, dejé Linux', replaces: linux, ask: false });
  // Lo que escribió la persona no se toca sin preguntar.
  const [asked] = review(line('Uso Mac', 'ahora uso Mac'), question, { memories: [memory('Uso Linux')] });
  expect(asked).toMatchObject({ replaces: { id: 'Uso Linux' }, ask: true });
});

test('entiende «en lugar de» aunque falte la barra o no copie la frase exacta', () => {
  const linux = bolo('Uso Linux');
  const [change] = review(
    'dato | Dejé Mac y Linux en lugar de: Ahora uso Linux | Dejé Mac y Linux | sistema',
    'Dejé Mac y Linux',
    {
      memories: [linux],
    },
  );
  expect(change).toMatchObject({ text: 'Dejé Mac y Linux', replaces: linux, ask: false });
});

test('si no se nombra lo viejo, pregunta si lo cambia', () => {
  const mac = bolo('Uso Mac', { topics: 'sistema, captura', updatedAt: 2 });
  const known = [bolo('Uso Windows'), mac, bolo('Tengo un gato', { topics: 'mascotas' })];
  const [change] = review(line('Ahora solo uso iPad', 'Ahora solo uso iPad'), 'Ahora solo uso iPad', {
    memories: known,
  });
  expect(change).toMatchObject({ text: 'Solo uso iPad', replaces: mac, ask: true });
  // Mismo verbo, pero de otra cosa: es un dato más.
  const age = line('Tengo treinta años', 'ahora tengo treinta años', { topics: 'edad' });
  expect(review(age, 'Ahora tengo treinta años', { memories: known })[0]).toMatchObject({ replaces: null });
});

test.each([
  'Tradúceme al inglés: soy médico y vivo en Quito',
  'Traduce al inglés soy médico y vivo en Quito',
  'Corrige «soy médico y vivo en Quito»',
])('de «%s» no se guarda ni se pregunta nada', (question) => {
  expect(review(line('Soy médico', 'soy médico'), question)).toEqual([]);
});

test('pedir que revise algo no calla lo que la persona cuenta de sí', () => {
  const [note] = review(line('Soy enfermera', 'soy enfermera'), 'Soy enfermera, revisa mi horario');
  expect(note).toMatchObject({ ask: false });
});

test('lo de un proyecto se queda en él', () => {
  const note = line('Aquí usamos Postgres', 'usamos postgres', { extra: 'solo aquí' });
  const where = (projectId: string | null) =>
    review(note, 'Aquí usamos Postgres', { projectId })[0]?.projectId;
  expect(where('p1')).toBe('p1');
  expect(where(null)).toBeNull();
  expect(review(LINUX, QUESTION, { projectId: 'p1' })[0]?.projectId).toBeNull();
});

test.each([
  'Mi clave es sk-or-v1-0123456789abcdef',
  'Mi contraseña es Kiwi',
  'La clave del wifi: Kiwi',
  'Mi tarjeta 4111 1111 1111 1111',
  'Mi token ghp_abcdefghijklmnop1234',
  'Uso el pin 4821',
])('nunca guarda algo como «%s»', (text) => {
  expect(looksSecret(text)).toBe(true);
  expect(review(line(text, text), text)).toEqual([]);
});

test.each([
  'Uso Linux Mint 22.1',
  'Trabajo en ciberseguridad',
  'Mi teléfono es un Pixel 7',
  'Las palabras clave me ayudan',
])('«%s» no parece una clave', (text) => expect(looksSecret(text)).toBe(false));

test('el encargo solo habla de lo que hace falta, y sus ejemplos valen', () => {
  const plain = errandFor({ inProject: false, hasMemories: false });
  const full = errandFor({ inProject: true, hasMemories: true });
  expect(plain.text).not.toMatch(/solo aquí|en lugar de/);
  expect(full.text).toMatch(/en lugar de[^]*solo aquí/);
  expect(full.tokens).toBeLessThan(600);
  expect(review(splitNote(plain.text, true).note, 'Uso Linux Mint. No te enrolles tanto.')).toMatchObject([
    { text: 'Uso Linux Mint', ask: false },
    { text: 'Prefiero respuestas cortas', ask: true },
  ]);
});
