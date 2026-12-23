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
