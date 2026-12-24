import type { ContextReport } from './context';
import { MAX_TITLE, type Conversation } from './conversation';
import type { Price } from './cost';
import { settleTurn, type Answer, type Turn, type Usage } from './turn';

const FORMAT = 'symbolon-backup';
const VERSION = 1;

export interface FullConversation extends Conversation {
  turns: Turn[];
}

/**
 * La copia lleva solo conversaciones: ni claves ni proveedores. Cada respuesta incluye lo
 * que vio el modelo, así que las instrucciones que se usaron van dentro.
 */
export function writeBackup(conversations: FullConversation[], now: Date): string {
  const backup = { format: FORMAT, version: VERSION, exportedAt: now.toISOString(), conversations };
  return JSON.stringify(backup, (key, value: unknown) => (key === 'baseUrl' ? undefined : value));
}

/**
 * Lee una copia. El archivo puede venir de cualquiera, así que se comprueba campo por
 * campo y se descarta lo desconocido.
 */
export function readBackup(text: string): FullConversation[] {
  let conversations: FullConversation[];
  try {
    const backup = record(JSON.parse(text));
    if (backup.format !== FORMAT) throw new Error('otro formato');
    if (backup.version !== VERSION) throw new Error('otra versión');
    conversations = list(backup.conversations).map(readConversation);
  } catch (cause) {
    throw new Error('Ese archivo no es una copia válida de Symbolon. No se importó nada.', { cause });
  }
  return conversations;
}

function readConversation(value: unknown): FullConversation {
  const source = record(value);
  return {
    id: id(source.id),
    title: string(source.title).slice(0, MAX_TITLE),
    createdAt: time(source.createdAt),
    updatedAt: time(source.updatedAt),
    turns: list(source.turns).map(readTurn),
  };
}

function readTurn(value: unknown): Turn {
  const source = record(value);
  const answers = list(source.answers).map(readAnswer);
  const chosenId = id(source.chosenId);
  if (!answers.some((answer) => answer.id === chosenId)) throw new Error('la respuesta elegida no existe');
  const summary = source.summary == null ? null : readAnswer(source.summary);
  return settleTurn({ id: id(source.id), question: string(source.question), answers, chosenId, summary });
}

const STATUSES: Answer['status'][] = ['streaming', 'done', 'cancelled', 'failed'];

function readAnswer(value: unknown): Answer {
  const source = record(value);
  const status = STATUSES.find((known) => known === source.status);
  if (!status) throw new Error('estado desconocido');
  return {
    id: id(source.id),
    model: string(source.model),
    baseUrl: null,
    text: string(source.text),
    reasoning: source.reasoning == null ? '' : string(source.reasoning),
    status,
    cutShort: source.cutShort === true,
    error: source.error === null ? null : string(source.error),
    context: source.context == null ? null : readContext(source.context),
    usage: source.usage == null ? null : readUsage(source.usage),
    price: source.price == null ? null : readPrice(source.price),
  };
}

function readContext(value: unknown): ContextReport {
  const source = record(value);
  const instructions = record(source.instructions);
  return {
    contextSize: count(source.contextSize),
    answerTokens: count(source.answerTokens),
    instructions: { text: string(instructions.text), tokens: count(instructions.tokens) },
    history: list(source.history).map((value) => {
      const item = record(value);
      return { turnId: id(item.turnId), answerId: id(item.answerId), tokens: count(item.tokens) };
    }),
    omitted: list(source.omitted).map((value) => {
      const item = record(value);
      return { turnId: id(item.turnId), reason: item.reason === 'no-answer' ? 'no-answer' : 'no-space' };
    }),
    questionTokens: count(source.questionTokens),
  };
}

function readUsage(value: unknown): Usage {
  const source = record(value);
  return {
    input: count(source.input),
    output: count(source.output),
    reasoning: source.reasoning == null ? null : count(source.reasoning),
  };
}

function readPrice(value: unknown): Price {
  const source = record(value);
  return { input: amount(source.input), output: amount(source.output) };
}

function record(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null) throw new Error('se esperaba un objeto');
  return value as Record<string, unknown>;
}

function list(value: unknown): unknown[] {
  if (!Array.isArray(value)) throw new Error('se esperaba una lista');
  return value;
}

function string(value: unknown): string {
  if (typeof value !== 'string') throw new Error('se esperaba un texto');
  return value;
}

/** Los id acaban en la dirección de la página. */
function id(value: unknown): string {
  if (typeof value !== 'string' || !/^[\w-]{1,64}$/.test(value)) throw new Error('id no válido');
  return value;
}

function count(value: unknown): number {
  if (!Number.isSafeInteger(value) || (value as number) < 0) throw new Error('se esperaba una cantidad');
  return value as number;
}

function amount(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) throw new Error('precio no válido');
  return value;
}

function time(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error('fecha no válida');
  return value;
}
