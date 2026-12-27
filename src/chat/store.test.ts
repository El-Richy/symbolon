import 'fake-indexeddb/auto';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { messagesOf } from '../core/context';
import type { Answer } from '../core/turn';
import { clearEverything } from '../storage/clear';
import { exportEverything } from '../storage/backup';
import { loadTurns } from '../storage/conversations';
import * as db from '../storage/db';
import { useChatStore } from './store';

const fetchMock = vi.fn<typeof fetch>();
const chat = () => useChatStore.getState();
const turnsOf = (id: string) => chat().turns[id] ?? [];
const lastAnswer = (id: string) => turnsOf(id).at(-1)?.answers[0] as Answer;
const settled = (id: string) => vi.waitFor(() => expect(lastAnswer(id).status).not.toBe('streaming'));
const sentMessages = () => JSON.parse(String(fetchMock.mock.lastCall?.[1]?.body)).messages;

const event = (text: string) => `data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\n`;
const reply = (text: string) => new Response(`${event(text)}data: [DONE]\n\n`);

/** Una respuesta que se escribe a mano desde la prueba y se queda abierta. Con un error, se corta. */
function openReply() {
  let controller: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({ start: (created) => void (controller = created) });
  fetchMock.mockImplementationOnce(async (_url, init) => {
    init?.signal?.addEventListener('abort', () => {
      try {
        controller.error(new DOMException('Aborted', 'AbortError'));
      } catch {
        /* ya estaba cerrada */
      }
    });
    return new Response(body);
  });
  return (data: string | Error) =>
    data instanceof Error ? controller.error(data) : controller.enqueue(new TextEncoder().encode(data));
}

const MODEL = {
  baseUrl: 'https://proveedor.test/v1',
  apiKey: 'sk-demo',
  model: 'demo',
  contextSize: 8_000,
  price: null,
  images: null,
};

/** Simula cerrar y volver a abrir la app: memoria nueva, los mismos datos guardados. */
async function reopen() {
  useChatStore.setState(useChatStore.getInitialState(), true);
  await chat().start();
}

function ask(question: string, id: string | null = null): string {
  const accepted = chat().send(id, question);
  if (!accepted) throw new Error('no aceptó la pregunta');
  return accepted;
}

beforeEach(async () => {
  vi.stubGlobal('fetch', fetchMock);
  await clearEverything();
  await reopen();
  chat().connect(MODEL);
});
afterEach(async () => {
  vi.restoreAllMocks();
  await chat().clearAll();
  vi.unstubAllGlobals();
  fetchMock.mockReset();
});

test('guarda la pregunta y la respuesta, y recuerda la conversación', async () => {
  fetchMock.mockResolvedValueOnce(reply('Quito')).mockResolvedValueOnce(reply('El Machángara'));
  const id = ask(' ¿Capital de Ecuador? ');
  await settled(id);
  expect(lastAnswer(id)).toMatchObject({ text: 'Quito', status: 'done', model: 'demo' });
  expect(chat().conversations[0]?.title).toBe('¿Capital de Ecuador?');

  expect(ask('¿Y su río?', id)).toBe(id);
  await settled(id);
  expect(sentMessages()).toEqual([
    { role: 'user', content: '¿Capital de Ecuador?' },
    { role: 'assistant', content: 'Quito' },
    { role: 'user', content: '¿Y su río?' },
  ]);
});

test('al volver a abrir conserva la conexión y la conversación', async () => {
  fetchMock.mockResolvedValueOnce(reply('Quito'));
  const id = ask('¿Capital?');
  await settled(id);
  await vi.waitFor(async () => expect((await loadTurns(id))[0]?.answers[0]?.status).toBe('done'));

  await reopen();
  expect(chat().connections[0]).toMatchObject(MODEL);
  await chat().open(id);
  expect(lastAnswer(id).text).toBe('Quito');
});

test('cerrar la pestaña a mitad de una respuesta conserva la pregunta', async () => {
  openReply();
  const id = ask('¿Capital?');
  await vi.waitFor(async () => expect(await loadTurns(id)).toHaveLength(1));
  await reopen();
  await chat().open(id);
  expect(turnsOf(id)[0]).toMatchObject({ question: '¿Capital?', answers: [{ status: 'cancelled' }] });
});

