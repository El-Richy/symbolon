import { useState, type ReactNode } from 'react';

/** Un desplegable cerrado. El contenido se dibuja solo al abrirlo: puede ser muy largo. */
export function Disclosure({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <details className="text-sm" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="w-fit cursor-pointer text-muted">{label}</summary>
      {open && children}
    </details>
  );
}
