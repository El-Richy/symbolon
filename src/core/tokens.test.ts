import { expect, test } from 'vitest';
import { estimateTokens, messageTokens } from './tokens';

// `real` es lo que dan los contadores de GPT-4, GPT-4o y Llama 3 (el mayor de los tres).
test.each([
  ['español', '¿Qué índice conviene para una consulta de pedidos por cliente y fecha?', 18],
  ['código', 'const total = items.reduce((sum, { price }) => sum + price, 0);', 19],
  ['JSON', '{"id":1,"tags":["a","b"],"ok":true,"n":null}', 20],
  ['números', '7919.37\t15838.74\t23758.11\t31677.48', 19],
  ['chino', '今天天气很好，我们去公园散步吧。', 20],
  ['emojis', '🎉👩‍💻🚀🇪🇨😀', 21],
])('%s: no se queda corto ni se pasa del doble', (_name, text, real) => {
  expect(estimateTokens(text)).toBeGreaterThanOrEqual(real);
  expect(estimateTokens(text)).toBeLessThanOrEqual(real * 2);
});

test('un texto vacío no ocupa nada', () => {
  expect(estimateTokens('')).toBe(0);
});

test('con mensajes cortos cubre lo que contó un proveedor real', () => {
  // Nemotron 3.5 Super por OpenRouter, 24 dic 2026: contó 65 tokens de entrada.
  const messages = [
    'Hola',
    '¡Hola! ¿En qué puedo ayudarte hoy?',
    '¿Cómo vas? ¿preparado para la navidad? ¿sabes qué día es hoy?',
  ];
  const total = messages.reduce((sum, text) => sum + messageTokens(text), 0);
  expect(total).toBeGreaterThanOrEqual(65);
  expect(total).toBeLessThanOrEqual(65 * 1.5);
});
