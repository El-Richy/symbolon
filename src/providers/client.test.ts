import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { listModels, streamChat, type ChatRequest, type StreamEvent } from './client';

const REMOTE = { baseUrl: 'https://proveedor.test/v1', apiKey: 'sk-demo' };
const LOCAL = { baseUrl: 'http://127.0.0.1:8080/v1', apiKey: '' };
const REQUEST: ChatRequest = {
  model: 'demo',
  messages: [{ role: 'user', content: 'hola' }],
  answerTokens: 2_000,
};
const encoder = new TextEncoder();
const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => vi.stubGlobal('fetch', fetchMock));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  fetchMock.mockReset();
});

const chunk = (choice: object) => `data: ${JSON.stringify({ choices: [choice] })}\n\n`;
const token = (content: string) => chunk({ delta: { content } });

/** Responde como fetch: si se aborta la petición, el cuerpo falla. */
function respondWith(write: (controller: ReadableStreamDefaultController<Uint8Array>) => void) {
  fetchMock.mockImplementation(async (_url, init) => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        init?.signal?.addEventListener('abort', () => {
          try {
            controller.error(new DOMException('Aborted', 'AbortError'));
          } catch {
            /* ya estaba cerrado */
          }
        });
        write(controller);
      },
    });
    return new Response(body);
  });
}

function respondWithText(...parts: string[]) {
  respondWith((controller) => {
    for (const part of parts) controller.enqueue(encoder.encode(part));
    controller.close();
  });
}

/** Una petición que nunca contesta, salvo que la aborten. */
function neverRespond() {
  fetchMock.mockImplementation(
    (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
      }),
  );
}

async function collect(connection = REMOTE, signal = new AbortController().signal) {
  const events: StreamEvent[] = [];
  for await (const event of streamChat(connection, REQUEST, signal)) {
    events.push(event);
  }
  return events;
}

/** La promesa queda vigilada desde ya, para que un fallo durante la espera no salte suelto. */
function outcome(promise: Promise<unknown>) {
  return promise.then(
    () => 'terminó',
    (error: Error) => error.message,
  );
}

test('entrega el texto según llega y avisa del final', async () => {
  respondWithText(token('Ho'), token('la'), chunk({ delta: {}, finish_reason: 'stop' }), 'data: [DONE]\n\n');
  expect(await collect()).toEqual([
    { type: 'text', text: 'Ho' },
    { type: 'text', text: 'la' },
    { type: 'end', cutShort: false, usage: null },
  ]);
});

test('no rompe una letra con acento partida entre dos trozos', async () => {
  const bytes = encoder.encode(token('canción') + 'data: [DONE]\n\n');
  const middle = bytes.indexOf(0xc3) + 1;
  respondWith((controller) => {
    controller.enqueue(bytes.slice(0, middle));
    controller.enqueue(bytes.slice(middle));
    controller.close();
  });
  expect((await collect())[0]).toEqual({ type: 'text', text: 'canción' });
});

test('avisa si la respuesta se cortó por longitud', async () => {
  respondWithText(token('Había una vez'), chunk({ delta: {}, finish_reason: 'length' }));
  expect((await collect()).at(-1)).toEqual({ type: 'end', cutShort: true, usage: null });
});

test('una conexión que se cierra a medias es un error, no una respuesta completa', async () => {
  respondWithText(token('Había una'));
  await expect(collect()).rejects.toThrow('se cortó');
});

test('explica una clave rechazada', async () => {
  fetchMock.mockResolvedValue(new Response('{"error":{"message":"Invalid API key"}}', { status: 401 }));
  await expect(collect()).rejects.toThrow('rechazó la clave');
});

test('explica un error que llega dentro del stream', async () => {
  respondWithText(token('Ho'), 'data: {"error":{"code":429,"message":"Rate limit"}}\n\n');
  await expect(collect()).rejects.toThrow('limitó las peticiones');
});

