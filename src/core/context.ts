import { describeComparison, otherAnswers, usableSummary, type SentComparison } from './comparison';
import { describeFiles, filesLimit, imagesOf, NO_FILES, pickFiles, type SentFile } from './files';
import { describeMemory, NO_MEMORIES, NO_MEMORY, pickMemories, type Memory, type SentMemory } from './memory';
import { errandFor, NO_ERRAND, type Errand } from './note-taking';
import type { ProjectFile, Reading } from './project';
import { estimateTokens, messageTokens } from './tokens';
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
  /** El encargo de anotar lo importante, si Bolo anota. */
  errand: Errand;
  /** Los archivos van delante de la conversación. Hasta la 1.2 iban con la última pregunta. */
  filesFirst: boolean;
  /** Turnos anteriores que entraron, con la respuesta que se usó. */
  history: SentTurn[];
  /** Turnos anteriores que quedaron fuera. */
  omitted: { turnId: string; reason: 'no-space' | 'no-answer' }[];
  questionTokens: number;
  /** Qué parte de cada archivo del proyecto entró. */
  files: SentFile[];
}

export interface SentTurn {
  turnId: string;
  answerId: string;
  /** Todo lo del turno, también lo que venga de comparar. */
  tokens: number;
  /** Lo que acompañó a la respuesta elegida, o `null` si no había nada. */
  comparison: SentComparison | null;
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
  /** Igual, con `pickErrand`. */
  errand?: Errand;
  /** Los archivos del proyecto. */
  files?: ProjectFile[];
  reading?: Reading;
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
  errand = NO_ERRAND,
  files = NO_FILES,
  reading = 'normal',
  images = null,
}: ContextInput): Composed {
  const answerTokens = answerRoom(contextSize);
  const available = contextSize - answerTokens;
  const text = instructions.trim();
  const instructionsTokens = messageTokens(text);
  const questionTokens = messageTokens(question);
  const needed = instructionsTokens + questionTokens;
  if (needed > available) return { fits: false, needed, available };

  const room = available - needed - memory.tokens - errand.tokens;
  // La mitad del sitio, o lo que el historial no vaya a usar si es más.
  const filesRoom = files.length > 0 ? Math.max(Math.floor(room / 2), room - historyTokens(previous)) : 0;
  const sentFiles = pickFiles(files, {
    room: Math.min(filesRoom, filesLimit(reading, contextSize)),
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
    errand,
    filesFirst: true,
    ...pickHistory(previous, room - filesTokens),
    questionTokens,
    files: sentFiles,
  };
  return { fits: true, messages: messagesOf(report, previous, question, files), report };
}

/** Sitio que se deja libre para la respuesta. */
export function answerRoom(contextSize: number): number {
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
 * El encargo de anotar, igual para todos los modelos. En uno pequeño no va: ocuparía el sitio de la
 * conversación, que importa más.
 */
export function pickErrand(
  sizes: number[],
  {
    memory,
    instructions,
    question,
    inProject,
  }: Pick<ContextInput, 'instructions' | 'question'> & { memory: SentMemory; inProject: boolean },
): Errand {
  const size = Math.min(...sizes);
  const errand = errandFor({ inProject, hasMemories: memory.texts.length > 0 });
  const used = messageTokens(instructions.trim()) + messageTokens(question) + memory.tokens;
  const room = Math.min(size / 10, size - answerRoom(size) - used);
  return errand.tokens <= room ? errand : NO_ERRAND;
}

type TurnVariant = Pick<SentTurn, 'tokens' | 'comparison'>;

/**
 * Lo que ocupa cada turno, ya contado: al comparar se calcula el costo mientras se escribe, y
 * contar otra vez una conversación larga lo frenaría. Un turno nunca se modifica, se reemplaza
 * por otro, así que la cuenta sigue valiendo.
 */
const counted = new WeakMap<Turn, TurnVariant[]>();

/** Las formas de enviar un turno, de más completa a menos. Sin respuesta, ninguna. */
function variantsOf(turn: Turn): TurnVariant[] {
  const known = counted.get(turn);
  if (known) return known;
  const text = chosenAnswer(turn)?.text;
  const variants: TurnVariant[] = [];
  if (text) {
    const plain = messageTokens(turn.question) + messageTokens(text);
    const summary = usableSummary(turn) !== null;
    const add = (others: SentComparison['others']) => {
      const tokens = estimateTokens(describeComparison(turn, { summary, others }));
      const comparison = summary || others !== 'none' ? { summary, others, tokens } : null;
      variants.push({ tokens: plain + tokens, comparison });
    };
    if (turn.includeOthers && otherAnswers(turn).length > 0) {
      add('sent');
      add('no-space');
    } else {
      add('none');
    }
  }
  counted.set(turn, variants);
  return variants;
}

/** Lo que ocuparía el historial entero. */
function historyTokens(previous: Turn[]): number {
  return previous.reduce((sum, turn) => sum + (variantsOf(turn)[0]?.tokens ?? 0), 0);
}

/**
 * Elige los turnos más recientes que caben. Siempre enteros, porque media respuesta
 * confunde; y seguidos, porque saltarse uno de en medio dejaría un hueco que nadie nota. Antes de
 * dejar fuera un turno se le quitan las respuestas que no se eligieron.
 */
function pickHistory(previous: Turn[], budget: number): Pick<ContextReport, 'history' | 'omitted'> {
  const history: ContextReport['history'] = [];
  const omitted: ContextReport['omitted'] = [];
  let left = budget;
  let full = false;
  for (const turn of previous.toReversed()) {
    // Sin respuesta no entra: algunos proveedores rechazan dos mensajes seguidos de la persona.
    if (!chosenAnswer(turn)?.text) {
      omitted.unshift({ turnId: turn.id, reason: 'no-answer' });
      continue;
    }
    // Lleno, ya no se cuenta: en una conversación larga se notaría al enviar.
    const fitting = full ? undefined : variantsOf(turn).find(({ tokens }) => tokens <= left);
    if (!fitting) {
      full = true;
      omitted.unshift({ turnId: turn.id, reason: 'no-space' });
      continue;
    }
    left -= fitting.tokens;
    history.unshift({ turnId: turn.id, answerId: turn.chosenId, ...fitting });
  }
  return { history, omitted };
}

/** Un trozo de lo enviado. */
export interface Part {
  kind: 'instructions' | 'files' | 'asked' | 'answered' | 'comparison' | 'question';
  text: string;
  images?: string[];
}

/**
 * Lo que describe un informe, en el orden en que se envió. De aquí salen los mensajes y también lo
 * que se enseña después, así que el panel no puede mostrar algo distinto de lo que se mandó.
 */
export function partsOf(
  report: ContextReport,
  previous: Turn[],
  question: string,
  files: ProjectFile[] = NO_FILES,
): Part[] {
  const images = imagesOf(report.files, files);
  const filesPart: Part = {
    kind: 'files',
    text: describeFiles(report.files, files, report.filesFirst),
    ...(images.length > 0 && { images }),
  };
  const conversation = report.history.flatMap(({ turnId, answerId, comparison }): Part[] => {
    const turn = previous.find(({ id }) => id === turnId);
    const answer = turn?.answers.find(({ id }) => id === answerId);
    if (!turn || !answer) return [];
    return [
      { kind: 'asked', text: turn.question },
      { kind: 'answered', text: answer.text },
      { kind: 'comparison', text: comparison ? describeComparison(turn, comparison) : '' },
    ];
  });
  const system = [report.instructions.text, describeMemory(report.memory), report.errand.text]
    .filter(Boolean)
    .join('\n\n');
  const parts: Part[] = [
    { kind: 'instructions', text: system },
    ...(report.filesFirst ? [filesPart, ...conversation] : [...conversation, filesPart]),
    { kind: 'question', text: question },
  ];
  return parts.filter(({ text, images }) => text || images);
}

/**
 * Los mensajes que forman esas partes. Lo seguido de la persona va junto, porque algunos modelos
 * rechazan dos mensajes seguidos suyos. Los archivos van con ella y no con las instrucciones, para
 * no darles la misma autoridad y porque ahí no siempre se admiten imágenes.
 */
export function messagesOf(...input: Parameters<typeof partsOf>): ChatMessage[] {
  const messages: ChatMessage[] = [];
  for (const { kind, text, images } of partsOf(...input)) {
    const role = kind === 'instructions' ? 'system' : kind === 'answered' ? 'assistant' : 'user';
    const last = messages.at(-1);
    if (last?.role === 'user' && role === 'user') {
      last.content = [last.content, text].filter(Boolean).join('\n\n');
      if (images) last.images = images;
    } else {
      messages.push({ role, content: text, ...(images && { images }) });
    }
  }
  return messages;
}

/** Lo que ocupa lo enviado, sin contar el sitio para la respuesta. */
export function sentTokens(report: ContextReport): number {
  const { instructions, memory, errand, history, questionTokens, files } = report;
  return [...history, ...files].reduce(
    (sum, { tokens }) => sum + tokens,
    instructions.tokens + memory.tokens + errand.tokens + questionTokens,
  );
}
