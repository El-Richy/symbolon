// Intermediario opcional para NVIDIA, que no deja que un navegador la llame. Se publica en la
// misma dirección que Symbolon, así que no necesita permisos entre sitios. No guarda nada ni
// lo anota en el registro: tu clave solo pasa por aquí.
import http from 'node:http';
import https from 'node:https';

const NVIDIA = 'https://integrate.api.nvidia.com';

/** Lo único que deja pasar. */
const ALLOWED = new Set(['GET /v1/models', 'POST /v1/chat/completions']);
const FROM_BROWSER = ['authorization', 'content-type', 'content-length', 'accept'];
const FROM_PROVIDER = ['content-type', 'content-length', 'content-encoding', 'retry-after'];

export function createProxy(upstream = NVIDIA): http.Server {
  const client = upstream.startsWith('https:') ? https : http;
  return http.createServer((req, res) => {
    // Tailscale quita el prefijo al montarlo en /nvidia; otros servidores, no.
    const path = (req.url ?? '').replace(/^\/nvidia(?=\/)/, '');
    if (!ALLOWED.has(`${req.method} ${path}`)) {
      return fail(res, 404, 'El intermediario no atiende esa dirección.');
    }
    const headers = pick(req.headers, FROM_BROWSER);
    const onward = client.request(upstream + path, { method: req.method, headers }, (reply) => {
      res.writeHead(reply.statusCode ?? 502, {
        ...pick(reply.headers, FROM_PROVIDER),
        'cache-control': 'no-store',
      });
      reply.pipe(res);
      reply.on('error', () => res.destroy());
    });
    onward.on('error', () => {
      if (res.headersSent) res.destroy();
      else fail(res, 502, 'El intermediario no pudo conectar con NVIDIA.');
    });
    // Si se cancela en el chat, se cancela también allí: no se gasta de más.
    res.on('close', () => {
      if (!res.writableFinished) onward.destroy();
    });
    req.pipe(onward);
  });
}

function pick(headers: http.IncomingHttpHeaders, names: string[]): http.OutgoingHttpHeaders {
  return Object.fromEntries(names.flatMap((name) => (headers[name] ? [[name, headers[name]]] : [])));
}

function fail(res: http.ServerResponse, status: number, message: string) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ error: { message } }));
}

if (import.meta.main) {
  const port = Number(process.env.PORT ?? 8109);
  // Solo en el propio equipo: desde fuera se llega a través de Tailscale o de tu servidor web.
  createProxy().listen(port, '127.0.0.1', () => console.log(`Intermediario en 127.0.0.1:${port}`));
}
