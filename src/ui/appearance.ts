import { create } from 'zustand';
import { DEFAULT_APPEARANCE, readAppearance, writeAppearance, type Appearance } from '../storage/appearance';

export const useAppearance = create<Appearance>(() => readAppearance());

export function changeAppearance(change: Partial<Appearance>) {
  useAppearance.setState(change);
  const { theme, mascot } = useAppearance.getState();
  writeAppearance({ theme, mascot });
  document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', theme ?? 'light dark');
}

export const resetAppearance = () => changeAppearance(DEFAULT_APPEARANCE);
