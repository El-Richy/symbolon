/** Dólares por cada millón de tokens. */
export interface Price {
  input: number;
  output: number;
}

export interface CostEstimate {
  /** Tokens que se van a enviar, sumando todos los modelos. */
  tokens: number;
  /** Lo más que puede costar: si cada respuesta usa todo el sitio que tiene. */
  max: number;
  /** Cuántos modelos no se sabe cuánto cobran. */
  unknown: number;
}

export interface PlannedCall {
  sent: number;
  answerTokens: number;
  price: Price | null;
}

export function costOf(price: Price, input: number, output: number): number {
  return (price.input * input + price.output * output) / 1_000_000;
}

export function estimateCost(calls: PlannedCall[]): CostEstimate {
  const known = calls.flatMap(({ price, sent, answerTokens }) =>
    price ? [costOf(price, sent, answerTokens)] : [],
  );
  return {
    tokens: calls.reduce((sum, { sent }) => sum + sent, 0),
    max: known.reduce((sum, cost) => sum + cost, 0),
    unknown: calls.length - known.length,
  };
}

// Dos cifras significativas: una respuesta suele costar fracciones de centavo.
const dollars = new Intl.NumberFormat('es', { maximumSignificantDigits: 2 });

/** El espacio no se parte: el precio quedaría en dos líneas. */
export function formatCost(cost: number): string {
  return cost === 0 ? 'gratis' : `US$\u00a0${dollars.format(cost)}`;
}
