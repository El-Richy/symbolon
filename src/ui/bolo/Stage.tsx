import { useEffect, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import type { News } from '../../chat/store';
import type { Answer, Turn } from '../../core/turn';
import { useAppearance } from '../appearance';
import { BoloFigure } from './BoloFigure';
import { Director } from './director';

interface Props {
  main: RefObject<HTMLElement | null>;
  flow: RefObject<HTMLElement | null>;
  /** El último turno, y la respuesta en la que hay que fijarse. */
  turn: Turn | undefined;
  answer: Answer | undefined;
  /** Lo que Bolo está contando. */
  saying: News | undefined;
  onTouch: (() => void) | undefined;
}

/** La luz de fondo y Bolo. Solo adorna: sin esto, la app dice lo mismo. */
export function Stage({ main, flow, turn, answer, saying, onTouch }: Props) {
  const mascot = useAppearance((state) => state.mascot);
  // Bolo cambia de capa al moverse. Vive en un nodo propio para que React no lo eche en falta.
  const [figure] = useState(() => {
    const host = document.createElement('div');
    host.className = 'bolo-host';
    return host;
  });
  const lights = useRef<HTMLDivElement>(null);
  const dock = useRef<HTMLDivElement>(null);
  const behind = useRef<HTMLDivElement>(null);
  const director = useRef<Director>(null);

  useEffect(() => {
    if (!main.current || !flow.current || !dock.current || !behind.current || !lights.current) return;
    const current = new Director({
      main: main.current,
      flowLayer: flow.current,
      dockLayer: dock.current,
      behindLayer: behind.current,
      lights: [...lights.current.children] as HTMLElement[],
      figure: mascot ? figure : null,
    });
    director.current = current;
    return () => {
      current.stop();
      figure.remove();
    };
  }, [main, flow, figure, mascot]);

  const turnId = turn?.id;
  useEffect(() => director.current?.follow(answer, turnId), [answer, turnId, mascot]);

  useEffect(() => director.current?.speak(saying), [saying, mascot]);
  useEffect(() => {
    if (director.current) director.current.onTouch = onTouch;
  }, [onTouch, mascot]);

  return (
    <>
      <div ref={lights} className="lights pointer-events-none absolute inset-0 -z-10" aria-hidden="true">
        <div className="light light-wide" />
        <div className="light light-near" />
      </div>
      <div ref={behind} data-behind className="pointer-events-none absolute inset-0 z-5" aria-hidden="true" />
      <div ref={dock} className="pointer-events-none absolute inset-0 z-15" aria-hidden="true" />
      {mascot && createPortal(<BoloFigure />, figure)}
    </>
  );
}
