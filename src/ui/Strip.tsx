import { shortModelName } from '../core/model-name';
import { phaseOf, type Answer, type Phase } from '../core/turn';
import { Coin } from './Coin';

const STATUS: Partial<Record<Phase, string>> = {
  waiting: 'Esperando al modelo…',
  reasoning: 'Razonando…',
  cancelled: 'Respuesta cancelada.',
  failed: 'No encajó',
};

/** Caracteres del final del razonamiento que se enseñan mientras llega. */
const TAIL = 64;

interface Props {
  answer: Answer;
  /** Solo se completa la ficha de la respuesta con la que sigue la conversación. */
  chosen: boolean;
}

/** La ficha, con el nombre del modelo o en qué va. */
export function Strip({ answer, chosen }: Props) {
  const phase = phaseOf(answer);
  const status = STATUS[phase];
  return (
    <div className="strip" data-strip={answer.id} data-phase={phase}>
      <div className="relative shrink-0">
        <Coin state={coinState(phase, answer.text !== '', chosen)} />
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

function coinState(phase: Phase, hasText: boolean, chosen: boolean) {
  if (phase === 'failed') return 'broken';
  if (phase === 'waiting' || phase === 'reasoning' || !hasText) return 'apart';
  return chosen ? 'joined' : 'waiting';
}

/** El final de un texto, sin empezar a mitad de palabra. */
function tail(text: string): string {
  if (text.length <= TAIL) return text;
  const end = text.slice(-TAIL);
  return `…${end.slice(end.indexOf(' ') + 1)}`;
}