test('explica un fallo de conexión', async () => {
  fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
  await expect(collect()).rejects.toThrow('No se pudo conectar');
});

test('corta a los 60 s si el proveedor no contesta', async () => {
  vi.useFakeTimers();
  neverRespond();
  const result = outcome(collect());
  await vi.advanceTimersByTimeAsync(60_000);
  expect(await result).toContain('60 s');
});

test('corta tras 90 s de silencio a mitad de la respuesta', async () => {
  vi.useFakeTimers();
  respondWith((controller) => controller.enqueue(encoder.encode(token('Ho'))));
  const result = outcome(collect());
  await vi.advanceTimersByTimeAsync(90_000);
  expect(await result).toContain('90 s');
});

test('el razonamiento y los avisos de espera cuentan como actividad', async () => {
  vi.useFakeTimers();
  respondWith((controller) => {
    const send = (seconds: number, text: string) =>
      setTimeout(() => controller.enqueue(encoder.encode(text)), seconds * 1000);
    send(80, ': PROCESSING\n\n');
    send(160, chunk({ delta: { reasoning: 'mmm' } }));
    send(240, token('Listo') + 'data: [DONE]\n\n');
    setTimeout(() => controller.close(), 241_000);
  });
  const result = collect();
  await vi.advanceTimersByTimeAsync(241_000);
  expect(await result).toEqual([
    { type: 'reasoning', text: 'mmm' },
    { type: 'text', text: 'Listo' },
    { type: 'end', cutShort: false, usage: null },
  ]);
});

test('un modelo local tiene 5 minutos para empezar', async () => {
  vi.useFakeTimers();
  neverRespond();
  let settled = false;
  const result = outcome(collect(LOCAL)).finally(() => (settled = true));
  await vi.advanceTimersByTimeAsync(299_000);
  expect(settled).toBe(false);
  await vi.advanceTimersByTimeAsync(1_000);
  expect(await result).toContain('300 s');
});

test('cancelar no se confunde con un fallo del proveedor', async () => {
  neverRespond();
  const user = new AbortController();
  const result = collect(REMOTE, user.signal);
  user.abort();
  await expect(result).rejects.toMatchObject({ name: 'AbortError' });
});

