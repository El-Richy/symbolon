import { useId, useState } from 'react';
import type { Answer, Turn } from '../core/turn';
import { ContextPanel } from './ContextPanel';

interface Props {
  conversationId: string;
  turn: Turn;
  answer: Answer;
  onRetry: (() => void) | null;
}

type Panel = 'context' | 'reasoning';

/** Lo que se puede hacer con una respuesta. Los paneles se dibujan al abrirlos: pueden ser muy largos. */
export function AnswerTools({ conversationId, turn, answer, onRetry }: Props) {
  const [open, setOpen] = useState<Panel | null>(null);
  const [copied, setCopied] = useState('');
  const panelId = useId();
  const finished = answer.status !== 'streaming';

  const toggle = (panel: Panel) => ({
    type: 'button' as const,
    className: 'chip',
    'aria-expanded': open === panel,
    'aria-controls': open === panel ? panelId : undefined,
    onClick: () => setOpen(open === panel ? null : panel),
  });

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(answer.text);
      setCopied('Copiado');
    } catch {
      setCopied('No se pudo copiar');
    }
    setTimeout(() => setCopied(''), 2_000);
  };

  return (
    <>
      <div className="flex flex-wrap gap-2 empty:hidden">
        {onRetry && (
          <button type="button" className="chip" onClick={onRetry}>
            Reintentar
          </button>
        )}
        {finished && answer.context && (
          <button {...toggle('context')}>
            Qué vio<span className="sr-only"> el modelo</span>
          </button>
        )}
        {answer.reasoning && <button {...toggle('reasoning')}>Razonamiento</button>}
        {finished && answer.text && (
          <button type="button" className="chip" onClick={() => void copy()}>
            <span aria-live="polite">{copied || 'Copiar'}</span>
          </button>
        )}
      </div>
      {open === 'context' && answer.context && (
        <section id={panelId} aria-label="Qué vio el modelo" className="panel">
          <ContextPanel conversationId={conversationId} turn={turn} answer={answer} report={answer.context} />
        </section>
      )}
      {open === 'reasoning' && (
        <section id={panelId} aria-label="Razonamiento" className="panel">
          <p className="wrap-anywhere whitespace-pre-wrap text-muted">{answer.reasoning}</p>
        </section>
      )}
    </>
  );
}
