import { useEffect, useId, useRef, type ReactNode } from 'react';

interface Props {
  title: string;
  confirmLabel: string;
  /** Una acción que no se puede deshacer empieza con el foco en Cancelar. */
  destructive?: boolean;
  onConfirm: () => void;
  onClose: () => void;
  children?: ReactNode;
}

/**
 * Diálogo sobre `<dialog>` nativo: el navegador atrapa el foco, cierra con Esc y lo
 * devuelve al botón de origen. Se abre al montarlo.
 */
export function Dialog({ title, confirmLabel, destructive = false, onConfirm, onClose, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      className="m-auto w-[min(28rem,calc(100%-2rem))] rounded-xl border border-line bg-surface p-5 text-ink"
      onClose={() => {
        // En desarrollo, React monta dos veces: el primer cierre llega con el diálogo ya reabierto.
        if (!ref.current?.open) onClose();
      }}
    >
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          onConfirm();
          ref.current?.close();
        }}
      >
        <h1 id={titleId} className="text-lg font-semibold wrap-anywhere">
          {title}
        </h1>
        {children}
        <div className="flex justify-end gap-2">
          <button
            type="button"
            className="button"
            autoFocus={destructive}
            onClick={() => ref.current?.close()}
          >
            Cancelar
          </button>
          <button type="submit" className="button-primary">
            {confirmLabel}
          </button>
        </div>
      </form>
    </dialog>
  );
}
