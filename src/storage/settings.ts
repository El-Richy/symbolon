import { openSymbolonDb, type Comparison, type NoteSettings } from './db';

export async function loadInstructions(): Promise<string> {
  const saved = await (await openSymbolonDb()).get('settings', 'instructions');
  return typeof saved === 'string' ? saved : '';
}

export async function saveInstructions(text: string): Promise<void> {
  await (await openSymbolonDb()).put('settings', text, 'instructions');
}

/** Está encendida mientras no se apague: sin recuerdos no envía nada. */
export async function loadMemoryOn(): Promise<boolean> {
  return (await (await openSymbolonDb()).get('settings', 'memory')) !== false;
}

export async function saveMemoryOn(on: boolean): Promise<void> {
  await (await openSymbolonDb()).put('settings', on, 'memory');
}

/** Anotar suma tokens a cada pregunta: empieza apagado. */
export const NO_NOTES: NoteSettings = { on: false, offered: false, quiet: false };

export async function loadNotes(): Promise<NoteSettings> {
  const saved = await (await openSymbolonDb()).get('settings', 'notes');
  return typeof saved === 'object' && 'offered' in saved ? saved : NO_NOTES;
}

export async function saveNotes(notes: NoteSettings): Promise<void> {
  await (await openSymbolonDb()).put('settings', notes, 'notes');
}

export const NO_COMPARISON: Comparison = { on: false, models: [] };

export async function loadComparison(): Promise<Comparison> {
  const saved = await (await openSymbolonDb()).get('settings', 'comparison');
  if (typeof saved !== 'object' || !('models' in saved)) return NO_COMPARISON;
  // Lo guardado antes de la 1.2 no dice si admite imágenes.
  return { ...saved, models: saved.models.map((model) => ({ ...model, images: model.images ?? null })) };
}

export async function saveComparison(comparison: Comparison): Promise<void> {
  await (await openSymbolonDb()).put('settings', comparison, 'comparison');
}
