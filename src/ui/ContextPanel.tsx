import { useChatStore } from '../chat/store';
import { messagesOf, sentTokens, type ChatMessage, type ContextReport } from '../core/context';
import type { Answer, Turn } from '../core/turn';
import { Disclosure } from './Disclosure';
import { formatCount } from '../core/format';

interface Props {
  conversationId: string;
  turn: Turn;
  answer: Answer;
  report: ContextReport;
}

/** Lo que se le mandó al modelo para esta respuesta, según el informe que se guardó con ella. */
export function ContextPanel(props: Props) {
  return (
    <Disclosure label="Qué vio el modelo">
      <ContextDetails {...props} />
    </Disclosure>
  );
}

/** Sin esta nota, una respuesta corta con cientos de tokens parece un error. */
function reasoningNote(tokens: number | null, text: string): string {
  if (!tokens) return '';
  return `, de ellos ${formatCount(tokens)} de razonamiento${text ? '' : ' (el texto no está disponible)'}`;
}

const SPEAKERS: Record<ChatMessage['role'], string> = {
  system: 'Instrucciones',
  user: 'Tú',
  assistant: 'Modelo',
};

function ContextDetails({ conversationId, turn, answer, report }: Props) {
  const { usage } = answer;
  const turns = useChatStore((state) => state.turns[conversationId]) ?? [];
  const messages = messagesOf(report, turns, turn.question);
  const historyTokens = report.history.reduce((sum, { tokens }) => sum + tokens, 0);
  const sent = sentTokens(report);
  const rows: [string, number][] = [
    ['Instrucciones generales', report.instructions.tokens],
    [`Turnos anteriores (${report.history.length})`, historyTokens],
    ['Tu mensaje', report.questionTokens],
    ['Reservado para la respuesta', report.answerTokens],
    ['Libre', report.contextSize - report.answerTokens - sent],
  ];

  return (
    <div className="mt-2 space-y-4 rounded-lg border border-line p-4">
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
      </p>
      {report.omitted.length > 0 && (
        <section>
          <h3 className="font-semibold">Turnos que no vio</h3>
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
        <h3 className="font-semibold">Texto enviado</h3>
        <dl className="space-y-2">
          {messages.map(({ role, content }, index) => (
            <div key={index}>
              <dt className="text-muted">{SPEAKERS[role]}</dt>
              <dd className="wrap-anywhere whitespace-pre-wrap">{content}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