test('enviar dos veces seguidas solo envía una', () => {
  openReply();
  const id = ask('hola');
  expect(chat().send(id, 'hola')).toBeNull();
  expect(turnsOf(id)).toHaveLength(1);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

test('sin conexión no acepta la pregunta y lo explica', () => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  expect(chat().send(null, 'hola')).toBeNull();
  expect(chat().conversations).toHaveLength(0);
  expect(chat().notice).toContain('No hay conexión');
});

test('dos conversaciones pueden responder a la vez sin mezclarse', async () => {
  const writeFirst = openReply();
  const first = ask('primera');
  const writeSecond = openReply();
  const second = ask('segunda');
  writeSecond(event('dos'));
  writeFirst(event('uno'));
  await vi.waitFor(() => expect([lastAnswer(first).text, lastAnswer(second).text]).toEqual(['uno', 'dos']));

  chat().cancel(lastAnswer(first).id);
  await settled(first);
  expect(lastAnswer(second).status).toBe('streaming');
});

test('borrar una conversación mientras responde corta la petición y no deja nada', async () => {
  const write = openReply();
  const id = ask('hola');
  write(event('Ho'));
  await vi.waitFor(() => expect(lastAnswer(id).text).toBe('Ho'));
  chat().remove(id);
  expect(fetchMock.mock.lastCall?.[1]?.signal?.aborted).toBe(true);
  await vi.waitFor(async () => expect((await exportEverything()).conversations).toEqual([]));
  expect(await loadTurns(id)).toEqual([]);
  expect(chat().turns).toEqual({});
});

test.each(['beforeunload', 'pagehide'])(
  'si el navegador corta la respuesta al irse (%s), no es un fallo del proveedor',
  async (leaving) => {
    const send = openReply();
    const id = ask('¿Capital?');
    send(event('Había una'));
    await vi.waitFor(() => expect(lastAnswer(id).text).toBe('Había una'));
    window.dispatchEvent(new Event(leaving));
    send(new TypeError('Error in input stream')); // Lo mismo que da Firefox si se cae la red.
    await settled(id);
    expect(lastAnswer(id)).toMatchObject({ status: 'cancelled', text: 'Había una', error: null });
  },
);

test('si al final no se fue, un corte vuelve a ser un fallo', async () => {
  const send = openReply();
  const id = ask('¿Capital?');
  send(event('Había una'));
  await vi.waitFor(() => expect(lastAnswer(id).text).toBe('Había una'));
  window.dispatchEvent(new Event('beforeunload')); // Un enlace que abre otro programa, por ejemplo.
  const now = performance.now();
  vi.spyOn(performance, 'now').mockReturnValue(now + 5_000);
  send(new TypeError('Error in input stream'));
  await settled(id);
  expect(lastAnswer(id)).toMatchObject({ status: 'failed', text: 'Había una' });
});

test('cancelar conserva lo que ya llegó y deja seguir', async () => {
  const write = openReply();
  const id = ask('cuéntame algo');
  write(event('Había una'));
  await vi.waitFor(() => expect(lastAnswer(id).text).toBe('Había una'));
  chat().cancel(lastAnswer(id).id);
  await settled(id);
  expect(lastAnswer(id)).toMatchObject({ status: 'cancelled', text: 'Había una', error: null });

  fetchMock.mockResolvedValueOnce(reply('vez'));
  expect(chat().send(id, 'sigue')).toBe(id);
});

test('reintentar repite la pregunta en el mismo turno, con el modelo activo', async () => {
  fetchMock.mockResolvedValueOnce(new Response('{}', { status: 404 })).mockResolvedValueOnce(reply('Hola'));
  const id = ask('hola');
  await settled(id);
  expect(lastAnswer(id)).toMatchObject({ status: 'failed', error: expect.stringContaining('modelo') });

  chat().connect({ ...MODEL, model: 'otro' });
  chat().retry(id);
  await settled(id);
  expect(turnsOf(id)).toHaveLength(1);
  expect(lastAnswer(id)).toMatchObject({ status: 'done', text: 'Hola', model: 'otro' });
  expect(sentMessages()).toEqual([{ role: 'user', content: 'hola' }]);
});

test('si no se puede guardar, el chat sigue y se avisa', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(db, 'openSymbolonDb').mockRejectedValue(new DOMException('lleno', 'QuotaExceededError'));
  fetchMock.mockResolvedValueOnce(reply('Hola'));
  const id = ask('hola');
  await settled(id);
  expect(lastAnswer(id).text).toBe('Hola');
  await vi.waitFor(() => expect(chat().notice).toContain('No queda espacio'));
});

test('importar una copia dañada no toca lo que hay', async () => {
  fetchMock.mockResolvedValueOnce(reply('Hola'));
  const id = ask('hola');
  await settled(id);
  await expect(chat().importBackup('{"format":"otro"}')).rejects.toThrow('No se importó nada');
  expect(chat().conversations.map((conversation) => conversation.id)).toEqual([id]);
});

test('si el borrado falla, no aparenta haber borrado', async () => {
  vi.spyOn(db, 'openSymbolonDb').mockRejectedValue(new Error('roto'));
  await expect(chat().clearAll()).rejects.toThrow();
  expect(chat().connections).toHaveLength(1);
});

test('borrar todo elimina también la clave y las instrucciones', async () => {
  await chat().setInstructions('Sé breve.');
  await chat().clearAll();
  await reopen();
  expect(chat().connections).toEqual([]);
  expect(chat().instructions).toBe('');
});

