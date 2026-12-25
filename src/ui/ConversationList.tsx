import { useState } from 'react';
import { NavLink, useMatch, useNavigate } from 'react-router';
import { useChatStore } from '../chat/store';
import { groupByDate, MAX_TITLE, searchByTitle, type Conversation } from '../core/conversation';
import { MAX_PROJECT_NAME } from '../core/project';
import { Dialog } from './Dialog';

type Action = { type: 'rename' | 'move' | 'delete'; conversation: Conversation } | { type: 'project' };

export function ConversationList() {
  const conversations = useChatStore((state) => state.conversations);
  const projects = useChatStore((state) => state.projects);
  const { rename, remove, move, createProject } = useChatStore.getState();
  const openId = useMatch('/c/:id')?.params.id;
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [action, setAction] = useState<Action | null>(null);
  /** Lo que se escribe o se elige en el diálogo abierto. */
  const [value, setValue] = useState('');

  const projectName = (projectId: string | null) => projects.find(({ id }) => id === projectId)?.name;
  const groups = groupByDate(searchByTitle(conversations, query), new Date());

  return (
    <nav aria-label="Conversaciones" className="flex min-h-0 flex-1 flex-col gap-4">
      <NavLink to="/" className="button-primary">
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
      <div className="-mx-2 min-h-0 flex-1 space-y-4 overflow-y-auto px-2">
        {!query && (
          <section>
            <h2 className="text-sm text-muted">Proyectos</h2>
            <ul>
              {projects.map(({ id, name }) => (
                <li key={id}>
                  <NavLink to={`/p/${id}`} className={rowClass}>
                    {name}
                  </NavLink>
                </li>
              ))}
            </ul>
            <button
              type="button"
              className="button-quiet -ml-2"
              onClick={() => {
                setValue('');
                setAction({ type: 'project' });
              }}
            >
              Nuevo proyecto
            </button>
          </section>
        )}
        {groups.map((group) => (
          <section key={group.label}>
            <h2 className="text-sm text-muted">{group.label}</h2>
            <ul>
              {group.conversations.map((conversation) => (
                <li key={conversation.id} className="py-1.5">
                  <NavLink to={`/c/${conversation.id}`} className={rowClass}>
                    {conversation.title}
                    {projectName(conversation.projectId) && (
                      <span className="block truncate text-sm font-normal text-muted">
                        {projectName(conversation.projectId)}
                      </span>
                    )}
                  </NavLink>
                  <div className="-ml-2">
                    <button
                      type="button"
                      className="button-quiet"
                      aria-label={`Renombrar ${conversation.title}`}
                      onClick={() => {
                        setValue(conversation.title);
                        setAction({ type: 'rename', conversation });
                      }}
                    >
                      Renombrar
                    </button>
                    {projects.length > 0 && (
                      <button
                        type="button"
                        className="button-quiet"
                        aria-label={`Mover ${conversation.title}`}
                        onClick={() => {
                          setValue(conversation.projectId ?? '');
                          setAction({ type: 'move', conversation });
                        }}
                      >
                        Mover
                      </button>
                    )}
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
      <div className="grid grid-cols-2 gap-x-2 gap-y-1 text-sm">
        <NavLink to="/instrucciones">Instrucciones</NavLink>
        <NavLink to="/memoria">Memoria</NavLink>
        <NavLink to="/apariencia">Apariencia</NavLink>
        <NavLink to="/datos">Tus datos</NavLink>
      </div>

      {action?.type === 'rename' && (
        <Dialog
          title="Renombrar conversación"
          confirmLabel="Guardar"
          onConfirm={() => rename(action.conversation.id, value)}
          onClose={() => setAction(null)}
        >
          <input
            className="field w-full"
            aria-label="Título"
            autoFocus
            required
            maxLength={MAX_TITLE}
            value={value}
            onChange={(event) => setValue(event.target.value)}
          />
        </Dialog>
      )}
      {action?.type === 'project' && (
        <Dialog
          title="Nuevo proyecto"
          confirmLabel="Crear"
          onConfirm={() => void navigate(`/p/${createProject(value)}`)}
          onClose={() => setAction(null)}
        >
          <p>Junta conversaciones que comparten archivos e instrucciones.</p>
          <input
            className="field w-full"
            aria-label="Nombre"
            placeholder="Nombre"
            autoFocus
            required
            maxLength={MAX_PROJECT_NAME}
            value={value}
            onChange={(event) => setValue(event.target.value)}
          />
        </Dialog>
      )}
      {action?.type === 'move' && (
        <Dialog
          title="Mover conversación"
          confirmLabel="Mover"
          onConfirm={() => move(action.conversation.id, value || null)}
          onClose={() => setAction(null)}
        >
          <p>Desde la siguiente pregunta usará los archivos y las instrucciones de ese proyecto.</p>
          <select
            className="field w-full"
            aria-label="Proyecto"
            autoFocus
            value={value}
            onChange={(event) => setValue(event.target.value)}
          >
            <option value="">Ninguno</option>
            {projects.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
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

function rowClass({ isActive }: { isActive: boolean }) {
  return `-mx-2 block truncate rounded-xl px-2 py-1.5 text-ink no-underline ${isActive ? 'bg-raised font-semibold' : ''}`;
}
