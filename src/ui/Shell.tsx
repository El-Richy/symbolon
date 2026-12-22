import { useEffect } from 'react';
import { Outlet } from 'react-router';
import { useChatStore } from '../chat/store';
import { ConversationList } from './ConversationList';

/** Marco de la app: las conversaciones a un lado y la pantalla actual. */
export function Shell() {
  const ready = useChatStore((state) => state.ready);
  const start = useChatStore((state) => state.start);
  const notice = useChatStore((state) => state.notice);
  const dismissNotice = useChatStore((state) => state.dismissNotice);

  useEffect(() => void start(), [start]);

  if (!ready) return null;

  return (
    <div className="flex h-dvh">
      <aside className="hidden w-72 shrink-0 flex-col border-r border-line p-4 md:flex">
        <ConversationList />
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        {notice && (
          <div role="alert" className="flex items-center justify-between gap-4 border-b border-line p-4">
            <p className="text-danger">{notice}</p>
            <button type="button" className="button" onClick={dismissNotice}>
              Cerrar
            </button>
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto">
          <Outlet />
        </div>
      </div>
    </div>
  );
}
