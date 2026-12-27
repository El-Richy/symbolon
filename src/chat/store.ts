import { create } from 'zustand';
import { readBackup } from '../core/backup';
import { NO_FILES } from '../core/files';
import { formatCount } from '../core/format';
import { labelledAnswers, MAX_COMPARED, summaryPrompt, withUsableChoice } from '../core/comparison';
import { composeContext, pickErrand, pickMemory, sentTokens, type Composed } from '../core/context';
import type { PlannedCall, Price } from '../core/cost';
import { byRecent, MAX_TITLE, titleFrom, type Conversation } from '../core/conversation';
import {
  BY_HAND,
  cleanMemory,
  MAX_MEMORIES,
  memoriesFor,
  NO_MEMORIES,
  plain,
  relatedMemories,
  whyNotRemember,
  type Memory,
} from '../core/memory';
import { shortModelName } from '../core/model-name';
import { NO_ERRAND, reviewNote, splitNote, type Proposal } from '../core/note-taking';
import {
  byName,
  joinInstructions,
  MAX_PROJECT_NAME,
  whyNotAdd,
  type Project,
  type ProjectFile,
  type Reading,
} from '../core/project';
import type { ReadFile } from '../files/read';
import { isBusy, requestsOf, updateRequest, type Answer, type Turn } from '../core/turn';
import { streamChat, type Connection } from '../providers/client';
import { watchLeaving } from './leaving';
import { importEverything, type Imported } from '../storage/backup';
import { clearEverything } from '../storage/clear';
import { deleteConnection, listConnections, saveConnection } from '../storage/connections';
import {
  addTurn,
  deleteConversation,
  editConversation,
  listConversations,
  loadTurns,
  updateTurn,
} from '../storage/conversations';
import { askToKeepData, describeStorageError, type Comparison, type NoteSettings } from '../storage/db';
import { writeDraft } from '../storage/drafts';
import { deleteMemories, listMemories, saveMemory } from '../storage/memories';
import {
  addFile,
  deleteFile,
  deleteProject,
  listProjects,
  loadFiles,
  saveProject,
} from '../storage/projects';
import {
  loadComparison,
  loadInstructions,
  loadMemoryOn,
  loadNotes,
  NO_COMPARISON,
  NO_NOTES,
  saveComparison,
  saveInstructions,
  saveMemoryOn,
  saveNotes,
} from '../storage/settings';

export interface ActiveModel extends Connection {
  model: string;
  /** Tokens que admite el modelo. */
  contextSize: number;
  price: Price | null;
  images: boolean | null;
}

type FittingContext = Extract<Composed, { fits: true }>;

/** Una petición lista para salir: a quién, qué y dónde se escribe lo que conteste. */
interface Call {
  active: ActiveModel;
  context: FittingContext;
  answer: Answer;
}

/** Algo que Bolo cuenta en una conversación. */
export type News = { conversationId: string } & (
  | { type: 'saved'; memory: Memory; before: Memory | null }
  | { type: 'ask'; memory: Memory }
  /** Recuerdos que se enviaron y tienen que ver con la pregunta. */
  | { type: 'told'; texts: string[] }
  | { type: 'offer' | 'full' | 'known' }
);

interface ChatState {
  /** Ya se leyó lo guardado. Antes de eso no se sabe si hay conexión ni conversaciones. */
  ready: boolean;
  /** La primera es la activa. */
  connections: ActiveModel[];
  conversations: Conversation[];
  /** Turnos de las conversaciones abiertas. Una respuesta sigue llegando aunque se mire otra. */
  turns: Record<string, Turn[]>;
  /** Por nombre. */
  projects: Project[];
  /** Los archivos de los proyectos abiertos. */
  files: Record<string, ProjectFile[]>;
  memories: Memory[];
  /** Apagada, no va con ninguna pregunta. */
  memoryOn: boolean;
  notes: NoteSettings;
  /** De una en una: se enseña la primera. Duran hasta la pregunta siguiente. */
  news: News[];
  /** Se envían a cualquier modelo, delante de cada pregunta. */
  instructions: string;
  /** Los modelos que responden junto al activo, y si ahora mismo se comparan. */
  comparison: Comparison;
  notice: string | null;

