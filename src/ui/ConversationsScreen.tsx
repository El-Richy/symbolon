import { ConversationList } from './ConversationList';
import { Page } from './Page';

/** En el móvil, la lista ocupa su propia pantalla. En el escritorio ya está a un lado. */
export function ConversationsScreen() {
  return (
    <Page title="Conversaciones" className="flex h-full flex-col md:hidden">
      <ConversationList />
    </Page>
  );
}
