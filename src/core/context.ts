import { describeFiles, imagesOf, NO_FILES, pickFiles, type SentFile } from './files';
import { describeMemory, NO_MEMORIES, NO_MEMORY, pickMemories, type Memory, type SentMemory } from './memory';
import type { ProjectFile } from './project';
import { messageTokens } from './tokens';
import { chosenAnswer, type Turn } from './turn';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
  /** Imágenes que lo acompañan, como `data:`. */
  images?: string[];
}

/** Con un modelo del que no se sabe el tamaño, uno pequeño: pasarse daría un error. */
export const DEFAULT_CONTEXT_SIZE = 8_192;
export const MIN_CONTEXT_SIZE = 1_000;
const MAX_ANSWER_TOKENS = 4_096;

/**
 * Qué se le mandó al modelo y cuánto ocupó. Se guarda con cada respuesta. Los turnos van
 * por referencia, no copiados: si no, cada respuesta guardaría otra vez toda la conversación.
 * Todas las cifras son tokens estimados.
 */
export interface ContextReport {
  contextSize: number;
  /** Sitio que se dejó libre para la respuesta. */
  answerTokens: number;
  instructions: { text: string; tokens: number };
  memory: SentMemory;
  /** Turnos anteriores que entraron, con la respuesta que se usó. */
  history: { turnId: string; answerId: string; tokens: number }[];
  /** Turnos anteriores que quedaron fuera. */
  omitted: { turnId: string; reason: 'no-space' | 'no-answer' }[];
  questionTokens: number;
  /** Qué parte de cada archivo del proyecto entró. */
  files: SentFile[];
}

export type Composed =
  | { fits: true; messages: ChatMessage[]; report: ContextReport }
  | { fits: false; needed: number; available: number };

export interface ContextInput {
  instructions: string;
  previous: Turn[];
  question: string;
  contextSize: number;
  /** Ya elegidos, con `pickMemory`. */
  memory?: SentMemory;
  /** Los archivos del proyecto. */
  files?: ProjectFile[];
  /** Si el modelo admite imágenes, o `null` si no se sabe. */
  images?: boolean | null;
}

/**
 * Decide qué ve el modelo. Primero se aparta sitio para la respuesta; luego entran las
 * instrucciones y la pregunta, que no se recortan, y los recuerdos; y lo que quede se reparte entre
 * los archivos y el historial. Los archivos eligen primero: si no, desaparecerían al alargarse la conversación.
 */
export function composeContext({
  instructions,
  previous,
  question,
  contextSize,
  memory = NO_MEMORY,
  files = NO_FILES,
  images = null,
}: ContextInput): Composed {
  const answerTokens = answerRoom(contextSize);
  const available = contextSize - answerTokens;
  const text = instructions.trim();
  const instructionsTokens = messageTokens(text);
  const questionTokens = messageTokens(question);
  const needed = instructionsTokens + questionTokens;
  if (needed > available) return { fits: false, needed, available };

  const room = available - needed - memory.tokens;
  // La mitad del sitio, o lo que el historial no vaya a usar si es más.
  const filesRoom = files.length > 0 ? Math.max(Math.floor(room / 2), room - historyTokens(previous)) : 0;
  const sentFiles = pickFiles(files, {
    room: filesRoom,
    question,
    previousQuestion: previous.at(-1)?.question,
    images,
  });
  const filesTokens = sentFiles.reduce((sum, { tokens }) => sum + tokens, 0);

  const report: ContextReport = {
    contextSize,
    answerTokens,
    instructions: { text, tokens: instructionsTokens },
    memory,
    ...pickHistory(previous, room - filesTokens),
    questionTokens,
    files: sentFiles,
  };
  return { fits: true, messages: messagesOf(report, previous, question, files), report };
}

function answerRoom(contextSize: number): number {
  return Math.min(MAX_ANSWER_TOKENS, Math.floor(contextSize / 4));
}

/**
 * Los recuerdos que acompañan a una pregunta. Son los mismos para todos los modelos a los que se
 * le hace, calculados para el más pequeño: si no, la comparación no sería pareja. En uno pequeño
 * ocupan como mucho una décima parte, y nunca impiden que quepa la pregunta.
 */