  start: () => Promise<void>;
  connect: (active: ActiveModel) => void;
  forgetConnection: (baseUrl: string) => void;
  /** Valen desde ya. Devuelve si además quedaron guardadas. */
  setInstructions: (text: string) => Promise<boolean>;
  setComparison: (comparison: Comparison) => void;
  /** Añade un modelo a la comparación. Si su proveedor es nuevo, guarda la clave sin cambiar el activo. */
  addModel: (added: ActiveModel) => void;
  open: (conversationId: string) => Promise<void>;
  /** Devuelve su id. */
  createProject: (name: string) => string;
  /** Vale desde ya. Devuelve si además quedó guardado. */
  editProject: (
    projectId: string,
    change: Partial<Pick<Project, 'name' | 'instructions' | 'reading'>>,
  ) => Promise<boolean>;
  /** Lee los archivos de un proyecto. Hasta entonces no se puede preguntar en él. */
  openProject: (projectId: string) => Promise<void>;
  /** Devuelve por qué no se pudo, o `null` si se añadió. */
  addFile: (projectId: string, file: ReadFile) => string | null;
  removeFile: (projectId: string, fileId: string) => void;
  /**
   * Devuelve por qué no se pudo. Si se pudo, vale desde ya, y la promesa dice si además quedó
   * guardado. Con `id`, cambia uno que ya estaba.
   */
  remember: (memory: Pick<Memory, 'text' | 'projectId'> & { id?: string }) => string | Promise<boolean>;
  forget: (memoryIds: string[]) => void;
  setMemoryOn: (on: boolean) => void;
  setNotes: (change: Partial<NoteSettings>) => void;
  /** Contesta a lo que Bolo propuso guardar. Si no, no lo vuelve a proponer en esta sesión. */
  answerNote: (memoryId: string, yes: boolean) => void;
  /** Deja la memoria como estaba antes de que Bolo guardara algo. */
  undoNote: (news: Extract<News, { type: 'saved' }>) => void;
  /** Al tocar a Bolo, dice cuánto sabe. */
  askBolo: (conversationId: string) => void;
  /** Quita un aviso. Si era una pregunta, queda por confirmar en la memoria. */
  closeNews: (news: News) => void;
  /** Qué acompaña a las preguntas de una conversación. Vale desde la siguiente. */
  setSending: (conversationId: string, change: Partial<Sending>) => void;
  /** Borra también sus recuerdos. Sus conversaciones se quedan, sin proyecto. */
  removeProject: (projectId: string) => void;
  /** Pasa una conversación a un proyecto, o a ninguno. Vale desde la siguiente pregunta. */
  move: (conversationId: string, projectId: string | null) => void;
  /**
   * Con `null` empieza una conversación, como diga `start`. Devuelve su id, o `null` si no aceptó
   * la pregunta; en ese caso, quien llama conserva el texto.
   */
  send: (conversationId: string | null, question: string, start?: Partial<Place>) => string | null;
  /** Vuelve a pedir la respuesta del último turno, con el modelo activo. */
  retry: (conversationId: string) => void;
  /** Al comparar, repite una sola respuesta con su mismo modelo. Las demás siguen. */
  retryOne: (conversationId: string, answerId: string) => void;
  /** Elige con qué respuesta sigue la conversación. Solo en el último turno. */
  choose: (conversationId: string, answerId: string) => void;
  /** Si las respuestas no elegidas de un turno van también con las preguntas siguientes. */
  includeOthers: (conversationId: string, turnId: string, on: boolean) => void;
  /** Pide a un modelo en qué coinciden y en qué no las respuestas del último turno. */
  summarize: (conversationId: string, active: ActiveModel) => void;
  cancel: (answerId: string) => void;
  rename: (conversationId: string, title: string) => void;
  remove: (conversationId: string) => void;
  /** Devuelve lo que añadió o actualizó. */
  importBackup: (text: string) => Promise<Imported>;
  clearAll: () => Promise<void>;
  dismissNotice: () => void;
}

/** Cada respuesta se cancela por separado. */
const running = new Map<string, AbortController>();

/** Las notas que dejaron los modelos, hasta que terminan todas las respuestas del turno. */
const drafts = new Map<string, string>();
/** Turnos de los que ya se anotó: reintentar uno no anota lo mismo dos veces. */
const noted = new Set<string>();
/** Lo que la persona no quiso guardar en esta sesión. */
const declined = new Set<string>();

/** Cada cuánto se guarda una respuesta que está llegando, por si se cierra la pestaña. */
const PARTIAL_SAVE_MS = 3_000;

