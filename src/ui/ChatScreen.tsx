import { useEffect, useRef } from 'react';
import { Link, Navigate } from 'react-router';
import { useChatStore } from '../chat/store';
import { isBusy } from '../core/turn';
import { Composer } from './Composer';
import { TurnView } from './TurnView';

export function ChatScreen() {
  const { active, turns, notice, send, retry, cancel } = useChatStore();
  const end = useRef<HTMLDivElement>(null);
  const count = turns.length;

  // Al enviar, lleva la vista a la pregunta nueva.
  useEffect(() => {
    if (count > 0) end.current?.scrollIntoView({ block: 'end' });
  }, [count]);

  if (!active) return <Navigate to="/conexion" replace />;

  return (
    <main className="mx-auto flex h-dvh max-w-3xl flex-col gap-4 p-4">
      <header className="flex items-center justify-between gap-4">
        <h1 className="text-xl font-semibold">Symbolon</h1>
        <Link to="/conexion" className="truncate">
          {active.model}
        </Link>
      </header>
      <div className="flex-1 space-y-8 overflow-y-auto">
        {count === 0 && <p className="text-muted">Escribe tu primera pregunta.</p>}
        {turns.map((turn, index) => (
          <TurnView
            key={turn.id}
            turn={turn}
            onRetry={index === count - 1 ? retry : null}
            onCancel={cancel}
          />
        ))}
        <div ref={end} />
      </div>
      {notice && (
        <p role="alert" className="text-danger">
          {notice}
        </p>
      )}
      <Composer busy={isBusy(turns)} onSend={send} />
    </main>
  );
}
