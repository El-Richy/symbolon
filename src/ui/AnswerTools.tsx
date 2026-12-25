import { lazy, Suspense, useEffect, useId, useState } from 'react';
import { useChatStore } from '../chat/store';
import type { AnswerProps } from './AnswerView';
import { CopyIcon, EyeIcon, RetryIcon, ThoughtIcon } from './icons';

/** Aparte, para que la app abra antes. Se pide en cuanto hay una respuesta: al abrirlo ya está. */
const loadPanel = () => import('./ContextPanel');
const ContextPanel = lazy(() => loadPanel().then((module) => ({ default: module.ContextPanel })));

type Panel = 'context' | 'reasoning';

/** Lo que se puede hacer con una respuesta. Los paneles se dibujan al abrirlos: pueden ser muy largos. */
export function AnswerTools({ conversationId, turn, answer, isLast }: Omit<AnswerProps, 'name'>) {
  const [open, setOpen] = useState<Panel | null>(null);
  const [copied, setCopied] = useState('');
  const panelId = useId();
  const { retry, retryOne, cancel, choose } = useChatStore.getState();
  const finished = answer.status !== 'streaming';
  useEffect(() => void loadPanel().catch(() => {}), []);
  const comparing = turn.answers.length > 1;
  const canRetry = isLast && (answer.status === 'failed' || answer.status === 'cancelled');
  const canChoose = isLast && comparing && finished && answer.text && answer.id !== turn.chosenId;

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
        {canChoose && (
          <button type="button" className="chip chip-on" onClick={() => choose(conversationId, answer.id)}>
            Seguir con esta
          </button>
        )}
        {comparing && !finished && (
          <button type="button" className="chip" onClick={() => cancel(answer.id)}>
            Cancelar esta
          </button>
        )}
        {canRetry && (
          <button
            type="button"
            className="chip"
            onClick={() => (comparing ? retryOne(conversationId, answer.id) : retry(conversationId))}
          >
            <RetryIcon />
            Reintentar
          </button>
        )}
        {finished && answer.context && (
          <button {...toggle('context')}>
            <EyeIcon />
            Qué vio<span className="sr-only"> el modelo</span>
          </button>
        )}
        {answer.reasoning && (
          <button {...toggle('reasoning')}>
            <ThoughtIcon />
            Razonamiento
          </button>
        )}
        {finished && answer.text && (
          <button type="button" className="chip" onClick={() => void copy()}>
            <CopyIcon />
            <span aria-live="polite">{copied || 'Copiar'}</span>
          </button>
        )}
      </div>
      {open === 'context' && answer.context && (
        <section id={panelId} aria-label="Qué vio el modelo" className="panel">
          <Suspense>
            <ContextPanel
              conversationId={conversationId}
              turn={turn}
              answer={answer}
              report={answer.context}
            />
          </Suspense>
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