test('lo que se envió es justo lo que enseña el informe guardado', async () => {
  await chat().setInstructions('Responde en verso.');
  const long = 'abc'.repeat(3_000);
  fetchMock.mockImplementation(async () => reply(long));
  const id = ask('primera');
  await settled(id);
  for (const question of ['segunda', 'tercera']) {
    ask(question, id);
    await settled(id);
  }
  const sent = sentMessages();
  await vi.waitFor(async () => expect((await loadTurns(id))[2]?.answers[0]?.status).toBe('done'));

  const turns = await loadTurns(id);
  const report = turns[2]!.answers[0]!.context!;
  expect(report.omitted).toEqual([{ turnId: turns[0]!.id, reason: 'no-space' }]);
  expect(messagesOf(report, turns, 'tercera')).toEqual(sent);
  expect(sent).toEqual([
    { role: 'system', content: 'Responde en verso.' },
    { role: 'user', content: 'segunda' },
    { role: 'assistant', content: long },
    { role: 'user', content: 'tercera' },
  ]);
});

test('una pregunta que no cabe no se envía y se explica', () => {
  expect(chat().send(null, 'abc'.repeat(7_000))).toBeNull();
  expect(fetchMock).not.toHaveBeenCalled();
  expect(chat().conversations).toEqual([]);
  expect(chat().notice).toContain('7.015 tokens y en este modelo caben 6.000');
});

test('reintentar con un modelo donde ya no cabe conserva la respuesta anterior', async () => {
  openReply()(event('A medias'));
  const id = ask('abc'.repeat(3_000));
  await vi.waitFor(() => expect(lastAnswer(id).text).toBe('A medias'));
  chat().cancel(lastAnswer(id).id);
  await settled(id);
  chat().connect({ ...MODEL, contextSize: 2_000 });
  chat().retry(id);
  expect(lastAnswer(id)).toMatchObject({ status: 'cancelled', text: 'A medias' });
  expect(chat().notice).toContain('No se envió');
});

test('las instrucciones se recuerdan al volver a abrir', async () => {
  expect(await chat().setInstructions('  Sé breve.  ')).toBe(true);
  await reopen();
  expect(chat().instructions).toBe('Sé breve.');
});

test('si las instrucciones no se pueden guardar, no dice que sí', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(db, 'openSymbolonDb').mockRejectedValue(new Error('roto'));
  expect(await chat().setInstructions('Sé breve.')).toBe(false);
  expect(chat().notice).toContain('no deja guardar');
});

test('guarda el razonamiento, pero no se lo reenvía al modelo', async () => {
  const thought = `data: ${JSON.stringify({ choices: [{ delta: { reasoning: 'Es Quito.' } }] })}\n\n`;
  fetchMock
    .mockResolvedValueOnce(new Response(`${thought}${event('Quito')}data: [DONE]\n\n`))
    .mockResolvedValueOnce(reply('De nada'));
  const id = ask('¿Capital?');
  await settled(id);
  await vi.waitFor(async () =>
    expect((await loadTurns(id))[0]?.answers[0]).toMatchObject({ text: 'Quito', reasoning: 'Es Quito.' }),
  );
  ask('Gracias', id);
  await settled(id);
  expect(sentMessages()).toEqual([
    { role: 'user', content: '¿Capital?' },
    { role: 'assistant', content: 'Quito' },
    { role: 'user', content: 'Gracias' },
  ]);
});

/** Compara con dos modelos más del mismo proveedor. */
const compare = (...models: string[]) =>
  chat().setComparison({
    on: true,
    models: models.map((model) => ({
      baseUrl: MODEL.baseUrl,
      model,
      contextSize: 8_000,
      price: null,
      images: null,
    })),
  });
const answersOf = (id: string) => turnsOf(id).at(-1)!.answers;
const allSettled = (id: string) =>
  vi.waitFor(() => expect(answersOf(id).some(({ status }) => status === 'streaming')).toBe(false));
/** Cada modelo contesta con su nombre, o falla si está en la lista. */
const replyByModel = (...failing: string[]) =>
  fetchMock.mockImplementation(async (_url, init) => {
    const { model } = JSON.parse(String(init?.body));
    return failing.includes(model) ? new Response('{}', { status: 503 }) : reply(`soy ${model}`);
  });

test('compara: una pregunta, una respuesta por modelo, y si uno falla los demás siguen', async () => {
  compare('dos', 'tres');
  replyByModel('dos');
  const id = ask('hola');
  await allSettled(id);
  expect(answersOf(id).map(({ model, status, text }) => [model, status, text])).toEqual([
    ['demo', 'done', 'soy demo'],
    ['dos', 'failed', ''],
    ['tres', 'done', 'soy tres'],
  ]);
  await vi.waitFor(async () =>
    expect((await loadTurns(id))[0]?.answers.map(({ status }) => status)).toEqual(['done', 'failed', 'done']),
  );
});