export const useChatStore = create<ChatState>((set, get) => {
  /** Devuelve si quedó guardado. Si falla, lo nuevo sigue en memoria y se avisa. */
  async function saved(work: Promise<unknown>): Promise<boolean> {
    try {
      await work;
      return true;
    } catch (error) {
      console.error(error);
      set({ notice: describeStorageError(error) });
      return false;
    }
  }

  /** Guarda sin detener el chat. */
  function save(work: Promise<unknown>) {
    void saved(work);
  }

  function saveTurn(conversationId: string, position: number) {
    // Si la conversación se borró mientras respondía, aquí ya no está.
    const turn = get().turns[conversationId]?.[position];
    if (turn) save(updateTurn(conversationId, position, turn));
  }

  function updateAnswer(
    conversationId: string,
    answerId: string,
    change: (answer: Answer) => Partial<Answer>,
  ) {
    const turns = get().turns[conversationId];
    if (!turns) return;
    const updated = turns.map((turn) => {
      const next = updateRequest(turn, answerId, (answer) => ({ ...answer, ...change(answer) }));
      return next === turn ? turn : withUsableChoice(next);
    });
    set((state) => ({ turns: { ...state.turns, [conversationId]: updated } }));
  }

  /** Pone el turno en su sitio, lo guarda y pide las respuestas. */
  function ask(conversation: Conversation, previous: Turn[], turn: Turn, calls: Call[]) {
    const position = previous.length;
    set((state) => ({
      turns: { ...state.turns, [conversation.id]: [...previous, turn] },
      conversations: [conversation, ...state.conversations.filter(({ id }) => id !== conversation.id)].sort(
        byRecent,
      ),
    }));
    save(addTurn(conversation, position, turn));
    for (const call of calls) void run(conversation.id, position, call);
  }

  async function run(
    conversationId: string,
    position: number,
    { active, context: { messages, report }, answer: { id: answerId } }: Call,
  ) {
    const controller = new AbortController();
    running.set(answerId, controller);
    const page = watchLeaving();
    let savedAt = Date.now();
    const request = { model: active.model, messages, answerTokens: report.answerTokens };
    const takingNotes = report.errand.text !== '';
    /** Lo que llega, con la nota. En la conversación solo entra la respuesta. */
    let raw = '';
    try {
      for await (const event of streamChat(active, request, controller.signal)) {
        if (event.type === 'end') {
          const { cutShort, usage } = event;
          if (!takingNotes) {
            updateAnswer(conversationId, answerId, () => ({ status: 'done', cutShort, usage }));
            continue;
          }
          const { text, note } = splitNote(raw, true);
          if (note && !cutShort) drafts.set(answerId, note);
          // Si lo que se cortó fue la nota, la respuesta estaba entera.
          const cut = cutShort && text === raw;
          updateAnswer(conversationId, answerId, () => ({ status: 'done', text, cutShort: cut, usage }));
          continue;
        }
        if (event.type === 'text') raw += event.text;
        updateAnswer(conversationId, answerId, ({ text, reasoning }) =>
          event.type === 'reasoning'
            ? { reasoning: reasoning + event.text }
            : { text: takingNotes ? splitNote(raw, false).text : text + event.text },
        );
        if (Date.now() - savedAt >= PARTIAL_SAVE_MS) {
          savedAt = Date.now();
          saveTurn(conversationId, position);
        }
      }
    } catch (error) {
      updateAnswer(conversationId, answerId, () =>
        controller.signal.aborted || page.leaving()
          ? { status: 'cancelled' }
          : { status: 'failed', error: error instanceof Error ? error.message : String(error) },
      );
    } finally {
      running.delete(answerId);
      page.stop();
    }
    saveTurn(conversationId, position);
    takeNotes(conversationId, position);
  }

  /**
   * Con todas las respuestas del turno terminadas, usa la nota de una sola: la elegida o, si no
   * dejó ninguna que valga, la primera que sí.
   */
  function takeNotes(conversationId: string, position: number) {
    const { turns, conversations, memories, notes, memoryOn } = get();
    const turn = turns[conversationId]?.[position];
    const conversation = conversations.find(({ id }) => id === conversationId);
    if (!turn || !conversation || turn.answers.some(({ status }) => status === 'streaming')) return;
    const ordered = turn.answers.toSorted(
      (a, b) => Number(b.id === turn.chosenId) - Number(a.id === turn.chosenId),
    );
    const written = ordered.map(({ id }) => drafts.get(id) ?? '');
    for (const { id } of ordered) drafts.delete(id);
    if (!memoryOn || !conversation.memory) return;
    if (!notes.on) return offerNotes(conversationId, turn);
    if (noted.has(turn.id)) return;
    for (const note of written) {
      const { question } = turn;
      const proposals = reviewNote(note, { question, projectId: conversation.projectId, memories }).filter(
        ({ text }) => !declined.has(plain(text)),
      );
      if (proposals.length === 0) continue;
      noted.add(turn.id);
      tell(
        conversationId,
        proposals.map((proposal) => writeDown(proposal, conversationId)),
      );
      return;
    }
  }

  /** Una sola vez, y cuando ya hay más de una conversación: antes no serviría de nada. */
  function offerNotes(conversationId: string, turn: Turn) {
    const { notes, conversations } = get();
    if (notes.offered || conversations.length < 2 || !turn.answers.some(({ status }) => status === 'done'))
      return;
    get().setNotes({ offered: true });
    tell(conversationId, [{ conversationId, type: 'offer' }]);
  }

  /** Lo nuevo va delante de lo que solo informa. */
  function tell(conversationId: string, added: News[]) {
    set(({ news }) => ({
      news: [
        ...news.filter(
          (one) => one.conversationId !== conversationId || one.type === 'ask' || one.type === 'saved',
        ),
        ...added,
      ],
    }));
  }

  /** Guarda lo que propuso un modelo, o lo deja por confirmar. Devuelve cómo contarlo. */
  function writeDown({ ask, replaces: old, ...proposal }: Proposal, conversationId: string): News {
    const now = Date.now();
    const fresh: Memory = {
      ...proposal,
      id: crypto.randomUUID(),
      by: 'bolo',
      conversationId,
      pending: ask,
      replaces: old?.id ?? null,
      createdAt: now,
      updatedAt: now,
    };
    if (old && !ask) {
      const memory = replacing(old, fresh);
      void storeMemory(memory);
      return { conversationId, type: 'saved', memory, before: old };
    }
    if (get().memories.length >= MAX_MEMORIES) return { conversationId, type: 'full' };
    void storeMemory(fresh);
    askToKeepData();
    return ask
      ? { conversationId, type: 'ask', memory: fresh }
      : { conversationId, type: 'saved', memory: fresh, before: null };
  }

  function storeMemory(memory: Memory): Promise<boolean> {
    set(({ memories }) => ({ memories: [...memories.filter(({ id }) => id !== memory.id), memory] }));
    return saved(saveMemory(memory));
  }

  function dropNews(memoryIds: string[]) {
    set(({ news }) => ({
      news: news.filter((one) => !('memory' in one) || !memoryIds.includes(one.memory.id)),
    }));
  }

  /** Comprueba que hay internet y, si no, lo explica. */
  function online(): boolean {
    const { onLine } = navigator;
    set({
      notice: onLine ? null : 'No hay conexión a internet. Tu mensaje sigue aquí: envíalo cuando vuelva.',
    });
    return onLine;
  }

  /**
   * Arma lo que verá cada modelo, según su tamaño. Si en alguno no cabe ni la pregunta, lo
   * explica y no se envía a ninguno: responderían solo algunos sin que se sepa por qué. En
   * `others` van los tamaños de los modelos con los que se compara y a los que no se pregunta.
   */
  function plan(
    models: ActiveModel[],
    previous: Turn[],
    question: string,
    where: Place,
    others: number[] = [],
  ): Call[] | null {
    const material = materialFor(get(), where);
    if (!material) return null; // Aún se están leyendo sus archivos.
    const calls: Call[] = [];
    for (const { active, composed } of composeAll(models, material, previous, question, others)) {
      if (!composed.fits) {
        const what = material.instructions ? 'Tu mensaje y las instrucciones ocupan' : 'Tu mensaje ocupa';
        const where = models.length > 1 ? shortModelName(active.model) : 'este modelo';
        set({
          notice:
            `${what} unos ${formatCount(composed.needed)} tokens y en ${where} caben ` +
            `${formatCount(composed.available)}. No se envió: acórtalo o elige un modelo con más contexto.`,
        });
        return null;
      }
      calls.push({ active, context: composed, answer: newAnswer(active, composed) });
    }
    return calls;
  }

  /** Cambia un proyecto en memoria y lo devuelve, para guardarlo. */
  function touchProject(projectId: string, change: Partial<Project> = {}): Project | undefined {
    const project = get().projects.find(({ id }) => id === projectId);
    if (!project) return undefined;
    const changed = { ...project, ...change, updatedAt: Date.now() };
    set((state) => ({
      projects: state.projects.map((one) => (one.id === projectId ? changed : one)).sort(byName),
    }));
    return changed;
  }

  function editConversations(change: (conversation: Conversation) => Conversation) {
    set((state) => ({ conversations: state.conversations.map(change) }));
  }

  function cancelAll(turns: Turn[] = []) {
    for (const turn of turns) for (const { id } of requestsOf(turn)) running.get(id)?.abort();
  }

  /** El último turno de una conversación abierta, y dónde está. */
  function lastTurn(conversationId: string) {
    const turns = get().turns[conversationId] ?? [];
    const turn = turns.at(-1);
    return turn && { turn, previous: turns.slice(0, -1), position: turns.length - 1 };
  }

  function replaceTurn(conversationId: string, position: number, turn: Turn) {
    set((state) => ({
      turns: { ...state.turns, [conversationId]: state.turns[conversationId]!.with(position, turn) },
    }));
    saveTurn(conversationId, position);
  }

  return {
    ready: false,
    connections: [],
    conversations: [],
    turns: {},
    projects: [],
    files: {},
    memories: [],
    memoryOn: true,
    notes: NO_NOTES,
    news: [],
    instructions: '',
    comparison: NO_COMPARISON,
    notice: null,

    start: async () => {
      try {
        const [connections, conversations, projects, memories, memoryOn, notes, instructions, comparison] =
          await Promise.all([
            listConnections(),
            listConversations(),
            listProjects(),
            listMemories(),
            loadMemoryOn(),
            loadNotes(),
            loadInstructions(),
            loadComparison(),
          ]);
        projects.sort(byName);
        set({ connections, conversations, projects, memories, memoryOn, notes, instructions, comparison });
      } catch (error) {
        console.error(error);
        set({ notice: describeStorageError(error) });
      }
      set({ ready: true });
    },

    connect: ({ baseUrl, apiKey, model, contextSize, price, images }) => {
      const active = { baseUrl, apiKey, model, contextSize, price, images };
      set((state) => ({
        connections: [active, ...state.connections.filter((saved) => saved.baseUrl !== baseUrl)],
        notice: null,
      }));
      save(saveConnection({ ...active, usedAt: Date.now() }));
      askToKeepData();
    },

    forgetConnection: (baseUrl) => {
      set((state) => ({ connections: state.connections.filter((saved) => saved.baseUrl !== baseUrl) }));
      save(deleteConnection(baseUrl));
      // Sin su clave, los modelos de ese proveedor ya no pueden responder.
      const { on, models } = get().comparison;
      const left = models.filter((model) => model.baseUrl !== baseUrl);
      if (left.length < models.length) get().setComparison({ on: on && left.length > 0, models: left });
    },

    setInstructions: (text) => {
      const instructions = text.trim();
      set({ instructions });
      return saved(saveInstructions(instructions));
    },

    setComparison: (comparison) => {
      set({ comparison });
      save(saveComparison(comparison));
    },

    addModel: ({ baseUrl, apiKey, model, contextSize, price, images }) => {
      const { connections, comparison } = get();
      if (!connections.some((saved) => saved.baseUrl === baseUrl)) {
        const connection = { baseUrl, apiKey, model, contextSize, price, images };
        set({ connections: [...connections, connection] });
        save(saveConnection({ ...connection, usedAt: 0 })); // Sin usar: detrás de las demás.
      }
      const others = comparison.models.filter((one) => one.baseUrl !== baseUrl || one.model !== model);
      const added = { baseUrl, model, contextSize, price, images };
      get().setComparison({ on: true, models: [...others, added] });
    },

    open: async (conversationId) => {
      if (get().turns[conversationId]) return;
      try {
        const loaded = await loadTurns(conversationId);
        set((state) =>
          // Mientras se leía, pudo borrarse o abrirse por otro lado: manda lo que haya en memoria.
          state.turns[conversationId] || !state.conversations.some(({ id }) => id === conversationId)
            ? {}
            : { turns: { ...state.turns, [conversationId]: loaded } },
        );
      } catch (error) {
        console.error(error);
        set({ notice: 'No se pudo abrir la conversación. Recarga la página.' });
      }
    },

    createProject: (name) => {
      const now = Date.now();
      const project: Project = {
        id: crypto.randomUUID(),
        name: name.trim().slice(0, MAX_PROJECT_NAME) || 'Proyecto',
        instructions: '',
        reading: 'normal',
        createdAt: now,
        updatedAt: now,
      };
      set((state) => ({
        projects: [...state.projects, project].sort(byName),
        files: { ...state.files, [project.id]: [] },
      }));
      save(saveProject(project));
      return project.id;
    },

    editProject: async (projectId, { name, instructions, reading }) => {
      const changed = touchProject(projectId, {
        ...(name?.trim() && { name: name.trim().slice(0, MAX_PROJECT_NAME) }),
        ...(instructions !== undefined && { instructions: instructions.trim() }),
        ...(reading && { reading }),
      });
      return changed !== undefined && saved(saveProject(changed));
    },

    openProject: async (projectId) => {
      if (get().files[projectId]) return;
      try {
        const loaded = await loadFiles(projectId);
        set((state) =>
          state.files[projectId] || !state.projects.some(({ id }) => id === projectId)
            ? {}
            : { files: { ...state.files, [projectId]: loaded } },
        );
      } catch (error) {
        console.error(error);
        set({ notice: 'No se pudieron leer los archivos del proyecto. Recarga la página.' });
      }
    },

    addFile: (projectId, read) => {
      const files = get().files[projectId];
      if (!files) return 'El proyecto aún se está abriendo. Inténtalo de nuevo.';
      const problem = whyNotAdd(files, read);
      if (problem) return problem;
      const project = touchProject(projectId);
      if (!project) return 'Ese proyecto ya no existe.';
      // Uno más que el último: varios añadidos a la vez conservan su orden.
      const addedAt = Math.max(Date.now(), (files.at(-1)?.addedAt ?? 0) + 1);
      const file = { ...read, id: crypto.randomUUID(), projectId, addedAt };
      set((state) => ({ files: { ...state.files, [projectId]: [...files, file] } }));
      save(addFile(project, file));
      return null;
    },

    removeFile: (projectId, fileId) => {
      const project = touchProject(projectId);
      if (!project) return;
      set((state) => ({
        files: {
          ...state.files,
          [projectId]: (state.files[projectId] ?? []).filter(({ id }) => id !== fileId),
        },
      }));
      save(deleteFile(project, fileId));
    },

    remember: ({ id, text: written, projectId }) => {
      const { memories } = get();
      const text = cleanMemory(written);
      const problem = whyNotRemember(memories, { text, projectId, ...(id !== undefined && { id }) });
      if (problem) return problem;
      const now = Date.now();
      const old = memories.find((memory) => memory.id === id);
      const memory: Memory = {
        ...(old ?? BY_HAND),
        by: 'person',
        id: old?.id ?? crypto.randomUUID(),
        text,
        projectId,
        createdAt: old?.createdAt ?? now,
        updatedAt: now,
      };
      const stored = storeMemory(memory);
      // Escribirlo a mano vale como decir que sí a la misma propuesta.
      const proposed = memories.filter((one) => one.pending && plain(one.text) === plain(text));
      get().forget([...proposed.map((one) => one.id)]);
      dropNews([memory.id]);
      askToKeepData();
      return stored;
    },

    forget: (memoryIds) => {
      if (memoryIds.length === 0) return;
      set((state) => ({ memories: state.memories.filter(({ id }) => !memoryIds.includes(id)) }));
      dropNews(memoryIds);
      save(deleteMemories(memoryIds));
    },

    setMemoryOn: (memoryOn) => {
      set({ memoryOn });
      save(saveMemoryOn(memoryOn));
    },

    setNotes: (change) => {
      const notes = { ...get().notes, ...change };
      set(({ news }) => ({ notes, news: news.filter(({ type }) => type !== 'offer') }));
      save(saveNotes(notes));
    },

    answerNote: (memoryId, yes) => {
      const { memories, forget } = get();
      const proposed = memories.find(({ id }) => id === memoryId);
      if (!proposed) return;
      if (!yes) {
        declined.add(plain(proposed.text));
        forget([memoryId]);
        return;
      }
      const old = memories.find(({ id }) => id === proposed.replaces);
      if (old) {
        forget([memoryId]);
        void storeMemory(replacing(old, proposed));
      } else {
        void storeMemory({ ...proposed, pending: false, replaces: null, updatedAt: Date.now() });
        dropNews([memoryId]);
      }
    },

    undoNote: ({ memory, before }) => {
      declined.add(plain(memory.text));
      get().forget([memory.id]);
      if (before) void storeMemory(before);
    },

    closeNews: (closed) => set(({ news }) => ({ news: news.filter((one) => one !== closed) })),

    askBolo: (conversationId) => {
      if (get().news.some((one) => one.conversationId === conversationId)) return;
      tell(conversationId, [{ conversationId, type: 'known' }]);
    },

    setSending: (conversationId, change) => {
      editConversations((one) => (one.id === conversationId ? { ...one, ...change } : one));
      save(editConversation(conversationId, change));
    },

    removeProject: (projectId) => {
      set((state) => ({
        projects: state.projects.filter(({ id }) => id !== projectId),
        files: without(state.files, [projectId]),
        memories: state.memories.filter((memory) => memory.projectId !== projectId),
        news: [],
      }));
      editConversations((one) => (one.projectId === projectId ? { ...one, projectId: null } : one));
      writeDraft(projectId, '');
      save(deleteProject(projectId));
    },

    move: (conversationId, projectId) => {
      editConversations((one) => (one.id === conversationId ? { ...one, projectId } : one));
      save(editConversation(conversationId, { projectId }));
    },

    send: (conversationId, text, { projectId = null, memory = true, files = true } = {}) => {
      const question = text.trim();
      if (!question) return null;
      const { conversations, turns } = get();
      const existing = conversations.find(({ id }) => id === conversationId);
      const previous = conversationId === null ? [] : turns[conversationId];
      // Una conversación borrada, o que aún se está abriendo.
      if (!previous || (conversationId !== null && !existing)) return null;
      const models = modelsToAsk(get());
      if (models.length === 0 || isBusy(previous) || !online()) return null;
      const where = existing ?? { projectId, memory, files };
      const calls = plan(models, previous, question, where);
      if (!calls) return null;

      const now = Date.now();
      const conversation = existing
        ? { ...existing, updatedAt: now }
        : {
            id: crypto.randomUUID(),
            title: titleFrom(question),
            createdAt: now,
            updatedAt: now,
            projectId,
            memory,
            files,
          };
      const answers = calls.map(({ answer }) => answer);
      const turn: Turn = {
        id: crypto.randomUUID(),
        question,
        answers,
        chosenId: answers[0]!.id,
        summary: null,
        includeOthers: false,
      };
      const texts = newlyRelated(get().memories, calls[0]!.context.report.memory.texts, previous, question);
      set(({ news }) => ({ news: news.filter((one) => one.conversationId !== conversation.id) }));
      if (texts.length > 0) tell(conversation.id, [{ conversationId: conversation.id, type: 'told', texts }]);
      ask(conversation, previous, turn, calls);
      return conversation.id;
    },

    retry: (conversationId) => {
      const last = lastTurn(conversationId);
      const conversation = get().conversations.find(({ id }) => id === conversationId);
      const active = get().connections[0];
      if (!last || !conversation || !active || isBusy([last.turn]) || !online()) return;
      const calls = plan([active], last.previous, last.turn.question, conversation);
      if (!calls) return;
      const answers = calls.map(({ answer }) => answer);
      const turn = { ...last.turn, answers, chosenId: answers[0]!.id, summary: null, includeOthers: false };
      ask({ ...conversation, updatedAt: Date.now() }, last.previous, turn, calls);
    },

    retryOne: (conversationId, answerId) => {
      const last = lastTurn(conversationId);
      const conversation = get().conversations.find(({ id }) => id === conversationId);
      const old = last?.turn.answers.find(({ id }) => id === answerId);
      if (!last || !conversation || !old || old.status === 'streaming') return;
      const active = findModel(get(), old);
      if (!active) {
        set({
          notice: `Ya no tienes ${shortModelName(old.model)} entre tus modelos. Añádelo para reintentar.`,
        });
        return;
      }
      if (!online()) return;
      const others = last.turn.answers.flatMap(({ context }) => context?.contextSize ?? []);
      const [call] = plan([active], last.previous, last.turn.question, conversation, others) ?? [];
      if (!call) return;
      const { turn } = last;
      if (turn.summary) running.get(turn.summary.id)?.abort();
      replaceTurn(conversationId, last.position, {
        ...turn,
        answers: turn.answers.map((answer) => (answer.id === answerId ? call.answer : answer)),
        chosenId: turn.chosenId === answerId ? call.answer.id : turn.chosenId,
        summary: null, // Hablaba de la respuesta anterior.
      });
      void run(conversationId, last.position, call);
    },

    choose: (conversationId, answerId) => {
      const last = lastTurn(conversationId);
      if (!last?.turn.answers.some(({ id, text }) => id === answerId && text)) return;
      replaceTurn(conversationId, last.position, { ...last.turn, chosenId: answerId });
    },

    includeOthers: (conversationId, turnId, includeOthers) => {
      const turns = get().turns[conversationId] ?? [];
      const position = turns.findIndex(({ id }) => id === turnId);
      const turn = turns[position];
      if (turn) replaceTurn(conversationId, position, { ...turn, includeOthers });
    },

    summarize: (conversationId, active) => {
      const last = lastTurn(conversationId);
      if (!last || isBusy([last.turn]) || labelledAnswers(last.turn).length < 2 || !online()) return;
      const composed = composeSummary(last.turn, active);
      if (!composed.fits) {
        set({
          notice: `Las respuestas no caben en ${shortModelName(active.model)}. Elige un modelo con más contexto.`,
        });
        return;
      }
      const summary = { ...newAnswer(active, composed), context: null };
      replaceTurn(conversationId, last.position, { ...last.turn, summary });
      void run(conversationId, last.position, { active, context: composed, answer: summary });
    },

    cancel: (answerId) => running.get(answerId)?.abort(),

    rename: (conversationId, text) => {
      const title = text.trim().slice(0, MAX_TITLE);
      if (!title) return;
      editConversations((one) => (one.id === conversationId ? { ...one, title } : one));
      save(editConversation(conversationId, { title }));
    },

    remove: (conversationId) => {
      cancelAll(get().turns[conversationId]);
      set((state) => ({
        turns: without(state.turns, [conversationId]),
        conversations: state.conversations.filter(({ id }) => id !== conversationId),
        news: state.news.filter((one) => one.conversationId !== conversationId),
      }));
      writeDraft(conversationId, '');
      save(deleteConversation(conversationId));
    },

    importBackup: async (text) => {
      const incoming = readBackup(text);
      let imported: Imported;
      try {
        imported = await importEverything(incoming);
      } catch (cause) {
        throw new Error(`No se importó nada. ${describeStorageError(cause)}`, { cause });
      }
      const [conversations, projects, memories] = await Promise.all([
        listConversations(),
        listProjects(),
        listMemories(),
      ]);
      // Lo que cambió se vuelve a leer cuando se abra.
      set((state) => ({
        conversations,
        projects: projects.sort(byName),
        memories,
        news: [],
        turns: without(state.turns, imported.conversations),
        files: without(state.files, imported.projects),
      }));
      return imported;
    },

    clearAll: async () => {
      cancelAll(Object.values(get().turns).flat());
      await clearEverything();
      for (const session of [drafts, noted, declined]) session.clear();
      set({
        connections: [],
        conversations: [],
        turns: {},
        projects: [],
        files: {},
        memories: [],
        memoryOn: true,
        notes: NO_NOTES,
        news: [],
        instructions: '',
        comparison: NO_COMPARISON,
        notice: null,
      });
    },

    dismissNotice: () => set({ notice: null }),
  };
});

