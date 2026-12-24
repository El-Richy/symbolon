import { expect, test } from 'vitest';
import { phaseOf } from './turn';

test('mientras llega, distingue esperar, razonar y escribir', () => {
  const status = 'streaming';
  expect(phaseOf({ status, text: '', reasoning: '' })).toBe('waiting');
  expect(phaseOf({ status, text: '', reasoning: 'A ver' })).toBe('reasoning');
  expect(phaseOf({ status, text: 'Hola', reasoning: 'A ver' })).toBe('writing');
});

test('al terminar manda cómo terminó, aunque quede texto', () => {
  expect(phaseOf({ status: 'done', text: 'Hola', reasoning: '' })).toBe('done');
  expect(phaseOf({ status: 'cancelled', text: 'Ho', reasoning: '' })).toBe('cancelled');
  expect(phaseOf({ status: 'failed', text: '', reasoning: 'A ver' })).toBe('failed');
});
