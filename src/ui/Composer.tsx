import {
  useDeferredValue,
  useMemo,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { composerKeyAction } from '../core/composer-key';
import { readDraft, writeDraft } from '../storage/drafts';
import { SendIcon, StopIcon } from './icons';

interface Props {
  /** Cada conversación guarda su propio borrador. */
  draftKey: string;
  /** Devuelve si aceptó el mensaje; si no, el texto se queda en el cuadro. */
  onSend: (text: string) => boolean;
  busy: boolean;
  /** Mientras llega una respuesta, el botón de enviar sirve para cancelarla. */
  onCancel?: (() => void) | undefined;
  /** Encima del cuadro. */
  notice?: ReactNode;
  /** Lo que va delante del cuadro. */
  before?: ReactNode;
  /** Qué costaría enviar este texto. */
  describe?: ((text: string) => string) | undefined;
}

/** En un teléfono, el foco abre el teclado y tapa la respuesta. */
const isTouch = () => window.matchMedia?.('(pointer: coarse)').matches ?? false;

/** Al cambiar de conversación hay que montar otro (con `key`), para que lea su borrador. */
export function Composer({ draftKey, busy, onSend, onCancel, notice, before, describe }: Props) {
  const [text, setText] = useState(() => readDraft(draftKey));

  // Calcularlo recorre la conversación entera: que no frene al escribir.
  const settledText = useDeferredValue(text);
  const cost = useMemo(() => describe?.(settledText), [describe, settledText]);

  const change = (value: string) => {
    setText(value);
    writeDraft(draftKey, value);
  };

  const send = () => {
    if (!onSend(text)) return;
    change('');
    if (isTouch() && document.activeElement instanceof HTMLElement) document.activeElement.blur();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    const { key, shiftKey, nativeEvent, keyCode } = event;
    // Safari ya no avisa de que está componiendo al confirmar con Enter: solo lo delata el código 229.
    const isComposing = nativeEvent.isComposing || keyCode === 229;
    const action = composerKeyAction({ key, shiftKey, isComposing }, busy);
    if (action === 'type') return;
    event.preventDefault();
    if (action === 'send') event.currentTarget.form?.requestSubmit();
  };

  const handleCancel = (event: MouseEvent) => {
    // El segundo toque de un doble clic en Enviar cae ya sobre Cancelar.
    if (event.detail <= 1) onCancel?.();
  };

  return (
    <form
      className="composer"
      data-dock
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
    >
      {notice}
      {before}
      <textarea
        aria-label="Mensaje"
        className="max-h-48 min-h-11 flex-1 resize-none field-sizing-content bg-transparent px-3 py-2.5 outline-none placeholder:text-muted"
        placeholder="Escribe un mensaje"
        // Para los navegadores que aún no ajustan solos el alto al texto.
        rows={Math.min(6, text.split('\n').length)}
        autoFocus={!isTouch()}
        value={text}
        onChange={(event) => change(event.target.value)}
        onKeyDown={handleKeyDown}
      />
      {onCancel ? (
        <button key="cancel" type="button" className="send" aria-label="Cancelar" onClick={handleCancel}>
          <StopIcon />
        </button>
      ) : (
        <button key="send" type="submit" className="send" aria-label="Enviar" disabled={busy || !text.trim()}>
          <SendIcon />
        </button>
      )}
      {cost && <p className="basis-full px-3 pb-1.5 text-sm text-muted">{cost}</p>}
    </form>
  );
}
