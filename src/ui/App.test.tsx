import 'fake-indexeddb/auto';
import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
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