type Models = Pick<ChatState, 'connections' | 'comparison'>;

/** Todos los modelos que se pueden usar ya: el activo y los elegidos para comparar. */
export function availableModels({ connections, comparison }: Models): ActiveModel[] {
  const [active] = connections;
  if (!active) return [];
  const others = comparison.models.flatMap((model) => {
    const connection = connections.find(({ baseUrl }) => baseUrl === model.baseUrl);
    const repeated = model.baseUrl === active.baseUrl && model.model === active.model;
    return connection && !repeated ? [{ ...model, apiKey: connection.apiKey }] : [];
  });
  return [active, ...others].slice(0, MAX_COMPARED);
}

/** A quién se le hace la siguiente pregunta. El primero es el activo. */
export function modelsToAsk(state: Models): ActiveModel[] {
  return state.comparison.on ? availableModels(state) : state.connections.slice(0, 1);
}

/** El modelo que dio una respuesta. El mismo nombre puede estar en dos proveedores. */
function findModel(state: Models, { model, baseUrl }: Answer): ActiveModel | undefined {
  return availableModels(state).find(
    (one) => one.model === model && (baseUrl === null || one.baseUrl === baseUrl),
  );
}

/** Lo que acompaña a la pregunta, además de la conversación. */
export interface Material {
  instructions: string;
  memories: Memory[];
  files: ProjectFile[];
  reading: Reading;
  /** Lo que hace falta para encargar que se anote, o `null` si no toca. */
  notes: { inProject: boolean } | null;
}

