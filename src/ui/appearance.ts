import { create } from 'zustand';
import { DEFAULT_APPEARANCE, readAppearance, writeAppearance, type Appearance } from '../storage/appearance';

/** El color de la barra del navegador en el teléfono. */
const BAR = { light: '#f7feff', dark: '#000f1b' };

export const useAppearance = create<Appearance>(() => readAppearance());

export function changeAppearance(change: Partial<Appearance>) {
  useAppearance.setState(change);
  const { theme, mascot } = useAppearance.getState();
  writeAppearance({ theme, mascot });
  applyTheme();
}

/** Al cargar ya lo hizo `public/theme.js`, menos la barra del navegador. */
export function applyTheme() {
  const { theme } = useAppearance.getState();
  document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', theme ?? 'light dark');
  for (const bar of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    bar.content = BAR[theme ?? (bar.media.includes('dark') ? 'dark' : 'light')];
  }
}

export const resetAppearance = () => changeAppearance(DEFAULT_APPEARANCE);
