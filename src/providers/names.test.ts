import { expect, test } from 'vitest';
import { distinctNames } from './names';

const openrouter = 'https://openrouter.ai/api/v1';
const groq = 'https://api.groq.com/openai/v1';

test.each([
  [
    'distintos',
    [
      ['a/uno', openrouter],
      ['a/dos', openrouter],
    ],
    ['uno', 'dos'],
  ],
  [
    'el mismo en dos proveedores',
    [
      ['openai/oss', openrouter],
      ['openai/oss', groq],
    ],
    ['oss · OpenRouter', 'oss · Groq'],
  ],
  [
    'el gratis y el de pago',
    [
      ['a/uno:free', openrouter],
      ['a/uno', openrouter],
    ],
    ['a/uno:free', 'a/uno'],
  ],
  [
    'sin saber el proveedor',
    [
      ['a/uno', null],
      ['b/uno', groq],
    ],
    ['a/uno', 'uno · Groq'],
  ],
  [
    'un proveedor fuera de la lista',
    [
      ['uno', 'http://127.0.0.1:8080/v1'],
      ['uno', groq],
    ],
    ['uno · 127.0.0.1:8080', 'uno · Groq'],
  ],
] as [string, [string, string | null][], string[]][])('nombra modelos: %s', (_, models, names) => {
  expect(distinctNames(models.map(([model, baseUrl]) => ({ model, baseUrl })))).toEqual(names);
});