/** Lo que se puede dejar de enviar en una conversación. */
export type Sending = Pick<Conversation, 'memory' | 'files'>;

/** Lo que hay que saber de una conversación para reunir su material. */
type Place = Pick<Conversation, 'projectId'> & Sending;

/** El de un proyecto suma lo suyo a lo general. Es `null` si sus archivos aún no se han leído. */
export function materialFor(
  state: Pick<ChatState, 'instructions' | 'projects' | 'files' | 'memories' | 'memoryOn' | 'notes'>,
  { projectId, memory, files: withFiles }: Place,
): Material | null {
  const project = state.projects.find(({ id }) => id === projectId);
  const files = project && withFiles ? state.files[project.id] : NO_FILES;
  if (!files) return null;
  const remembering = state.memoryOn && memory;
  return {
    instructions: joinInstructions(state.instructions, project?.instructions),
    memories: remembering ? memoriesFor(state.memories, projectId) : NO_MEMORIES,
    files,
    reading: project?.reading ?? 'normal',
    notes: remembering && state.notes.on ? { inProject: project !== undefined } : null,
  };
}

/** Un recuerdo con lo nuevo, en el sitio que ocupaba. */
function replacing(old: Memory, { text, topics, conversationId }: Memory): Memory {
  return { ...old, text, topics, conversationId, by: 'bolo', updatedAt: Date.now() };
}

