import { useState, type FormEvent } from 'react';
import { Navigate } from 'react-router';
import { availableModels, useChatStore } from '../chat/store';
import { MAX_COMPARED } from '../core/comparison';
import type { SavedConnection } from '../storage/db';
import { PROVIDERS } from '../providers/catalog';
import { ConnectionLink } from './ConnectionLink';
import { ModelFields } from './ModelFields';
import { Page } from './Page';
import { useModelPick } from './useModelPick';

const providerName = (baseUrl: string) =>
  PROVIDERS.find((provider) => provider.baseUrl === baseUrl)?.label.replace(' (recomendado)', '') ??
  new URL(baseUrl).host;

export function CompareScreen() {
  const connections = useChatStore((state) => state.connections);
  const comparison = useChatStore((state) => state.comparison);
  const setComparison = useChatStore((state) => state.setComparison);
  const [active, ...others] = availableModels({ connections, comparison });
  if (!active) return <Navigate to="/conexion" replace />;

  const remove = (baseUrl: string, model: string) => {
    const models = comparison.models.filter((one) => one.baseUrl !== baseUrl || one.model !== model);
    setComparison({ on: comparison.on && models.length > 0, models });
  };

  return (
    <Page title="Comparar modelos" className="space-y-6">
      <p className="text-muted">
        Haz la misma pregunta a dos o tres modelos y mira en qué coinciden. Cada uno es una llamada aparte,
        con su propio costo.
      </p>
      <ul className="space-y-2">
        <li className="option justify-between py-2">
          <ModelName {...active} />
          <ConnectionLink>Cambiar</ConnectionLink>
        </li>
        {others.map(({ baseUrl, model }) => (
          <li key={`${baseUrl} ${model}`} className="option justify-between py-2">
            <ModelName baseUrl={baseUrl} model={model} />
            <button
              type="button"
              className="button-quiet"
              aria-label={`Quitar ${model}`}
              onClick={() => remove(baseUrl, model)}
            >
              Quitar
            </button>
          </li>
        ))}
      </ul>
      {others.length > 0 && (
        <label className="option">
          <input
            type="checkbox"
            checked={comparison.on}
            onChange={(event) => setComparison({ ...comparison, on: event.target.checked })}
          />
          Preguntar a todos a la vez
        </label>
      )}
      {others.length + 1 < MAX_COMPARED && <AddModel key={others.length} connections={connections} />}
    </Page>
  );
}

function ModelName({ baseUrl, model }: { baseUrl: string; model: string }) {
  return (
    <span className="min-w-0">
      <span className="block wrap-anywhere">{model}</span>
      <span className="block text-sm text-muted">{providerName(baseUrl)}</span>
    </span>
  );
}

function AddModel({ connections }: { connections: SavedModel[] }) {
  const comparison = useChatStore((state) => state.comparison);
  const setComparison = useChatStore((state) => state.setComparison);
  const [baseUrl, setBaseUrl] = useState(connections[0]!.baseUrl);
  const connection = connections.find((one) => one.baseUrl === baseUrl) ?? connections[0]!;
  const pick = useModelPick();
  const { contextSize, ...details } = pick.details();

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const added = { ...details, baseUrl: connection.baseUrl, contextSize: Number(contextSize) };
    const same = (one: { baseUrl: string; model: string }) =>
      one.baseUrl === added.baseUrl && one.model === added.model;
    if (availableModels({ connections, comparison }).some(same)) {
      pick.setError('Ese modelo ya está en la lista.');
      return;
    }
    setComparison({ on: true, models: [...comparison.models.filter((one) => !same(one)), added] });
  };

  return (
    <form className="space-y-4" onSubmit={handleSubmit}>
      <h2 className="font-semibold">Añadir un modelo</h2>
      {connections.length > 1 && (
        <label className="block space-y-1">
          <span>Proveedor</span>
          <select
            className="field w-full"
            value={connection.baseUrl}
            onChange={(event) => {
              setBaseUrl(event.target.value);
              pick.reset();
            }}
          >
            {connections.map((one) => (
              <option key={one.baseUrl} value={one.baseUrl}>
                {providerName(one.baseUrl)}
              </option>
            ))}
          </select>
        </label>
      )}
      <ModelFields pick={pick} contextSize={contextSize} />
      {pick.error && (
        <p role="alert" className="text-danger">
          {pick.error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="button"
          disabled={pick.loading}
          onClick={() => void pick.load(connection)}
        >
          Cargar modelos
        </button>
        <button type="submit" className="button-primary">
          Añadir
        </button>
      </div>
      <p className="text-sm text-muted">
        Puedes usar cualquier proveedor del que ya guardaste una clave. Para otro, primero{' '}
        <ConnectionLink>conéctalo</ConnectionLink>.
      </p>
    </form>
  );
}

type SavedModel = Omit<SavedConnection, 'usedAt'>;
