export interface ProviderOption {
  id: string;
  label: string;
  baseUrl: string;
  /** Dónde se consigue la clave. */
  keysUrl?: string;
}

/** Dónde está el intermediario de `deploy/`, si se compiló con él (`npm run build:casa`). */
const NVIDIA_PROXY = import.meta.env.VITE_NVIDIA_PROXY as string | undefined;

/** Proveedores que aceptan llamadas desde el navegador (comprobado el 22 dic 2026, sin clave). */
export const PROVIDERS: ProviderOption[] = [
  {
    id: 'openrouter',
    label: 'OpenRouter (recomendado)',
    baseUrl: 'https://openrouter.ai/api/v1',
    keysUrl: 'https://openrouter.ai/settings/keys',
  },
  {
    id: 'openai',
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    keysUrl: 'https://platform.openai.com/api-keys',
  },
  {
    id: 'gemini',
    label: 'Google Gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    keysUrl: 'https://aistudio.google.com/apikey',
  },
  {
    id: 'groq',
    label: 'Groq',
    baseUrl: 'https://api.groq.com/openai/v1',
    keysUrl: 'https://console.groq.com/keys',
  },
  {
    id: 'mistral',
    label: 'Mistral',
    baseUrl: 'https://api.mistral.ai/v1',
    keysUrl: 'https://console.mistral.ai/api-keys',
  },
  {
    id: 'deepseek',
    label: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com',
    keysUrl: 'https://platform.deepseek.com/api_keys',
  },
  {
    id: 'cerebras',
    label: 'Cerebras',
    baseUrl: 'https://api.cerebras.ai/v1',
    keysUrl: 'https://cloud.cerebras.ai',
  },
  // NVIDIA no deja llamarla desde un navegador: solo aparece en una copia con intermediario.
  ...(NVIDIA_PROXY
    ? [
        {
          id: 'nvidia',
          label: 'NVIDIA NIM (por tu servidor)',
          baseUrl: new URL(NVIDIA_PROXY, document.baseURI).href,
          keysUrl: 'https://build.nvidia.com/settings/api-keys',
        },
      ]
    : []),
  { id: 'custom', label: 'Otro, o un modelo en este equipo', baseUrl: '' },
];
