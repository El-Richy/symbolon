import 'fake-indexeddb/auto';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import * as storedMemories from '../storage/memories';
import { App } from './App';
import { ErrorBoundary } from './ErrorBoundary';

beforeEach(() => {
  location.hash = '';
});
afterEach(() => vi.restoreAllMocks());

test('sin conexión configurada, empieza por conectar un modelo', async () => {
  render(<App />);
  expect(await screen.findByRole('heading', { name: 'Conecta un modelo' })).toBeInTheDocument();
});

test('una dirección desconocida ofrece volver', async () => {
  location.hash = '#/no-existe';
  render(<App />);
  expect(await screen.findByRole('link', { name: 'Volver al chat' })).toBeInTheDocument();
});

test('un fallo al dibujar no deja la pantalla en blanco', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const Broken = () => {
    throw new Error('roto');
  };
  render(
    <ErrorBoundary>
      <Broken />
    </ErrorBoundary>,
  );
  expect(screen.getByRole('button', { name: 'Recargar' })).toBeInTheDocument();
});

test('dice «Guardado.» cuando ya lo está, no antes', async () => {
  let finish = () => {};
  vi.spyOn(storedMemories, 'saveMemory').mockReturnValue(new Promise((resolve) => (finish = resolve)));
  location.hash = '#/memoria';
  render(<App />);
  fireEvent.change(await screen.findByLabelText('Algo que recordar'), { target: { value: 'Uso Linux' } });
  fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
  expect(await screen.findByText('Uso Linux')).toBeInTheDocument(); // Vale desde ya.
  expect(screen.queryByText('Guardado.')).not.toBeInTheDocument();
  finish();
  expect(await screen.findByText('Guardado.')).toBeInTheDocument();
});

test('si no se pudo guardar, no dice que sí', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(storedMemories, 'saveMemory').mockRejectedValue(new Error('roto'));
  location.hash = '#/memoria';
  render(<App />);
  fireEvent.change(await screen.findByLabelText('Algo que recordar'), { target: { value: 'Uso macOS' } });
  fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
  expect(await screen.findByText(/no deja guardar datos/)).toBeInTheDocument();
  expect(screen.queryByText('Guardado.')).not.toBeInTheDocument();
});
