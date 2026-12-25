import type { ChatMessage } from '../core/context';
import type { Price } from '../core/cost';
import { ProviderError } from '../core/provider-error';
import { parseSse } from '../core/sse';
import type { Usage } from '../core/turn';
import { isLocalUrl } from '../core/url';

export interface Connection {
  baseUrl: string;
  apiKey: string;
}

export interface Model {
  id: string;
  /** Tokens que admite, si el proveedor lo informa. */
  contextSize: number | null;
  /** Lo que cobra, si el proveedor lo publica. Solo lo hace OpenRouter. */
  price: Price | null;
  /** Si admite imágenes, o `null` si el proveedor no lo dice. Solo lo hace OpenRouter. */
  images: boolean | null;
}

export interface ChatRequest {
  model: string;
  messages: ChatMessage[];
  /** Tope de la respuesta, en tokens. */
  answerTokens: number;
}

export type StreamEvent =
  | { type: 'text'; text: string }
  | { type: 'reasoning'; text: string }
  | { type: 'end'; cutShort: boolean; usage: Usage | null };

/** Un modelo local puede tardar minutos en leer la pregunta antes de la primera palabra. */
function timeLimits(baseUrl: string) {
  return isLocalUrl(baseUrl) ? { connect: 300, idle: 300 } : { connect: 60, idle: 90 };
}

/** Pide una respuesta y la entrega según llega. Termina siempre con `end` o con un error. */
export async function* streamChat(
  connection: Connection,
  { model, messages, answerTokens }: ChatRequest,
  signal: AbortSignal,
): AsyncGenerator<StreamEvent> {
  const limits = timeLimits(connection.baseUrl);
  const watchdog = new Watchdog(signal);
  try {
    watchdog.expectWithin(limits.connect);
    const response = await request(connection, '/chat/completions', watchdog, {
      method: 'POST',
      body: JSON.stringify({
        model,
        messages: messages.map(toWire),
        stream: true,
        ...hostOptions(connection.baseUrl, answerTokens),
      }),
    });
    if (!response.body) throw new ProviderError({ kind: 'incomplete' });

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let pending = '';
    let finishReason: string | null = null;
    let usage: Usage | null = null;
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
        if (event.reasoning) yield { type: 'reasoning', text: event.reasoning };
        if (event.text) yield { type: 'text', text: event.text };
        finishReason = event.finishReason ?? finishReason;
        usage = event.usage ?? usage; // Suele llegar en un último evento, sin texto.
      }
      if (done) break;
    }
    if (!closed && finishReason === null) throw new ProviderError({ kind: 'incomplete' });
    yield { type: 'end', cutShort: finishReason === 'length', usage };
  } finally {
    watchdog.stop();
  }
}

/** Un mensaje con imágenes se manda por partes. Sin ellas, como texto: lo entienden todos. */
function toWire({ role, content, images }: ChatMessage) {
  if (!images?.length) return { role, content };
  const parts = images.map((url) => ({ type: 'image_url', image_url: { url } }));
  return { role, content: [{ type: 'text', text: content }, ...parts] };
}

export async function listModels(connection: Connection, signal: AbortSignal): Promise<Model[]> {
  const watchdog = new Watchdog(signal);
  try {
    watchdog.expectWithin(timeLimits(connection.baseUrl).connect);
    const response = await request(connection, '/models', watchdog);
    const body = (await watchdog.guard(response.json())) as { data?: ListedModel[] } | null;
    return (body?.data ?? [])
      .flatMap((model) =>
        typeof model.id === 'string'
          ? [
              {
                id: model.id,
                contextSize: contextSizeOf(model),
                price: priceOf(model),
                images: imagesOf(model),
              },
            ]
          : [],
      )
      .sort((a, b) => a.id.localeCompare(b.id));
  } finally {
    watchdog.stop();
  }
}

/** El tamaño de contexto no está en el estándar: cada proveedor lo llama a su manera. */
interface ListedModel {
  id?: unknown;
  context_length?: unknown;
  context_window?: unknown;
  max_context_length?: unknown;
  top_provider?: { context_length?: unknown } | null;
  pricing?: { prompt?: unknown; completion?: unknown } | null;
  architecture?: { input_modalities?: unknown } | null;
}

function contextSizeOf(model: ListedModel): number | null {
  const sizes = [
    model.context_length,
    // En OpenRouter, quien sirve el modelo puede admitir menos que el modelo.
    model.top_provider?.context_length,
    model.context_window,
    model.max_context_length,
  ].filter((size) => typeof size === 'number' && size > 0) as number[];
  return sizes.length > 0 ? Math.min(...sizes) : null;
}

/** OpenRouter da dólares por token, como texto. Un negativo significa que el precio varía. */
function priceOf({ pricing }: ListedModel): Price | null {
  const [input, output] = [pricing?.prompt, pricing?.completion].map((price) =>
    typeof price === 'string' && price.trim() ? Number(price) * 1_000_000 : NaN,
  ) as [number, number];
  return input >= 0 && output >= 0 && Number.isFinite(input + output) ? { input, output } : null;
}

function imagesOf({ architecture }: ListedModel): boolean | null {
  const inputs = architecture?.input_modalities;
  return Array.isArray(inputs) ? inputs.includes('image') : null;
}

/** Lo que cambia según el proveedor. */
function hostOptions(baseUrl: string, answerTokens: number) {
  const { hostname } = new URL(baseUrl);
  return {
    // OpenAI cambió el nombre de este parámetro; los demás usan el antiguo.
    ...(hostname === 'api.openai.com'
      ? { max_completion_tokens: answerTokens }
      : { max_tokens: answerTokens }),
    // Solo a quien lo documenta: otro podría rechazar un parámetro que no conoce.
    ...(['api.openai.com', 'api.groq.com'].includes(hostname) && {
      stream_options: { include_usage: true },
    }),
  };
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

interface ReadEvent {
  text: string;
  reasoning: string;
  finishReason: string | null;
  usage: Usage | null;
}

function readEvent(data: string): ReadEvent {
  let event: {
    choices?: { delta?: Record<string, unknown> | null; finish_reason?: string | null }[];
    error?: { code?: unknown };
    usage?: {
      prompt_tokens?: unknown;
      completion_tokens?: unknown;
      completion_tokens_details?: { reasoning_tokens?: unknown } | null;
    } | null;
  };
  try {
    event = JSON.parse(data);
  } catch {
    return { text: '', reasoning: '', finishReason: null, usage: null }; // Un evento mal formado no debe cortar el resto.
  }
  if (event.error) {
    // Un error a mitad de la respuesta llega dentro del stream, con la conexión en 200.
    throw new ProviderError({ kind: 'http', status: Number(event.error.code) || 500, body: data });
  }
  const choice = event.choices?.[0];
  const input = event.usage?.prompt_tokens;
  const output = event.usage?.completion_tokens;
  const reasoningTokens = event.usage?.completion_tokens_details?.reasoning_tokens;
  return {
    text: textOf(choice?.delta?.content),
    // No está en el estándar: OpenRouter lo llama de una forma y DeepSeek o llama.cpp, de otra.
    reasoning: textOf(choice?.delta?.reasoning) || textOf(choice?.delta?.reasoning_content),
    finishReason: choice?.finish_reason ?? null,
    usage:
      typeof input === 'number' && typeof output === 'number'
        ? { input, output, reasoning: typeof reasoningTokens === 'number' ? reasoningTokens : null }
        : null,
  };
}

function textOf(value: unknown): string {
  return typeof value === 'string' ? value : '';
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
