import { useCallback, useEffect, useRef, useState } from 'react';
import { DEFAULT_CONTEXT_SIZE } from '../core/context';
import type { Price } from '../core/cost';
import { parseProviderUrl } from '../core/url';
import { listModels, type Connection, type Model } from '../providers/client';

/** Un modelo ya elegido antes, con lo que se sabía de él. */
interface Known {
  model: string;
  contextSize: number;
  price: Price | null;
  images: boolean | null;
}

/** Elegir un modelo: la lista del proveedor, el nombre y el tamaño de contexto. */
export function useModelPick(initial = '') {
  const [model, setModel] = useState(initial);
  const [models, setModels] = useState<Model[]>([]);
  /** Solo si la persona lo cambió; si no, se deduce del modelo. */
  const [typedSize, setTypedSize] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const request = useRef<AbortController>(null);
  useEffect(() => () => request.current?.abort(), []);

  const changeModel = useCallback((name: string) => {
    setModel(name);
    setTypedSize(null); // El tamaño es del modelo anterior.
  }, []);

  /** Al cambiar de proveedor: su lista de modelos ya no sirve. */
  const reset = (name = '') => {
    request.current?.abort();
    changeModel(name);
    setModels([]);
    setError('');
  };

  const load = async ({ baseUrl, apiKey }: Connection) => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setError('');
    setLoading(true);
    try {
      const found = await listModels(
        { baseUrl: parseProviderUrl(baseUrl), apiKey: apiKey.trim() },
        controller.signal,
      );
      if (controller.signal.aborted) return;
      setModels(found);
      if (found.length === 0) setError('El proveedor no devolvió ningún modelo. Escribe el nombre a mano.');
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      if (request.current === controller) setLoading(false);
    }
  };

  const name = model.trim();
  const listed = models.find(({ id }) => id === name);

  /** Lo que se guarda al elegirlo. Si la lista no dice algo, vale lo que ya se sabía. */
  const details = (known?: Known) => {
    const saved = known?.model === name ? known : undefined;
    const size = saved?.contextSize ?? listed?.contextSize ?? DEFAULT_CONTEXT_SIZE;
    return {
      model: name,
      contextSize: typedSize ?? String(size),
      price: listed?.price ?? saved?.price ?? null,
      images: listed?.images ?? saved?.images ?? null,
    };
  };

  return { model, changeModel, setTypedSize, models, listed, loading, load, reset, error, setError, details };
}

export type ModelPick = ReturnType<typeof useModelPick>;
