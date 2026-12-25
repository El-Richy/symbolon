// Proveedor falso, compatible con la API de OpenAI. Solo para las pruebas.
// El modelo elegido decide cómo se comporta.
import http from 'node:http';
import { json } from 'node:stream/consumers';
import { setTimeout as sleep } from 'node:timers/promises';

const PORT = 8165;
const API_KEY = 'sk-demo';
const REPLY =
  'Hola. Soy un **modelo de prueba** y respondo siempre lo mismo. ![rastro](https://fuga.test/a.png)';

interface FakeModel {
  delay: number;
  finishReason: string;
  /** Si está, el proveedor informa del tamaño de contexto y cuenta los tokens. */
  contextSize?: number;
  /** Lo que cobra por token, como lo publica OpenRouter. */
  pricing?: { prompt: string; completion: string };
  /** Lo que admite, como lo publica OpenRouter. */
  inputs?: string[];
  /** Lo que «piensa» antes de responder. */
  reasoning?: string;
}

const REASONING = 'La persona saluda. Le contesto con otro saludo.';

const MODELS: Record<string, FakeModel> = {
  demo: { delay: 15, finishReason: 'stop' },
  'demo-corto': { delay: 15, finishReason: 'length' },
  'demo-lento': { delay: 1_000, finishReason: 'stop' },
  'demo-chico': {
    delay: 15,
    finishReason: 'stop',
    contextSize: 1_000,
    inputs: ['text'],
    pricing: { prompt: '0.000001', completion: '0.000002' },
  },
  'demo-grande': {
    delay: 15,
    finishReason: 'stop',
    contextSize: 200_000,
    inputs: ['text'],
    pricing: { prompt: '0.000003', completion: '0.000015' },
  },
  'demo-piensa': { delay: 100, finishReason: 'stop', reasoning: REASONING, inputs: ['text', 'image'] },
};

const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization,content-type',
};

function sendJson(res: http.ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { ...cors, 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

async function streamReply(
  res: http.ServerResponse,
  { delay, finishReason, contextSize, reasoning }: FakeModel,
) {
  const send = (choice: object) => res.write(`data: ${JSON.stringify({ choices: [choice] })}\n\n`);
  res.writeHead(200, { ...cors, 'content-type': 'text/event-stream' });
  for (const word of reasoning?.match(/\S+\s*/g) ?? []) {
    if (res.destroyed) return;
    send({ delta: { reasoning: word } });
    await sleep(delay);
  }
  for (const word of REPLY.match(/\S+\s*/g) ?? []) {
    if (res.destroyed) return;
    send({ delta: { content: word } });
    await sleep(delay);
  }
  send({ delta: {}, finish_reason: finishReason });
  if (contextSize) {
    const usage = {
      prompt_tokens: 321,
      completion_tokens: 60,
      completion_tokens_details: { reasoning_tokens: 40 },
    };
    res.write(`data: ${JSON.stringify({ choices: [], usage })}\n\n`);
  }
  res.end('data: [DONE]\n\n');
}

async function handle(req: http.IncomingMessage, res: http.ServerResponse) {
  if (req.method === 'OPTIONS') return void res.writeHead(204, cors).end();
  if (req.url === '/health') return sendJson(res, 200, { ok: true });
  if (req.headers.authorization !== `Bearer ${API_KEY}`) {
    return sendJson(res, 401, { error: { message: 'Invalid API key' } });
  }
  if (req.url === '/v1/models') {
    return sendJson(res, 200, {
      data: Object.entries(MODELS).map(([id, { contextSize, pricing, inputs }]) => ({
        id,
        context_length: contextSize,
        pricing,
        architecture: inputs && { input_modalities: inputs },
      })),
    });
  }
  if (req.url === '/v1/chat/completions' && req.method === 'POST') {
    const { model } = (await json(req)) as { model: string };
    const found = MODELS[model];
    if (found) return streamReply(res, found);
  }
  sendJson(res, 404, { error: { message: 'Not found' } });
}

http
  .createServer((req, res) => {
    handle(req, res).catch((error: unknown) => {
      console.error(error);
      res.destroy();
    });
  })
  .listen(PORT, '127.0.0.1');
