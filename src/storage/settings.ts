import { openSymbolonDb } from './db';

export async function loadInstructions(): Promise<string> {
  return (await (await openSymbolonDb()).get('settings', 'instructions')) ?? '';
}

export async function saveInstructions(text: string): Promise<void> {
  await (await openSymbolonDb()).put('settings', text, 'instructions');
}
