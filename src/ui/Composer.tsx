import { useState, type KeyboardEvent, type MouseEvent } from 'react';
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
}

/** En un teléfono, el foco abre el teclado y tapa la respuesta. */
const isTouch = () => window.matchMedia?.('(pointer: coarse)').matches ?? false;

/** Al cambiar de conversación hay que montar otro (con `key`), para que lea su borrador. */
export function Composer({ draftKey, busy, onSend, onCancel }: Props) {
  const [text, setText] = useState(() => readDraft(draftKey));

  const change = (value: string) => {
    setText(value);
    writeDraft(draftKey, value);
  };

  const send = () => {
    if (!onSend(text)) return;
    change('');
    if (isTouch() && document.activeElement instanceof HTMLElement) document.activeElement.blur();
  };

  const handleKeyDown = (event: KeyboardEvent) => {
    const { key, shiftKey, nativeEvent, keyCode } = event;
    // Safari ya no avisa de que está componiendo al confirmar con Enter: solo lo delata el código 229.
    const isComposing = nativeEvent.isComposing || keyCode === 229;
    const action = composerKeyAction({ key, shiftKey, isComposing }, busy);
    if (action === 'type') return;
    event.preventDefault();
    if (action === 'send') send();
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
    </form>
  );
}
