import { shortModelName } from '../core/model-name';
import { PROVIDERS } from './catalog';

export function providerName(baseUrl: string): string {
  const known = PROVIDERS.find((provider) => provider.baseUrl === baseUrl);
  return known ? known.label.replace(' (recomendado)', '') : new URL(baseUrl).host;
}

/**
 * Un nombre corto para cada modelo, en el mismo orden. Si dos quedarían iguales, se distinguen
 * por el proveedor y, si también es el mismo o no se sabe, por el nombre completo.
 */
export function distinctNames(models: { model: string; baseUrl: string | null }[]): string[] {
  return models.map(({ model, baseUrl }) => {
    const name = shortModelName(model);
    const twins = models.filter((other) => shortModelName(other.model) === name);
    if (twins.length === 1) return name;
    const sameProvider = twins.filter((other) => other.baseUrl === baseUrl).length > 1;
    return baseUrl === null || sameProvider ? model : `${name} · ${providerName(baseUrl)}`;
  });
}
