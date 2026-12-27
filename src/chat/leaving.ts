/** Cuánto vale un aviso de `beforeunload`. Puede que la página no llegue a irse. */
const WARNING_MS = 2_000;

/**
 * Vigila si el navegador se está llevando la página mientras llega una respuesta. Al recargar o
 * cerrar, corta la petición con el mismo error que si se cayera la red, pero no es un fallo del
 * proveedor: es la persona, que se va. Firefox la corta entre `beforeunload` y `pagehide`, y
 * Chromium, después de los dos: por eso hacen falta ambos.
 *
 * Solo se escucha mientras hace falta. Un `beforeunload` puesto siempre puede impedir que el
 * navegador guarde la página entera para volver a ella al instante.
 */
export function watchLeaving() {
  const events = new AbortController();
  const { signal } = events;
  let warnedAt = -Infinity;
  let gone = false;
  window.addEventListener('beforeunload', () => (warnedAt = performance.now()), { signal });
  window.addEventListener('pagehide', () => (gone = true), { signal });
  return {
    leaving: () => gone || performance.now() - warnedAt < WARNING_MS,
    stop: () => events.abort(),
  };
}
