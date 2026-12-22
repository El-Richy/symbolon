import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { useChatStore } from '../chat/store';
import { parseProviderUrl } from '../core/url';
import { PROVIDERS } from '../providers/catalog';
import { listModels } from '../providers/client';

export function ConnectionScreen() {
  const connections = useChatStore((state) => state.connections);
  const connect = useChatStore((state) => state.connect);
  const forgetConnection = useChatStore((state) => state.forgetConnection);
  const active = connections[0];
  const navigate = useNavigate();
  const location = useLocation();

  const known = PROVIDERS.find((option) => option.baseUrl === active?.baseUrl);
  const [providerId, setProviderId] = useState(active ? (known?.id ?? 'custom') : 'openrouter');
  const provider = PROVIDERS.find((option) => option.id === providerId);
  const [baseUrl, setBaseUrl] = useState(active?.baseUrl ?? provider?.baseUrl ?? '');
  const [apiKey, setApiKey] = useState(active?.apiKey ?? '');
  const [model, setModel] = useState(active?.model ?? '');
  const [models, setModels] = useState<string[]>([]);
  const [error, setError] = useState('');
  const saved = connections.find((connection) => connection.baseUrl === baseUrl);

  // La carga en curso. Cambiar de proveedor o salir de la pantalla la corta.
  const [loading, setLoading] = useState(false);
  const request = useRef<AbortController>(null);
  useEffect(() => () => request.current?.abort(), []);

  const changeProvider = (id: string) => {
    request.current?.abort();
    setProviderId(id);
    const url = PROVIDERS.find((option) => option.id === id)?.baseUrl ?? '';
    const previous = connections.find((connection) => connection.baseUrl === url);
    setBaseUrl(url);
    // La clave es de un proveedor: no debe acabar en otro por cambiar la lista.
    setApiKey(previous?.apiKey ?? '');
    setModel(previous?.model ?? '');
    setModels([]);
    setError('');
  };

  const changeUrl = (url: string) => {
    // Lo mismo si se edita la URL: la clave guardada no viaja a otra dirección.
    if (saved && apiKey === saved.apiKey) setApiKey('');
    setBaseUrl(url);
  };

  const loadModels = async () => {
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

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    try {
      connect({ baseUrl: parseProviderUrl(baseUrl), apiKey: apiKey.trim(), model: model.trim() });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      return;
    }
    // Vuelve a la conversación desde la que se llegó, para poder reintentar ahí.
    void navigate((location.state as { from?: string } | null)?.from ?? '/');
  };

  return (
    <main className="mx-auto max-w-xl space-y-6 p-4">
      <header className="space-y-2">
        <h1 className="text-xl font-semibold">Conecta un modelo</h1>
        <p className="text-muted">
          Symbolon habla directamente con el proveedor que elijas. Tu clave solo se le envía a él. Se guarda
          en este navegador, sin cifrar: no la dejes en un equipo compartido.
        </p>
      </header>
      <form className="space-y-4" onSubmit={handleSubmit}>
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
        <label className="block space-y-1">
          <span>Modelo</span>
          <input
            className="field w-full"
            list="models"
            required
            autoComplete="off"
            value={model}
            onChange={(event) => setModel(event.target.value)}
          />
        </label>
        <datalist id="models">
          {models.map((id) => (
            <option key={id} value={id} />
          ))}
        </datalist>
        <p role="status" className="text-sm text-muted">
          {loading
            ? 'Cargando modelos…'
            : models.length > 0
              ? `${models.length} modelos. Escribe para buscar.`
              : 'Carga la lista, o escribe el nombre del modelo.'}
        </p>
        {error && (
          <p role="alert" className="text-danger">
            {error}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <button type="button" className="button" disabled={loading} onClick={() => void loadModels()}>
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
    </main>
  );
}