export function pickMemory(
  sizes: number[],
  {
    memories = NO_MEMORIES,
    instructions,
    previous,
    question,
  }: Pick<ContextInput, 'instructions' | 'previous' | 'question'> & { memories?: Memory[] },
): SentMemory {
  if (memories.length === 0) return NO_MEMORY;
  const size = Math.min(...sizes);
  const free = size - answerRoom(size) - messageTokens(instructions.trim()) - messageTokens(question);
  const room = Math.min(free, Math.floor(size / 10));
  return pickMemories(memories, { room, question, previousQuestion: previous.at(-1)?.question });
}

/**
 * Lo que ocupa cada turno, ya contado: al comparar se calcula el costo mientras se escribe, y
 * contar otra vez una conversación larga lo frenaría. Un turno nunca se modifica, se reemplaza
 * por otro, así que la cuenta sigue valiendo.
 */
const counted = new WeakMap<Turn, number>();

function turnTokens(turn: Turn, answer: string): number {
  const known = counted.get(turn);
  if (known !== undefined) return known;
  const tokens = messageTokens(turn.question) + messageTokens(answer);
  counted.set(turn, tokens);
  return tokens;
}

/** Lo que ocuparía el historial entero. */
function historyTokens(previous: Turn[]): number {
  return previous.reduce((sum, turn) => {
    const text = chosenAnswer(turn)?.text;
    return text ? sum + turnTokens(turn, text) : sum;
  }, 0);
}

/**
 * Elige los turnos más recientes que caben. Siempre enteros, porque media respuesta
 * confunde; y seguidos, porque saltarse uno de en medio dejaría un hueco que nadie nota.
 */
function pickHistory(previous: Turn[], budget: number): Pick<ContextReport, 'history' | 'omitted'> {
  const history: ContextReport['history'] = [];
  const omitted: ContextReport['omitted'] = [];
  let left = budget;
  let full = false;
  for (const turn of previous.toReversed()) {
    const answer = chosenAnswer(turn);
    // Sin respuesta no entra: algunos proveedores rechazan dos mensajes seguidos de la persona.
    if (!answer?.text) {
      omitted.unshift({ turnId: turn.id, reason: 'no-answer' });
      continue;
    }
    const tokens: number = full ? 0 : turnTokens(turn, answer.text);
    full ||= tokens > left;
    if (full) {
      omitted.unshift({ turnId: turn.id, reason: 'no-space' });
      continue;
    }
    left -= tokens;
    history.unshift({ turnId: turn.id, answerId: answer.id, tokens });
  }
  return { history, omitted };
}

/**
 * Los mensajes que describe un informe. Se usa para enviarlos y también para enseñarlos
 * después, así que el panel no puede mostrar algo distinto de lo que se mandó.
 */
export function messagesOf(
  report: ContextReport,
  previous: Turn[],
  question: string,
  files: ProjectFile[] = NO_FILES,
): ChatMessage[] {
  const messages: ChatMessage[] = [];
  const system = [report.instructions.text, describeMemory(report.memory)].filter(Boolean).join('\n\n');
  if (system) messages.push({ role: 'system', content: system });
  for (const { turnId, answerId } of report.history) {
    const turn = previous.find(({ id }) => id === turnId);
    const answer = turn?.answers.find(({ id }) => id === answerId);
    if (!turn || !answer) continue;
    messages.push({ role: 'user', content: turn.question }, { role: 'assistant', content: answer.text });
  }
  // Los archivos van con la pregunta: un mensaje de instrucciones no admite imágenes.
  const images = imagesOf(report.files, files);
  messages.push({
    role: 'user',
    content: describeFiles(report.files, files) + question,
    ...(images.length > 0 && { images }),
  });
  return messages;
}

/** Lo que ocupa lo enviado, sin contar el sitio para la respuesta. */
export function sentTokens({ instructions, memory, history, questionTokens, files }: ContextReport): number {
  return [...history, ...files].reduce(
    (sum, { tokens }) => sum + tokens,
    instructions.tokens + memory.tokens + questionTokens,
  );
}
