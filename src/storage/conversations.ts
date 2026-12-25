import { byRecent, type Conversation } from '../core/conversation';
import { NO_MEMORY } from '../core/memory';
import { NO_ERRAND } from '../core/note-taking';
import { settleTurn, type Turn } from '../core/turn';
import { openSymbolonDb, type SavedTurn } from './db';

export const turnsOf = (conversationId: string) => IDBKeyRange.bound([conversationId], [conversationId, []]);

/** A lo guardado con una versión anterior le faltan campos. */
export function toTurn({ id, question, answers, chosenId, summary, includeOthers }: SavedTurn): Turn {
  return settleTurn({
    id,
    question,
    answers: answers.map((answer) => ({
      ...answer,
      baseUrl: answer.baseUrl ?? null,
      price: answer.price ?? null,
      context: answer.context && {
        ...answer.context,
        memory: answer.context.memory ?? NO_MEMORY,
        errand: answer.context.errand ?? NO_ERRAND,
        files: answer.context.files ?? [],
        filesFirst: answer.context.filesFirst ?? false,
        history: answer.context.history.map((sent) => ({ ...sent, comparison: sent.comparison ?? null })),
      },
    })),
    chosenId,
    summary: summary ?? null,
    includeOthers: includeOthers ?? false,
  });
}

export function toConversation(saved: Conversation): Conversation {
  const { projectId, memory, files } = saved;
  return { ...saved, projectId: projectId ?? null, memory: memory ?? true, files: files ?? true };
}

export async function listConversations(): Promise<Conversation[]> {
  const saved = await (await openSymbolonDb()).getAll('conversations');
  return saved.map(toConversation).sort(byRecent);
}

export async function loadTurns(conversationId: string): Promise<Turn[]> {
  return (await (await openSymbolonDb()).getAll('turns', turnsOf(conversationId))).map(toTurn);
}

/** Guarda la conversación con su turno nuevo, las dos cosas o ninguna. */
export async function addTurn(conversation: Conversation, position: number, turn: Turn): Promise<void> {
  const tx = (await openSymbolonDb()).transaction(['conversations', 'turns'], 'readwrite');
  await Promise.all([
    tx.objectStore('conversations').put(conversation),
    tx.objectStore('turns').put({ ...turn, conversationId: conversation.id, position }),
    tx.done,
  ]);
}

/** Actualiza un turno. Si la conversación ya se borró, no deja mensajes sueltos. */
export async function updateTurn(conversationId: string, position: number, turn: Turn): Promise<void> {
  const tx = (await openSymbolonDb()).transaction(['conversations', 'turns'], 'readwrite');
  if (await tx.objectStore('conversations').getKey(conversationId)) {
    await tx.objectStore('turns').put({ ...turn, conversationId, position });
  }
  await tx.done;
}

/** Cambia el título, el proyecto o qué se envía con sus preguntas. */
export async function editConversation(
  id: string,
  change: Partial<Pick<Conversation, 'title' | 'projectId' | 'memory' | 'files'>>,
): Promise<void> {
  const tx = (await openSymbolonDb()).transaction('conversations', 'readwrite');
  const saved = await tx.store.get(id);
  if (saved) await tx.store.put({ ...saved, ...change });
  await tx.done;
}

export async function deleteConversation(id: string): Promise<void> {
  const tx = (await openSymbolonDb()).transaction(['conversations', 'turns'], 'readwrite');
  await Promise.all([
    tx.objectStore('conversations').delete(id),
    tx.objectStore('turns').delete(turnsOf(id)),
    tx.done,
  ]);
}
