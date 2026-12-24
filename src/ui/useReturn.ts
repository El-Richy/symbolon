import { useLocation } from 'react-router';

/** Lo que guarda un enlace a los ajustes: desde dónde se pulsó y a dónde volvía esa pantalla. */
interface ReturnState {
  from: string;
  back: ReturnState | null;
}

export function useReturn() {
  const { pathname, state } = useLocation() as { pathname: string; state: ReturnState | null };
  return {
    /** A dónde volver, y con qué estado para que esa pantalla también sepa volver. */
    to: state?.from ?? '/',
    state: state?.back ?? null,
    /** El estado para un enlace que sale de esta pantalla. */
    here: { from: pathname, back: state } satisfies ReturnState,
  };
}