/** Los recuerdos enviados que tienen que ver con la pregunta y no se habían contado en la conversación. */
function newlyRelated(memories: Memory[], sent: string[], previous: Turn[], question: string): string[] {
  return relatedMemories(
    memories.filter(({ text, pending }) => !pending && sent.includes(text)),
    question,
  )
    .filter(
      (memory) =>
        !previous.some(
          (turn) =>
            turn.answers[0]?.context?.memory.texts.includes(memory.text) &&
            relatedMemories([memory], turn.question).length > 0,
        ),
    )
    .map(({ text }) => text);
}

/** Arma la pregunta para cada modelo. Todos reciben los mismos recuerdos y el mismo encargo. */
function composeAll(
  models: ActiveModel[],
  { memories, notes, ...material }: Material,
  previous: Turn[],
  question: string,
  others: number[] = [],
): { active: ActiveModel; composed: Composed }[] {
  const { instructions } = material;
  const sizes = [...others, ...models.map(({ contextSize }) => contextSize)];
  const memory = pickMemory(sizes, { memories, instructions, previous, question });
  const errand = notes ? pickErrand(sizes, { memory, instructions, question, ...notes }) : NO_ERRAND;
  return models.map((active) => {
    const { contextSize, images } = active;
    return {
      active,
      composed: composeContext({ ...material, memory, errand, previous, question, contextSize, images }),
    };
  });
}

