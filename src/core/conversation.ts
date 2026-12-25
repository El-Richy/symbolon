export interface Conversation {
  id: string;
  title: string;
  /** Milisegundos desde 1970, como Date.now(). */
  createdAt: number;
  updatedAt: number;
  projectId: string | null;
  /** Si los recuerdos van con sus preguntas. */
  memory: boolean;
  /** Si los archivos de su proyecto van con sus preguntas. */
  files: boolean;
}

export const MAX_TITLE = 80;

/** Título de una conversación nueva: el principio de la primera pregunta, sin partir palabras. */
export function titleFrom(question: string): string {
  const line = question.trim().replace(/\s+/g, ' ');
  if (line.length <= MAX_TITLE) return line;
  const cut = line.slice(0, MAX_TITLE - 1);
  const lastSpace = cut.lastIndexOf(' ');
  return `${lastSpace > MAX_TITLE / 2 ? cut.slice(0, lastSpace) : cut}…`;
}

/** Busca sin distinguir mayúsculas ni acentos. */
export function searchByTitle(conversations: Conversation[], query: string): Conversation[] {
  const wanted = fold(query.trim());
  return conversations.filter(({ title }) => fold(title).includes(wanted));
}

/** Sin mayúsculas ni acentos. */
export function fold(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

export function byRecent(a: Conversation, b: Conversation): number {
  return b.updatedAt - a.updatedAt;
}

export interface ConversationGroup {
  label: string;
  conversations: Conversation[];
}

/** Agrupa por el día en que se usaron por última vez, según el calendario de la persona. */
export function groupByDate(conversations: Conversation[], now: Date): ConversationGroup[] {
  const startOfDay = (daysAgo: number) =>
    new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo).getTime();
  const limits = [
    { label: 'Hoy', from: startOfDay(0) },
    { label: 'Ayer', from: startOfDay(1) },
    { label: 'Últimos 7 días', from: startOfDay(7) },
    { label: 'Antes', from: -Infinity },
  ];
  const groups = limits.map(({ label }): ConversationGroup => ({ label, conversations: [] }));
  for (const conversation of [...conversations].sort(byRecent)) {
    const index = limits.findIndex(({ from }) => conversation.updatedAt >= from);
    groups[index]?.conversations.push(conversation);
  }
  return groups.filter((group) => group.conversations.length > 0);
}
