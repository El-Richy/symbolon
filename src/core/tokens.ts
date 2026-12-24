/**
 * Lo que cada mensaje ocupa además de su texto: marcas de inicio, fin y quién habla.
 * Cambia con el modelo, y se nota en los mensajes cortos. Con 4 no alcanzaba: ver la
 * prueba con una conversación real.
 */
const MESSAGE_OVERHEAD = 10;

const PIECES =
  /(?<latin>[\p{Script=Latin}\p{M}]+)|(?<letters>\p{L}+)|(?<digit>\p{N})|(?<space>\s+)|(?<sign>[!-~])|[^]/gu;

/**
 * Estima cuántos tokens ocupa un texto. Cada modelo cuenta a su manera y traer el
 * contador de cada uno pesaría varios megas, así que se calcula por tipo de carácter y
 * tirando a de más: quedarse corto haría que el proveedor rechazara el mensaje.
 *
 * Los números salen de comparar con los contadores de GPT-4, GPT-4o, Llama 3 y Mistral 7B.
 * No vale con dividir la longitud entre una cifra fija: en tablas de números o JSON, casi
 * cada carácter es un token.
 */
export function estimateTokens(text: string): number {
  let total = 0;
  for (const { 0: piece, groups } of text.matchAll(PIECES)) {
    if (groups?.latin) total += byteLength(piece) / 3;
    else if (groups?.letters) total += byteLength(piece) / 2.4;
    else if (groups?.digit || groups?.sign) total += 1;
    else if (groups?.space) total += piece === ' ' ? 0 : 1;
    else total += byteLength(piece) / 1.4; // Emojis y otros símbolos.
  }
  return Math.ceil(total);
}

/** Lo que ocupa un mensaje entero. Sin texto no se envía, así que no ocupa nada. */
export function messageTokens(text: string): number {
  return text ? estimateTokens(text) + MESSAGE_OVERHEAD : 0;
}

const encoder = new TextEncoder();

function byteLength(text: string): number {
  return encoder.encode(text).length;
}
