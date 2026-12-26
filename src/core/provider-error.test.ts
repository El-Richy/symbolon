import { expect, test } from 'vitest';
import { describeFailure } from './provider-error';

const http = (status: number, body: unknown) =>
  describeFailure({ kind: 'http', status, body: typeof body === 'string' ? body : JSON.stringify(body) });

test('explica una clave mala y conserva el motivo del proveedor', () => {
  expect(http(401, { error: { message: 'Invalid API key' } })).toBe(
    'El proveedor rechazó la clave. Detalle: Invalid API key',
  );
});

test('encuentra el motivo en los distintos formatos', () => {
  expect(http(400, [{ error: { message: 'API key not valid' } }])).toContain('API key not valid');
  expect(http(422, { detail: 'modelo raro' })).toContain('modelo raro');
});

test('no enseña una página HTML de error', () => {
  expect(http(502, '<html>Bad gateway</html>')).toBe(
    'El proveedor tiene un problema (error 502). Reintenta en un momento.',
  );
});

test('un fallo de conexión menciona también la clave', () => {
  expect(describeFailure({ kind: 'network' })).toContain('clave');
});

test('si el proveedor dice que no cabe, explica qué cambiar', () => {
  const message = "This model's maximum context length is 8192 tokens.";
  expect(http(400, { error: { message } })).toContain('Pon un tamaño de contexto menor');
});

const upstream = (code: number, raw: unknown) => ({
  error: { code, message: 'Provider returned error', metadata: { provider_name: 'Nvidia', raw } },
});

test('si falla quien sirve el modelo tras un intermediario, no culpa al modelo ni a la clave', () => {
  const text = http(404, upstream(404, '{"status":404,"detail":"Function not found"}'));
  expect(text).toBe(
    'Nvidia, que sirve este modelo, no respondió bien (error 404). Reintenta en un momento o elige otro modelo. ' +
      'Detalle: Function not found',
  );
  expect(http(401, upstream(401, ''))).not.toContain('clave');
});

test('un límite o una conversación demasiado larga se explican igual aunque haya intermediario', () => {
  expect(http(429, upstream(429, 'Too many requests'))).toContain('limitó las peticiones');
  expect(http(400, upstream(400, { error: { message: 'maximum context length is 8192' } }))).toContain(
    'Pon un tamaño de contexto menor',
  );
});

test('si el modelo no admite imágenes, lo dice claro', () => {
  const message = 'No endpoints found that support image input';
  expect(http(404, { error: { message } })).toContain('Este modelo no admite imágenes');
});

test('un límite del día no promete que baste con esperar un momento', () => {
  const daily = [
    http(429, { error: { message: 'Rate limit exceeded: free-models-per-day.' } }),
    http(429, { error: { message: 'Rate limit reached on requests per day (RPD): Limit 1000' } }),
    // Gemini solo lo dice en el nombre de la cuota, fuera del mensaje.
    http(429, [
      {
        error: {
          message: 'You exceeded your current quota.',
          details: [{ violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier' }] }],
        },
      },
    ]),
    http(429, upstream(429, 'Daily quota exhausted')),
  ];
  for (const text of daily) {
    expect(text).toContain('límite del día');
    expect(text).not.toContain('Espera un momento');
  }
  expect(http(429, { error: { message: 'Limit 30 requests per minute' } })).toContain('Espera un momento');
});
