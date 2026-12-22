/**
 * Lee un stream SSE por trozos. Devuelve el contenido de los eventos completos y
 * lo que quedó a medias, para juntarlo con el trozo siguiente.
 */
export function parseSse(pending: string, chunk: string): { pending: string; events: string[] } {
  // Algunos proveedores separan los eventos con \r\n.
  const blocks = (pending + chunk).replaceAll('\r', '').split('\n\n');
  const rest = blocks.pop() ?? '';
  const events = blocks
    .map((block) =>
      block
        .split('\n')
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice(5).trimStart())
        .join('\n'),
    )
    .filter((data) => data !== '');
  return { pending: rest, events };
}
