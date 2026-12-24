import { messageTokens } from './tokens';
import { chosenAnswer, type Turn } from './turn';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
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
  /** Turnos anteriores que entraron, con la respuesta que se usó. */
  history: { turnId: string; answerId: string; tokens: number }[];
  /** Turnos anteriores que quedaron fuera. */
  omitted: { turnId: string; reason: 'no-space' | 'no-answer' }[];
  questionTokens: number;
}

export type Composed =
  | { fits: true; messages: ChatMessage[]; report: ContextReport }
  | { fits: false; needed: number; available: number };

export interface ContextInput {
  instructions: string;
  previous: Turn[];
  question: string;
  contextSize: number;
}

/**
 * Decide qué ve el modelo. Primero se aparta sitio para la respuesta; luego entran las
 * instrucciones y la pregunta, que no se recortan; y lo que quede es para el historial.
 */
export function composeContext({ instructions, previous, question, contextSize }: ContextInput): Composed {
  const answerTokens = Math.min(MAX_ANSWER_TOKENS, Math.floor(contextSize / 4));
  const available = contextSize - answerTokens;
  const text = instructions.trim();
  const instructionsTokens = messageTokens(text);
  const questionTokens = messageTokens(question);
  const needed = instructionsTokens + questionTokens;
  if (needed > available) return { fits: false, needed, available };

  const report: ContextReport = {
    contextSize,
    answerTokens,
    instructions: { text, tokens: instructionsTokens },
    ...pickHistory(previous, available - needed),
    questionTokens,
  };
  return { fits: true, messages: messagesOf(report, previous, question), report };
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
export function messagesOf(report: ContextReport, previous: Turn[], question: string): ChatMessage[] {
  const messages: ChatMessage[] = [];
  if (report.instructions.text) messages.push({ role: 'system', content: report.instructions.text });
  for (const { turnId, answerId } of report.history) {
    const turn = previous.find(({ id }) => id === turnId);
    const answer = turn?.answers.find(({ id }) => id === answerId);
    if (!turn || !answer) continue;
    messages.push({ role: 'user', content: turn.question }, { role: 'assistant', content: answer.text });
  }
  messages.push({ role: 'user', content: question });
  return messages;
}

/** Lo que ocupa lo enviado, sin contar el sitio para la respuesta. */
export function sentTokens({ instructions, history, questionTokens }: ContextReport): number {
  return history.reduce((sum, { tokens }) => sum + tokens, instructions.tokens + questionTokens);
}
