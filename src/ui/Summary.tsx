import { useState, type ReactNode } from 'react';
import { availableModels, composeSummary, useChatStore } from '../chat/store';
import { labelledAnswers, usableSummary } from '../core/comparison';
import { sentTokens } from '../core/context';
import { costOf, estimateCost, formatCost } from '../core/cost';
import { formatCount } from '../core/format';
import { shortModelName } from '../core/model-name';
import type { Answer, Turn } from '../core/turn';
import { distinctNames } from '../providers/names';
import { Dialog } from './Dialog';
import { Markdown } from './Markdown';

/** Resumir cuesta otra llamada: se avisa antes y la persona elige quién lo hace. */
export function SummaryButton({ conversationId, turn }: { conversationId: string; turn: Turn }) {
  const [asking, setAsking] = useState(false);
  return (
    <>
      <button type="button" className="chip bg-raised" onClick={() => setAsking(true)}>
        {turn.summary ? 'Repetir el resumen' : 'Resumir en qué coinciden'}
      </button>
      {asking && (
        <SummaryDialog conversationId={conversationId} turn={turn} onClose={() => setAsking(false)} />
      )}
    </>
  );
}

function SummaryDialog({
  conversationId,
  turn,
  onClose,
}: {
  conversationId: string;
  turn: Turn;
  onClose: () => void;
}) {
  const connections = useChatStore((state) => state.connections);
  const comparison = useChatStore((state) => state.comparison);
  const summarize = useChatStore((state) => state.summarize);
  const models = availableModels({ connections, comparison });
  const [index, setIndex] = useState(0);
  const names = distinctNames(models);
  const active = models[index] ?? models[0];
  const composed = active && composeSummary(turn, active);

  return (
    <Dialog
      title="Resumir en qué coinciden y en qué no"
      confirmLabel="Resumir"
      onConfirm={() => active && summarize(conversationId, active)}
      onClose={onClose}
    >
      <p>
        Es una llamada más. El modelo recibe las respuestas como A, B y C, sin saber de quién son, para que no
        favorezca a ninguna por su nombre.
      </p>
      <label className="block space-y-1">
        <span>Quién lo hace</span>
        <select
          className="field w-full"
          value={index}
          onChange={(event) => setIndex(Number(event.target.value))}
        >
          {models.map(({ baseUrl, model }, position) => (
            <option key={`${baseUrl} ${model}`} value={position}>
              {names[position]}
            </option>
          ))}
        </select>
      </label>
      {composed && (
        <p className="text-sm text-muted">
          {composed.fits
            ? describeCall({
                sent: sentTokens(composed.report),
                answerTokens: composed.report.answerTokens,
                price: active.price,
              })
            : 'Las respuestas no caben en este modelo. Elige otro con más contexto.'}
        </p>
      )}
    </Dialog>
  );
}

function describeCall(call: Parameters<typeof estimateCost>[0][number]): string {
  const { tokens, max, unknown } = estimateCost([call]);
  const price = unknown
    ? 'No se sabe cuánto cobra'
    : max === 0
      ? 'Es gratis'
      : `Como mucho, ${formatCost(max)}`;
  return `Se envían unos ${formatCount(tokens)} tokens. ${price}.`;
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
