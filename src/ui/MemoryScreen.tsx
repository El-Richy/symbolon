import { useState, type FormEvent } from 'react';
import { useChatStore } from '../chat/store';
import { fold } from '../core/conversation';
import { formatCount } from '../core/format';
import { MAX_MEMORY, MAX_MEMORY_TOKENS, memoryTokens, type Memory } from '../core/memory';
import type { Project } from '../core/project';
import { Dialog } from './Dialog';
import { Page } from './Page';

type Action = { type: 'edit' | 'delete'; memory: Memory } | { type: 'clear' };

/** Con menos, se encuentran de un vistazo. */
const SEARCHABLE = 10;

const day = new Intl.DateTimeFormat('es', { dateStyle: 'medium' });

export function MemoryScreen() {
  const memories = useChatStore((state) => state.memories);
  const projects = useChatStore((state) => state.projects);
  const memoryOn = useChatStore((state) => state.memoryOn);
  const { remember, forget, setMemoryOn } = useChatStore.getState();
  const [text, setText] = useState('');
  const [projectId, setProjectId] = useState('');
  const [query, setQuery] = useState('');
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [action, setAction] = useState<Action | null>(null);
  /** Lo que se cambia en el diálogo abierto. */
  const [edited, setEdited] = useState({ text: '', projectId: '' });

  const tokens = memoryTokens(memories.filter((memory) => memory.projectId === null));
  const wanted = fold(query.trim());
  const found = memories
    .filter((memory) => fold(memory.text).includes(wanted))
    .sort((a, b) => b.updatedAt - a.updatedAt);
  const groups = [
    { id: null, title: 'En todas las conversaciones' },
    ...projects.map(({ id, name }) => ({ id, title: `Solo en ${name}` })),
  ]
    .map((group) => ({ ...group, memories: found.filter((memory) => memory.projectId === group.id) }))
    .filter((group) => group.memories.length > 0);

  const report = (problem: string | null, done: string) => {
    setResult(problem ? { ok: false, text: problem } : { ok: true, text: done });
    return !problem;
  };

  const handleAdd = (event: FormEvent) => {
    event.preventDefault();
    if (report(remember({ text, projectId: projectId || null }), 'Guardado.')) setText('');
  };

  return (
    <Page title="Memoria" className="space-y-8">
      <div className="space-y-3">
        <p className="text-muted">
          Cosas sobre ti que sirven en otras conversaciones: qué sistema usas, a qué te dedicas. Se guardan en
          este navegador y van con cada pregunta al proveedor del modelo, así que no escribas claves ni
          contraseñas.
        </p>
        <label className="option">
          <input type="checkbox" checked={memoryOn} onChange={(event) => setMemoryOn(event.target.checked)} />
          Usar la memoria
        </label>
      </div>

      <form className="space-y-3" onSubmit={handleAdd}>
        <label className="block space-y-1">
          <span className="font-semibold">Algo que recordar</span>
          <input
            className="field w-full"
            required
            maxLength={MAX_MEMORY}
            placeholder="Uso Linux Mint"
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              setResult(null);
            }}
          />
        </label>
        {projects.length > 0 && (
          <label className="block space-y-1">
            <span className="font-semibold">Dónde vale</span>
            <ScopeSelect projects={projects} value={projectId} onChange={setProjectId} />
          </label>
        )}
        <div className="flex items-center gap-4">
          <button type="submit" className="button-primary shrink-0">
            Guardar
          </button>
          <p role="status">{result?.ok && result.text}</p>
        </div>
        {result && !result.ok && (
          <p role="alert" className="wrap-anywhere text-danger">
            {result.text}
          </p>
        )}
      </form>

      {memories.length > 0 && (
        <div className="space-y-4">
          {memories.length > SEARCHABLE && (
            <input
              type="search"
              className="field w-full"
              aria-label="Buscar en la memoria"
              placeholder="Buscar"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          )}
          {groups.map((group) => (
            <section key={group.id} className="space-y-2">
              <h2 className="font-semibold wrap-anywhere">{group.title}</h2>
              <ul className="space-y-2">
                {group.memories.map((memory) => (
                  <li key={memory.id} className="option flex-wrap justify-between gap-x-3 py-2">
                    <span className="min-w-0 flex-1 basis-60">
                      <span className="block wrap-anywhere">{memory.text}</span>
                      <span className="block text-sm text-muted">{day.format(memory.updatedAt)}</span>
                    </span>
                    <span className="-ml-2">
                      <button
                        type="button"
                        className="button-quiet"
                        aria-label={`Editar ${memory.text}`}
                        onClick={() => {
                          setEdited({ text: memory.text, projectId: memory.projectId ?? '' });
                          setAction({ type: 'edit', memory });
                        }}
                      >
                        Editar
                      </button>
                      <button
                        type="button"
                        className="button-quiet"
                        aria-label={`Borrar ${memory.text}`}
                        onClick={() => setAction({ type: 'delete', memory })}
                      >
                        Borrar
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {query && groups.length === 0 && <p className="text-muted">Ningún recuerdo coincide.</p>}
          {tokens > 0 && (
            <p className="text-sm text-muted">
              {tokens > MAX_MEMORY_TOKENS
                ? `No caben todos en cada pregunta: van los que comparten palabras con ella y los más recientes, hasta unos ${formatCount(MAX_MEMORY_TOKENS)} tokens.`
                : `Los generales ocupan unos ${formatCount(tokens)} tokens en cada pregunta.`}
            </p>
          )}
          <button type="button" className="button" onClick={() => setAction({ type: 'clear' })}>
            Borrar todos…
          </button>
        </div>
      )}

      {action?.type === 'edit' && (
        <Dialog
          title="Editar recuerdo"
          confirmLabel="Guardar"
          onConfirm={() => {
            const change = { text: edited.text, projectId: edited.projectId || null };
            report(remember({ ...change, id: action.memory.id }), 'Guardado.');
          }}
          onClose={() => setAction(null)}
        >
          <input
            className="field w-full"
            aria-label="Recuerdo"
            autoFocus
            required
            maxLength={MAX_MEMORY}
            value={edited.text}
            onChange={(event) => setEdited({ ...edited, text: event.target.value })}
          />
          {projects.length > 0 && (
            <ScopeSelect
              label="Dónde vale el recuerdo"
              projects={projects}
              value={edited.projectId}
              onChange={(projectId) => setEdited({ ...edited, projectId })}
            />
          )}
        </Dialog>
      )}
      {(action?.type === 'delete' || action?.type === 'clear') && (
        <Dialog
          title={action.type === 'clear' ? '¿Borrar toda la memoria?' : `¿Borrar «${action.memory.text}»?`}
          confirmLabel="Borrar"
          destructive
          onConfirm={() => {
            forget(action.type === 'clear' ? memories.map(({ id }) => id) : [action.memory.id]);
            setResult(null);
          }}
          onClose={() => setAction(null)}
        >
          <p>
            Dejará de enviarse y no se puede deshacer. Las respuestas que ya lo usaron lo siguen enseñando en
            «Qué vio».
          </p>
        </Dialog>
      )}
    </Page>
  );
}

interface ScopeProps {
  projects: Project[];
  /** Vacío: en todas partes. */
  value: string;
  onChange: (projectId: string) => void;
  label?: string;
}

function ScopeSelect({ projects, value, onChange, label }: ScopeProps) {
  return (
    <select
      className="field w-full"
      aria-label={label}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    >
      <option value="">En todas las conversaciones</option>
      {projects.map(({ id, name }) => (
        <option key={id} value={id}>
          Solo en {name}
        </option>
      ))}
    </select>
  );
}
