import { useDeferredValue } from 'react';
import type { Answer, Turn } from '../core/turn';
import { filesNote } from './files-note';
import { AnswerTools } from './AnswerTools';
import { ConnectionLink } from './ConnectionLink';
import { Markdown } from './Markdown';
import { Strip } from './Strip';

export interface AnswerProps {
  conversationId: string;
  turn: Turn;
  answer: Answer;
  /** El del modelo, corto pero distinto de los demás del turno. */
  name: string;
  /** Solo el último turno se puede reintentar o cambiar: los demás ya tienen conversación detrás. */
  isLast: boolean;
}

export function AnswerView({ conversationId, turn, answer, name, isLast }: AnswerProps) {
  // Si llegan palabras más deprisa de lo que se pueden dibujar, escribir en el cuadro va primero.
  const text = useDeferredValue(answer.text);
  const unseen = answer.context?.omitted.filter(({ reason }) => reason === 'no-space').length ?? 0;
  const withoutOthers = answer.context?.history.some(({ comparison }) => comparison?.others === 'no-space');
  const aboutFiles = filesNote(answer.context?.files ?? []);
  return (
    <div
      role="group"
      aria-label={`Respuesta de ${name}`}
      aria-busy={answer.status === 'streaming'}
      className="space-y-3"
    >
      <Strip answer={answer} name={name} chosen={answer.id === turn.chosenId} />
      {unseen > 0 && (
        <p className="text-sm text-muted">
          {unseen === 1
            ? 'Un turno anterior no cabía y el modelo no lo vio.'
            : `${unseen} turnos anteriores no cabían y el modelo no los vio.`}
        </p>
      )}
      {withoutOthers && (
        <p className="text-sm text-muted">
          Las otras respuestas que quisiste incluir no cabían enteras, y el modelo no vio todas.
        </p>
      )}
      {aboutFiles && <p className="text-sm wrap-anywhere text-muted">{aboutFiles}</p>}
      {text && <Markdown text={text} />}
      {answer.cutShort && (
        <p className="text-sm text-muted">
          El modelo llegó a su límite de longitud y dejó la respuesta a medias.
        </p>
      )}
      {answer.status === 'failed' && (
        <p role="alert" className="text-danger">
          {answer.error} <ConnectionLink>Cambiar la conexión</ConnectionLink>
        </p>
      )}
      <AnswerTools conversationId={conversationId} turn={turn} answer={answer} isLast={isLast} />
    </div>
  );
}
