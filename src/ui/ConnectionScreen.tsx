import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { useChatStore } from '../chat/store';
import { parseProviderUrl } from '../core/url';
import { PROVIDERS } from '../providers/catalog';
import { ModelFields } from './ModelFields';
import { Page } from './Page';
import { useModelPick } from './useModelPick';
import { useReturn } from './useReturn';
import { PlugIcon } from './icons';

export function ConnectionScreen() {
  const connections = useChatStore((state) => state.connections);
  const connect = useChatStore((state) => state.connect);
  const forgetConnection = useChatStore((state) => state.forgetConnection);
  const active = connections[0];
  const navigate = useNavigate();
  const { to, state } = useReturn();

  const known = PROVIDERS.find((option) => option.baseUrl === active?.baseUrl);
  const [providerId, setProviderId] = useState(active ? (known?.id ?? 'custom') : 'openrouter');
  const provider = PROVIDERS.find((option) => option.id === providerId);
  const [baseUrl, setBaseUrl] = useState(active?.baseUrl ?? provider?.baseUrl ?? '');
  const [apiKey, setApiKey] = useState(active?.apiKey ?? '');
  const pick = useModelPick(active?.model);
  const saved = connections.find((connection) => connection.baseUrl === baseUrl);
  const { contextSize, ...details } = pick.details(saved);

  const changeProvider = (id: string) => {
    setProviderId(id);
    const url = PROVIDERS.find((option) => option.id === id)?.baseUrl ?? '';
    const previous = connections.find((connection) => connection.baseUrl === url);
    setBaseUrl(url);
    // La clave es de un proveedor: no debe acabar en otro por cambiar la lista.
    setApiKey(previous?.apiKey ?? '');
    pick.reset(previous?.model);
  };

  const changeUrl = (url: string) => {
    // Lo mismo si se edita la URL: la clave guardada no viaja a otra dirección.
    if (saved && apiKey === saved.apiKey) setApiKey('');
    setBaseUrl(url);
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    try {
      connect({
        ...details,
        baseUrl: parseProviderUrl(baseUrl),
        apiKey: apiKey.trim(),
        contextSize: Number(contextSize),
      });
    } catch (cause) {
      pick.setError(cause instanceof Error ? cause.message : String(cause));
      return;
    }
    // Vuelve a la conversación desde la que se llegó, para poder reintentar ahí.
    void navigate(to, { state });
  };

  return (
    <Page title="Conecta un modelo" icon={<PlugIcon />} back={active !== undefined} className="space-y-4">
      <p className="px-2 text-muted">
        Symbolon habla directamente con el proveedor que elijas. Tu clave solo se le envía a él. Se guarda en
        este navegador, sin cifrar: no la dejes en un equipo compartido.
      </p>
      <form className="card space-y-4" onSubmit={handleSubmit}>
        <label className="block space-y-1">
          <span>Proveedor</span>
          <select
            className="field w-full"
            value={providerId}
            onChange={(event) => changeProvider(event.target.value)}
          >
            {PROVIDERS.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        {providerId === 'custom' && (
          <label className="block space-y-1">
            <span>URL de la API</span>
            <input
              className="field w-full"
              type="url"
              required
              placeholder="http://127.0.0.1:8080/v1"
              value={baseUrl}
              onChange={(event) => changeUrl(event.target.value)}
            />
          </label>
        )}
        <label className="block space-y-1">
          <span>Clave de API</span>
          <input
            className="field w-full"
            type="password"
            autoComplete="off"
            required={providerId !== 'custom'}
            value={apiKey}
            onChange={(event) => setApiKey(event.target.value)}
          />
        </label>
        {provider?.keysUrl && (
          <p className="text-sm">
            <a href={provider.keysUrl} target="_blank" rel="noopener noreferrer">
              Conseguir una clave
            </a>
          </p>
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
            onClick={() => void pick.load({ baseUrl, apiKey })}
          >
            Cargar modelos
          </button>
          <button type="submit" className="button-primary">
            Empezar
          </button>
          {saved && (
            <button
              type="button"
              className="button"
              onClick={() => {
                forgetConnection(saved.baseUrl);
                setApiKey('');
              }}
            >
              Olvidar esta clave
            </button>
          )}
        </div>
      </form>
    </Page>
  );
}
