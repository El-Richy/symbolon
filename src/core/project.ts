import { formatCount } from './format';

/** Cuánto se lee de los archivos en cada pregunta. */
export type Reading = 'normal' | 'wide';

/** Conversaciones que comparten instrucciones y archivos. */
export interface Project {
  id: string;
  name: string;
  /** Se suman a las generales. */
  instructions: string;
  reading: Reading;
  createdAt: number;
  updatedAt: number;
}

/** Un archivo ya leído. No se modifica nunca: para cambiarlo, se quita y se añade otro. */
export interface ProjectFile {
  id: string;
  projectId: string;
  name: string;
  kind: 'text' | 'image';
  /** El texto, o la imagen como `data:`. */
  content: string;
  /** Lo que ocupa entero, estimado. */
  tokens: number;
  addedAt: number;
}

export const MAX_PROJECT_NAME = 60;
/** Caracteres. Valen también para las generales. */
export const MAX_INSTRUCTIONS = 8_000;
export const MAX_FILES = 20;
/** Cada imagen va entera en cada pregunta: muchas encarecen todo sin que se note. */
export const MAX_IMAGES = 4;
/** Unas 500 páginas. */
export const MAX_FILE_CHARS = 1_000_000;
/** Entre todos. Con más, la primera búsqueda dejaría parado un teléfono varios segundos. */
export const MAX_PROJECT_CHARS = 3_000_000;

export function joinInstructions(general: string, project = ''): string {
  return [general.trim(), project.trim()].filter(Boolean).join('\n\n');
}

export function byName(a: Project, b: Project): number {
  return a.name.localeCompare(b.name, 'es', { sensitivity: 'base', numeric: true });
}

/** Por qué no se puede añadir otro archivo, o `null` si se puede. */
export function whyNotAdd(
  files: ProjectFile[],
  { name, kind, content }: Pick<ProjectFile, 'name' | 'kind' | 'content'>,
): string | null {
  if (files.length >= MAX_FILES) return `«${name}»: un proyecto admite ${MAX_FILES} archivos como máximo.`;
  if (kind === 'image' && files.filter((file) => file.kind === 'image').length >= MAX_IMAGES) {
    return `«${name}»: un proyecto admite ${MAX_IMAGES} imágenes como máximo, porque van enteras en cada pregunta.`;
  }
  const chars = files.reduce((sum, file) => sum + (file.kind === 'text' ? file.content.length : 0), 0);
  if (kind === 'text' && chars + content.length > MAX_PROJECT_CHARS) {
    return `«${name}»: con este, los archivos del proyecto pasan de ${formatCount(MAX_PROJECT_CHARS)} caracteres.`;
  }
  return null;
}