test('la conversación sigue solo con la respuesta elegida', async () => {
  compare('dos');
  replyByModel();
  const id = ask('hola');
  await allSettled(id);
  chat().choose(id, answersOf(id)[1]!.id);
  ask('¿seguro?', id);
  await allSettled(id);
  for (const [, init] of fetchMock.mock.calls.slice(-2)) {
    expect(JSON.parse(String(init?.body)).messages).toEqual([
      { role: 'user', content: 'hola' },
      { role: 'assistant', content: 'soy dos' },
      { role: 'user', content: '¿seguro?' },
    ]);
  }
});

test('si el modelo activo falla, la conversación sigue con otro que respondió', async () => {
  compare('dos');
  replyByModel('demo');
  const id = ask('hola');
  await allSettled(id);
  expect(turnsOf(id)[0]?.chosenId).toBe(answersOf(id)[1]!.id);
});

test('cancelar o reintentar una respuesta no toca las otras', async () => {
  compare('dos');
  openReply();
  const write = openReply();
  const id = ask('hola');
  const [first, second] = answersOf(id);
  chat().cancel(first!.id);
  await vi.waitFor(() => expect(answersOf(id)[0]?.status).toBe('cancelled'));
  expect(answersOf(id)[1]?.status).toBe('streaming');

  fetchMock.mockResolvedValueOnce(reply('ahora sí'));
  chat().retryOne(id, first!.id);
  await vi.waitFor(() => expect(answersOf(id)[0]).toMatchObject({ status: 'done', text: 'ahora sí' }));
  expect(answersOf(id)[1]).toMatchObject({ id: second!.id, status: 'streaming' });
  write(`${event('ya')}data: [DONE]\n\n`);
  await vi.waitFor(() => expect(answersOf(id)[1]?.text).toBe('ya'));
});

test('si la pregunta no cabe en uno, no se envía a ninguno y dice en cuál', () => {
  chat().setComparison({
    on: true,
    models: [{ baseUrl: MODEL.baseUrl, model: 'x/chico', contextSize: 1_000, price: null, images: null }],
  });
  expect(chat().send(null, 'abc'.repeat(2_000))).toBeNull();
  expect(fetchMock).not.toHaveBeenCalled();
  expect(chat().notice).toContain('en chico caben');
});

test('el resumen es otra llamada, sin nombres, y acompaña a la pregunta siguiente', async () => {
  compare('dos');
  replyByModel();
  const id = ask('hola');
  await allSettled(id);
  chat().summarize(id, chat().connections[0]!);
  await vi.waitFor(() => expect(turnsOf(id)[0]?.summary?.status).toBe('done'));
  const [message] = sentMessages();
  expect(message.content).toContain('soy dos');
  expect(message.content).not.toContain('modelo dos');

  ask('sigue', id);
  await allSettled(id);
  expect(sentMessages()).toHaveLength(3);
  expect(sentMessages()[1].content).toBe('soy demo');
  expect(sentMessages()[2].content).toMatch(/sigue con la A[^]*<resumen>\nsoy demo\n<\/resumen>\n\nsigue$/);
  expect(sentMessages()[2].content).not.toContain('soy dos');
  await vi.waitFor(async () => expect((await loadTurns(id))[0]?.summary?.text).toBe('soy demo'));
});

test('recuerda qué se compara, y olvidar una clave quita sus modelos', async () => {
  compare('dos');
  await vi.waitFor(async () => {
    await reopen();
    expect(chat().comparison).toMatchObject({ on: true, models: [{ model: 'dos' }] });
  });
  chat().forgetConnection(MODEL.baseUrl);
  expect(chat().comparison).toEqual({ on: false, models: [] });
});

test('el mismo modelo en dos proveedores: cada uno con su clave, y se reintenta en el suyo', async () => {
  const other = { ...MODEL, baseUrl: 'https://otro.test/v1', apiKey: 'sk-otra' };
  chat().addModel(other);
  expect(chat().connections.map(({ apiKey }) => apiKey)).toEqual(['sk-demo', 'sk-otra']);
  fetchMock.mockImplementation(async (url) =>
    String(url).startsWith(other.baseUrl) ? new Response('{}', { status: 503 }) : reply('bien'),
  );
  const id = ask('hola');
  await allSettled(id);
  expect(answersOf(id).map(({ status }) => status)).toEqual(['done', 'failed']);

  fetchMock.mockClear();
  fetchMock.mockImplementation(async () => reply('ahora sí'));
  chat().retryOne(id, answersOf(id)[1]!.id);
  await allSettled(id);
  expect(answersOf(id).map(({ text }) => text)).toEqual(['bien', 'ahora sí']);
  const [url, init] = fetchMock.mock.calls[0]!;
  expect(String(url)).toContain('otro.test');
  expect(new Headers(init?.headers).get('authorization')).toBe('Bearer sk-otra');

  // Al volver a abrir, el activo sigue siendo el mismo.
  await vi.waitFor(async () => {
    await reopen();
    expect(chat().connections.map(({ baseUrl }) => baseUrl)).toEqual([MODEL.baseUrl, other.baseUrl]);
  });
});

