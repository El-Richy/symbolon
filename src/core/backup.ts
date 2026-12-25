import type { SentComparison } from './comparison';
import type { ContextReport } from './context';
import { MAX_TITLE, type Conversation } from './conversation';
import type { Price } from './cost';
import type { SentFile } from './files';
import { BY_HAND, cleanMemory, NO_MEMORY, type Memory, type SentMemory } from './memory';
import { NO_ERRAND } from './note-taking';
import type { Range } from './passages';
import { MAX_PROJECT_NAME, type Project, type ProjectFile } from './project';
import { settleTurn, type Answer, type Turn, type Usage } from './turn';

const FORMAT = 'symbolon-backup';
const VERSION = 1;

export interface FullConversation extends Conversation {
  turns: Turn[];
}

export interface FullProject extends Project {
  files: ProjectFile[];
}

export interface BackupData {
  conversations: FullConversation[];
  projects: FullProject[];
  memories: Memory[];
}

/**
 * La copia lleva las conversaciones, los proyectos con sus archivos y los recuerdos: ni claves ni
 * proveedores.
 * Cada respuesta incluye lo que vio el modelo, así que las instrucciones que se usaron van dentro.
 */
export function writeBackup({ conversations, projects, memories }: BackupData, now: Date): string {
  const exportedAt = now.toISOString();
  const backup = { format: FORMAT, version: VERSION, exportedAt, conversations, projects, memories };
  return JSON.stringify(backup, (key, value: unknown) => (key === 'baseUrl' ? undefined : value));
}

/**
 * Lee una copia. El archivo puede venir de cualquiera, así que se comprueba campo por
 * campo y se descarta lo desconocido.
 */
export function readBackup(text: string): BackupData {
  try {
    const backup = record(JSON.parse(text));
    if (backup.format !== FORMAT) throw new Error('otro formato');
    if (backup.version !== VERSION) throw new Error('otra versión');
    return {
      conversations: list(backup.conversations).map(readConversation),
      // Las copias de antes de la 1.2 no tienen proyectos.
      projects: backup.projects == null ? [] : list(backup.projects).map(readProject),
      // Ni recuerdos las de antes de la 1.3.
      memories: backup.memories == null ? [] : list(backup.memories).map(readMemory),
    };
  } catch (cause) {
    throw new Error('Ese archivo no es una copia válida de Symbolon. No se importó nada.', { cause });
  }
}

function readProject(value: unknown): FullProject {
  const source = record(value);
  const projectId = id(source.id);
  return {
    id: projectId,
    name: string(source.name).slice(0, MAX_PROJECT_NAME),
    instructions: string(source.instructions),
    reading: source.reading === 'wide' ? 'wide' : 'normal',
    createdAt: time(source.createdAt),
    updatedAt: time(source.updatedAt),
    files: list(source.files).map((value) => readFile(value, projectId)),
  };
}

/** Una imagen tiene que venir dentro: con una dirección, el proveedor iría a buscarla a un sitio ajeno. */
const EMBEDDED_IMAGE = /^data:image\/(?:webp|jpeg|png);base64,[\w+/]+=*$/;

function readFile(value: unknown, projectId: string): ProjectFile {
  const source = record(value);
  const kind = oneOf(['text', 'image'] as const, source.kind);
  const content = string(source.content);
  if (kind === 'image' && !EMBEDDED_IMAGE.test(content)) throw new Error('imagen no válida');
  return {
    id: id(source.id),
    projectId,
    name: string(source.name),
    kind,
    content,
    tokens: count(source.tokens),
    addedAt: time(source.addedAt),
  };
}

