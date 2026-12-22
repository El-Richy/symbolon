import { useState, type KeyboardEvent } from 'react';
import { composerKeyAction } from '../core/composer-key';
import { readDraft, writeDraft } from '../storage/drafts';

interface Props {
  /** Cada conversación guarda su propio borrador. */
  draftKey: string;
  busy: boolean;
  /** Devuelve si aceptó el mensaje; si no, el texto se queda en el cuadro. */
  onSend: (text: string) => boolean;
}

/** Al cambiar de conversación hay que montar otro (con `key`), para que lea su borrador. */
export function Composer({ draftKey, busy, onSend }: Props) {
  const [text, setText] = useState(() => readDraft(draftKey));

  const change = (value: string) => {
    setText(value);
    writeDraft(draftKey, value);
  };

  const send = () => {
    if (onSend(text)) change('');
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

  return (
    <form
      className="flex items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
    >
      <textarea
        aria-label="Mensaje"
        className="field max-h-48 min-h-12 flex-1 resize-none field-sizing-content"
        placeholder="Escribe un mensaje…"
        rows={1}
        autoFocus
        value={text}
        onChange={(event) => change(event.target.value)}
        onKeyDown={handleKeyDown}
      />
      <button type="submit" className="button-primary h-12" disabled={busy || !text.trim()}>
        Enviar
      </button>
    </form>
  );
}