const note = (content: string, name = 'notas.md') => ({ name, kind: 'text' as const, content, tokens: 20 });

test('en un proyecto, cada pregunta lleva sus instrucciones y sus archivos', async () => {
  await chat().setInstructions('Sé breve.');
  const project = chat().createProject(' Tesis ');
  chat().editProject(project, { instructions: 'Cita la página.' });
  expect(chat().addFile(project, note('Mi perro se llama Kiwi.'))).toBeNull();
  fetchMock.mockImplementation(async () => reply('ok'));

  const id = chat().send(null, 'hola', { projectId: project })!;
  await settled(id);
  expect(sentMessages()[0]).toEqual({ role: 'system', content: 'Sé breve.\n\nCita la página.' });
  expect(sentMessages().at(-1).content).toContain('Kiwi');

  // Fuera del proyecto, nada de eso.
  await settled(ask('hola'));
  expect(JSON.stringify(sentMessages())).not.toMatch(/Kiwi|página/);
});

test('al volver a abrir, no se pregunta en un proyecto hasta leer sus archivos', async () => {
  const project = chat().createProject('Tesis');
  chat().addFile(project, note('Kiwi'));
  fetchMock.mockImplementation(async () => reply('ok'));
  const id = chat().send(null, 'hola', { projectId: project })!;
  await settled(id);

  await vi.waitFor(async () => {
    await reopen();
    expect(chat().conversations[0]?.projectId).toBe(project);
  });
  await chat().open(id);
  expect(chat().send(id, 'otra')).toBeNull();
  await chat().openProject(project);
  ask('otra', id);
  expect(sentMessages()[0].content).toContain('Kiwi');
});

test('los archivos se apagan en una conversación, y las instrucciones siguen', async () => {
  const project = chat().createProject('Tesis');
  chat().editProject(project, { instructions: 'Cita la página.' });
  chat().addFile(project, note('Kiwi'));
  fetchMock.mockImplementation(async () => reply('ok'));
  const id = chat().send(null, 'hola', { projectId: project, files: false })!;
  await settled(id);
  expect(JSON.stringify(sentMessages())).toContain('Cita la página.');
  expect(JSON.stringify(sentMessages())).not.toContain('Kiwi');

  // Se recuerda, y sin ellos no hace falta esperar a leerlos.
  await vi.waitFor(async () => {
    await reopen();
    expect(chat().conversations[0]).toMatchObject({ files: false, memory: true });
  });
  await chat().open(id);
  expect(chat().files[project]).toBeUndefined();
  ask('otra', id);
  expect(JSON.stringify(sentMessages())).not.toContain('Kiwi');
  await settled(id);

  await chat().openProject(project);
  chat().setSending(id, { files: true });
  ask('¿y ahora?', id);
  expect(JSON.stringify(sentMessages())).toContain('Kiwi');
});

test('cuánto leer es de cada proyecto, y se recuerda', async () => {
  const long = Array.from({ length: 300 }, (_, i) => `Página ${i}. ${'Texto. '.repeat(60)}`).join('\n\n');
  chat().connect({ ...MODEL, contextSize: 200_000 });
  const project = chat().createProject('Tesis');
  chat().addFile(project, { ...note(long), tokens: 60_000 });
  fetchMock.mockImplementation(async () => reply('ok'));
  const id = chat().send(null, '¿qué dice la página 7?', { projectId: project })!;
  await settled(id);
  expect(lastAnswer(id).context?.files[0]?.status).toBe('partial');

  chat().editProject(project, { reading: 'wide' });
  await vi.waitFor(async () => {
    await reopen();
    expect(chat().projects[0]?.reading).toBe('wide');
  });
  await Promise.all([chat().open(id), chat().openProject(project)]);
  ask('¿y la 9?', id);
  await settled(id);
  expect(lastAnswer(id).context?.files[0]?.status).toBe('whole');
});

test('borrar un proyecto deja sus conversaciones, y una se puede mover a otro', async () => {
  const [one, two] = [chat().createProject('Uno'), chat().createProject('Dos')];
  chat().addFile(two, note('Kiwi'));
  fetchMock.mockImplementation(async () => reply('ok'));
  const id = chat().send(null, 'hola', { projectId: one })!;
  await settled(id);
  chat().removeProject(one);
  expect(chat().projects.map(({ name }) => name)).toEqual(['Dos']);
  expect(chat().conversations[0]?.projectId).toBeNull();
  chat().move(id, two);
  ask('otra', id);
  expect(sentMessages()[0].content).toContain('Kiwi');
});

test('hay un tope de imágenes por proyecto', () => {
  const project = chat().createProject('Fotos');
  const photo = { name: 'a.png', kind: 'image' as const, content: 'data:image/jpeg;base64,AA==', tokens: 9 };
  for (let count = 0; count < 4; count++) expect(chat().addFile(project, photo)).toBeNull();
  expect(chat().addFile(project, photo)).toContain('4 imágenes');
  expect(chat().addFile(project, note('cabe'))).toBeNull();
});

