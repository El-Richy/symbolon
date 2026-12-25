import type { ContextReport } from './context';
import type { Price } from './cost';

export type AnswerStatus = 'streaming' | 'done' | 'cancelled' | 'failed';

export interface Usage {
  input: number;
  /** Incluye el razonamiento. */
  output: number;
  /** Lo que el modelo gastó en razonar antes de responder, o `null` si el proveedor no lo separa. */
  reasoning: number | null;
}

export interface Answer {
  id: string;
  model: string;
  /** El proveedor al que se le pidió, o `null` si no se sabe: las copias no lo llevan. */
  baseUrl: string | null;
  text: string;
  /** Lo que el modelo pensó antes de responder, si el proveedor lo entrega. No se le reenvía. */
  reasoning: string;
  status: AnswerStatus;
  /** El modelo llegó a su tope de longitud y dejó la respuesta a medias. */
  cutShort: boolean;
  error: string | null;
  /** Qué vio el modelo. Es `null` solo si viene de una copia que no lo trae. */
  context: ContextReport | null;
  /** Tokens que contó el proveedor, si los dio. */
  usage: Usage | null;
  /** Lo que cobraba el modelo al preguntarle, si se sabía. */
  price: Price | null;
}

/** Una pregunta con sus respuestas: una, o varias si se comparan modelos. */
export interface Turn {
  id: string;
  question: string;
  answers: Answer[];
  /** La respuesta que continúa la conversación. */
  chosenId: string;
  /** En qué coinciden y en qué no, si la persona lo pidió. Acompaña a las preguntas siguientes. */
  summary: Answer | null;
  /** Si las respuestas no elegidas también acompañan a las preguntas siguientes. */
  includeOthers: boolean;
}

/** En qué va una respuesta. Mientras llega, distingue esperar, razonar y escribir. */
export type Phase = 'waiting' | 'reasoning' | 'writing' | 'done' | 'cancelled' | 'failed';

export function phaseOf({ status, text, reasoning }: Pick<Answer, 'status' | 'text' | 'reasoning'>): Phase {
  if (status !== 'streaming') return status;
  if (text) return 'writing';
  return reasoning ? 'reasoning' : 'waiting';
}

export function chosenAnswer(turn: Turn): Answer | undefined {
  return turn.answers.find((answer) => answer.id === turn.chosenId);
}

/** Todo lo que un turno pidió a un modelo. */
export function requestsOf({ answers, summary }: Turn): Answer[] {
  return summary ? [...answers, summary] : answers;
}

/** Cambia una respuesta, o el resumen, y deja igual todo lo demás. */
export function updateRequest(turn: Turn, id: string, change: (answer: Answer) => Answer): Turn {
  if (turn.summary?.id === id) return { ...turn, summary: change(turn.summary) };
  if (!turn.answers.some((answer) => answer.id === id)) return turn;
  return { ...turn, answers: turn.answers.map((answer) => (answer.id === id ? change(answer) : answer)) };
}

export function isBusy(turns: Turn[]): boolean {
  return turns.some((turn) => requestsOf(turn).some(({ status }) => status === 'streaming'));
}

/** Al abrir lo guardado, una respuesta que seguía llegando se quedó a medias: nadie la va a terminar. */
export function settleTurn(turn: Turn): Turn {
  const settle = (answer: Answer): Answer =>
    answer.status === 'streaming' ? { ...answer, status: 'cancelled' } : answer;
  return { ...turn, answers: turn.answers.map(settle), summary: turn.summary && settle(turn.summary) };
}
