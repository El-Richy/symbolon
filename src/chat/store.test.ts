import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Answer } from '../core/turn';
import { useChatStore } from './store';

const fetchMock = vi.fn<typeof fetch>();
const chat = () => useChatStore.getState();
const lastAnswer = () => chat().turns.at(-1)?.answers[0] as Answer;
const settled = () => vi.waitFor(() => expect(lastAnswer().status).not.toBe('streaming'));
const sentMessages = () => JSON.parse(String(fetchMock.mock.lastCall?.[1]?.body)).messages;

const reply = (text: string) =>
  new Response(`data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\ndata: [DONE]\n\n`);

/** Escribe un trozo y se queda abierta hasta que la aborten. */
function replyForever(text: string) {
  fetchMock.mockImplementationOnce(
    async (_url, init) =>
      new Response(
        new ReadableStream({
          start(controller) {
            const event = JSON.stringify({ choices: [{ delta: { content: text } }] });
            controller.enqueue(new TextEncoder().encode(`data: ${event}\n\n`));
            init?.signal?.addEventListener('abort', () =>
              controller.error(new DOMException('Aborted', 'AbortError')),
            );
          },
        }),
      ),
  );
}

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  useChatStore.setState(useChatStore.getInitialState(), true);
  chat().connect({ baseUrl: 'https://proveedor.test/v1', apiKey: 'sk-demo', model: 'demo' });
});
afterEach(() => {
  for (const turn of chat().turns) for (const answer of turn.answers) chat().cancel(answer.id);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  fetchMock.mockReset();
});

test('guarda la pregunta y la respuesta, y recuerda la conversación', async () => {
  fetchMock.mockResolvedValueOnce(reply('Quito')).mockResolvedValueOnce(reply('El Machángara'));
  expect(chat().send(' ¿Capital de Ecuador? ')).toBe(true);
  await settled();
  expect(lastAnswer()).toMatchObject({ text: 'Quito', status: 'done', model: 'demo' });

  chat().send('¿Y su río?');
  await settled();
  expect(sentMessages()).toEqual([
    { role: 'user', content: '¿Capital de Ecuador?' },
    { role: 'assistant', content: 'Quito' },
    { role: 'user', content: '¿Y su río?' },
  ]);
});

test('enviar dos veces seguidas solo envía una', () => {
  replyForever('Ho');
  expect(chat().send('hola')).toBe(true);
  expect(chat().send('hola')).toBe(false);
  expect(chat().turns).toHaveLength(1);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

test('sin conexión no acepta la pregunta y lo explica', () => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  expect(chat().send('hola')).toBe(false);
  expect(chat().turns).toHaveLength(0);
  expect(chat().notice).toContain('No hay conexión');
});

test('cancelar conserva lo que ya llegó y deja seguir', async () => {
  replyForever('Había una');
  chat().send('cuéntame algo');
  await vi.waitFor(() => expect(lastAnswer().text).toBe('Había una'));
  chat().cancel(lastAnswer().id);
  await settled();
  expect(lastAnswer()).toMatchObject({ status: 'cancelled', text: 'Había una', error: null });

  fetchMock.mockResolvedValueOnce(reply('vez'));
  expect(chat().send('sigue')).toBe(true);
});

test('reintentar repite la pregunta en el mismo turno, con el modelo activo', async () => {
  fetchMock.mockResolvedValueOnce(new Response('{}', { status: 404 })).mockResolvedValueOnce(reply('Hola'));
  chat().send('hola');
  await settled();
  expect(lastAnswer()).toMatchObject({ status: 'failed', error: expect.stringContaining('modelo') });

  chat().connect({ baseUrl: 'https://proveedor.test/v1', apiKey: 'sk-demo', model: 'otro' });
  chat().retry();
  await settled();
  expect(chat().turns).toHaveLength(1);
  expect(lastAnswer()).toMatchObject({ status: 'done', text: 'Hola', model: 'otro' });
  expect(sentMessages()).toEqual([{ role: 'user', content: 'hola' }]);
});
