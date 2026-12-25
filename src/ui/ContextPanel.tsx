import { useMemo } from 'react';
import { useChatStore } from '../chat/store';
import { messagesOf, sentTokens, type ChatMessage, type ContextReport } from '../core/context';
import type { Answer, Turn } from '../core/turn';
import { costOf, formatCost } from '../core/cost';
import { formatCount } from '../core/format';
import { describeSent } from './files-note';

interface Props {
  conversationId: string;
  turn: Turn;
  answer: Answer;
  report: ContextReport;
}

/** Sin esta nota, una respuesta corta con cientos de tokens parece un error. */
function reasoningNote(tokens: number | null, text: string): string {
  if (!tokens) return '';
  return `, de ellos ${formatCount(tokens)} de razonamiento${text ? '' : ' (el texto no está disponible)'}`;
}

const SPEAKERS: Record<ChatMessage['role'], string> = {
  system: 'Instrucciones y memoria',
  user: 'Tú',
  assistant: 'Modelo',
};

/** Lo que se le mandó al modelo para esta respuesta, según el informe que se guardó con ella. */
export function ContextPanel({ conversationId, turn, answer, report }: Props) {
  const { usage, price } = answer;
  const turns = useChatStore((state) => state.turns[conversationId]) ?? [];
  const loaded = useChatStore((state) => state.files);
  const files = useMemo(() => Object.values(loaded).flat(), [loaded]);
  const messages = messagesOf(report, turns, turn.question, files);
  const historyTokens = report.history.reduce((sum, { tokens }) => sum + tokens, 0);
  const sent = sentTokens(report);
  const { memory } = report;
  const rows: [string, number][] = [
    ['Instrucciones', report.instructions.tokens],
    ...(memory.texts.length > 0
      ? [[`Recuerdos (${memory.texts.length})`, memory.tokens] as [string, number]]
      : []),
    [`Turnos anteriores (${report.history.length})`, historyTokens],
    ...(report.files.length > 0
      ? [['Archivos', report.files.reduce((sum, { tokens }) => sum + tokens, 0)] as [string, number]]
      : []),
    ['Tu mensaje', report.questionTokens],
    ['Reservado para la respuesta', report.answerTokens],
    ['Libre', report.contextSize - report.answerTokens - sent],
  ];

  return (
    <div className="space-y-4">
      <table className="w-full max-w-md">
        <caption className="pb-2 text-left text-muted">Reparto en tokens estimados</caption>
        <tbody>
          {rows.map(([label, tokens]) => (
            <tr key={label} className="border-b border-line">
              <th scope="row" className="py-1 text-left font-normal">
                {label}
              </th>
              <td className="py-1 text-right tabular-nums">{formatCount(tokens)}</td>
            </tr>
          ))}
          <tr>
            <th scope="row" className="py-1 text-left">
              Total del modelo
            </th>
            <td className="py-1 text-right font-semibold tabular-nums">{formatCount(report.contextSize)}</td>
          </tr>
        </tbody>
      </table>
      <p>
        {usage
          ? `Enviado: ${formatCount(sent)} estimados; el proveedor contó ${formatCount(usage.input)}. ` +
            `Respuesta: ${formatCount(usage.output)}${reasoningNote(usage.reasoning, answer.reasoning)}.`
          : `Enviado: ${formatCount(sent)} estimados. El proveedor no dio la cuenta real.`}
        {usage && price && ` Costo aproximado: ${formatCost(costOf(price, usage.input, usage.output))}.`}
      </p>
      {memory.left > 0 && (
        <p>
          {memory.left === 1 ? 'Un recuerdo no cabía' : `${memory.left} recuerdos no cabían`} y no se
          enviaron.
        </p>
      )}
      {report.files.length > 0 && (
        <section>
          <h2 className="font-semibold">Archivos del proyecto</h2>
          <ul className="list-disc pl-5">
            {report.files.map((file) => (
              <li key={file.fileId} className="wrap-anywhere">
                {file.name}: {describeSent(file, files.find(({ id }) => id === file.fileId)?.content.length)}
              </li>
            ))}
          </ul>
        </section>
      )}
      {report.omitted.length > 0 && (
        <section>
          <h2 className="font-semibold">Turnos que no vio</h2>
          <ul className="list-disc pl-5">
            {report.omitted.map(({ turnId, reason }) => (
              <li key={turnId}>
                <span className="line-clamp-1 wrap-anywhere">
                  {reason === 'no-space' ? 'No cabía' : 'No tuvo respuesta'}:{' '}
                  {turns.find(({ id }) => id === turnId)?.question}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="space-y-2">
        <h2 className="font-semibold">Texto enviado</h2>
        <dl className="space-y-2">
          {messages.map(({ role, content, images }, index) => (
            <div key={index}>
              <dt className="text-muted">{SPEAKERS[role]}</dt>
              <dd className="wrap-anywhere whitespace-pre-wrap">{content}</dd>
              {images?.map((image, position) => (
                <img key={position} src={image} alt="Imagen enviada" className="mt-2 max-h-40 rounded-xl" />
              ))}
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
