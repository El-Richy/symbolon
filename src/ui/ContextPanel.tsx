import { useMemo } from 'react';
import { useChatStore } from '../chat/store';
import { partsOf, sentTokens, type ContextReport, type Part } from '../core/context';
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

const list = new Intl.ListFormat('es');

type Block = 'system' | 'files' | 'conversation' | 'question';

const BLOCK_OF: Record<Part['kind'], Block> = {
  instructions: 'system',
  files: 'files',
  asked: 'conversation',
  answered: 'conversation',
  comparison: 'conversation',
  question: 'question',
};

/** Quién habla en la conversación. En los demás bloques lo dice el título. */
const SPEAKERS: Partial<Record<Part['kind'], string>> = {
  asked: 'Tú',
  answered: 'Modelo',
  comparison: 'De la comparación',
};

/** Tokens a partir de los que un bloque empieza cerrado: si no, los archivos taparían lo demás. */
const LONG = 1_000;

/** Lo que se le mandó al modelo para esta respuesta, según el informe que se guardó con ella. */
export function ContextPanel({ conversationId, turn, answer, report }: Props) {
  const { usage, price } = answer;
  const turns = useChatStore((state) => state.turns[conversationId]) ?? [];
  const loaded = useChatStore((state) => state.files);
  const files = useMemo(() => Object.values(loaded).flat(), [loaded]);
  const parts = partsOf(report, turns, turn.question, files);
  const historyTokens = report.history.reduce((sum, { tokens }) => sum + tokens, 0);
  const sent = sentTokens(report);
  const { memory, instructions, errand } = report;
  const filesTokens = report.files.reduce((sum, { tokens }) => sum + tokens, 0);
  const count = report.history.length;
  const system: BlockInfo = {
    id: 'system',
    title: list.format([
      'Instrucciones',
      ...(memory.texts.length > 0 ? ['memoria'] : []),
      ...(errand.text ? ['encargo de Bolo'] : []),
    ]),
    tokens: instructions.tokens + memory.tokens + errand.tokens,
  };
  const attached: BlockInfo = { id: 'files', title: 'Documentos adjuntos', tokens: filesTokens };
  const conversation: BlockInfo = {
    id: 'conversation',
    title: `Conversación (${count === 1 ? 'un turno' : `${count} turnos`})`,
    tokens: historyTokens,
  };
  const question: BlockInfo = { id: 'question', title: 'Tu mensaje', tokens: report.questionTokens };
  // En el orden en que se enviaron.
  const blocks = (
    report.filesFirst
      ? [system, attached, conversation, question]
      : [system, conversation, attached, question]
  ).filter(({ id }) => parts.some(({ kind }) => BLOCK_OF[kind] === id));
  const rows: [string, number][] = [
    ...blocks.map(({ title, tokens }): [string, number] => [title, tokens]),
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
      <section className="space-y-3">
        <h2 className="font-semibold">Texto enviado, en este orden</h2>
        {blocks.map(({ id, title, tokens }) => (
          <details key={id} data-block={id} open={tokens <= LONG}>
            <summary className="min-h-6 cursor-pointer font-semibold">{title}</summary>
            <div className="mt-1 space-y-2">
              {parts
                .filter(({ kind }) => BLOCK_OF[kind] === id)
                .map((part, index) => (
                  <PartText key={index} part={part} />
                ))}
            </div>
          </details>
        ))}
      </section>
    </div>
  );
}

interface BlockInfo {
  id: Block;
  title: string;
  tokens: number;
}

function PartText({ part: { kind, text, images } }: { part: Part }) {
  const speaker = SPEAKERS[kind];
  return (
    <div>
      {speaker && <p className="text-muted">{speaker}</p>}
      {text && (
        <p data-sent className="wrap-anywhere whitespace-pre-wrap">
          {text}
        </p>
      )}
      {images?.map((image, position) => (
        <img key={position} src={image} alt="Imagen enviada" className="mt-2 max-h-40 rounded-xl" />
      ))}
    </div>
  );
}
