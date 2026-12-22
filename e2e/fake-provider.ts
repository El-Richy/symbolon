// Proveedor falso, compatible con la API de OpenAI. Solo para las pruebas.
// El modelo elegido decide cómo se comporta.
import http from 'node:http';
import { json } from 'node:stream/consumers';
import { setTimeout as sleep } from 'node:timers/promises';

const PORT = 8165;
const API_KEY = 'sk-demo';
const REPLY =
  'Hola. Soy un **modelo de prueba** y respondo siempre lo mismo. ![rastro](https://fuga.test/a.png)';

const MODELS = {
  demo: { delay: 15, finishReason: 'stop' },
  'demo-corto': { delay: 15, finishReason: 'length' },
  'demo-lento': { delay: 1_000, finishReason: 'stop' },
};

const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization,content-type',
};

function sendJson(res: http.ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { ...cors, 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

async function streamReply(res: http.ServerResponse, { delay, finishReason }: (typeof MODELS)['demo']) {
  const send = (choice: object) => res.write(`data: ${JSON.stringify({ choices: [choice] })}\n\n`);
  res.writeHead(200, { ...cors, 'content-type': 'text/event-stream' });
  for (const word of REPLY.match(/\S+\s*/g) ?? []) {
    if (res.destroyed) return;
    send({ delta: { content: word } });
    await sleep(delay);
  }
  send({ delta: {}, finish_reason: finishReason });
  res.end('data: [DONE]\n\n');
}

async function handle(req: http.IncomingMessage, res: http.ServerResponse) {
  if (req.method === 'OPTIONS') return void res.writeHead(204, cors).end();
  if (req.url === '/health') return sendJson(res, 200, { ok: true });
  if (req.headers.authorization !== `Bearer ${API_KEY}`) {
    return sendJson(res, 401, { error: { message: 'Invalid API key' } });
  }
  if (req.url === '/v1/models') {
    return sendJson(res, 200, { data: Object.keys(MODELS).map((id) => ({ id })) });
  }
  if (req.url === '/v1/chat/completions' && req.method === 'POST') {
    const { model } = (await json(req)) as { model: string };
    if (model in MODELS) return streamReply(res, MODELS[model as keyof typeof MODELS]);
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
