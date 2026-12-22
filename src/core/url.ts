/**
 * Normaliza la URL base de un proveedor, sin barras al final. Solo admite https, o
 * http en el propio equipo: por http normal la clave viajaría sin cifrar.
 */
export function parseProviderUrl(value: string): string {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new Error('La URL no es válida. Debe empezar por https://');
  }
  if (url.username || url.password) throw new Error('La URL no puede llevar usuario ni contraseña.');
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && isLocalHost(url.hostname))) {
    throw new Error('La URL debe empezar por https://. Con http:// solo se admite un modelo en este equipo.');
  }
  return `${url.origin}${url.pathname}`.replace(/\/+$/, '');
}

export function isLocalUrl(value: string): boolean {
  return URL.canParse(value) && isLocalHost(new URL(value).hostname);
}

/** Los mismos nombres que permite la política de seguridad del sitio (vite.config.ts). */
function isLocalHost(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1';
}
