import { useId, useState, useSyncExternalStore, type KeyboardEvent } from 'react';
import { labelledAnswers, sawLess } from '../core/comparison';
import { shortModelName } from '../core/model-name';
import { isBusy, phaseOf, type Phase, type Turn } from '../core/turn';
import { AnswerView } from './AnswerView';
import { SummaryButton, SummaryView } from './Summary';

interface Props {
  conversationId: string;
  turn: Turn;
  isLast: boolean;
}

/**
 * Varias respuestas a la misma pregunta. Cuando la conversación sigue, queda a la vista solo
 * la elegida: es la única que los modelos leen después.
 */
export function ComparisonView({ conversationId, turn, isLast }: Props) {
  const [expanded, setExpanded] = useState<boolean | null>(null);
  const wide = useWide();
  const open = expanded ?? isLast;
  const chosen = turn.answers.find(({ id }) => id === turn.chosenId);
  const less = sawLess(turn.answers).map(({ model }) => shortModelName(model));

  const summaryButton = isLast && !isBusy([turn]) && labelledAnswers(turn).length > 1 && (
    <SummaryButton conversationId={conversationId} turn={turn} />
  );

  return (
    <>
      {open ? (
        <>
          {less.length > 0 && (
            <p className="text-sm text-muted">
              La comparación no es del todo pareja: {names.format(less)}{' '}
              {less.length === 1 ? 'vio' : 'vieron'} menos conversación, porque no le cabía toda.
            </p>
          )}
          {wide ? (
            <Columns conversationId={conversationId} turn={turn} isLast={isLast} />
          ) : (
            <Tabs conversationId={conversationId} turn={turn} isLast={isLast} />
          )}
        </>
      ) : (
        chosen && <AnswerView conversationId={conversationId} turn={turn} answer={chosen} isLast={false} />
      )}
      {open && turn.summary ? (
        <SummaryView turn={turn} summary={turn.summary} isLast={isLast}>
          {summaryButton}
        </SummaryView>
      ) : (
        summaryButton
      )}
      {!isLast && (
        <button type="button" className="chip" onClick={() => setExpanded(!open)}>
          {open ? 'Ver solo la elegida' : `Ver las ${turn.answers.length} respuestas`}
        </button>
      )}
    </>
  );
}

const names = new Intl.ListFormat('es');

function Columns({ conversationId, turn, isLast }: Props) {
  return (
    <div
      className="comparison grid items-start gap-3"
      style={{ gridTemplateColumns: `repeat(${turn.answers.length}, minmax(0, 1fr))` }}
    >
      {turn.answers.map((answer) => (
        <div key={answer.id} className="answer-card" data-chosen={answer.id === turn.chosenId || undefined}>
          <AnswerView conversationId={conversationId} turn={turn} answer={answer} isLast={isLast} />
        </div>
      ))}
    </div>
  );
}

const STATES: Record<Phase, string> = {
  waiting: 'esperando',
  reasoning: 'razonando',
  writing: 'escribiendo',
  done: 'lista',
  cancelled: 'cancelada',
  failed: 'falló',
};

function Tabs({ conversationId, turn, isLast }: Props) {
  // Por posición y no por id: al reintentar, la respuesta es otra pero su pestaña es la misma.
  const [selected, setSelected] = useState(() =>
    Math.max(
      0,
      turn.answers.findIndex(({ id }) => id === turn.chosenId),
    ),
  );
  const base = useId();
  const answer = turn.answers[selected] ?? turn.answers[0]!;

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const next = (selected + step + turn.answers.length) % turn.answers.length;
    setSelected(next);
    event.currentTarget.querySelectorAll<HTMLElement>('[role=tab]')[next]?.focus();
  };

  return (
    <div>
      <div role="tablist" aria-label="Respuestas" className="flex gap-2" onKeyDown={handleKeyDown}>
        {turn.answers.map((one, index) => (
          <button
            key={index}
            type="button"
            role="tab"
            id={`${base}-${index}`}
            aria-selected={index === selected}
            aria-controls={`${base}-panel`}
            tabIndex={index === selected ? 0 : -1}
            className="chip min-w-0 flex-1 flex-col justify-center px-2 py-1.5 leading-tight"
            onClick={() => setSelected(index)}
          >
            <span className="w-full truncate text-center">{shortModelName(one.model)}</span>
            <span className="text-xs">{one.id === turn.chosenId ? 'elegida' : STATES[phaseOf(one)]}</span>
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`${base}-panel`} aria-labelledby={`${base}-${selected}`}>
        <AnswerView
          key={answer.id}
          conversationId={conversationId}
          turn={turn}
          answer={answer}
          isLast={isLast}
        />
      </div>
    </div>
  );
}

const WIDE = '(min-width: 64rem)';

/** Si caben las columnas. Donde no se puede saber, pestañas: siempre caben. */
function useWide(): boolean {
  return useSyncExternalStore(
    (notify) => {
      const media = window.matchMedia?.(WIDE);
      media?.addEventListener('change', notify);
      return () => media?.removeEventListener('change', notify);
    },
    () => window.matchMedia?.(WIDE).matches ?? false,
  );
}
