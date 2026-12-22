import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router';

/** Lleva a cambiar la conexión y recuerda desde dónde, para volver a la misma conversación. */
export function ConnectionLink({ className, children }: { className?: string; children: ReactNode }) {
  const { pathname } = useLocation();
  return (
    <Link to="/conexion" state={{ from: pathname }} className={className}>
      {children}
    </Link>
  );
}
