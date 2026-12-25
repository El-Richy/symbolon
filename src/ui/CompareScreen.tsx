import { useState, type FormEvent } from 'react';
import { Navigate } from 'react-router';
import { availableModels, useChatStore } from '../chat/store';
import { MAX_COMPARED } from '../core/comparison';
import type { SavedConnection } from '../storage/db';
import { PROVIDERS } from '../providers/catalog';
import { providerName } from '../providers/names';
import { ConnectionLink } from './ConnectionLink';
import { ModelFields } from './ModelFields';
import { Page } from './Page';
import { useModelPick } from './useModelPick';
import { CompareIcon } from './icons';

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
    <Page title="Comparar modelos" icon={<CompareIcon />} className="space-y-4">
      <p className="px-2 text-muted">
        Haz la misma pregunta a dos o tres modelos y mira en qué coinciden. Cada uno es una llamada aparte,
        con su propio costo.
      </p>
      <ul className="space-y-2">
        <li className="option justify-between py-2">
          <ModelName {...active} />
          <ConnectionLink className="button min-h-9 shrink-0 px-4 text-sm">Cambiar</ConnectionLink>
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
  const addModel = useChatStore((state) => state.addModel);
  const [baseUrl, setBaseUrl] = useState(connections[0]!.baseUrl);
  const [newKey, setNewKey] = useState('');
  const saved = connections.find((one) => one.baseUrl === baseUrl);
  const connection = { baseUrl, apiKey: saved?.apiKey ?? newKey.trim() };
  // Los que ya tienen clave y, detrás, los que la necesitan.
  const unsaved = PROVIDERS.filter(
    (one) => one.baseUrl && !connections.some((connection) => connection.baseUrl === one.baseUrl),
  );
  const provider = PROVIDERS.find((one) => one.baseUrl === baseUrl);
  const pick = useModelPick();
  const { contextSize, ...details } = pick.details();

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const repeated = availableModels({ connections, comparison }).some(
      (one) => one.baseUrl === baseUrl && one.model === details.model,
    );
    if (repeated) pick.setError('Ese modelo ya está en la lista.');
    else addModel({ ...details, ...connection, contextSize: Number(contextSize) });
  };

  return (
    <form className="card space-y-4" onSubmit={handleSubmit}>
      <h2 className="font-semibold">Añadir un modelo</h2>
      <label className="block space-y-1">
        <span>Proveedor</span>
        <select
          className="field w-full"
          value={baseUrl}
          onChange={(event) => {
            setBaseUrl(event.target.value);
            setNewKey(''); // La clave es de un proveedor: no debe acabar en otro.
            pick.reset();
          }}
        >
          {connections.map((one) => (
            <option key={one.baseUrl} value={one.baseUrl}>
              {providerName(one.baseUrl)}
            </option>
          ))}
          <optgroup label="Con una clave nueva">
            {unsaved.map((one) => (
              <option key={one.id} value={one.baseUrl}>
                {providerName(one.baseUrl)}
              </option>
            ))}
          </optgroup>
        </select>
      </label>
      {!saved && (
        <>
          <label className="block space-y-1">
            <span>Clave de API</span>
            <input
              className="field w-full"
              type="password"
              autoComplete="off"
              required
              value={newKey}
              onChange={(event) => setNewKey(event.target.value)}
            />
          </label>
          <p className="text-sm text-muted">
            Se guarda en este navegador, sin cifrar.{' '}
            {provider?.keysUrl && (
              <a href={provider.keysUrl} target="_blank" rel="noopener noreferrer">
                Conseguir una clave
              </a>
            )}
          </p>
        </>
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
        Pueden ser del mismo proveedor o de otro. Si el tuyo no está en la lista, primero{' '}
        <ConnectionLink>conéctalo con su dirección</ConnectionLink>.
      </p>
    </form>
  );
}

type SavedModel = Omit<SavedConnection, 'usedAt'>;
