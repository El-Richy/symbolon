import { Component, type ReactNode } from 'react';

/** Si una pantalla falla al dibujarse, React la quita entera. Esto evita quedarse en blanco. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="mx-auto max-w-xl space-y-4 p-4" role="alert">
        <h1 className="text-xl font-semibold">Algo falló en la app</h1>
        <p>
          Recarga la página para seguir. Se perderán la clave y esta conversación, porque aún no se guardan.
        </p>
        <button type="button" className="button-primary" onClick={() => location.reload()}>
          Recargar
        </button>
      </main>
    );
  }
}
