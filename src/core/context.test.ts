import { expect, test } from 'vitest';
import { NORMAL_FILES_TOKENS } from './files';
import { composeContext, messagesOf, partsOf, sentTokens, type ContextInput } from './context';
import type { ProjectFile } from './project';
import { estimateTokens } from './tokens';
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
  includeOthers: false,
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

const textFile = (id: string, content: string): ProjectFile => ({
  id,
  projectId: 'p',
  name: `${id}.md`,
  kind: 'text',
  content,
  tokens: estimateTokens(content),
  addedAt: 0,
});
const image = (id: string, tokens = 1_000): ProjectFile => ({
  ...textFile(id, 'data:image/jpeg;base64,AA=='),
  kind: 'image',
  tokens,
});
const page = (index: number) => `Página ${index}. ${'Nada que ver con el asunto, solo relleno. '.repeat(28)}`;
const longFile = textFile(
  'largo',
  [...Array.from({ length: 60 }, (_, index) => page(index)), 'La clave del wifi es Kiwi.'].join('\n\n'),
);
const statuses = (input: Partial<ContextInput>) => compose(input).report.files.map(({ status }) => status);

test('un archivo corto llega entero, con su nombre y delante de la pregunta', () => {
  const { messages } = compose({ files: [textFile('notas', 'Mi perro se llama Kiwi.')] });
  expect(messages).toHaveLength(1);
  expect(messages[0]?.content).toMatch(
    /<archivo nombre="notas.md">\nMi perro se llama Kiwi.\n<\/archivo>\n\n¿y entonces\?$/,
  );
});

test('un archivo no desaparece aunque la conversación llene el sitio', () => {
  const previous = Array.from({ length: 30 }, (_, index) => filler(`t${index}`, 900));
  const { messages, report } = compose({ previous, files: [textFile('notas', 'Se llama Kiwi.')] });
  expect(report.omitted.length).toBeGreaterThan(0);
  expect(messages[0]?.content).toContain('Kiwi');
});

test('de un archivo largo entra el fragmento que responde, marcado como parte', () => {
  const { messages, report } = compose({ question: '¿cuál es la clave del wifi?', files: [longFile] });
  expect(report.files).toMatchObject([{ status: 'partial', name: 'largo.md' }]);
  expect(messages[0]?.content).toContain('[…]\n');
  expect(messages[0]?.content).toContain('Kiwi');
  expect(report.files[0]!.tokens).toBeLessThan(1_500);
});

test('si la pregunta no señala nada, entra el principio', () => {
  const { messages } = compose({ question: 'resúmelo', files: [longFile] });
  expect(messages[0]?.content).toContain('Página 0.');
});

test('los archivos tienen un tope aunque quepan más: se pagan en cada mensaje', () => {
  const files = [longFile, textFile('otro', longFile.content), textFile('tercero', longFile.content)];
  const { report } = compose({ question: 'resúmelo', files, contextSize: 1_000_000 });
  const total = report.files.reduce((sum, { tokens }) => sum + tokens, 0);
  expect(total).toBeGreaterThan(NORMAL_FILES_TOKENS / 2);
  expect(total).toBeLessThanOrEqual(NORMAL_FILES_TOKENS);
});

const filesTokens = (input: Partial<ContextInput>) =>
  compose(input).report.files.reduce((sum, { tokens }) => sum + tokens, 0);

test('en amplio, un documento largo entra entero si ocupa menos de la mitad del modelo', () => {
  const book = textFile('libro', longFile.content.repeat(2));
  const input = { question: '¿la clave del wifi?', files: [book], contextSize: 128_000 };
  expect(book.tokens).toBeGreaterThan(NORMAL_FILES_TOKENS);
  expect(statuses(input)).toEqual(['partial']);
  expect(statuses({ ...input, reading: 'wide' })).toEqual(['whole']);
  expect(sentText({ ...input, reading: 'wide' })).toContain(book.content.trim());
});

