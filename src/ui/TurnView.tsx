import { memo } from 'react';
import type { Answer, Turn } from '../core/turn';
import { ConnectionLink } from './ConnectionLink';
import { Markdown } from './Markdown';

interface Props {
  turn: Turn;
  /** Solo se puede reintentar el último turno: los demás ya tienen conversación detrás. */
  onRetry: (() => void) | null;
  onCancel: (answerId: string) => void;
}

export const TurnView = memo(function TurnView({ turn, onRetry, onCancel }: Props) {
  return (
    <article className="space-y-3">
      <p className="ml-auto w-fit max-w-[85%] rounded-2xl bg-accent px-4 py-2 wrap-anywhere whitespace-pre-wrap text-on-accent">
        {turn.question}
      </p>
      {turn.answers.map((answer) => (
        <AnswerView key={answer.id} answer={answer} onRetry={onRetry} onCancel={onCancel} />
      ))}
    </article>
  );
});

function AnswerView({ answer, onRetry, onCancel }: { answer: Answer } & Pick<Props, 'onRetry' | 'onCancel'>) {
  const streaming = answer.status === 'streaming';
  const canRetry = onRetry && (answer.status === 'failed' || answer.status === 'cancelled');
  return (
    <section aria-label={`Respuesta de ${answer.model}`} aria-busy={streaming} className="space-y-2">
      <p className="text-sm text-muted">{answer.model}</p>
      {answer.text && <Markdown text={answer.text} />}
      {streaming && !answer.text && <p className="text-muted">Esperando la respuesta…</p>}
      {answer.cutShort && (
        <p className="text-sm text-muted">
          El modelo llegó a su límite de longitud y dejó la respuesta a medias.
        </p>
      )}
      {answer.status === 'cancelled' && <p className="text-sm text-muted">Respuesta cancelada.</p>}
      {answer.status === 'failed' && (
        <p role="alert" className="text-danger">
          {answer.error} <ConnectionLink>Cambiar la conexión</ConnectionLink>
        </p>
      )}
      {streaming && (
        <button type="button" className="button" onClick={() => onCancel(answer.id)}>
          Cancelar
        </button>
      )}
      {canRetry && (
        <button type="button" className="button" onClick={onRetry}>
          Reintentar
        </button>
      )}
    </section>
  );
}
