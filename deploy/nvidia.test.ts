// @vitest-environment node
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { text } from 'node:stream/consumers';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { createProxy } from './nvidia.ts';

const seen: { line: string; headers: http.IncomingHttpHeaders; body: string }[] = [];

const provider = http.createServer(async (req, res) => {
  seen.push({ line: `${req.method} ${req.url}`, headers: req.headers, body: await text(req) });
  res.writeHead(200, { 'content-type': 'text/event-stream', 'set-cookie': 'rastro=1' });
  res.write('data: uno\n\n');
  res.end('data: [DONE]\n\n');
});

const listen = (server: http.Server) =>
  new Promise<string>((resolve) =>
    server.listen(0, '127.0.0.1', () =>
      resolve(`http://127.0.0.1:${(server.address() as AddressInfo).port}`),
    ),
  );

let proxy: http.Server;
let url: string;

beforeAll(async () => {
  proxy = createProxy(await listen(provider));
  url = await listen(proxy);
});

afterAll(() => {
  proxy.close();
  provider.close();
});

test('pasa la pregunta con la clave, y nada más del navegador', async () => {
  const reply = await fetch(`${url}/nvidia/v1/chat/completions`, {
    method: 'POST',
    headers: { authorization: 'Bearer clave', 'content-type': 'application/json', cookie: 'a=1' },
    body: '{"model":"demo"}',
  });
  expect(reply.status).toBe(200);
  expect(await reply.text()).toBe('data: uno\n\ndata: [DONE]\n\n');
  expect(reply.headers.get('set-cookie')).toBeNull();
  const sent = seen.at(-1)!;
  expect(sent.line).toBe('POST /v1/chat/completions');
  expect(sent.body).toBe('{"model":"demo"}');
  expect(sent.headers.authorization).toBe('Bearer clave');
  expect(sent.headers.cookie).toBeUndefined();
});

test('solo atiende la lista de modelos y el chat', async () => {
  expect((await fetch(`${url}/v1/models`)).status).toBe(200);
  const count = seen.length;
  for (const path of ['/', '/v1/embeddings', '/v1/models/otro', '/v1/chat/completions']) {
    expect((await fetch(url + path)).status).toBe(404);
  }
  expect(seen).toHaveLength(count);
});

test('si no llega a NVIDIA, lo dice', async () => {
  const lost = createProxy('http://127.0.0.1:1');
  const reply = await fetch(`${await listen(lost)}/v1/models`);
  lost.close();
  expect(reply.status).toBe(502);
  expect(await reply.json()).toEqual({
    error: { message: 'El intermediario no pudo conectar con NVIDIA.' },
  });
});
