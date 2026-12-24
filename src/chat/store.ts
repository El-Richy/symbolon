import { create } from 'zustand';
import { readBackup } from '../core/backup';
import { formatCount } from '../core/format';
import { labelledAnswers, MAX_COMPARED, summaryPrompt, withUsableChoice } from '../core/comparison';
import { composeContext, sentTokens, type Composed } from '../core/context';
import type { PlannedCall, Price } from '../core/cost';
import { byRecent, MAX_TITLE, titleFrom, type Conversation } from '../core/conversation';
import { shortModelName } from '../core/model-name';
import { isBusy, requestsOf, updateRequest, type Answer, type Turn } from '../core/turn';
import { streamChat, type Connection } from '../providers/client';
import { clearEverything } from '../storage/clear';
import { deleteConnection, listConnections, saveConnection } from '../storage/connections';
import {
  addTurn,
  deleteConversation,
  importConversations,
  listConversations,
  loadTurns,
  renameConversation,
  updateTurn,
} from '../storage/conversations';
import { askToKeepData, describeStorageError, type Comparison } from '../storage/db';
import { writeDraft } from '../storage/drafts';
import {
  loadComparison,
  loadInstructions,
  NO_COMPARISON,
  saveComparison,
  saveInstructions,
} from '../storage/settings';

export interface ActiveModel extends Connection {
  model: string;
  /** Tokens que admite el modelo. */
  contextSize: number;
  price: Price | null;
}

type FittingContext = Extract<Composed, { fits: true }>;

/** Una petición lista para salir: a quién, qué y dónde se escribe lo que conteste. */
interface Call {
  active: ActiveModel;
  context: FittingContext;
  answer: Answer;
}

interface ChatState {
  /** Ya se leyó lo guardado. Antes de eso no se sabe si hay conexión ni conversaciones. */
  ready: boolean;
  /** La primera es la activa. */
  connections: ActiveModel[];
  conversations: Conversation[];
  /** Turnos de las conversaciones abiertas. Una respuesta sigue llegando aunque se mire otra. */
  turns: Record<string, Turn[]>;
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
  /**
   * Con `null` empieza una conversación. Devuelve su id, o `null` si no aceptó la
   * pregunta; en ese caso, quien llama conserva el texto.
   */
  send: (conversationId: string | null, question: string) => string | null;
  /** Vuelve a pedir la respuesta del último turno, con el modelo activo. */
  retry: (conversationId: string) => void;
  /** Al comparar, repite una sola respuesta con su mismo modelo. Las demás siguen. */
  retryOne: (conversationId: string, answerId: string) => void;
  /** Elige con qué respuesta sigue la conversación. Solo en el último turno. */
  choose: (conversationId: string, answerId: string) => void;
  /** Pide a un modelo en qué coinciden y en qué no las respuestas del último turno. */
  summarize: (conversationId: string, active: ActiveModel) => void;
  cancel: (answerId: string) => void;
  rename: (conversationId: string, title: string) => void;
  remove: (conversationId: string) => void;
  /** Devuelve cuántas conversaciones añadió o actualizó. */
  importBackup: (text: string) => Promise<number>;
  clearAll: () => Promise<void>;
  dismissNotice: () => void;
}

/** Cada respuesta se cancela por separado. */
const running = new Map<string, AbortController>();

/** Cada cuánto se guarda una respuesta que está llegando, por si se cierra la pestaña. */
const PARTIAL_SAVE_MS = 3_000;

