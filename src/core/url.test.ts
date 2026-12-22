import { expect, test } from 'vitest';
import { isLocalUrl, parseProviderUrl } from './url';

test('quita espacios, barras finales y parámetros', () => {
  expect(parseProviderUrl(' https://openrouter.ai/api/v1/?x=1 ')).toBe('https://openrouter.ai/api/v1');
});

test('admite http solo en el propio equipo', () => {
  expect(parseProviderUrl('http://127.0.0.1:8080/v1')).toBe('http://127.0.0.1:8080/v1');
  expect(() => parseProviderUrl('http://ejemplo.com/v1')).toThrow('https://');
  expect(() => parseProviderUrl('http://localhost.ejemplo.com/v1')).toThrow('https://');
});

test.each(['', 'hola', 'javascript:alert(1)', 'https://ana:secreto@ejemplo.com'])('rechaza %j', (value) => {
  expect(() => parseProviderUrl(value)).toThrow();
});

test('reconoce un modelo local', () => {
  expect(isLocalUrl('http://localhost:8080/v1')).toBe(true);
  expect(isLocalUrl('https://api.openai.com/v1')).toBe(false);
});
