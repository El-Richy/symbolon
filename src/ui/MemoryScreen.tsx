import { useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useChatStore } from '../chat/store';
import { fold } from '../core/conversation';
import { formatCount } from '../core/format';
import { MAX_MEMORY, MAX_MEMORY_TOKENS, memoryTokens, type Memory } from '../core/memory';
import type { Project } from '../core/project';
import { Dialog } from './Dialog';
import { errandHint } from './errand-hint';
import { Page } from './Page';
import { useReturn } from './useReturn';
import { MemoryIcon, PencilIcon, TrashIcon } from './icons';

type Action = { type: 'edit' | 'delete'; memory: Memory } | { type: 'clear' };

/** Con menos, se encuentran de un vistazo. */
const SEARCHABLE = 10;

const day = new Intl.DateTimeFormat('es', { dateStyle: 'medium' });

export function MemoryScreen() {
  const memories = useChatStore((state) => state.memories);
  const projects = useChatStore((state) => state.projects);
  const memoryOn = useChatStore((state) => state.memoryOn);
  const notes = useChatStore((state) => state.notes);
  const active = useChatStore((state) => state.connections[0]);
  const { remember, forget, answerNote, setMemoryOn, setNotes } = useChatStore.getState();
  const [text, setText] = useState('');
  const [projectId, setProjectId] = useState('');
  const [query, setQuery] = useState('');
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [action, setAction] = useState<Action | null>(null);
  /** Lo que se cambia en el diálogo abierto. */
  const [edited, setEdited] = useState({ text: '', projectId: '' });

  const pending = memories.filter((memory) => memory.pending);
  const confirmed = memories.filter((memory) => !memory.pending);
  const tokens = memoryTokens(confirmed.filter((memory) => memory.projectId === null));
  const wanted = fold(query.trim());
  const found = confirmed
    .filter((memory) => fold(memory.text).includes(wanted))
    .sort((a, b) => b.updatedAt - a.updatedAt);
  const groups = [
    { id: null, title: 'En todas las conversaciones' },
    ...projects.map(({ id, name }) => ({ id, title: `Solo en ${name}` })),
  ]
    .map((group) => ({ ...group, memories: found.filter((memory) => memory.projectId === group.id) }))
    .filter((group) => group.memories.length > 0);

  const keep = async (memory: Parameters<typeof remember>[0], onAccepted?: () => void) => {
    const kept = remember(memory);
    if (typeof kept === 'string') return setResult({ ok: false, text: kept });
    onAccepted?.();
    // Solo se dice cuando ya está en el navegador: recargar justo después no puede perderlo.
    setResult((await kept) ? { ok: true, text: 'Guardado.' } : null);
  };

  const handleAdd = (event: FormEvent) => {
    event.preventDefault();
    void keep({ text, projectId: projectId || null }, () => setText(''));
  };

  return (
    <Page title="Memoria" icon={<MemoryIcon />} className="space-y-4">
      <section className="card">
        <p className="text-muted">
          Cosas sobre ti que sirven en otras conversaciones: qué sistema usas, a qué te dedicas. Se guardan en
          este navegador y van con cada pregunta al proveedor del modelo, así que no escribas claves ni
          contraseñas.
        </p>
        <label className="option">
          <input type="checkbox" checked={memoryOn} onChange={(event) => setMemoryOn(event.target.checked)} />
          Usar la memoria
        </label>
        {memoryOn && (
          <>
            <label className="option">
              <input
                type="checkbox"
                aria-describedby="notes-hint"
                checked={notes.on}
                onChange={(event) => setNotes({ on: event.target.checked, offered: true })}
              />
              Que Bolo anote lo importante
            </label>
            <p id="notes-hint" className="px-4 text-sm text-muted">
              Guarda solo los datos estables, como tu sistema o tu oficio, y pregunta por lo demás. Lo decide
              el mismo modelo que te responde, y se puede equivocar. Con uno muy pequeño, de los que corren en
              tu equipo, falla más y hasta puede empeorar la respuesta. {errandHint(active)}
            </p>
          </>
        )}
        {memoryOn && notes.on && (
          <label className="option py-2">
            <input
              type="checkbox"
              checked={notes.quiet}
              onChange={(event) => setNotes({ quiet: event.target.checked })}
            />
            Avisar solo con una línea bajo la respuesta
          </label>
        )}
      </section>

      {pending.length > 0 && (
        <section className="card ring-accent/60">
          <h2 className="font-semibold">Por confirmar</h2>
          <p className="text-sm text-muted">
            Bolo no sabe si guardarlo. Hasta que digas que sí, no se envía.
          </p>
          <ul className="space-y-2">
            {pending.map((memory) => (
              <Item key={memory.id} memory={memory} note={replacedBy(memory, memories)}>
                <button
                  type="button"
                  className="button min-h-9 bg-accent px-4 text-sm font-medium text-on-accent"
                  aria-label={`Guardar ${memory.text}`}
                  onClick={() => answerNote(memory.id, true)}
                >
                  Guardar
                </button>
                <button
                  type="button"
                  className="button min-h-9 px-4 text-sm"
                  aria-label={`Descartar ${memory.text}`}
                  onClick={() => answerNote(memory.id, false)}
                >
                  Descartar
                </button>
              </Item>
            ))}
          </ul>
        </section>
      )}

      <form className="card" onSubmit={handleAdd}>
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

      {confirmed.length > 0 && (
        <div className="card">
          {confirmed.length > SEARCHABLE && (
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
                  <Item key={memory.id} memory={memory}>
                    <button
                      type="button"
                      className="icon-button text-muted"
                      title="Editar"
                      aria-label={`Editar ${memory.text}`}
                      onClick={() => {
                        setEdited({ text: memory.text, projectId: memory.projectId ?? '' });
                        setAction({ type: 'edit', memory });
                      }}
                    >
                      <PencilIcon />
                    </button>
                    <button
                      type="button"
                      className="icon-button text-muted"
                      title="Borrar"
                      aria-label={`Borrar ${memory.text}`}
                      onClick={() => setAction({ type: 'delete', memory })}
                    >
                      <TrashIcon />
                    </button>
                  </Item>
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
          <button type="button" className="button button-danger" onClick={() => setAction({ type: 'clear' })}>
            <TrashIcon />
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
            void keep({ ...change, id: action.memory.id });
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

/** El recuerdo al que quiere sustituir uno por confirmar. */
function replacedBy({ replaces }: Memory, memories: Memory[]): string {
  const old = memories.find(({ id }) => id === replaces);
  return old ? `En lugar de «${old.text}». ` : '';
}

interface ItemProps {
  memory: Memory;
  note?: string;
  children: ReactNode;
}

function Item({ memory, note = '', children }: ItemProps) {
  const { here } = useReturn();
  const { conversationId, by, projectId, pending } = memory;
  const title = useChatStore((state) => state.conversations.find(({ id }) => id === conversationId)?.title);
  const project = useChatStore((state) => state.projects.find(({ id }) => id === projectId)?.name);
  return (
    <li className="option flex-wrap justify-between gap-x-3 py-2">
      <span className="min-w-0 flex-1 basis-60">
        <span className="block wrap-anywhere">{memory.text}</span>
        <span className="block text-sm wrap-anywhere text-muted">
          {note}
          {pending && project && `Solo en ${project}. `}
          {by === 'bolo' && !pending && 'Lo anotó Bolo. '}
          {day.format(memory.updatedAt)}
          {title && (
            <>
              , en{' '}
              <Link to={`/c/${conversationId}`} state={here}>
                {title}
              </Link>
            </>
          )}
        </span>
      </span>
      <span className="flex gap-1">{children}</span>
    </li>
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