export const useChatStore = create<ChatState>((set, get) => {
  /** Guarda sin detener el chat: si falla, la conversación sigue en memoria y se avisa. */
  function save(work: Promise<unknown>) {
    work.catch((error: unknown) => {
      console.error(error);
      set({ notice: describeStorageError(error) });
    });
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
    let savedAt = Date.now();
    const request = { model: active.model, messages, answerTokens: report.answerTokens };
    try {
      for await (const event of streamChat(active, request, controller.signal)) {
        if (event.type === 'end') {
          const { cutShort, usage } = event;
          updateAnswer(conversationId, answerId, () => ({ status: 'done', cutShort, usage }));
          continue;
        }
        updateAnswer(conversationId, answerId, ({ text, reasoning }) =>
          event.type === 'text' ? { text: text + event.text } : { reasoning: reasoning + event.text },
        );
        if (Date.now() - savedAt >= PARTIAL_SAVE_MS) {
          savedAt = Date.now();
          saveTurn(conversationId, position);
        }
      }
    } catch (error) {
      updateAnswer(conversationId, answerId, () =>
        controller.signal.aborted
          ? { status: 'cancelled' }
          : { status: 'failed', error: error instanceof Error ? error.message : String(error) },
      );
    } finally {
      running.delete(answerId);
    }
    saveTurn(conversationId, position);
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
   * explica y no se envía a ninguno: responderían solo algunos sin que se sepa por qué.
   */
  function plan(models: ActiveModel[], previous: Turn[], question: string): Call[] | null {
    const { instructions } = get();
    const calls: Call[] = [];
    for (const active of models) {
      const composed = composeContext({ instructions, previous, question, contextSize: active.contextSize });
      if (!composed.fits) {
        const what = instructions.trim() ? 'Tu mensaje y las instrucciones ocupan' : 'Tu mensaje ocupa';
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
    instructions: '',
    comparison: NO_COMPARISON,
    notice: null,

    start: async () => {
      try {
        const [connections, conversations, instructions, comparison] = await Promise.all([
          listConnections(),
          listConversations(),
          loadInstructions(),
          loadComparison(),
        ]);
        set({ connections, conversations, instructions, comparison });
      } catch (error) {
        console.error(error);
        set({ notice: describeStorageError(error) });
      }
      set({ ready: true });
    },

    connect: ({ baseUrl, apiKey, model, contextSize, price }) => {
      const active = { baseUrl, apiKey, model, contextSize, price };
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

    setInstructions: async (text) => {
      const instructions = text.trim();
      set({ instructions });
      try {
        await saveInstructions(instructions);
        return true;
      } catch (error) {
        console.error(error);
        set({ notice: describeStorageError(error) });
        return false;
      }
    },

    setComparison: (comparison) => {
      set({ comparison });
      save(saveComparison(comparison));
    },

    addModel: ({ baseUrl, apiKey, model, contextSize, price }) => {
      const { connections, comparison } = get();
      if (!connections.some((saved) => saved.baseUrl === baseUrl)) {
        const connection = { baseUrl, apiKey, model, contextSize, price };
        set({ connections: [...connections, connection] });
        save(saveConnection({ ...connection, usedAt: 0 })); // Sin usar: detrás de las demás.
      }
      const others = comparison.models.filter((one) => one.baseUrl !== baseUrl || one.model !== model);
      get().setComparison({ on: true, models: [...others, { baseUrl, model, contextSize, price }] });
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

    send: (conversationId, text) => {
      const question = text.trim();
      if (!question) return null;
      const { conversations, turns } = get();
      const existing = conversations.find(({ id }) => id === conversationId);
      const previous = conversationId === null ? [] : turns[conversationId];
      // Una conversación borrada, o que aún se está abriendo.
      if (!previous || (conversationId !== null && !existing)) return null;
      const models = modelsToAsk(get());
      if (models.length === 0 || isBusy(previous) || !online()) return null;
      const calls = plan(models, previous, question);
      if (!calls) return null;

      const now = Date.now();
      const conversation = existing
        ? { ...existing, updatedAt: now }
        : { id: crypto.randomUUID(), title: titleFrom(question), createdAt: now, updatedAt: now };
      const answers = calls.map(({ answer }) => answer);
      const turn: Turn = {
        id: crypto.randomUUID(),
        question,
        answers,
        chosenId: answers[0]!.id,
        summary: null,
      };
      ask(conversation, previous, turn, calls);
      return conversation.id;
    },

    retry: (conversationId) => {
      const last = lastTurn(conversationId);
      const conversation = get().conversations.find(({ id }) => id === conversationId);
      const active = get().connections[0];
      if (!last || !conversation || !active || isBusy([last.turn]) || !online()) return;
      const calls = plan([active], last.previous, last.turn.question);
      if (!calls) return;
      const answers = calls.map(({ answer }) => answer);
      const turn = { ...last.turn, answers, chosenId: answers[0]!.id, summary: null };
      ask({ ...conversation, updatedAt: Date.now() }, last.previous, turn, calls);
    },

    retryOne: (conversationId, answerId) => {
      const last = lastTurn(conversationId);
      const old = last?.turn.answers.find(({ id }) => id === answerId);
      if (!last || !old || old.status === 'streaming') return;
      const active = findModel(get(), old);
      if (!active) {
        set({
          notice: `Ya no tienes ${shortModelName(old.model)} entre tus modelos. Añádelo para reintentar.`,
        });
        return;
      }
      if (!online()) return;
      const [call] = plan([active], last.previous, last.turn.question) ?? [];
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
      set((state) => ({
        conversations: state.conversations.map((conversation) =>
          conversation.id === conversationId ? { ...conversation, title } : conversation,
        ),
      }));
      save(renameConversation(conversationId, title));
    },

    remove: (conversationId) => {
      cancelAll(get().turns[conversationId]);
      set((state) => ({
        turns: without(state.turns, [conversationId]),
        conversations: state.conversations.filter(({ id }) => id !== conversationId),
      }));
      writeDraft(conversationId, '');
      save(deleteConversation(conversationId));
    },

    importBackup: async (text) => {
      const incoming = readBackup(text);
      let imported: string[];
      try {
        imported = await importConversations(incoming);
      } catch (cause) {
        throw new Error(`No se importó nada. ${describeStorageError(cause)}`, { cause });
      }
      const conversations = await listConversations();
      // Las que cambiaron se vuelven a leer cuando se abran.
      set((state) => ({ conversations, turns: without(state.turns, imported) }));
      return imported.length;
    },

    clearAll: async () => {
      cancelAll(Object.values(get().turns).flat());
      await clearEverything();
      set({
        connections: [],
        conversations: [],
        turns: {},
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

/** Lo que se enviaría con este texto, para calcular cuánto cuesta antes de hacerlo. */
export function planCalls(
  models: ActiveModel[],
  instructions: string,
  previous: Turn[],
  question: string,
): PlannedCall[] {
  return models.flatMap(({ contextSize, price }) => {
    const composed = composeContext({ instructions, previous, question, contextSize });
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

function without(turns: Record<string, Turn[]>, ids: string[]): Record<string, Turn[]> {
  return Object.fromEntries(Object.entries(turns).filter(([id]) => !ids.includes(id)));
}
