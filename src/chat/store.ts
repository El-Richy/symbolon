import { create } from 'zustand';
import { readBackup } from '../core/backup';
import { byRecent, MAX_TITLE, titleFrom, type Conversation } from '../core/conversation';
import { buildMessages, isBusy, type Answer, type ChatMessage, type Turn } from '../core/turn';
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
import { describeStorageError } from '../storage/db';
import { writeDraft } from '../storage/drafts';

export interface ActiveModel extends Connection {
  model: string;
}

interface ChatState {
  /** Ya se leyó lo guardado. Antes de eso no se sabe si hay conexión ni conversaciones. */
  ready: boolean;
  /** La primera es la activa. */
  connections: ActiveModel[];
  conversations: Conversation[];
  /** Turnos de las conversaciones abiertas. Una respuesta sigue llegando aunque se mire otra. */
  turns: Record<string, Turn[]>;
  notice: string | null;

  start: () => Promise<void>;
  connect: (active: ActiveModel) => void;
  forgetConnection: (baseUrl: string) => void;
  open: (conversationId: string) => Promise<void>;
  /**
   * Con `null` empieza una conversación. Devuelve su id, o `null` si no aceptó la
   * pregunta; en ese caso, quien llama conserva el texto.
   */
  send: (conversationId: string | null, question: string) => string | null;
  /** Vuelve a pedir la respuesta del último turno, con el modelo activo. */
  retry: (conversationId: string) => void;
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
    const updated = turns.map((turn) =>
      turn.answers.some((answer) => answer.id === answerId)
        ? {
            ...turn,
            answers: turn.answers.map((answer) =>
              answer.id === answerId ? { ...answer, ...change(answer) } : answer,
            ),
          }
        : turn,
    );
    set((state) => ({ turns: { ...state.turns, [conversationId]: updated } }));
  }

  /** Pone el turno en su sitio, lo guarda y pide la respuesta. */
  function ask(conversation: Conversation, previous: Turn[], turn: Turn, active: ActiveModel) {
    const position = previous.length;
    set((state) => ({
      turns: { ...state.turns, [conversation.id]: [...previous, turn] },
      conversations: [conversation, ...state.conversations.filter(({ id }) => id !== conversation.id)].sort(
        byRecent,
      ),
    }));
    save(addTurn(conversation, position, turn));
    void run(conversation.id, position, turn.chosenId, active, buildMessages(previous, turn.question));
  }

  async function run(
    conversationId: string,
    position: number,
    answerId: string,
    active: ActiveModel,
    messages: ChatMessage[],
  ) {
    const controller = new AbortController();
    running.set(answerId, controller);
    let savedAt = Date.now();
    try {
      for await (const event of streamChat(active, active.model, messages, controller.signal)) {
        if (event.type === 'end') {
          updateAnswer(conversationId, answerId, () => ({ status: 'done', cutShort: event.cutShort }));
          continue;
        }
        updateAnswer(conversationId, answerId, ({ text }) => ({ text: text + event.text }));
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

  /** Comprueba lo que hace falta para hablar con el modelo y, si falta algo, lo explica. */
  function readyModel(turns: Turn[]): ActiveModel | null {
    const active = get().connections[0];
    if (!active || isBusy(turns)) return null;
    if (!navigator.onLine) {
      set({ notice: 'No hay conexión a internet. Tu mensaje sigue aquí: envíalo cuando vuelva.' });
      return null;
    }
    set({ notice: null });
    return active;
  }

  function cancelAll(turns: Turn[] = []) {
    for (const turn of turns) for (const answer of turn.answers) running.get(answer.id)?.abort();
  }

  return {
    ready: false,
    connections: [],
    conversations: [],
    turns: {},
    notice: null,

    start: async () => {
      try {
        const [connections, conversations] = await Promise.all([listConnections(), listConversations()]);
        set({ connections, conversations });
      } catch (error) {
        console.error(error);
        set({ notice: describeStorageError(error) });
      }
      set({ ready: true });
    },

    connect: ({ baseUrl, apiKey, model }) => {
      const active = { baseUrl, apiKey, model };
      set((state) => ({
        connections: [active, ...state.connections.filter((saved) => saved.baseUrl !== baseUrl)],
        notice: null,
      }));
      save(saveConnection({ ...active, usedAt: Date.now() }));
    },

    forgetConnection: (baseUrl) => {
      set((state) => ({ connections: state.connections.filter((saved) => saved.baseUrl !== baseUrl) }));
      save(deleteConnection(baseUrl));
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
      const active = readyModel(previous);
      if (!active) return null;

      const now = Date.now();
      const conversation = existing
        ? { ...existing, updatedAt: now }
        : { id: crypto.randomUUID(), title: titleFrom(question), createdAt: now, updatedAt: now };
      const answer = newAnswer(active.model);
      const turn: Turn = { id: crypto.randomUUID(), question, answers: [answer], chosenId: answer.id };
      ask(conversation, previous, turn, active);
      return conversation.id;
    },

    retry: (conversationId) => {
      const turns = get().turns[conversationId] ?? [];
      const conversation = get().conversations.find(({ id }) => id === conversationId);
      const last = turns.at(-1);
      const active = last && conversation && readyModel(turns);
      if (!last || !conversation || !active) return;
      const answer = newAnswer(active.model);
      const turn = { ...last, answers: [answer], chosenId: answer.id };
      ask({ ...conversation, updatedAt: Date.now() }, turns.slice(0, -1), turn, active);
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
      set({ connections: [], conversations: [], turns: {}, notice: null });
    },

    dismissNotice: () => set({ notice: null }),
  };
});

function newAnswer(model: string): Answer {
  return { id: crypto.randomUUID(), model, text: '', status: 'streaming', cutShort: false, error: null };
}

function without(turns: Record<string, Turn[]>, ids: string[]): Record<string, Turn[]> {
  return Object.fromEntries(Object.entries(turns).filter(([id]) => !ids.includes(id)));
}
