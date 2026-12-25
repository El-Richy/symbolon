import { Fragment, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useChatStore, type News } from '../chat/store';
import { memoriesFor } from '../core/memory';
import { useAppearance } from './appearance';
import { errandHint } from './errand-hint';
import { CloseIcon } from './icons';
import { useReturn } from './useReturn';

interface Props {
  conversationId: string;
  /** Con Bolo, en el cuadro de texto. Sin él o en silencio, una línea bajo la respuesta. */
  place: 'dock' | 'answer';
}

/** Lo que tarda el globo en recogerse (ver `.bubble` en index.css). */
const CLOSING = 200;

/**
 * Lo que Bolo tiene que contar o preguntar, de una cosa en una. Con él a la vista, sale en un
 * globo a su lado.
 */
export function BoloNews({ conversationId, place }: Props) {
  const mascot = useAppearance((state) => state.mascot);
  const quiet = useChatStore((state) => state.notes.quiet) || !mascot;
  const news = useChatStore((state) =>
    state.news.find((one) => one.conversationId === conversationId && (!quiet || 'memory' in one)),
  );
  const words = useWords(news);
  const box = useRef<HTMLDivElement>(null);

  /** Lo último que se dijo, para que el globo no se vacíe mientras se recoge. */
  const [said, setSaid] = useState<{ news: News; words: string }>();
  if (news && words && (said?.news !== news || said.words !== words)) setSaid({ news, words });
  useEffect(() => {
    if (news || !said) return;
    const timer = setTimeout(() => setSaid(undefined), CLOSING);
    return () => clearTimeout(timer);
  }, [news, said]);

  if (quiet !== (place === 'answer')) return null;
  const bubble = place === 'dock';
  const shown = news && words ? { news, words } : bubble ? said : undefined;

  return (
    <div
      ref={box}
      tabIndex={-1}
      className={bubble ? 'bubble' : 'text-sm text-muted outline-none'}
      data-open={(bubble && news !== undefined) || undefined}
      // Al contestar desaparece el botón pulsado: sin esto, quien usa el teclado perdería su sitio.
      onClick={() => box.current?.focus({ preventScroll: true })}
    >
      {bubble && <Tail />}
      {/* Siempre está: un lector de pantalla solo avisa de lo que cambia dentro. */}
      <div role="status">
        {shown && (
          <p key={shown.words} className={`wrap-anywhere ${bubble ? '' : 'pt-1.5'}`}>
            {bubble ? <Spoken words={shown.words} /> : shown.words}
          </p>
        )}
      </div>
      {shown && <Answers news={shown.news} bubble={bubble} closing={!news} />}
      {/* Lo que no pide respuesta se va solo: cuenta mientras se ve (ver `.bubble-time`). */}
      {bubble && news && news.type !== 'ask' && news.type !== 'offer' && (
        <span
          key={words}
          className="bubble-time"
          aria-hidden="true"
          onAnimationEnd={() => useChatStore.getState().closeNews(news)}
        />
      )}
    </div>
  );
}

/** La punta del globo, que señala a la boca de Bolo. */
function Tail() {
  return (
    <svg className="bubble-tail" viewBox="0 0 14 18" width="14" height="18" aria-hidden="true">
      <path d="M14 1C12 9 7 14 1 16c5 1.5 9.5 1 13-1" />
    </svg>
  );
}

/** Las palabras salen una detrás de otra, al compás de su boca. */
function Spoken({ words }: { words: string }) {
  return words.split(' ').map((word, index) => (
    <Fragment key={index}>
      {index > 0 && ' '}
      <span className="word" style={{ animationDelay: `${Math.min(index * 55, 1500) + 150}ms` }}>
        {word}
      </span>
    </Fragment>
  ));
}

function useWords(news: News | undefined): string | undefined {
  const projects = useChatStore((state) => state.projects);
  const memories = useChatStore((state) => state.memories);
  const conversations = useChatStore((state) => state.conversations);
  const connections = useChatStore((state) => state.connections);
  const where = (projectId: string | null) => {
    const name = projects.find(({ id }) => id === projectId)?.name;
    return name ? `, solo en ${name}` : '';
  };
  switch (news?.type) {
    case undefined:
      return undefined;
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
}

function Answers({ news, bubble, closing }: { news: News; bubble: boolean; closing: boolean }) {
  const { undoNote, answerNote, setNotes, closeNews } = useChatStore.getState();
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
    <div className={bubble ? 'bubble-answers' : '-ml-2 flex'} inert={closing}>
      {buttons.map(([label, act]) => (
        <button
          key={label}
          type="button"
          className={bubble ? 'bubble-button' : 'button-quiet min-h-9 font-semibold underline'}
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
      <button
        type="button"
        className={bubble ? 'bubble-close' : 'button-quiet grid size-9 place-items-center'}
        aria-label="Cerrar"
        onClick={() => closeNews(news)}
      >
        <CloseIcon />
      </button>
    </div>
  );
}

const quote = (text: string) => `«${text}»`;