test('hay un tope de texto por proyecto', () => {
  const project = chat().createProject('Libros');
  const book = note('a'.repeat(1_000_000), 'libro.txt');
  for (let count = 0; count < 3; count++) expect(chat().addFile(project, book)).toBeNull();
  expect(chat().addFile(project, book)).toContain('«libro.txt»: con este');
});

test('un recuerdo va en otras conversaciones, también después de volver a abrir', async () => {
  expect(await chat().remember({ text: ' Uso  Linux Mint ', projectId: null })).toBe(true);
  expect(chat().remember({ text: 'uso linux mint', projectId: null })).toContain('Ya estaba');
  await vi.waitFor(async () => {
    await reopen();
    expect(chat().memories).toHaveLength(1);
  });
  fetchMock.mockImplementation(async () => reply('ok'));
  const id = ask('¿Cómo instalo un editor?');
  await settled(id);
  expect(sentMessages()[0].content).toContain('- Uso Linux Mint');
  expect(lastAnswer(id).context?.memory.texts).toEqual(['Uso Linux Mint']);

  // Borrarlo no cambia lo que ya se envió, y deja de enviarse.
  chat().forget([chat().memories[0]!.id]);
  expect(lastAnswer(id).context?.memory.texts).toEqual(['Uso Linux Mint']);
  ask('¿Y otro?', id);
  expect(JSON.stringify(sentMessages())).not.toContain('Linux');
});

test('la memoria se apaga en una conversación o en todas', async () => {
  chat().remember({ text: 'Uso Linux', projectId: null });
  fetchMock.mockImplementation(async () => reply('ok'));
  const id = chat().send(null, 'hola', { memory: false })!;
  await settled(id);
  expect(JSON.stringify(sentMessages())).not.toContain('Linux');
  await vi.waitFor(async () => {
    await reopen();
    expect(chat().conversations[0]?.memory).toBe(false);
  });
  await chat().open(id);
  chat().setSending(id, { memory: true });
  ask('otra', id);
  expect(JSON.stringify(sentMessages())).toContain('Linux');
  await settled(id);

  chat().setMemoryOn(false);
  await settled(ask('hola'));
  expect(JSON.stringify(sentMessages())).not.toContain('Linux');
});

test('lo que se recuerda de un proyecto se queda en él y se borra con él', async () => {
  const project = chat().createProject('Tienda');
  chat().remember({ text: 'Uso Linux', projectId: null });
  chat().remember({ text: 'Aquí usamos Postgres', projectId: project });
  fetchMock.mockImplementation(async () => reply('ok'));
  await settled(chat().send(null, 'hola', { projectId: project })!);
  expect(sentMessages()[0].content).toMatch(/Linux[^]*Postgres/);
  await settled(ask('hola'));
  expect(sentMessages()[0].content).not.toContain('Postgres');
  chat().removeProject(project);
  expect(chat().memories.map(({ text }) => text)).toEqual(['Uso Linux']);
});

test('al comparar, todos reciben los mismos recuerdos, también al reintentar uno', async () => {
  for (let index = 0; index < 30; index++) {
    chat().remember({ text: `Dato número ${index} sobre cualquier cosa`, projectId: null });
  }
  const small = { baseUrl: MODEL.baseUrl, model: 'chico', contextSize: 3_000, price: null, images: null };
  chat().setComparison({ on: true, models: [small] });
  fetchMock.mockImplementation(async (_url, init) =>
    String(init?.body).includes('chico') ? reply('ok') : new Response('', { status: 500 }),
  );
  const id = ask('hola');
  const memories = () => turnsOf(id)[0]!.answers.map(({ context }) => context!.memory);
  await vi.waitFor(() =>
    expect(turnsOf(id)[0]!.answers.map(({ status }) => status)).toEqual(['failed', 'done']),
  );
  expect(memories()[0]!.left).toBeGreaterThan(0);
  expect(memories()[0]).toEqual(memories()[1]);
  chat().retryOne(id, turnsOf(id)[0]!.answers[0]!.id);
  expect(memories()[0]).toEqual(memories()[1]);
});

test('las otras respuestas van con las preguntas siguientes mientras se quiera', async () => {
  compare('dos');
  replyByModel();
  const id = ask('hola');
  await allSettled(id);
  chat().includeOthers(id, turnsOf(id)[0]!.id, true);
  ask('sigue', id);
  await allSettled(id);
  expect(sentMessages().at(-1).content).toMatch(/<respuesta letra="B">\nsoy dos\n<\/respuesta>\n\nsigue$/);

  // Se quita más adelante, también después de volver a abrir.
  await vi.waitFor(async () => {
    await reopen();
    await chat().open(id);
    expect(turnsOf(id).map(({ includeOthers }) => includeOthers)).toEqual([true, false]);
  });
  chat().includeOthers(id, turnsOf(id)[0]!.id, false);
  ask('otra', id);
  expect(JSON.stringify(sentMessages())).not.toContain('soy dos');
  await allSettled(id);
});

