import { useRef, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useChatStore, type News } from '../chat/store';
import { memoriesFor } from '../core/memory';
import { useAppearance } from './appearance';
import { errandHint } from './errand-hint';
import { useReturn } from './useReturn';

interface Props {
  conversationId: string;
  /** Con Bolo, en el cuadro de texto. Sin él o en silencio, una línea bajo la respuesta. */
  place: 'dock' | 'answer';
}

/** Lo que Bolo tiene que contar o preguntar, de una cosa en una. */
export function BoloNews({ conversationId, place }: Props) {
  const mascot = useAppearance((state) => state.mascot);
  const quiet = useChatStore((state) => state.notes.quiet) || !mascot;
  const news = useChatStore((state) =>
    state.news.find((one) => one.conversationId === conversationId && (!quiet || 'memory' in one)),
  );
  const box = useRef<HTMLDivElement>(null);
  if (quiet !== (place === 'answer')) return null;

  return (
    <div
      ref={box}
      tabIndex={-1}
      className={`text-sm outline-none ${place === 'dock' ? 'basis-full px-3 empty:absolute' : 'text-muted'}`}
      // Al contestar desaparece el botón pulsado: sin esto, quien usa el teclado perdería su sitio.
      onClick={() => box.current?.focus({ preventScroll: true })}
    >
      {/* Siempre está: un lector de pantalla solo avisa de lo que cambia dentro. */}
      <div role="status">{news && <Told news={news} />}</div>
      {news && <Answers news={news} />}
    </div>
  );
}

function Told({ news }: { news: News }) {
  const projects = useChatStore((state) => state.projects);
  const memories = useChatStore((state) => state.memories);
  const conversations = useChatStore((state) => state.conversations);
  const connections = useChatStore((state) => state.connections);
  const where = (projectId: string | null) => {
    const name = projects.find(({ id }) => id === projectId)?.name;
    return name ? `, solo en ${name}` : '';
  };
  const text = (): ReactNode => {
    switch (news.type) {
      case 'saved':
        return news.before
          ? `Cambié ${quote(news.before.text)} por ${quote(news.memory.text)}.`
          : `Anoté ${quote(news.memory.text)}${where(news.memory.projectId)}.`;
      case 'ask': {
        const old = memories.find(({ id }) => id === news.memory.replaces);
        return old
          ? `¿Cambio ${quote(old.text)} por ${quote(news.memory.text)}?`
          : `¿Me guardo ${quote(news.memory.text)}${where(news.memory.projectId)}?`;
      }
      case 'told':
        return `Le conté al modelo: ${news.texts.slice(0, 2).map(quote).join(' y ')}.`;
      case 'offer':
        return `¿Quieres que anote lo importante que me cuentes y lo use en otras conversaciones? ${errandHint(connections[0])}`;
      case 'full':
        return 'Mi libreta está llena. Borra lo que ya no sirva y sigo anotando.';
      case 'known': {
        const { projectId = null } = conversations.find(({ id }) => id === news.conversationId) ?? {};
        const count = memoriesFor(memories, projectId).length;
        return count === 0
          ? 'Todavía no sé nada de ti.'
          : `Sé ${count === 1 ? 'una cosa' : `${count} cosas`} de ti.`;
      }
    }
  };
  return <p className="pt-1.5 wrap-anywhere">{text()}</p>;
}

function Answers({ news }: { news: News }) {
  const { undoNote, answerNote, setNotes } = useChatStore.getState();
  const { here } = useReturn();
  const buttons: [string, () => void][] =
    news.type === 'saved'
      ? [['Deshacer', () => undoNote(news)]]
      : news.type === 'ask'
        ? [
            ['Sí', () => answerNote(news.memory.id, true)],
            ['No', () => answerNote(news.memory.id, false)],
          ]
        : news.type === 'offer'
          ? [
              ['Sí, anota', () => setNotes({ on: true })],
              ['No', () => setNotes({ on: false })],
            ]
          : [];
  return (
    <div className="-ml-2 flex">
      {buttons.map(([label, act]) => (
        <button
          key={label}
          type="button"
          className="button-quiet min-h-9 font-semibold underline"
          onClick={act}
        >
          {label}
        </button>
      ))}
      {news.type !== 'offer' && (
        <Link to="/memoria" state={here} className="button-quiet inline-flex min-h-9 items-center">
          Ver<span className="sr-only"> la memoria</span>
        </Link>
      )}
    </div>
  );
}

const quote = (text: string) => `«${text}»`;
