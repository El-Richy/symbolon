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
      return describeHttp(failure.status, readBody(failure.body), DAILY.test(failure.body));
  }
}

/** Cómo nombran los proveedores un límite que no se repone hasta el día siguiente. */
const DAILY = /per[-_ ]?day|daily|\b(RPD|TPD)\b/i;

function describeHttp(status: number, { detail, upstream }: ErrorBody, daily: boolean): string {
  const reason = detail ? ` Detalle: ${detail}` : '';
  if ([400, 413].includes(status) && /context.{0,3}(length|size|window)/i.test(detail)) {
    return `La conversación no cabe en este modelo. Pon un tamaño de contexto menor en la conexión.${reason}`;
  }
  if ([400, 404, 415, 422].includes(status) && /\bimages?\b|vision|image_url/i.test(detail)) {
    return `Este modelo no admite imágenes. Elige otro, o quítalas del proyecto.${reason}`;
  }
  if (status === 429 && daily) {
    return `Llegaste al límite del día. Prueba con otro modelo o proveedor, o vuelve mañana.${reason}`;
  }
  if (status === 429) return `El proveedor limitó las peticiones. Espera un momento y reintenta.${reason}`;
  if (upstream) {
    return (
      `${upstream}, que sirve este modelo, no respondió bien (error ${status}). ` +
      `Reintenta en un momento o elige otro modelo.${reason}`
    );
  }
  if (status === 401 || status === 403) return `El proveedor rechazó la clave.${reason}`;
  if (status === 402) return `El proveedor pide pago o la cuenta se quedó sin saldo.${reason}`;
  if (status === 404) return `El modelo o la URL no existen en este proveedor.${reason}`;
  if (status >= 500)
    return `El proveedor tiene un problema (error ${status}). Reintenta en un momento.${reason}`;
  return `El proveedor no aceptó la petición (error ${status}).${reason}`;
}

interface ErrorBody {
  /** El motivo, con las palabras del proveedor. */
  detail: string;
  /** Quién falló, si el proveedor es un intermediario como OpenRouter. */
  upstream: string;
}

function readBody(body: string): ErrorBody {
  let value = parseJson(body);
  if (Array.isArray(value)) value = value[0]; // Gemini envuelve el error en una lista.
  const metadata = field(field(value, 'error'), 'metadata');
  const upstream = field(metadata, 'provider_name');
  // El intermediario solo dice «Provider returned error»: el motivo real va en `raw`.
  const raw = field(metadata, 'raw');
  const cause = typeof raw === 'string' ? (parseJson(raw) ?? raw) : raw;
  return {
    detail: (messageIn(cause) || messageIn(value)).slice(0, 300),
    upstream: typeof upstream === 'string' ? upstream : '',
  };
}

/** Lo que no es JSON suele ser una página HTML de error: no ayuda a la persona. */
function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function field(value: unknown, name: string): unknown {
  return value && typeof value === 'object' ? (value as Record<string, unknown>)[name] : undefined;
}

/** Los proveedores ponen el motivo en `error.message`, `message` o `detail`. */
function messageIn(value: unknown): string {
  if (typeof value === 'string') return value.trimStart().startsWith('<') ? '' : value;
  if (!value || typeof value !== 'object') return '';
  return (
    messageIn(field(value, 'error')) ||
    messageIn(field(value, 'message')) ||
    messageIn(field(value, 'detail'))
  );
}