function readMemory(value: unknown): Memory {
  const source = record(value);
  const text = cleanMemory(string(source.text));
  if (!text) throw new Error('recuerdo vacío');
  return {
    id: id(source.id),
    text,
    projectId: source.projectId == null ? null : id(source.projectId),
    by: source.by === 'bolo' ? 'bolo' : BY_HAND.by,
    topics: source.topics == null ? BY_HAND.topics : cleanMemory(string(source.topics)),
    conversationId: source.conversationId == null ? null : id(source.conversationId),
    pending: source.pending === true,
    replaces: source.replaces == null ? null : id(source.replaces),
    createdAt: time(source.createdAt),
    updatedAt: time(source.updatedAt),
  };
}

function readConversation(value: unknown): FullConversation {
  const source = record(value);
  return {
    id: id(source.id),
    title: string(source.title).slice(0, MAX_TITLE),
    createdAt: time(source.createdAt),
    updatedAt: time(source.updatedAt),
    projectId: source.projectId == null ? null : id(source.projectId),
    memory: source.memory !== false,
    files: source.files !== false,
    turns: list(source.turns).map(readTurn),
  };
}

function readTurn(value: unknown): Turn {
  const source = record(value);
  const answers = list(source.answers).map(readAnswer);
  const chosenId = id(source.chosenId);
  if (!answers.some((answer) => answer.id === chosenId)) throw new Error('la respuesta elegida no existe');
  const summary = source.summary == null ? null : readAnswer(source.summary);
  return settleTurn({
    id: id(source.id),
    question: string(source.question),
    answers,
    chosenId,
    summary,
    includeOthers: source.includeOthers === true,
  });
}

const STATUSES = ['streaming', 'done', 'cancelled', 'failed'] as const;

function readAnswer(value: unknown): Answer {
  const source = record(value);
  return {
    id: id(source.id),
    model: string(source.model),
    baseUrl: null,
    text: string(source.text),
    reasoning: source.reasoning == null ? '' : string(source.reasoning),
    status: oneOf(STATUSES, source.status),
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
  const errand = source.errand == null ? null : record(source.errand);
  return {
    contextSize: count(source.contextSize),
    answerTokens: count(source.answerTokens),
    instructions: { text: string(instructions.text), tokens: count(instructions.tokens) },
    memory: source.memory == null ? NO_MEMORY : readSentMemory(source.memory),
    errand: errand ? { text: string(errand.text), tokens: count(errand.tokens) } : NO_ERRAND,
    filesFirst: source.filesFirst === true,
    history: list(source.history).map((value) => {
      const item = record(value);
      return {
        turnId: id(item.turnId),
        answerId: id(item.answerId),
        tokens: count(item.tokens),
        comparison: item.comparison == null ? null : readSentComparison(item.comparison),
      };
    }),
    omitted: list(source.omitted).map((value) => {
      const item = record(value);
      return { turnId: id(item.turnId), reason: item.reason === 'no-answer' ? 'no-answer' : 'no-space' };
    }),
    questionTokens: count(source.questionTokens),
    files: source.files == null ? [] : list(source.files).map(readSentFile),
  };
}

function readSentMemory(value: unknown): SentMemory {
  const source = record(value);
  return { texts: list(source.texts).map(string), tokens: count(source.tokens), left: count(source.left) };
}

function readSentComparison(value: unknown): SentComparison {
  const source = record(value);
  return {
    summary: source.summary === true,
    others: oneOf(['sent', 'no-space', 'none'] as const, source.others),
    tokens: count(source.tokens),
  };
}

const FILE_STATUSES = ['whole', 'partial', 'unrelated', 'no-space', 'no-images'] as const;

function readSentFile(value: unknown): SentFile {
  const source = record(value);
  return {
    fileId: id(source.fileId),
    name: string(source.name),
    tokens: count(source.tokens),
    status: oneOf(FILE_STATUSES, source.status),
    ranges: list(source.ranges).map((value): Range => {
      const [start, end] = list(value);
      return [count(start), count(end)];
    }),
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

function oneOf<T extends string>(allowed: readonly T[], value: unknown): T {
  const found = allowed.find((known) => known === value);
  if (!found) throw new Error('valor desconocido');
  return found;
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
