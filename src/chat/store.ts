import { create } from 'zustand';
import { buildMessages, isBusy, type Answer, type ChatMessage, type Turn } from '../core/turn';
import { streamChat, type Connection } from '../providers/client';

export interface ActiveModel extends Connection {
  model: string;
}

interface ChatState {
  /** Por ahora vive solo en memoria: al recargar la página se borra, clave incluida. */
  active: ActiveModel | null;
  turns: Turn[];
  notice: string | null;
  connect: (active: ActiveModel) => void;
  /** Devuelve si aceptó la pregunta. Si no, quien llama conserva el texto. */
  send: (question: string) => boolean;
  /** Vuelve a pedir la respuesta del último turno, con el modelo activo. */
  retry: () => void;
  cancel: (answerId: string) => void;
}

/** Cada respuesta se cancela por separado. */
const running = new Map<string, AbortController>();

export const useChatStore = create<ChatState>((set, get) => {
  function updateAnswer(id: string, change: (answer: Answer) => Partial<Answer>) {
    set((state) => ({
      turns: state.turns.map((turn) =>
        turn.answers.some((answer) => answer.id === id)
          ? {
              ...turn,
              answers: turn.answers.map((answer) =>
                answer.id === id ? { ...answer, ...change(answer) } : answer,
              ),
            }
          : turn,
      ),
    }));
  }

  async function run(id: string, active: ActiveModel, messages: ChatMessage[]) {
    const controller = new AbortController();
    running.set(id, controller);
    try {
      for await (const event of streamChat(active, active.model, messages, controller.signal)) {
        if (event.type === 'text') updateAnswer(id, ({ text }) => ({ text: text + event.text }));
        else updateAnswer(id, () => ({ status: 'done', cutShort: event.cutShort }));
      }
    } catch (error) {
      updateAnswer(id, () =>
        controller.signal.aborted
          ? { status: 'cancelled' }
          : { status: 'failed', error: error instanceof Error ? error.message : String(error) },
      );
    } finally {
      running.delete(id);
    }
  }

  /** Comprueba lo que hace falta para hablar con el modelo y, si falta algo, lo explica. */
  function readyModel(): ActiveModel | null {
    const { active, turns } = get();
    if (!active || isBusy(turns)) return null;
    if (!navigator.onLine) {
      set({ notice: 'No hay conexión a internet. Tu mensaje sigue aquí: envíalo cuando vuelva.' });
      return null;
    }
    set({ notice: null });
    return active;
  }

  return {
    active: null,
    turns: [],
    notice: null,

    connect: (active) => set({ active, notice: null }),

    send: (text) => {
      const question = text.trim();
      if (!question) return false;
      const active = readyModel();
      if (!active) return false;
      const previous = get().turns;
      const answer = newAnswer(active.model);
      const turn: Turn = { id: crypto.randomUUID(), question, answers: [answer], chosenId: answer.id };
      set({ turns: [...previous, turn] });
      void run(answer.id, active, buildMessages(previous, question));
      return true;
    },

    retry: () => {
      const last = get().turns.at(-1);
      const active = last && readyModel();
      if (!last || !active) return;
      const previous = get().turns.slice(0, -1);
      const answer = newAnswer(active.model);
      set({ turns: [...previous, { ...last, answers: [answer], chosenId: answer.id }] });
      void run(answer.id, active, buildMessages(previous, last.question));
    },

    cancel: (answerId) => running.get(answerId)?.abort(),
  };
});

function newAnswer(model: string): Answer {
  return { id: crypto.randomUUID(), model, text: '', status: 'streaming', cutShort: false, error: null };
}
