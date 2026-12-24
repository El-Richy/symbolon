import type { FullConversation } from '../core/backup';
import { byRecent, type Conversation } from '../core/conversation';
import { settleTurn, type Turn } from '../core/turn';
import { openSymbolonDb, type SavedTurn } from './db';

const turnsOf = (conversationId: string) => IDBKeyRange.bound([conversationId], [conversationId, []]);

/** Lo guardado antes de la 1.1 no tiene resumen ni precios. */
function toTurn({ id, question, answers, chosenId, summary }: SavedTurn): Turn {
  return settleTurn({
    id,
    question,
    answers: answers.map((answer) => ({
      ...answer,
      baseUrl: answer.baseUrl ?? null,
      price: answer.price ?? null,
    })),
    chosenId,
    summary: summary ?? null,
  });
}

export async function listConversations(): Promise<Conversation[]> {
  return (await (await openSymbolonDb()).getAll('conversations')).sort(byRecent);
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

export async function renameConversation(id: string, title: string): Promise<void> {
  const tx = (await openSymbolonDb()).transaction('conversations', 'readwrite');
  const saved = await tx.store.get(id);
  if (saved) await tx.store.put({ ...saved, title });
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

export async function exportConversations(): Promise<FullConversation[]> {
  const tx = (await openSymbolonDb()).transaction(['conversations', 'turns']);
  const [conversations, turns] = await Promise.all([
    tx.objectStore('conversations').getAll(),
    tx.objectStore('turns').getAll(),
  ]);
  const byConversation = Map.groupBy(turns, (turn) => turn.conversationId);
  return conversations.map((conversation) => ({
    ...conversation,
    turns: (byConversation.get(conversation.id) ?? []).map(toTurn),
  }));
}

/**
 * Añade conversaciones a las que ya hay, todas o ninguna. Si una existe, gana la usada
 * más recientemente: importar una copia vieja no borra mensajes nuevos.
 */
export async function importConversations(incoming: FullConversation[]): Promise<string[]> {
  const tx = (await openSymbolonDb()).transaction(['conversations', 'turns'], 'readwrite');
  const conversations = tx.objectStore('conversations');
  const turns = tx.objectStore('turns');
  const imported: string[] = [];
  for (const { turns: newTurns, ...conversation } of incoming) {
    const saved = await conversations.get(conversation.id);
    if (saved && saved.updatedAt >= conversation.updatedAt) continue;
    await turns.delete(turnsOf(conversation.id));
    await conversations.put(conversation);
    for (const [position, turn] of newTurns.entries()) {
      await turns.put({ ...turn, conversationId: conversation.id, position });
    }
    imported.push(conversation.id);
  }
  await tx.done;
  return imported;
}
