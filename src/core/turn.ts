export type AnswerStatus = 'streaming' | 'done' | 'cancelled' | 'failed';

export interface Answer {
  id: string;
  model: string;
  text: string;
  status: AnswerStatus;
  /** El modelo llegó a su tope de longitud y dejó la respuesta a medias. */
  cutShort: boolean;
  error: string | null;
}

/** Una pregunta con sus respuestas. Hoy siempre hay una; al comparar modelos habrá varias. */
export interface Turn {
  id: string;
  question: string;
  answers: Answer[];
  /** La respuesta que continúa la conversación. */
  chosenId: string;
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export function chosenAnswer(turn: Turn): Answer | undefined {
  return turn.answers.find((answer) => answer.id === turn.chosenId);
}

export function isBusy(turns: Turn[]): boolean {
  return turns.some((turn) => turn.answers.some((answer) => answer.status === 'streaming'));
}

/**
 * Lo que se manda al modelo: los turnos anteriores, con su respuesta elegida, y la
 * pregunta nueva. Un turno sin respuesta se omite, porque algunos proveedores
 * rechazan dos mensajes seguidos de la persona.
 */
export function buildMessages(previous: Turn[], question: string): ChatMessage[] {
  const history = previous.flatMap((turn): ChatMessage[] => {
    const text = chosenAnswer(turn)?.text;
    if (!text) return [];
    return [
      { role: 'user', content: turn.question },
      { role: 'assistant', content: text },
    ];
  });
  return [...history, { role: 'user', content: question }];
}

/** Al abrir lo guardado, una respuesta que seguía llegando se quedó a medias: nadie la va a terminar. */
export function settleTurn(turn: Turn): Turn {
  return {
    ...turn,
    answers: turn.answers.map((answer) =>
      answer.status === 'streaming' ? { ...answer, status: 'cancelled' } : answer,
    ),
  };
}
