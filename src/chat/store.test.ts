import 'fake-indexeddb/auto';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { messagesOf } from '../core/context';
import type { Answer } from '../core/turn';
import { clearEverything } from '../storage/clear';
import { exportConversations, loadTurns } from '../storage/conversations';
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

/** Una respuesta que se escribe a mano desde la prueba y se queda abierta. */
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
  return (data: string) => controller.enqueue(new TextEncoder().encode(data));
}

const MODEL = { baseUrl: 'https://proveedor.test/v1', apiKey: 'sk-demo', model: 'demo', contextSize: 8_000 };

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
  await vi.waitFor(async () => expect(await exportConversations()).toEqual([]));
  expect(await loadTurns(id)).toEqual([]);
  expect(chat().turns).toEqual({});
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
