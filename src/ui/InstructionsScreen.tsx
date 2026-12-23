import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { useChatStore } from '../chat/store';
import { messageTokens } from '../core/tokens';
import { formatCount } from '../core/format';

const MAX_LENGTH = 8_000;

export function InstructionsScreen() {
  const saved = useChatStore((state) => state.instructions);
  const setInstructions = useChatStore((state) => state.setInstructions);
  const [text, setText] = useState(saved);
  const [done, setDone] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setDone(await setInstructions(text));
  };

  return (
    <main className="mx-auto max-w-xl space-y-6 p-4">
      <header className="space-y-2">
        <h1 className="text-xl font-semibold">Instrucciones</h1>
        <p className="text-muted">
          Se envían a cualquier modelo antes de cada mensaje. Sirven para decir cómo quieres que te responda.
          Un cambio vale desde el siguiente mensaje.
        </p>
        <Link to="/">Volver al chat</Link>
      </header>
      <form className="space-y-4" onSubmit={(event) => void handleSubmit(event)}>
        <textarea
          className="field w-full"
          aria-label="Instrucciones generales"
          aria-describedby="instructions-size"
          rows={10}
          maxLength={MAX_LENGTH}
          placeholder="Responde en español y sin rodeos."
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setDone(false);
          }}
        />
        <p id="instructions-size" className="text-sm text-muted">
          {formatCount(text.length)} de {formatCount(MAX_LENGTH)} caracteres, unos{' '}
          {formatCount(messageTokens(text.trim()))} tokens en cada mensaje.
        </p>
        <div className="flex items-center gap-4">
          <button type="submit" className="button-primary">
            Guardar
          </button>
          <p role="status">{done && 'Guardado.'}</p>
        </div>
      </form>
    </main>
  );
}
