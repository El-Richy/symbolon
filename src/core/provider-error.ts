export type ProviderFailure =
  | { kind: 'http'; status: number; body: string }
  | { kind: 'network' }
  | { kind: 'timeout'; seconds: number }
  | { kind: 'incomplete' };

export class ProviderError extends Error {
  readonly failure: ProviderFailure;

  constructor(failure: ProviderFailure, options?: ErrorOptions) {
    super(describeFailure(failure), options);
    this.name = 'ProviderError';
    this.failure = failure;
  }
}

/** Explica el fallo a la persona y, si se puede, qué hacer. */
export function describeFailure(failure: ProviderFailure): string {
  switch (failure.kind) {
    case 'network':
      return (
        'No se pudo conectar con el proveedor. Revisa tu conexión, la URL y la clave: ' +
        'algunos proveedores no dejan leer el motivo cuando la clave es incorrecta.'
      );
    case 'timeout':
      return `El proveedor dejó de responder (${failure.seconds} s sin recibir nada).`;
    case 'incomplete':
      return 'La conexión se cortó antes de que terminara la respuesta.';
    case 'http':
      return describeHttp(failure.status, detailFrom(failure.body));
  }
}

function describeHttp(status: number, detail: string): string {
  const reason = detail ? ` Detalle: ${detail}` : '';
  if (status === 401 || status === 403) return `El proveedor rechazó la clave.${reason}`;
  if (status === 402) return `El proveedor pide pago o la cuenta se quedó sin saldo.${reason}`;
  if (status === 404) return `El modelo o la URL no existen en este proveedor.${reason}`;
  if ([400, 413].includes(status) && /context.{0,3}(length|size|window)/i.test(detail)) {
    return `La conversación no cabe en este modelo. Pon un tamaño de contexto menor en la conexión.${reason}`;
  }
  if (status === 429) return `El proveedor limitó las peticiones. Espera un momento y reintenta.${reason}`;
  if (status >= 500)
    return `El proveedor tiene un problema (error ${status}). Reintenta en un momento.${reason}`;
  return `El proveedor no aceptó la petición (error ${status}).${reason}`;
}

/** Los proveedores ponen el motivo en `error.message`, `message` o `detail`. */
function detailFrom(body: string): string {
  let value: unknown;
  try {
    value = JSON.parse(body);
  } catch {
    return ''; // Suele ser una página HTML de un intermediario: no ayuda a la persona.
  }
  if (Array.isArray(value)) value = value[0]; // Gemini envuelve el error en una lista.
  return messageIn(value).slice(0, 300);
}

function messageIn(value: unknown): string {
  if (typeof value === 'string') return value;
  if (!value || typeof value !== 'object') return '';
  const { error, message, detail } = value as Record<string, unknown>;
  return messageIn(error) || messageIn(message) || messageIn(detail);
}