test('dejar de leer corta la petición', async () => {
  respondWith((controller) => controller.enqueue(encoder.encode(token('Ho'))));
  for await (const event of streamChat(REMOTE, REQUEST, new AbortController().signal)) {
    if (event.type === 'text') break;
  }
  expect(fetchMock.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
});

test('usa el parámetro de longitud de cada proveedor', async () => {
  const sentBody = () => JSON.parse(String(fetchMock.mock.lastCall?.[1]?.body));
  respondWithText('data: [DONE]\n\n');
  await collect();
  expect(sentBody()).toHaveProperty('max_tokens', 2_000);
  expect(sentBody()).not.toHaveProperty('stream_options');
  await collect({ baseUrl: 'https://api.openai.com/v1', apiKey: 'x' });
  expect(sentBody()).toMatchObject({ max_completion_tokens: 2_000, stream_options: { include_usage: true } });
  expect(sentBody()).not.toHaveProperty('max_tokens');
});

test('lista los modelos en orden e ignora lo que no entiende', async () => {
  fetchMock.mockResolvedValue(Response.json({ data: [{ id: 'zeta' }, {}, { id: 'alfa' }] }));
  expect(await listModels(REMOTE, new AbortController().signal)).toEqual([
    { id: 'alfa', contextSize: null, price: null, images: null },
    { id: 'zeta', contextSize: null, price: null, images: null },
  ]);
});

test('lee el tamaño de contexto con el nombre que use cada proveedor', async () => {
  const models = [
    { id: 'a', context_length: 128_000, top_provider: { context_length: 32_000 } },
    { id: 'b', context_length: 64_000, top_provider: { context_length: null } },
    { id: 'c', context_window: 16_000 },
    { id: 'd', max_context_length: 8_000 },
    { id: 'e', context_length: 'mucho', top_provider: null },
  ];
  fetchMock.mockResolvedValue(Response.json({ data: models }));
  const found = await listModels(REMOTE, new AbortController().signal);
  expect(found.map(({ contextSize }) => contextSize)).toEqual([32_000, 64_000, 16_000, 8_000, null]);
});

test('entrega los tokens que contó el proveedor, que llegan tras el final y sin texto', async () => {
  respondWithText(
    token('Hola'),
    chunk({ delta: {}, finish_reason: 'stop' }),
    'data: {"choices":[],"usage":{"prompt_tokens":12,"completion_tokens":3}}\n\n',
    'data: [DONE]\n\n',
  );
  expect((await collect()).at(-1)).toEqual({
    type: 'end',
    cutShort: false,
    usage: { input: 12, output: 3, reasoning: null },
  });
});

test('separa los tokens de razonamiento si el proveedor los da', async () => {
  const usage = {
    prompt_tokens: 65,
    completion_tokens: 545,
    completion_tokens_details: { reasoning_tokens: 400 },
  };
  respondWithText(token('Hola'), `data: ${JSON.stringify({ choices: [], usage })}\n\n`, 'data: [DONE]\n\n');
  expect((await collect()).at(-1)).toMatchObject({ usage: { input: 65, output: 545, reasoning: 400 } });
});

test('entrega el razonamiento aparte, con cualquiera de sus nombres', async () => {
  respondWithText(
    chunk({ delta: { reasoning: 'A ver', content: '' } }),
    chunk({ delta: { reasoning_content: '…', content: null } }),
    token('Hola'),
    'data: [DONE]\n\n',
  );
  expect((await collect()).slice(0, -1)).toEqual([
    { type: 'reasoning', text: 'A ver' },
    { type: 'reasoning', text: '…' },
    { type: 'text', text: 'Hola' },
  ]);
});

test('lee el precio de OpenRouter por millón de tokens, y no inventa el que falta', async () => {
  const data = [
    { id: 'a', pricing: { prompt: '0.0000005', completion: '0.0000015' } },
    { id: 'b', pricing: { prompt: '0', completion: '0' } },
    { id: 'c', pricing: { prompt: '-1', completion: '-1' } },
    { id: 'd', pricing: { prompt: '' } },
    { id: 'e' },
  ];
  fetchMock.mockResolvedValueOnce(Response.json({ data }));
  const found = await listModels(REMOTE, new AbortController().signal);
  expect(found.map(({ price }) => price)).toEqual([
    { input: 0.5, output: 1.5 },
    { input: 0, output: 0 },
    null,
    null,
    null,
  ]);
});

test('sabe qué modelos admiten imágenes, si el proveedor lo dice', async () => {
  const data = [
    { id: 'a', architecture: { input_modalities: ['text', 'image'] } },
    { id: 'b', architecture: { input_modalities: ['text'] } },
    { id: 'c', architecture: null },
  ];
  fetchMock.mockResolvedValue(Response.json({ data }));
  const found = await listModels(REMOTE, new AbortController().signal);
  expect(found.map(({ images }) => images)).toEqual([true, false, null]);
});

test('manda las imágenes por partes, y el texto solo como texto', async () => {
  respondWithText('data: [DONE]\n\n');
  const messages = [
    { role: 'user' as const, content: 'hola' },
    { role: 'user' as const, content: '¿qué ves?', images: ['data:image/jpeg;base64,AA=='] },
  ];
  const stream = streamChat(REMOTE, { ...REQUEST, messages }, new AbortController().signal);
  while (!(await stream.next()).done);
  expect(JSON.parse(String(fetchMock.mock.lastCall?.[1]?.body)).messages).toEqual([
    { role: 'user', content: 'hola' },
    {
      role: 'user',
      content: [
        { type: 'text', text: '¿qué ves?' },
        { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,AA==' } },
      ],
    },
  ]);
});