const noteOf = (text: string, quote: string, kind = 'dato', extra = '') =>
  `\n\n<bolo>${kind} | ${text} | ${quote} | instalar, programas${extra && ` | ${extra}`}</bolo>`;
const texts = () => chat().memories.map(({ text }) => text);
const linuxNote = noteOf('Uso Linux Mint', 'uso Linux Mint');

test('Bolo anota un dato, no se ve en la respuesta y va en otra conversación', async () => {
  chat().setNotes({ on: true });
  fetchMock.mockImplementation(async () => reply(`Prueba con otro.${linuxNote}`));
  const id = ask('uso Linux Mint y no me abre este archivo');
  await settled(id);
  expect(sentMessages()[0].content).toContain('<bolo>');
  expect(lastAnswer(id).text).toBe('Prueba con otro.');
  expect(texts()).toEqual(['Uso Linux Mint']);
  expect(chat().memories[0]).toMatchObject({ by: 'bolo', conversationId: id, pending: false });
  expect(chat().news).toMatchObject([{ type: 'saved', conversationId: id }]);
  await vi.waitFor(async () => expect((await loadTurns(id))[0]?.answers[0]?.text).toBe('Prueba con otro.'));

  // En otra: va con la pregunta, y Bolo lo cuenta una sola vez.
  fetchMock.mockImplementation(async () => reply('Usa la terminal.'));
  const other = ask('¿cómo instalo un editor de video?');
  expect(sentMessages()[0].content).toContain('- Uso Linux Mint');
  expect(chat().news).toContainEqual({ type: 'told', conversationId: other, texts: ['Uso Linux Mint'] });
  await settled(other);
  ask('¿y cómo instalo otro?', other);
  expect(chat().news.filter(({ conversationId }) => conversationId === other)).toEqual([]);
  await settled(other);
});

test('deshacer lo quita, y no lo vuelve a anotar en esta sesión', async () => {
  chat().setNotes({ on: true });
  fetchMock.mockImplementation(async () => reply(`Bien.${linuxNote}`));
  const id = ask('uso Linux Mint');
  await settled(id);
  const [news] = chat().news;
  if (news?.type !== 'saved') throw new Error('no lo anotó');
  chat().undoNote(news);
  expect(texts()).toEqual([]);
  expect(chat().news).toEqual([]);
  ask('ya te dije que uso Linux Mint', id);
  await settled(id);
  expect(texts()).toEqual([]);
});

test('pregunta por una preferencia, y hasta que digas que sí no se envía', async () => {
  chat().setNotes({ on: true });
  const note = noteOf('Prefiero respuestas cortas', 'prefiero respuestas cortas', 'preferencia');
  fetchMock.mockImplementationOnce(async () => reply(`Vale.${note}`));
  fetchMock.mockImplementation(async () => reply('ok'));
  const id = ask('prefiero respuestas cortas');
  await settled(id);
  expect(chat().news).toMatchObject([{ type: 'ask', memory: { pending: true } }]);
  ask('otra cosa', id);
  await settled(id);
  expect(sentMessages()[0].content).not.toContain('- Prefiero');
  // Aunque no se conteste, queda por confirmar, también después de volver a abrir.
  await vi.waitFor(async () => {
    await reopen();
    expect(chat().memories).toMatchObject([{ pending: true }]);
  });
  await chat().open(id);
  chat().answerNote(chat().memories[0]!.id, true);
  ask('otra más', id);
  expect(sentMessages()[0].content).toContain('- Prefiero respuestas cortas');
  await settled(id);
});

test('si dices que no, se borra', async () => {
  chat().setNotes({ on: true });
  fetchMock.mockImplementation(async () =>
    reply(`Vale.${noteOf('Me gusta el té', 'me gusta el té', 'preferencia')}`),
  );
  const id = ask('me gusta el té');
  await settled(id);
  chat().answerNote(chat().memories[0]!.id, false);
  expect(chat()).toMatchObject({ memories: [], news: [] });
  ask('que sí, que me gusta el té', id);
  await settled(id);
  expect(chat().memories).toEqual([]);
});

test('un dato que cambia sustituye al anterior, y deshacer lo devuelve', async () => {
  chat().setNotes({ on: true });
  fetchMock.mockImplementationOnce(async () => reply(`Bien.${linuxNote}`));
  const id = ask('uso Linux Mint');
  await settled(id);
  const mac = noteOf('Uso Mac', 'ahora uso Mac', 'dato', 'en lugar de: Uso Linux Mint');
  fetchMock.mockImplementationOnce(async () => reply(`Bien.${mac}`));
  ask('ahora uso Mac', id);
  await settled(id);
  expect(texts()).toEqual(['Uso Mac']);
  const news = chat().news[0];
  if (news?.type !== 'saved') throw new Error('no lo cambió');
  expect(news.before?.text).toBe('Uso Linux Mint');
  chat().undoNote(news);
  expect(texts()).toEqual(['Uso Linux Mint']);
});

