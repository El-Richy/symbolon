import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router';

interface Props {
  className?: string;
  title?: string;
  children: ReactNode;
}

/** Lleva a cambiar la conexión y recuerda desde dónde, para volver a la misma conversación. */
export function ConnectionLink({ children, ...link }: Props) {
  const { pathname } = useLocation();
  return (
    <Link to="/conexion" state={{ from: pathname }} {...link}>
      {children}
    </Link>
  );
}
