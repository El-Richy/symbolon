import { useCallback, useEffect, useRef } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router';
import { useChatStore } from '../chat/store';
import { shortModelName } from '../core/model-name';
import { isBusy, phaseOf, type Phase, type Turn } from '../core/turn';
import { useAppearance } from './appearance';
import { Stage } from './bolo/Stage';
import { Coin } from './Coin';
import { Composer } from './Composer';
import { ConnectionLink } from './ConnectionLink';
import { MenuIcon, NewIcon } from './icons';
import { NotFound } from './NotFound';
import { TurnView } from './TurnView';

const NO_TURNS: Turn[] = [];

/** Lo que oye quien usa un lector de pantalla. Un fallo ya se anuncia donde ocurre. */
const ANNOUNCEMENTS: Partial<Record<Phase, string>> = {
  waiting: 'Mensaje enviado.',
  reasoning: 'El modelo está razonando.',
  writing: 'El modelo está respondiendo.',
  done: 'Respuesta terminada.',
  cancelled: 'Cancelada.',
};

export function ChatScreen() {
  const id = useParams().id ?? null;
  const navigate = useNavigate();
  const model = useChatStore((state) => state.connections[0]?.model);
  const title = useChatStore(
    (state) => state.conversations.find((conversation) => conversation.id === id)?.title,
  );
  const saved = useChatStore((state) => (id === null ? NO_TURNS : state.turns[id]));
  const mascot = useAppearance((state) => state.mascot);
  const { open, send, retry, cancel } = useChatStore.getState();

  const loaded = saved !== undefined;
  const exists = id === null || title !== undefined;
  useEffect(() => {
    if (id !== null && exists && !loaded) void open(id);
  }, [id, exists, loaded, open]);

  const main = useRef<HTMLElement>(null);
  const flow = useRef<HTMLDivElement>(null);
  const dock = useRef<HTMLDivElement>(null);
  const turns = saved ?? NO_TURNS;
  const count = turns.length;
  const connected = model !== undefined;

  // Al abrir una conversación y al enviar, lleva la vista al final. Como el último turno
  // ocupa al menos toda la pantalla, una pregunta nueva queda arriba y la respuesta, debajo.
  useEffect(() => {
    if (count > 0) flow.current?.scrollIntoView({ block: 'end' });
  }, [id, count]);

  // Hueco al final para que el cuadro de texto, que crece al escribir, no tape nada.
  useEffect(() => {
    if (!dock.current) return;
    const observer = new ResizeObserver(([entry]) => {
      main.current?.style.setProperty('--dock', `${entry!.contentRect.height}px`);
    });
    observer.observe(dock.current);
    return () => observer.disconnect();
  }, [exists, connected]);

  const retryLast = useCallback(() => {
    if (id !== null) retry(id);
  }, [id, retry]);

  if (!exists) return <NotFound />;
  if (!connected) return <Navigate to="/conexion" replace />;

  const handleSend = (question: string) => {
    const conversationId = send(id, question);
    if (conversationId !== null && id === null) void navigate(`/c/${conversationId}`);
    return conversationId !== null;
  };

  const answers = turns.at(-1)?.answers ?? [];
  const streaming = answers.filter(({ status }) => status === 'streaming');
  const answer = answers.at(-1);

  return (
    <main ref={main} className="chat" data-mascot={mascot || undefined}>
      <Stage main={main} flow={flow} answer={answer} />
      <header className="capsule absolute inset-x-3 top-3 z-20 mx-auto flex max-w-3xl items-center gap-1 md:pl-5">
        <Link to="/conversaciones" className="icon-button md:hidden" aria-label="Conversaciones">
          <MenuIcon />
        </Link>
        <h1 className="flex-1 truncate font-semibold max-md:sr-only">{title ?? 'Symbolon'}</h1>
        <ConnectionLink className="model max-md:flex-1 md:max-w-1/2" title={`${model}. Cambiar de modelo`}>
          {shortModelName(model)}
        </ConnectionLink>
        <Link to="/" className="icon-button md:hidden" aria-label="Nueva conversación">
          <NewIcon />
        </Link>
      </header>
      <div className="chat-scroll" role="region" aria-label="Conversación" tabIndex={0}>
        <div className="relative mx-auto max-w-3xl px-4.5 pt-20 pb-[calc(var(--dock,3.5rem)+5rem)]">
          {id !== null &&
            turns.map((turn, index) => (
              <TurnView
                key={turn.id}
                conversationId={id}
                turn={turn}
                onRetry={index === count - 1 ? retryLast : null}
              />
            ))}
          <div ref={flow} className="pointer-events-none absolute inset-0" aria-hidden="true" />
        </div>
      </div>
      {id === null && (
        <div className="hello">
          <Coin state="waiting" className="size-37" />
          <p className="max-w-60 text-[2rem]/tight font-bold text-balance">Tu pregunta es la mitad</p>
        </div>
      )}
      <p role="status" className="sr-only">
        {answer && ANNOUNCEMENTS[phaseOf(answer)]}
      </p>
      <div ref={dock} className="absolute inset-x-3 bottom-3 z-10 mx-auto max-w-3xl">
        <Composer
          key={id ?? 'new'}
          draftKey={id ?? 'new'}
          busy={!loaded || isBusy(turns)}
          onSend={handleSend}
          onCancel={streaming.length > 0 ? () => streaming.forEach((one) => cancel(one.id)) : undefined}
        />
      </div>
    </main>
  );
}
