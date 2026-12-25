export type FileKind = 'pdf' | 'docx' | 'image' | 'html' | 'text';

const startsWith = (bytes: Uint8Array, ...signature: number[]) =>
  signature.every((byte, index) => bytes[index] === byte);

/** Los primeros bytes, como letras: basta para buscar marcas que siempre son ASCII. */
const letters = (bytes: Uint8Array) => String.fromCharCode(...bytes);

/**
 * Qué es un archivo, por su contenido: el nombre puede mentir. Devuelve `null` si no se sabe
 * leer. El texto no tiene marca propia: se reconoce porque no lleva ceros.
 */
export function detectKind(bytes: Uint8Array, name: string): FileKind | null {
  const start = letters(bytes.subarray(0, 1_024));
  if (start.includes('%PDF-')) return 'pdf';
  if (startsWith(bytes, 0x89, 0x50, 0x4e, 0x47) || startsWith(bytes, 0xff, 0xd8, 0xff)) return 'image';
  if (start.startsWith('GIF8') || (start.startsWith('RIFF') && start.slice(8, 12) === 'WEBP')) return 'image';
  // Word, Excel y un .zip empiezan igual. El índice, con los nombres, va al final.
  if (startsWith(bytes, 0x50, 0x4b, 0x03, 0x04)) {
    return /\.docx$/i.test(name) || start.includes('word/') ? 'docx' : null;
  }
  if (bytes.subarray(0, 8_192).includes(0)) return null;
  return /\.html?$/i.test(name) ? 'html' : 'text';
}