test('en amplio hay un tope, la mitad del modelo, y deja sitio a la conversación', () => {
  const files = [textFile('libro', longFile.content.repeat(40))];
  const input = { question: 'resúmelo', files, contextSize: 128_000, reading: 'wide' as const };
  expect(files[0]!.tokens).toBeGreaterThan(128_000);
  expect(filesTokens(input)).toBeGreaterThan(60_000);
  expect(filesTokens(input)).toBeLessThanOrEqual(64_000);
  const previous = Array.from({ length: 60 }, (_, index) => filler(`t${index}`, 900));
  const { report } = compose({ ...input, previous });
  expect(report.omitted).toEqual([]);
  expect(sentTokens(report)).toBeLessThanOrEqual(128_000 - report.answerTokens);
});

test('en un modelo pequeño, amplio nunca lee menos que normal', () => {
  const files = [textFile('libro', longFile.content.repeat(4))];
  for (const contextSize of [4_000, 8_192, 24_000, 32_768]) {
    const input = { question: 'resúmelo', files, contextSize };
    expect(filesTokens({ ...input, reading: 'wide' })).toBeGreaterThanOrEqual(filesTokens(input));
  }
});

test('dice qué archivos no entraron y por qué', () => {
  const files = [longFile, textFile('recetas', 'Harina y huevos.')];
  expect(statuses({ question: '¿la clave del wifi?', files })).toEqual(['partial', 'unrelated']);
  expect(statuses({ files: [image('foto')], images: false })).toEqual(['no-images']);
  expect(statuses({ files: [image('foto', 50_000)] })).toEqual(['no-space']);
});

test('las imágenes van con el primer mensaje de la persona, y solo las que entraron', () => {
  const { messages } = compose({
    instructions: 'Sé breve.',
    previous: [FACT],
    files: [image('a'), image('b', 50_000)],
    images: true,
  });
  expect(messages.map(({ role }) => role)).toEqual(['system', 'user', 'assistant', 'user']);
  expect(messages[1]?.content).toBe(FACT.question);
  expect(messages[1]?.images).toEqual(['data:image/jpeg;base64,AA==']);
  expect(compose({ files: [image('a')], images: false }).messages.at(-1)).not.toHaveProperty('images');
});

test('con archivos tampoco se pasa del límite, y el informe basta para reconstruirlo', () => {
  const files = [longFile, image('foto', 400), textFile('corto', 'Se llama Kiwi.')];
  for (const contextSize of [1_000, 4_000, 8_000, 32_000]) {
    for (const count of [0, 5, 40]) {
      const previous = Array.from({ length: count }, (_, index) => filler(`t${index}`, 300));
      const { messages, report } = compose({ previous, contextSize, files, question: '¿la clave del wifi?' });
      const total = messages.reduce((sum, { content }) => sum + estimateTokens(content), 0);
      expect(sentTokens(report) + report.answerTokens).toBeLessThanOrEqual(contextSize);
      expect(sentTokens(report)).toBeGreaterThanOrEqual(total);
      expect(messagesOf(report, previous, '¿la clave del wifi?', files)).toEqual(messages);
    }
  }
});

test('si el archivo ya se borró, al mirar una respuesta antigua lo dice', () => {
  const { report } = compose({ files: [textFile('notas', 'Se llama Kiwi.')] });
  expect(messagesOf(report, [], 'hola')[0]?.content).toContain('ya no está');
});

/** Un turno comparado: se eligió la B. */
const compared = (change: Partial<Turn> = {}): Turn => ({
  id: 'comparado',
  question: '¿Capital de Australia?',
  answers: [answer('a', 'Es Sídney.'), answer('b', 'Es Canberra.'), answer('c', 'Es Melbourne.')],
  chosenId: 'b',
  summary: null,
  includeOthers: false,
  ...change,
});
const summary = answer('s', 'No coinciden en la ciudad.');

test('el orden es instrucciones, archivos, conversación y pregunta', () => {
  const input = {
    instructions: 'Sé breve.',
    previous: [FACT, compared({ summary }), turn('t3', 'gracias', 'De nada.')],
    files: [textFile('notas', 'Kiwi come fruta.')],
  };
  const { report, messages } = compose(input);
  expect(partsOf(report, input.previous, '¿y entonces?', input.files).map(({ kind }) => kind)).toEqual([
    'instructions',
    'files',
    'asked',
    'answered',
    'asked',
    'answered',
    'comparison',
    'asked',
    'answered',
    'question',
  ]);
  // Nunca dos mensajes seguidos de la persona: algunos modelos los rechazan.
  expect(messages.map(({ role }) => role).join()).toBe(
    'system,user,assistant,user,assistant,user,assistant,user',
  );
  expect(messages[1]?.content).toMatch(/^Documentos adjuntos\.[^]*<\/archivo>\n\nMi perro se llama Kiwi$/);
  expect(messages[5]?.content).toMatch(/<\/resumen>\n\ngracias$/);
  expect(messages.at(-1)?.content).toBe('¿y entonces?');
});

