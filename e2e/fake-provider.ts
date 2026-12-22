// Proveedor falso, compatible con la API de OpenAI. Solo para las pruebas.
import http from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';

const PORT = 8165;
const API_KEY = 'sk-demo';
const REPLY = 'Hola. Soy un **modelo de prueba** y respondo siempre lo mismo.';

const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization,content-type',
};

function sendJson(res: http.ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { ...cors, 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

async function streamReply(res: http.ServerResponse) {
  res.writeHead(200, { ...cors, 'content-type': 'text/event-stream' });
  for (const word of REPLY.match(/\S+\s*/g) ?? []) {
    if (res.destroyed) return;
    res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: word } }] })}\n\n`);
    await sleep(15);
  }
  res.write(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: 'stop' }] })}\n\n`);
  res.end('data: [DONE]\n\n');
}

http
  .createServer((req, res) => {
    req.resume();
    if (req.method === 'OPTIONS') return void res.writeHead(204, cors).end();
    if (req.url === '/health') return sendJson(res, 200, { ok: true });
    if (req.headers.authorization !== `Bearer ${API_KEY}`) {
      return sendJson(res, 401, { error: { message: 'Invalid API key' } });
    }
    if (req.url === '/v1/models') return sendJson(res, 200, { data: [{ id: 'demo' }] });
    if (req.url === '/v1/chat/completions' && req.method === 'POST') return void streamReply(res);
    sendJson(res, 404, { error: { message: 'Not found' } });
  })
  .listen(PORT, '127.0.0.1');
