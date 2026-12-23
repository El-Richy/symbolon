import { useState } from 'react';
import { NavLink, useMatch, useNavigate } from 'react-router';
import { useChatStore } from '../chat/store';
import { groupByDate, MAX_TITLE, searchByTitle, type Conversation } from '../core/conversation';
import { Dialog } from './Dialog';

type Action = { type: 'rename' | 'delete'; conversation: Conversation };

export function ConversationList() {
  const conversations = useChatStore((state) => state.conversations);
  const rename = useChatStore((state) => state.rename);
  const remove = useChatStore((state) => state.remove);
  const openId = useMatch('/c/:id')?.params.id;
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [action, setAction] = useState<Action | null>(null);
  const [title, setTitle] = useState('');

  const groups = groupByDate(searchByTitle(conversations, query), new Date());

  return (
    <nav aria-label="Conversaciones" className="flex min-h-0 flex-1 flex-col gap-4">
      <NavLink to="/" className="button-primary text-center no-underline">
        Nueva conversación
      </NavLink>
      {conversations.length > 0 && (
        <input
          type="search"
          className="field"
          aria-label="Buscar por título"
          placeholder="Buscar por título"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      )}
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto">
        {groups.map((group) => (
          <section key={group.label}>
            <h2 className="text-sm text-muted">{group.label}</h2>
            <ul>
              {group.conversations.map((conversation) => (
                <li key={conversation.id} className="border-b border-line py-2">
                  <NavLink
                    to={`/c/${conversation.id}`}
                    className={({ isActive }) =>
                      `block truncate no-underline ${isActive ? 'font-semibold' : 'text-ink'}`
                    }
                  >
                    {conversation.title}
                  </NavLink>
                  <div className="-ml-2">
                    <button
                      type="button"
                      className="button-quiet"
                      aria-label={`Renombrar ${conversation.title}`}
                      onClick={() => {
                        setTitle(conversation.title);
                        setAction({ type: 'rename', conversation });
                      }}
                    >
                      Renombrar
                    </button>
                    <button
                      type="button"
                      className="button-quiet"
                      aria-label={`Borrar ${conversation.title}`}
                      onClick={() => setAction({ type: 'delete', conversation })}
                    >
                      Borrar
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ))}
        {query && groups.length === 0 && <p className="text-muted">Ningún título coincide.</p>}
      </div>
      <div className="flex gap-4">
        <NavLink to="/instrucciones">Instrucciones</NavLink>
        <NavLink to="/datos">Tus datos</NavLink>
      </div>

      {action?.type === 'rename' && (
        <Dialog
          title="Renombrar conversación"
          confirmLabel="Guardar"
          onConfirm={() => rename(action.conversation.id, title)}
          onClose={() => setAction(null)}
        >
          <input
            className="field w-full"
            aria-label="Título"
            autoFocus
            required
            maxLength={MAX_TITLE}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
        </Dialog>
      )}
      {action?.type === 'delete' && (
        <Dialog
          title={`¿Borrar «${action.conversation.title}»?`}
          confirmLabel="Borrar"
          destructive
          onConfirm={() => {
            remove(action.conversation.id);
            if (openId === action.conversation.id) void navigate('/', { replace: true });
          }}
          onClose={() => setAction(null)}
        >
          <p>No se puede deshacer.</p>
        </Dialog>
      )}
    </nav>
  );
}
