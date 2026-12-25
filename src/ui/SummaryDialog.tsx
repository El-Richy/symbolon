import { useState } from 'react';
import { availableModels, composeSummary, useChatStore } from '../chat/store';
import { sentTokens } from '../core/context';
import { estimateCost, formatCost } from '../core/cost';
import { formatCount } from '../core/format';
import type { Turn } from '../core/turn';
import { distinctNames } from '../providers/names';
import { Dialog } from './Dialog';

export function SummaryDialog({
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
