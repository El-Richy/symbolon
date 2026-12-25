import { lazy, memo, Suspense } from 'react';
import { shortModelName } from '../core/model-name';
import type { Turn } from '../core/turn';
import { AnswerView } from './AnswerView';
import { BoloNews } from './BoloNews';

// Solo hace falta al comparar: se descarga entonces.
const ComparisonView = lazy(async () => ({ default: (await import('./ComparisonView')).ComparisonView }));

interface Props {
  conversationId: string;
  turn: Turn;
  isLast: boolean;
}

export const TurnView = memo(function TurnView({ conversationId, turn, isLast }: Props) {
  const [only, ...others] = turn.answers;
  return (
    <article className="turn">
      <p className="ml-auto w-fit max-w-[86%] rounded-3xl rounded-br-md bg-mine px-4.5 py-3 wrap-anywhere whitespace-pre-wrap text-on-mine">
        {turn.question}
      </p>
      {others.length > 0 ? (
        <Suspense>
          <ComparisonView conversationId={conversationId} turn={turn} isLast={isLast} />
        </Suspense>
      ) : (
        only && (
          <AnswerView
            conversationId={conversationId}
            turn={turn}
            answer={only}
            name={shortModelName(only.model)}
            isLast={isLast}
          />
        )
      )}
      {isLast && <BoloNews conversationId={conversationId} place="answer" />}
    </article>
  );
});
