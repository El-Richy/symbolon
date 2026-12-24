import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, test, vi } from 'vitest';
import { Composer } from './Composer';

const box = () => screen.getByRole('textbox', { name: 'Mensaje' });
const button = () => screen.getByRole('button', { name: 'Enviar' });

afterEach(() => localStorage.clear());

test('vacía el cuadro cuando el mensaje sale', async () => {
  const onSend = vi.fn(() => true);
  render(<Composer draftKey="c1" busy={false} onSend={onSend} />);
  await userEvent.type(box(), 'hola');
  await userEvent.click(button());
  expect(onSend).toHaveBeenCalledExactlyOnceWith('hola');
  expect(box()).toHaveValue('');
});

test('conserva el texto si el mensaje no salió', async () => {
  render(<Composer draftKey="c1" busy={false} onSend={() => false} />);
  await userEvent.type(box(), 'hola');
  await userEvent.click(button());
  expect(box()).toHaveValue('hola');
});

test('deja escribir, pero no enviar, mientras llega una respuesta', async () => {
  render(<Composer draftKey="c1" busy onSend={() => true} />);
  await userEvent.type(box(), 'lo siguiente');
  expect(box()).toHaveValue('lo siguiente');
  expect(button()).toBeDisabled();
});

test('mientras llega una respuesta, el botón la cancela', async () => {
  const onCancel = vi.fn();
  render(<Composer draftKey="c1" busy onSend={() => true} onCancel={onCancel} />);
  await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
  expect(onCancel).toHaveBeenCalledOnce();
});

test('un doble clic en Enviar no cancela lo que acaba de salir', () => {
  const onCancel = vi.fn();
  render(<Composer draftKey="c1" busy onSend={() => true} onCancel={onCancel} />);
  fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }), { detail: 2 });
  expect(onCancel).not.toHaveBeenCalled();
});

test('Enter envía y Shift+Enter baja de línea', async () => {
  const onSend = vi.fn(() => true);
  render(<Composer draftKey="c1" busy={false} onSend={onSend} />);
  await userEvent.type(box(), 'uno{Shift>}{Enter}{/Shift}dos{Enter}');
  expect(onSend).toHaveBeenCalledExactlyOnceWith('uno\ndos');
  expect(box()).toHaveValue('');
});

test('Enter no hace nada mientras llega una respuesta', async () => {
  const onSend = vi.fn(() => true);
  render(<Composer draftKey="c1" busy onSend={onSend} />);
  await userEvent.type(box(), 'espera{Enter}');
  expect(onSend).not.toHaveBeenCalled();
  expect(box()).toHaveValue('espera');
});

test('confirmar una letra compuesta en Safari no envía', () => {
  const onSend = vi.fn(() => true);
  render(<Composer draftKey="c1" busy={false} onSend={onSend} />);
  fireEvent.keyDown(box(), { key: 'Enter', keyCode: 229 });
  expect(onSend).not.toHaveBeenCalled();
});

test('cada conversación conserva su borrador', async () => {
  const { unmount } = render(<Composer draftKey="c1" busy={false} onSend={() => true} />);
  await userEvent.type(box(), 'a medias');
  unmount();
  const other = render(<Composer draftKey="c2" busy={false} onSend={() => true} />);
  expect(box()).toHaveValue('');
  other.unmount();
  render(<Composer draftKey="c1" busy={false} onSend={() => true} />);
  expect(box()).toHaveValue('a medias');
});
