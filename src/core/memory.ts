import { fold } from './conversation';
import { formatCount } from './format';
import { keywords, searchPassages, sharedWords } from './passages';
import { estimateTokens } from './tokens';

/** Algo sobre la persona que sirve en otras conversaciones. */
export interface Memory {
  id: string;
  text: string;
  /** El proyecto al que pertenece, o `null` si vale en todas partes. */
  projectId: string | null;
  /** Quién lo escribió. Lo que escribe o corrige la persona no se cambia sin preguntarle. */
  by: 'person' | 'bolo';
  /** Palabras de las preguntas en las que hace falta: «instalar» no sale en «Uso Linux». */
  topics: string;
  /** De qué conversación salió, si lo anotó Bolo. */
  conversationId: string | null;
  /** Bolo lo propuso y falta que la persona diga que sí. Hasta entonces no se envía. */
  pending: boolean;
  /** Al que sustituye si se confirma. */
  replaces: string | null;
  createdAt: number;
  updatedAt: number;
}

/** Lo que tiene un recuerdo escrito a mano. A los de antes de que Bolo anotara les falta. */
export const BY_HAND = {
  by: 'person',
  topics: '',
  conversationId: null,
  pending: false,
  replaces: null,
} as const satisfies Partial<Memory>;

/**
 * Los recuerdos que se enviaron con una pregunta. Se guarda el texto, no la referencia: un
 * recuerdo se puede editar o borrar, y «Qué vio» tiene que seguir enseñando lo que se mandó.
 */
export interface SentMemory {
  texts: string[];
  tokens: number;
  /** Cuántos no cupieron. */
  left: number;
}

export const NO_MEMORIES: Memory[] = [];
export const NO_MEMORY: SentMemory = { texts: [], tokens: 0, left: 0 };

/** Caracteres: una frase. Lo largo va mejor en las instrucciones. */
export const MAX_MEMORY = 200;
export const MAX_MEMORIES = 100;
/** Tope por pregunta: se pagan en todas, y con muchos el modelo se distrae. */
export const MAX_MEMORY_TOKENS = 600;

const HEADER =
  'Lo que la persona te ha contado en otras conversaciones. Tenlo en cuenta solo si viene al caso y no lo menciones sin motivo. Si su mensaje dice otra cosa, vale el mensaje.';
/** La cabecera y las marcas del mensaje, por si no hay instrucciones. */
const HEADER_TOKENS = estimateTokens(HEADER) + 15;

const lineOf = (text: string) => `- ${text}`;
const lineTokens = (text: string) => estimateTokens(lineOf(text)) + 1;

/** En una sola línea, para que en la lista que lee el modelo no parezca más de un recuerdo. */
export function cleanMemory(text: string): string {
  return text.trim().replace(/\s+/g, ' ').slice(0, MAX_MEMORY).trim();
}

/** Los que valen en una conversación: los generales y los de su proyecto. */
export function memoriesFor(memories: Memory[], projectId: string | null): Memory[] {
  return inScope(memories, projectId).filter(({ pending }) => !pending);
}

/** También los que faltan por confirmar. */
export function inScope(memories: Memory[], projectId: string | null): Memory[] {
  return memories.filter((memory) => memory.projectId === null || memory.projectId === projectId);
}

/** Por qué no se puede guardar, o `null` si se puede. `id` es el que se está editando. */
export function whyNotRemember(
  memories: Memory[],
  { id, text, projectId }: Pick<Memory, 'text' | 'projectId'> & { id?: string },
): string | null {
  if (!text) return 'Escribe algo que recordar.';
  // Uno por confirmar no cuenta: escribirlo a mano es confirmarlo.
  const same = findSame(
    memories.filter(({ pending }) => !pending),
    { id, text, projectId },
  );
  if (same) return `Ya estaba en la memoria: «${same.text}».`;
  if (id === undefined && memories.length >= MAX_MEMORIES) {
    return `La memoria admite ${formatCount(MAX_MEMORIES)} recuerdos. Borra alguno que ya no haga falta.`;
  }
  return null;
}

/** El recuerdo que ya dice lo mismo y vale en el mismo sitio, si lo hay. */
export function findSame(
  memories: Memory[],
  { id, text, projectId }: Pick<Memory, 'text' | 'projectId'> & { id?: string | undefined },
): Memory | undefined {
  return inScope(memories, projectId).find(
    (memory) => memory.id !== id && plain(memory.text) === plain(text),
  );
}

/** Sin acentos, mayúsculas ni signos, salvo los que cambian el sentido: C++ no es C. */
export function plain(text: string): string {
  return fold(text)
    .replace(/[^\p{L}\p{N}+#]+/gu, ' ')
    .trim();
}

export function memoryTokens(memories: Memory[]): number {
  if (memories.length === 0) return 0;
  return memories.reduce((sum, { text }) => sum + lineTokens(text), HEADER_TOKENS);
}

/**
 * Elige los que van con una pregunta. Si caben, todos: «¿cómo instalo un editor?» no comparte
 * ninguna palabra con «Uso Linux», y es justo el que hace falta. Si no, primero los que comparten
 * palabras con la pregunta y luego los más recientes.
 */
export function pickMemories(
  memories: Memory[],
  { room, question, previousQuestion }: { room: number; question: string; previousQuestion?: string },
): SentMemory {
  let left = Math.min(room, MAX_MEMORY_TOKENS) - HEADER_TOKENS;
  const chosen = new Set<Memory>();
  for (const memory of byUse(memories, question, previousQuestion)) {
    const tokens = lineTokens(memory.text);
    if (tokens > left) continue;
    left -= tokens;
    chosen.add(memory);
  }
  // Siempre en el mismo orden: algunos proveedores cobran menos por un principio repetido.
  const sent = memories.filter((memory) => chosen.has(memory)).sort((a, b) => a.createdAt - b.createdAt);
  return {
    texts: sent.map(({ text }) => text),
    tokens: memoryTokens(sent),
    left: memories.length - sent.length,
  };
}

function byUse(memories: Memory[], question: string, previousQuestion?: string): Memory[] {
  const recent = memories.toSorted((a, b) => b.updatedAt - a.updatedAt);
  if (memoryTokens(memories) <= MAX_MEMORY_TOKENS) return recent;
  const sources = memories.map((memory) => ({ name: memory.topics, content: memory.text, memory }));
  const related = searchPassages(sources, question, previousQuestion).map(({ file }) => file.memory);
  return [...new Set([...related, ...recent])];
}

/** Los recuerdos tal como los lee el modelo, detrás de las instrucciones. */
export function describeMemory({ texts }: SentMemory): string {
  return texts.length > 0 ? [HEADER, ...texts.map(lineOf)].join('\n') : '';
}

/** Los que tienen que ver con una pregunta. Solo sirve para contarlo: enviarse, se envían todos. */
export function relatedMemories(memories: Memory[], question: string): Memory[] {
  const asked = keywords(question);
  return memories.filter(({ text, topics }) => sharedWords(keywords(`${text} ${topics}`), asked).length > 0);
}
