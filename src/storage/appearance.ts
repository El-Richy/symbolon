/** Preferencias de esta persona en este equipo. El tema lo lee también `public/theme.js`. */
const THEME = 'symbolon:theme';
const MASCOT = 'symbolon:mascot';

/** `null` sigue al sistema. */
export type Theme = 'light' | 'dark' | null;

export interface Appearance {
  theme: Theme;
  mascot: boolean;
}

export const DEFAULT_APPEARANCE: Appearance = { theme: null, mascot: true };

export function readAppearance(): Appearance {
  try {
    const theme = localStorage.getItem(THEME);
    return {
      theme: theme === 'light' || theme === 'dark' ? theme : null,
      mascot: localStorage.getItem(MASCOT) !== 'off',
    };
  } catch {
    return DEFAULT_APPEARANCE;
  }
}

/** Lo que coincide con lo normal no se guarda. */
export function writeAppearance({ theme, mascot }: Appearance): void {
  try {
    if (theme) localStorage.setItem(THEME, theme);
    else localStorage.removeItem(THEME);
    if (mascot) localStorage.removeItem(MASCOT);
    else localStorage.setItem(MASCOT, 'off');
  } catch {
    /* sin permiso: vale hasta cerrar la pestaña */
  }
}