/** Lo que se enviaría con este texto, para calcular cuánto cuesta antes de hacerlo. */
export function planCalls(
  models: ActiveModel[],
  material: Material,
  previous: Turn[],
  question: string,
): PlannedCall[] {
  return composeAll(models, material, previous, question).flatMap(({ active: { price }, composed }) => {
    if (!composed.fits) return [];
    return [{ sent: sentTokens(composed.report), answerTokens: composed.report.answerTokens, price }];
  });
}

/** El resumen va solo: ni instrucciones ni conversación, para no inclinar la comparación. */
export function composeSummary(turn: Turn, { contextSize }: Pick<ActiveModel, 'contextSize'>): Composed {
  return composeContext({ instructions: '', previous: [], question: summaryPrompt(turn), contextSize });
}

function newAnswer({ model, baseUrl, price }: ActiveModel, { report }: FittingContext): Answer {
  return {
    id: crypto.randomUUID(),
    model,
    baseUrl,
    text: '',
    reasoning: '',
    status: 'streaming',
    cutShort: false,
    error: null,
    context: report,
    usage: null,
    price,
  };
}

function without<T>(record: Record<string, T>, ids: string[]): Record<string, T> {
  return Object.fromEntries(Object.entries(record).filter(([id]) => !ids.includes(id)));
}
