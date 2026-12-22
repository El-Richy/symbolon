import { ConversationList } from './ConversationList';

/** En el móvil, la lista ocupa su propia pantalla. En el escritorio ya está a un lado. */
export function ConversationsScreen() {
  return (
    <main className="flex h-full flex-col gap-4 p-4 md:hidden">
      <h1 className="text-xl font-semibold">Conversaciones</h1>
      <ConversationList />
    </main>
  );
}
