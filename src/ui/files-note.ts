import type { SentFile } from '../core/files';

const list = new Intl.ListFormat('es');
const names = (files: SentFile[]) => list.format(files.map(({ name }) => `«${name}»`));

/** Lo que hay que saber junto a la respuesta: qué archivos no leyó enteros y por qué. */
export function filesNote(files: SentFile[]): string {
  const having = (status: SentFile['status']) => files.filter((file) => file.status === status);
  const partial = having('partial');
  const noSpace = having('no-space');
  const noImages = having('no-images');
  return [
    partial.length > 0 && `De ${names(partial)} leyó solo algunas partes, elegidas según tu pregunta.`,
    noSpace.length > 0 && `No vio ${names(noSpace)}: no cabía.`,
    noImages.length > 0 && `No vio ${names(noImages)}: este modelo no admite imágenes.`,
  ]
    .filter(Boolean)
    .join(' ');
}

/** Qué parte de un archivo entró. */
export function describeSent({ status, ranges }: SentFile, length: number | undefined): string {
  switch (status) {
    case 'whole':
      return 'entero';
    case 'partial': {
      const pieces = ranges.length === 1 ? 'un trozo' : `${ranges.length} trozos`;
      if (!length) return pieces;
      const part = ranges.reduce((sum, [start, end]) => sum + end - start, 0) / length;
      return `${pieces}, el ${Math.max(1, Math.round(part * 100))} %`;
    }
    case 'unrelated':
      return 'nada: no comparte palabras con la pregunta';
    case 'no-space':
      return 'nada: no cabía';
    case 'no-images':
      return 'nada: este modelo no admite imágenes';
  }
}