test('lo escrito a mano no se cambia sin preguntar', async () => {
  chat().remember({ text: 'Uso Linux', projectId: null });
  chat().setNotes({ on: true });
  const mac = noteOf('Uso Mac', 'ahora uso Mac', 'dato', 'en lugar de: Uso Linux');
  fetchMock.mockImplementation(async () => reply(`Bien.${mac}`));
  const id = ask('ahora uso Mac');
  await settled(id);
  expect(chat().news).toMatchObject([{ type: 'ask' }]);
  expect(chat().memories).toMatchObject([
    { text: 'Uso Linux', pending: false },
    { text: 'Uso Mac', pending: true },
  ]);
  chat().answerNote(chat().memories[1]!.id, true);
  expect(chat().memories).toMatchObject([{ text: 'Uso Mac', pending: false, replaces: null }]);
});

test('apagada no encarga ni guarda nada, aunque el modelo deje una nota', async () => {
  fetchMock.mockImplementation(async () => reply(`Bien.${linuxNote}`));
  await settled(ask('uso Linux Mint'));
  expect(JSON.stringify(sentMessages())).not.toContain('<bolo>');
  chat().setNotes({ on: true });
  const id = chat().send(null, 'uso Linux Mint', { memory: false })!;
  await settled(id);
  expect(JSON.stringify(sentMessages())).not.toContain('<bolo>');
  expect(texts()).toEqual([]);
});

test('una respuesta cortada, cancelada o fallida no deja nada guardado', async () => {
  chat().setNotes({ on: true });
  const cut = `${event(`Bien.${linuxNote}`)}data: {"choices":[{"delta":{},"finish_reason":"length"}]}\n\ndata: [DONE]\n\n`;
  fetchMock.mockImplementationOnce(async () => new Response(cut));
  const id = ask('uso Linux Mint');
  await settled(id);
  // Se cortó la nota, no la respuesta.
  expect(lastAnswer(id)).toMatchObject({ text: 'Bien.', cutShort: false });

  const write = openReply();
  ask('uso Linux Mint, de verdad', id);
  await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  write(event(`Claro.${linuxNote.slice(0, 30)}`));
  await vi.waitFor(() => expect(lastAnswer(id).text).toBe('Claro.'));
  chat().cancel(lastAnswer(id).id);
  await settled(id);
  expect(lastAnswer(id)).toMatchObject({ status: 'cancelled', text: 'Claro.' });
  expect(texts()).toEqual([]);
});

test('al comparar anota una sola vez, con la nota de la elegida o la primera que valga', async () => {
  chat().setNotes({ on: true });
  compare('dos');
  fetchMock.mockImplementation(async (_url, init) => {
    const own = String(init?.body).includes('"model":"dos"');
    return reply(own ? `Dos.${noteOf('Mi sistema es Linux Mint', 'uso Linux Mint')}` : 'Uno.');
  });
  const id = ask('uso Linux Mint');
  await allSettled(id);
  expect(texts()).toEqual(['Mi sistema es Linux Mint']);
  const errands = turnsOf(id)[0]!.answers.map(({ context }) => context!.errand.text);
  expect(errands[0]).toBe(errands[1]);

  fetchMock.mockImplementation(async () => reply(`Otra vez.${linuxNote}`));
  chat().retryOne(id, turnsOf(id)[0]!.answers[0]!.id);
  await allSettled(id);
  expect(texts()).toEqual(['Mi sistema es Linux Mint']);
});

test('ofrece anotar una sola vez, cuando ya hay dos conversaciones', async () => {
  fetchMock.mockImplementation(async () => reply('ok'));
  await settled(ask('una'));
  expect(chat().news).toEqual([]);
  const id = ask('dos');
  await settled(id);
  expect(chat().news).toEqual([{ type: 'offer', conversationId: id }]);
  chat().setNotes({ on: false });
  await vi.waitFor(async () => {
    await reopen();
    expect(chat().notes).toEqual({ on: false, offered: true, quiet: false });
  });
  await settled(ask('tres'));
  expect(chat().news).toEqual([]);
});

test('con la memoria llena no borra nada: lo dice', async () => {
  for (let index = 0; index < 100; index++) chat().remember({ text: `Dato ${index}`, projectId: null });
  chat().setNotes({ on: true });
  fetchMock.mockImplementation(async () => reply(`Bien.${linuxNote}`));
  const id = ask('uso Linux Mint');
  await settled(id);
  expect(chat().memories).toHaveLength(100);
  expect(chat().news).toEqual([{ type: 'full', conversationId: id }]);
});

test('en un modelo pequeño no se encarga anotar', async () => {
  chat().setNotes({ on: true });
  chat().connect({ ...MODEL, contextSize: 2_000 });
  fetchMock.mockImplementation(async () => reply('ok'));
  await settled(ask('uso Linux Mint'));
  expect(JSON.stringify(sentMessages())).not.toContain('<bolo>');
});
