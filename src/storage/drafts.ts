/**
 * Lo que se está escribiendo en cada conversación. Va en localStorage porque se lee y se
 * guarda al momento, en cada tecla. Si falla, solo se pierde el borrador al recargar.
 */
const PREFIX = 'symbolon:draft:';

export function readDraft(key: string): string {
  try {
    return localStorage.getItem(PREFIX + key) ?? '';
  } catch {
    return '';
  }
}

export function writeDraft(key: string, text: string): void {
  try {
    if (text) localStorage.setItem(PREFIX + key, text);
    else localStorage.removeItem(PREFIX + key);
  } catch {
    /* sin espacio o sin permiso: el texto sigue en pantalla */
  }
}

export function clearDrafts(): void {
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(PREFIX)) localStorage.removeItem(key);
    }
  } catch {
    /* sin permiso: tampoco se guardó nada */
  }
}
