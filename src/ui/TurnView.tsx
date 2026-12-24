import { memo, useDeferredValue } from 'react';
import { shortModelName } from '../core/model-name';
import { phaseOf, type Answer, type Phase, type Turn } from '../core/turn';
import { AnswerTools } from './AnswerTools';
import { Coin } from './Coin';
import { ConnectionLink } from './ConnectionLink';
import { Markdown } from './Markdown';

interface Props {
  conversationId: string;
  turn: Turn;
  /** Solo se puede reintentar el último turno: los demás ya tienen conversación detrás. */
  onRetry: (() => void) | null;
}

export const TurnView = memo(function TurnView({ conversationId, turn, onRetry }: Props) {
  return (
    <article className="turn">
      <p className="ml-auto w-fit max-w-[86%] rounded-3xl rounded-br-md bg-mine px-4.5 py-3 wrap-anywhere whitespace-pre-wrap text-on-mine">
        {turn.question}
      </p>
      {turn.answers.map((answer) => (
        <AnswerView
          key={answer.id}
          conversationId={conversationId}
          turn={turn}
          answer={answer}
          onRetry={onRetry}
        />
      ))}
    </article>
  );
});

function AnswerView({ conversationId, turn, answer, onRetry }: Props & { answer: Answer }) {
  // Si llegan palabras más deprisa de lo que se pueden dibujar, escribir en el cuadro va primero.
  const text = useDeferredValue(answer.text);
  const phase = phaseOf(answer);
  const unseen = answer.context?.omitted.filter(({ reason }) => reason === 'no-space').length ?? 0;
  const canRetry = onRetry && (phase === 'failed' || phase === 'cancelled');
  return (
    <section
      aria-label={`Respuesta de ${answer.model}`}
      aria-busy={answer.status === 'streaming'}
      className="space-y-3"
    >
      <Strip answer={answer} phase={phase} />
      {unseen > 0 && (
        <p className="text-sm text-muted">
          {unseen === 1
            ? 'Un turno anterior no cabía y el modelo no lo vio.'
            : `${unseen} turnos anteriores no cabían y el modelo no los vio.`}
        </p>
      )}
      {text && <Markdown text={text} />}
      {answer.cutShort && (
        <p className="text-sm text-muted">
          El modelo llegó a su límite de longitud y dejó la respuesta a medias.
        </p>
      )}
      {phase === 'failed' && (
        <p role="alert" className="text-danger">
          {answer.error} <ConnectionLink>Cambiar la conexión</ConnectionLink>
        </p>
      )}
      <AnswerTools
        conversationId={conversationId}
        turn={turn}
        answer={answer}
        onRetry={canRetry ? onRetry : null}
      />
    </section>
  );
}

const STATUS: Partial<Record<Phase, string>> = {
  waiting: 'Esperando al modelo…',
  reasoning: 'Razonando…',
  cancelled: 'Respuesta cancelada.',
  failed: 'No encajó',
};

/** Caracteres del final del razonamiento que se enseñan mientras llega. */
const TAIL = 64;

/** La ficha, con el nombre del modelo o en qué va. */
function Strip({ answer, phase }: { answer: Answer; phase: Phase }) {
  const status = STATUS[phase];
  const joined = phase === 'done' || phase === 'writing' || (phase === 'cancelled' && answer.text !== '');
  return (
    <div className="strip" data-strip={answer.id} data-phase={phase}>
      <div className="relative shrink-0">
        <Coin state={phase === 'failed' ? 'broken' : joined ? 'joined' : 'apart'} />
        <span className="flash" data-flash />
      </div>
      <div className="min-w-0 text-sm/snug text-muted" data-label>
        {status && <p className="font-medium text-ink">{status}</p>}
        {phase === 'reasoning' ? (
          <p className="line-clamp-2 wrap-anywhere">{tail(answer.reasoning)}</p>
        ) : (
          <p className="truncate" title={answer.model}>
            {shortModelName(answer.model)}
          </p>
        )}
      </div>
    </div>
  );
}

/** El final de un texto, sin empezar a mitad de palabra. */
function tail(text: string): string {
  if (text.length <= TAIL) return text;
  const end = text.slice(-TAIL);
  return `…${end.slice(end.indexOf(' ') + 1)}`;
}
