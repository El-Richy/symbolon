const count = new Intl.NumberFormat('es', { useGrouping: 'always' });

/** Siempre con separador: «1.024», no «1024». */
export function formatCount(value: number): string {
  return count.format(value);
}
