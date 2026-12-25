import { useState } from 'react';
import { NavLink, useMatch, useNavigate } from 'react-router';
import { useChatStore } from '../chat/store';
import { groupByDate, MAX_TITLE, searchByTitle, type Conversation } from '../core/conversation';
import { MAX_PROJECT_NAME } from '../core/project';
import { Dialog } from './Dialog';
import {
  AppearanceIcon,
  DataIcon,
  InstructionsIcon,
  MemoryIcon,
  MoveIcon,
  NewProjectIcon,
  PencilIcon,
  PlusIcon,
  ProjectIcon,
  SearchIcon,
  TrashIcon,
} from './icons';

type Action = { type: 'rename' | 'move' | 'delete'; conversation: Conversation } | { type: 'project' };

const SETTINGS = [
  ['/instrucciones', 'Instrucciones', InstructionsIcon],
  ['/memoria', 'Memoria', MemoryIcon],
  ['/apariencia', 'Apariencia', AppearanceIcon],
  ['/datos', 'Tus datos', DataIcon],
] as const;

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
    <nav aria-label="Conversaciones" className="flex min-h-0 flex-1 flex-col gap-3">
      <NavLink to="/" className="button-primary">
        <PlusIcon />
        Nueva conversación
      </NavLink>
      {conversations.length > 0 && (
        <label className="relative block">
          <span className="pointer-events-none absolute inset-y-0 left-3.5 grid place-items-center text-muted">
            <SearchIcon />
          </span>
          <input
            type="search"
            className="field w-full rounded-full bg-page pl-11"
            aria-label="Buscar por título"
            placeholder="Buscar por título"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
      )}
      <div className="-mx-1 min-h-0 flex-1 space-y-4 overflow-y-auto px-1">
        {!query && (
          <section>
            <h2 className="px-3.5 text-sm text-muted">Proyectos</h2>
            <ul>
              {projects.map(({ id, name }) => (
                <li key={id}>
                  <NavLink to={`/p/${id}`} className="nav-item">
                    <ProjectIcon />
                    <span className="truncate">{name}</span>
                  </NavLink>
                </li>
              ))}
            </ul>
            <button
              type="button"
              className="row-button"
              onClick={() => {
                setValue('');
                setAction({ type: 'project' });
              }}
            >
              <NewProjectIcon />
              Nuevo proyecto
            </button>
          </section>
        )}
        {groups.map((group) => (
          <section key={group.label}>
            <h2 className="px-3.5 text-sm text-muted">{group.label}</h2>
            <ul className="space-y-0.5">
              {group.conversations.map((conversation) => (
                <li key={conversation.id} className="row">
                  <NavLink to={`/c/${conversation.id}`} className="row-link">
                    {conversation.title}
                    {projectName(conversation.projectId) && (
                      <span className="block truncate text-sm font-normal text-muted">
                        {projectName(conversation.projectId)}
                      </span>
                    )}
                  </NavLink>
                  <div className="row-actions">
                    <button
                      type="button"
                      aria-label={`Renombrar ${conversation.title}`}
                      title="Renombrar"
                      onClick={() => {
                        setValue(conversation.title);
                        setAction({ type: 'rename', conversation });
                      }}
                    >
                      <PencilIcon />
                    </button>
                    {projects.length > 0 && (
                      <button
                        type="button"
                        aria-label={`Mover ${conversation.title}`}
                        title="Mover"
                        onClick={() => {
                          setValue(conversation.projectId ?? '');
                          setAction({ type: 'move', conversation });
                        }}
                      >
                        <MoveIcon />
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label={`Borrar ${conversation.title}`}
                      title="Borrar"
                      onClick={() => setAction({ type: 'delete', conversation })}
                    >
                      <TrashIcon />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ))}
        {query && groups.length === 0 && <p className="px-3.5 text-muted">Ningún título coincide.</p>}
      </div>
      <div className="border-t border-line pt-2">
        {SETTINGS.map(([to, label, Drawn]) => (
          <NavLink key={to} to={to} className="nav-item">
            <Drawn />
            {label}
          </NavLink>
        ))}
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
