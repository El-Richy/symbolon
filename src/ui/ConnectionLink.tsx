import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useReturn } from './useReturn';

interface Props {
  to?: '/conexion' | '/comparar';
  'aria-label'?: string;
  className?: string;
  title?: string;
  children: ReactNode;
}

/** Lleva a cambiar la conexión o los modelos que se comparan, y recuerda desde dónde, para volver. */
export function ConnectionLink({ to = '/conexion', children, ...link }: Props) {
  const { here } = useReturn();
  return (
    <Link to={to} state={here} {...link}>
      {children}
    </Link>
  );
}
