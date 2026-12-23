import { useCallback, useEffect, useRef } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router';
import { useChatStore } from '../chat/store';
import { isBusy, type Turn } from '../core/turn';
import { Composer } from './Composer';
import { ConnectionLink } from './ConnectionLink';
import { NotFound } from './NotFound';
import { TurnView } from './TurnView';

const NO_TURNS: Turn[] = [];

export function ChatScreen() {
  const id = useParams().id ?? null;
  const navigate = useNavigate();
  const model = useChatStore((state) => state.connections[0]?.model);
  const title = useChatStore(
    (state) => state.conversations.find((conversation) => conversation.id === id)?.title,
  );
  const saved = useChatStore((state) => (id === null ? NO_TURNS : state.turns[id]));
  const { open, send, retry, cancel } = useChatStore.getState();

  const loaded = saved !== undefined;
  const exists = id === null || title !== undefined;
  useEffect(() => {
    if (id !== null && exists && !loaded) void open(id);
  }, [id, exists, loaded, open]);

  // Al abrir una conversación y al enviar, lleva la vista al final.
  const end = useRef<HTMLDivElement>(null);
  const turns = saved ?? NO_TURNS;
  const count = turns.length;
  useEffect(() => {
    if (count > 0) end.current?.scrollIntoView({ block: 'end' });
  }, [id, count]);

  const retryLast = useCallback(() => {
    if (id !== null) retry(id);
  }, [id, retry]);

  if (!exists) return <NotFound />;
  if (model === undefined) return <Navigate to="/conexion" replace />;

  const handleSend = (question: string) => {
    const conversationId = send(id, question);
    if (conversationId !== null && id === null) void navigate(`/c/${conversationId}`);
    return conversationId !== null;
  };

  return (
    <main className="mx-auto flex h-full max-w-3xl flex-col gap-4 p-4">
      <header className="flex items-baseline justify-between gap-4">
        <h1 className="truncate text-xl font-semibold">{title ?? 'Symbolon'}</h1>
        <div className="flex min-w-0 shrink-0 gap-4">
          <Link to="/conversaciones" className="md:hidden">
            Conversaciones
          </Link>
          <ConnectionLink className="max-w-40 truncate">{model}</ConnectionLink>
        </div>
      </header>
      <div className="min-h-0 flex-1 space-y-8 overflow-y-auto">
        {id === null && <p className="text-muted">Escribe tu primera pregunta.</p>}
        {id !== null &&
          turns.map((turn, index) => (
            <TurnView
              key={turn.id}
              conversationId={id}
              turn={turn}
              onRetry={index === count - 1 ? retryLast : null}
              onCancel={cancel}
            />
          ))}
        <div ref={end} />
      </div>
      <Composer
        key={id ?? 'new'}
        draftKey={id ?? 'new'}
        busy={!loaded || isBusy(turns)}
        onSend={handleSend}
      />
    </main>
  );
}
