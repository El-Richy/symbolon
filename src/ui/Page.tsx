import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { BackIcon } from './icons';
import { useReturn } from './useReturn';

interface Props {
  title: string;
  /** Sin conexión todavía no hay chat al que volver. */
  back?: boolean;
  className?: string;
  /** El de su entrada en la barra lateral. */
  icon?: ReactNode;
  children: ReactNode;
}

/** Marco de las pantallas que no son el chat. */
export function Page({ title, back = true, className = '', icon, children }: Props) {
  const { to, state } = useReturn();
  return (
    <main className={`page mx-auto max-w-xl px-4 pt-3 pb-12 ${className}`}>
      <header className={`capsule sticky top-3 z-10 mb-6 flex items-center ${back ? '' : 'pl-4'}`}>
        {back && (
          <Link
            to={to}
            state={state}
            className="icon-button"
            aria-label={to === '/comparar' ? 'Volver' : 'Volver al chat'}
          >
            <BackIcon />
          </Link>
        )}
        <h1 className="flex-1 truncate px-2 font-semibold">{title}</h1>
        {icon && <span className="grid size-11.5 shrink-0 place-items-center text-accent">{icon}</span>}
      </header>
      {children}
    </main>
  );
}
