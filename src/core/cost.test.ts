import { expect, test } from 'vitest';
import { costOf, estimateCost, formatCost } from './cost';

const cheap = { input: 1, output: 2 };

test('cobra entrada y salida por separado, por millón de tokens', () => {
  expect(costOf(cheap, 1_000_000, 500_000)).toBe(2);
});

test('suma todos los modelos y supone la respuesta más larga', () => {
  const call = { sent: 1_000, answerTokens: 2_000, price: cheap };
  expect(estimateCost([call, call])).toEqual({ tokens: 2_000, max: 0.01, unknown: 0 });
});

test('un precio desconocido no cuenta como gratis', () => {
  const calls = [
    { sent: 100, answerTokens: 100, price: null },
    { sent: 100, answerTokens: 100, price: { input: 0, output: 0 } },
  ];
  expect(estimateCost(calls)).toEqual({ tokens: 200, max: 0, unknown: 1 });
});

test.each([
  [0, 'gratis'],
  [0.00123, 'US$\u00a00,0012'],
  [0.05, 'US$\u00a00,05'],
  [1.234, 'US$\u00a01,2'],
])('%s se escribe %s', (cost, text) => {
  expect(formatCost(cost)).toBe(text);
});