test('con archivos enteros, lo enviado empieza igual en cada pregunta', () => {
  const input = { files: [textFile('notas', 'Kiwi come fruta.')], instructions: 'Sé breve.' };
  const first = compose({ ...input, question: FACT.question }).messages;
  const second = compose({ ...input, previous: [FACT], question: 'otra cosa' }).messages;
  expect(second.slice(0, 2)).toEqual(first);
});

test('el resumen dice cuál es la elegida, y uno a medias no va', () => {
  const sent = (change: Partial<Turn>) => compose({ previous: [compared(change)] }).messages.at(-1)!.content;
  expect(sent({ summary })).toMatch(/sigue con la B,[^]*<resumen>\nNo coinciden/);
  expect(sent({ summary })).not.toContain('Sídney');
  expect(sent({ summary, chosenId: 'c' })).toContain('sigue con la C,');
  const half = { ...answer('d', 'Es Can'), status: 'cancelled' as const };
  const answers = [...compared().answers.slice(0, 2), half];
  expect(sent({ summary, answers, chosenId: 'd' })).toContain('no tiene letra');
  for (const change of [{ status: 'cancelled' as const }, { cutShort: true }, { text: '' }]) {
    expect(sent({ summary: { ...summary, ...change } })).toBe('¿y entonces?');
  }
});

test('las otras respuestas van con su letra, sin decir de qué modelo son', () => {
  const { messages } = compose({ previous: [compared({ summary, includeOthers: true })] });
  const { content } = messages.at(-1)!;
  expect(content).toMatch(/letra="A">\nEs Sídney[^]*letra="C">\nEs Melbourne[^]*<resumen>/);
  expect(content).not.toMatch(/Canberra|demo/);
});

test('si no caben, se quitan las otras respuestas antes que el turno', () => {
  const answers = [answer('a', 'xyz'.repeat(4_000)), answer('b', 'Es Canberra.')];
  const long = compared({ answers, summary, includeOthers: true });
  const previous = [long, filler('t2', 3_000)];
  const { report, messages } = compose({ previous });
  expect(report.history[0]?.comparison).toMatchObject({ summary: true, others: 'no-space' });
  expect(report.omitted).toEqual([]);
  expect(messages[2]?.content).toContain('<resumen>');
  expect(messages[2]?.content).not.toContain('xyz');
  expect(messagesOf(report, previous, '¿y entonces?')).toEqual(messages);
  const wide = compose({ previous, contextSize: 32_000 });
  expect(wide.report.history[0]?.comparison?.others).toBe('sent');
});

test('con comparaciones tampoco se pasa del límite', () => {
  for (const contextSize of [1_000, 2_000, 4_000, 8_000]) {
    const previous = Array.from({ length: 12 }, (_, index) => ({
      ...compared({ summary, includeOthers: index % 2 === 0 }),
      id: `c${index}`,
    }));
    const { messages, report } = compose({ previous, contextSize });
    const total = messages.reduce((sum, { content }) => sum + estimateTokens(content), 0);
    expect(sentTokens(report)).toBeGreaterThanOrEqual(total);
    expect(sentTokens(report) + report.answerTokens).toBeLessThanOrEqual(contextSize);
  }
});

test('una respuesta de la 1.2 sigue enseñando sus archivos donde iban, con la pregunta', () => {
  const files = [textFile('notas', 'Come fruta.')];
  const { report } = compose({ previous: [FACT], files });
  const messages = messagesOf({ ...report, filesFirst: false }, [FACT], 'hola', files);
  expect(messages[0]?.content).toBe(FACT.question);
  expect(messages.at(-1)?.content).toMatch(/^Archivos del proyecto\.[^]*Come fruta[^]*\n\nhola$/);
});
