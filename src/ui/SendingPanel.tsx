import { useId, type CSSProperties } from 'react';
import type { Sending } from '../chat/store';
import { formatCount } from '../core/format';
import { SendingIcon } from './icons';

interface Props {
  sending: Sending;
  onChange: (change: Partial<Sending>) => void;
  /** Cuántos recuerdos y archivos hay para esta conversación. Sin ninguno, su interruptor sobra. */
  memories: number;
  files: number;
  /** Lo que ocupan los archivos enteros. */
  fileTokens: number;
}

/** El botón que dice qué acompaña a las preguntas, y deja apagarlo en esta conversación. */
export function SendingPanel({ sending, onChange, memories, files, fileTokens }: Props) {
  const id = useId();
  const withoutMemory = memories > 0 && !sending.memory;
  const withoutFiles = files > 0 && !sending.files;
  const missing = [withoutMemory && 'sin memoria', withoutFiles && 'sin archivos'].filter(Boolean).join(', ');
  const label = `Qué se envía${missing && `: ${missing}`}`;
  // Sin esto, dos paneles compartirían ancla.
  const anchor = `--sending${id.replaceAll(/\W/g, '')}`;

  return (
    <>
      <button
        type="button"
        className="icon-button"
        popoverTarget={id}
        aria-label={label}
        title={label}
        style={{ anchorName: anchor } as CSSProperties}
      >
        <SendingIcon memory={!withoutMemory} files={!withoutFiles} />
      </button>
      <div
        id={id}
        popover="auto"
        role="group"
        aria-labelledby={`${id}-title`}
        className="popover space-y-3"
        style={{ positionAnchor: anchor } as CSSProperties}
      >
        <div>
          <h2 id={`${id}-title`} className="font-semibold">
            Qué se envía
          </h2>
          <p className="text-sm text-muted">Con cada pregunta de esta conversación, desde la siguiente.</p>
        </div>
        {memories > 0 && (
          <Switch
            label="Memoria"
            hint={memories === 1 ? 'Un recuerdo' : `${memories} recuerdos`}
            checked={sending.memory}
            onChange={(memory) => onChange({ memory })}
          />
        )}
        {files > 0 && (
          <Switch
            label="Archivos"
            hint={`${files === 1 ? 'Uno' : files}, de unos ${formatCount(fileTokens)} tokens`}
            checked={sending.files}
            onChange={(files) => onChange({ files })}
          />
        )}
      </div>
    </>
  );
}

interface SwitchProps {
  label: string;
  hint: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

function Switch({ label, hint, checked, onChange }: SwitchProps) {
  const id = useId();
  return (
    <label className="option bg-raised py-2">
      <input
        type="checkbox"
        aria-label={label}
        aria-describedby={id}
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span>
        <span className="block">{label}</span>
        <span id={id} className="block text-sm text-muted">
          {hint}
        </span>
      </span>
    </label>
  );
}
