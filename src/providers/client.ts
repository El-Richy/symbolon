import { ProviderError } from '../core/provider-error';
import { parseSse } from '../core/sse';
import type { ChatMessage } from '../core/turn';
import { isLocalUrl } from '../core/url';

export interface Connection {
  baseUrl: string;
  apiKey: string;
}

export type StreamEvent = { type: 'text'; text: string } | { type: 'end'; cutShort: boolean };

const MAX_ANSWER_TOKENS = 4096;

/** Un modelo local puede tardar minutos en leer la pregunta antes de la primera palabra. */
function timeLimits(baseUrl: string) {
  return isLocalUrl(baseUrl) ? { connect: 300, idle: 300 } : { connect: 60, idle: 90 };
}

/** Pide una respuesta y la entrega según llega. Termina siempre con `end` o con un error. */
export async function* streamChat(
  connection: Connection,
  model: string,
  messages: ChatMessage[],
  signal: AbortSignal,
): AsyncGenerator<StreamEvent> {
  const limits = timeLimits(connection.baseUrl);
  const watchdog = new Watchdog(signal);
  try {
    watchdog.expectWithin(limits.connect);
    const response = await request(connection, '/chat/completions', watchdog, {
      method: 'POST',
      body: JSON.stringify({ model, messages, stream: true, ...answerLimit(connection.baseUrl) }),
    });
    if (!response.body) throw new ProviderError({ kind: 'incomplete' });

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let pending = '';
    let finishReason: string | null = null;
    let closed = false;
    for (;;) {
      watchdog.expectWithin(limits.idle);
      const { done, value } = await watchdog.guard(reader.read());
      const parsed = parseSse(
        pending,
        done ? `${decoder.decode()}\n\n` : decoder.decode(value, { stream: true }),
      );
      pending = parsed.pending;
      for (const data of parsed.events) {
        if (data === '[DONE]') {
          closed = true;
          continue;
        }
        const event = readEvent(data);
        if (event.text) yield { type: 'text', text: event.text };
        finishReason = event.finishReason ?? finishReason;
      }
      if (done) break;
    }
    if (!closed && finishReason === null) throw new ProviderError({ kind: 'incomplete' });
    yield { type: 'end', cutShort: finishReason === 'length' };
  } finally {
    watchdog.stop();
  }
}

export async function listModels(connection: Connection, signal: AbortSignal): Promise<string[]> {
  const watchdog = new Watchdog(signal);
  try {
    watchdog.expectWithin(timeLimits(connection.baseUrl).connect);
    const response = await request(connection, '/models', watchdog);
    const body = (await watchdog.guard(response.json())) as { data?: { id?: unknown }[] } | null;
    const ids = (body?.data ?? []).map((model) => model.id).filter((id) => typeof id === 'string');
    return ids.sort((a, b) => a.localeCompare(b));
  } finally {
    watchdog.stop();
  }
}

/** OpenAI cambió el nombre de este parámetro; los demás proveedores usan el antiguo. */
function answerLimit(baseUrl: string) {
  return new URL(baseUrl).hostname === 'api.openai.com'
    ? { max_completion_tokens: MAX_ANSWER_TOKENS }
    : { max_tokens: MAX_ANSWER_TOKENS };
}

async function request(
  connection: Connection,
  path: string,
  watchdog: Watchdog,
  init: { method?: string; body?: string } = {},
): Promise<Response> {
  const headers = new Headers();
  if (connection.apiKey) headers.set('Authorization', `Bearer ${connection.apiKey}`);
  if (init.body) headers.set('Content-Type', 'application/json');
  const response = await watchdog.guard(
    fetch(connection.baseUrl + path, {
      ...init,
      headers,
      signal: watchdog.signal,
      credentials: 'omit',
      referrerPolicy: 'strict-origin',
    }),
  );
  if (!response.ok) {
    const body = await watchdog.guard(response.text());
    throw new ProviderError({ kind: 'http', status: response.status, body });
  }
  return response;
}

function readEvent(data: string): { text: string; finishReason: string | null } {
  let event: {
    choices?: { delta?: { content?: string | null }; finish_reason?: string | null }[];
    error?: { code?: unknown };
  };
  try {
    event = JSON.parse(data);
  } catch {
    return { text: '', finishReason: null }; // Un evento mal formado no debe cortar el resto.
  }
  if (event.error) {
    // Un error a mitad de la respuesta llega dentro del stream, con la conexión en 200.
    throw new ProviderError({ kind: 'http', status: Number(event.error.code) || 500, body: data });
  }
  const choice = event.choices?.[0];
  return { text: choice?.delta?.content ?? '', finishReason: choice?.finish_reason ?? null };
}

/**
 * Corta la petición si la persona cancela o si pasa demasiado tiempo sin recibir nada,
 * y distingue los dos casos: cancelar no es un error del proveedor.
 */
class Watchdog {
  private readonly controller = new AbortController();
  private readonly userSignal: AbortSignal;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private expiredAfter: number | null = null;

  constructor(userSignal: AbortSignal) {
    this.userSignal = userSignal;
    if (userSignal.aborted) this.controller.abort();
    userSignal.addEventListener('abort', this.abort);
  }

  get signal(): AbortSignal {
    return this.controller.signal;
  }

  /** Vuelve a empezar la cuenta atrás. */
  expectWithin(seconds: number) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.expiredAfter = seconds;
      this.abort();
    }, seconds * 1000);
  }

  /** Espera una operación de red y traduce su fallo. */
  async guard<T>(operation: Promise<T>): Promise<T> {
    try {
      return await operation;
    } catch (cause) {
      if (this.userSignal.aborted) throw new DOMException('Cancelado', 'AbortError');
      if (this.expiredAfter !== null) {
        throw new ProviderError({ kind: 'timeout', seconds: this.expiredAfter }, { cause });
      }
      throw new ProviderError({ kind: 'network' }, { cause });
    }
  }

  stop() {
    clearTimeout(this.timer);
    this.userSignal.removeEventListener('abort', this.abort);
    this.abort();
  }

  private readonly abort = () => this.controller.abort();
}
