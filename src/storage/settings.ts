import { openSymbolonDb, type Comparison } from './db';

export async function loadInstructions(): Promise<string> {
  const saved = await (await openSymbolonDb()).get('settings', 'instructions');
  return typeof saved === 'string' ? saved : '';
}

export async function saveInstructions(text: string): Promise<void> {
  await (await openSymbolonDb()).put('settings', text, 'instructions');
}

export const NO_COMPARISON: Comparison = { on: false, models: [] };

export async function loadComparison(): Promise<Comparison> {
  const saved = await (await openSymbolonDb()).get('settings', 'comparison');
  return typeof saved === 'object' ? saved : NO_COMPARISON;
}

export async function saveComparison(comparison: Comparison): Promise<void> {
  await (await openSymbolonDb()).put('settings', comparison, 'comparison');
}
