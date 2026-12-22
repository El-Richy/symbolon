import { expect, test } from 'vitest';
import { composerKeyAction, type PressedKey } from './composer-key';

const press = (pressed: Partial<PressedKey>): PressedKey => ({
  key: 'Enter',
  shiftKey: false,
  isComposing: false,
  ...pressed,
});

test('las demás teclas se escriben, también mientras llega una respuesta', () => {
  expect(composerKeyAction(press({ key: 'a' }), false)).toBe('type');
  expect(composerKeyAction(press({ key: 'a' }), true)).toBe('type');
});

test('Enter envía', () => {
  expect(composerKeyAction(press({}), false)).toBe('send');
});

test('Shift+Enter baja de línea, también mientras llega una respuesta', () => {
  expect(composerKeyAction(press({ shiftKey: true }), false)).toBe('type');
  expect(composerKeyAction(press({ shiftKey: true }), true)).toBe('type');
});

test('un segundo Enter no hace nada mientras llega una respuesta', () => {
  expect(composerKeyAction(press({}), true)).toBe('ignore');
});

test('Enter para confirmar una letra que se está componiendo no envía', () => {
  expect(composerKeyAction(press({ isComposing: true }), false)).toBe('ignore');
  expect(composerKeyAction(press({ isComposing: true }), true)).toBe('ignore');
});
