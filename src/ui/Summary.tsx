import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { labelledAnswers, usableSummary } from '../core/comparison';
import { costOf, formatCost } from '../core/cost';
import { shortModelName } from '../core/model-name';
import type { Answer, Turn } from '../core/turn';
import { Markdown } from './Markdown';

/** Aparte, para que la app abra antes. Se pide al aparecer el botón: al pulsarlo ya está. */
const loadDialog = () => import('./SummaryDialog');
const SummaryDialog = lazy(() => loadDialog().then((module) => ({ default: module.SummaryDialog })));

/** Resumir cuesta otra llamada: se avisa antes y la persona elige quién lo hace. */
export function SummaryButton({ conversationId, turn }: { conversationId: string; turn: Turn }) {
  const [asking, setAsking] = useState(false);
  useEffect(() => void loadDialog().catch(() => {}), []);
  return (
    <>
      <button type="button" className="chip bg-raised" onClick={() => setAsking(true)}>
        {turn.summary ? 'Repetir el resumen' : 'Resumir en qué coinciden'}
      </button>
      {asking && (
        <Suspense>
          <SummaryDialog conversationId={conversationId} turn={turn} onClose={() => setAsking(false)} />
        </Suspense>
      )}
    </>
  );
}

interface SummaryProps {
  turn: Turn;
  /** Los de `turn.answers`, en el mismo orden. */
  names: string[];
  summary: Answer;
  isLast: boolean;
  /** El botón para repetirlo. */
  children: ReactNode;
}

export function SummaryView({ turn, names, summary, isLast, children }: SummaryProps) {
  const { usage, price } = summary;
  return (
    // Con sitio reservado, crece a la vista en lugar de por debajo del cuadro de texto.
    <div className={isLast ? 'min-h-[50cqh]' : ''}>
      <section aria-label="Resumen" aria-busy={summary.status === 'streaming'} className="panel space-y-3">
        <h2 className="text-base font-semibold">En qué coinciden y en qué no</h2>
        <p className="text-muted">
          {labelledAnswers(turn)
            .map(({ letter, answer }) => `${letter}: ${names[turn.answers.indexOf(answer)]}`)
            .join(' · ')}
        </p>
        {summary.text && <Markdown text={summary.text} />}
        {summary.status === 'streaming' && !summary.text && <p>Comparando las respuestas…</p>}
        {summary.status === 'cancelled' && <p>Resumen cancelado.</p>}
        {summary.cutShort && <p>El modelo llegó a su límite de longitud y dejó el resumen a medias.</p>}
        {summary.status === 'failed' && (
          <p role="alert" className="text-danger">
            {summary.error}
          </p>
        )}
        <p className="text-muted">
          Lo hizo {shortModelName(summary.model)}, y también puede equivocarse.
          {usage && price && ` Costo aproximado: ${formatCost(costOf(price, usage.input, usage.output))}.`}
        </p>
        {summary.status !== 'streaming' && (
          <p className="text-muted">
            {usableSummary(turn)
              ? 'Va con tus próximos mensajes, marcado como resumen.'
              : 'No irá con tus próximos mensajes: no está completo.'}
          </p>
        )}
        {children}
      </section>
      <p role="status" className="sr-only">
        {summary.status === 'done' && 'Resumen terminado.'}
      </p>
    </div>
  );
}
