import { expect, test } from 'vitest';
import { shortModelName } from './model-name';

test.each([
  ['nvidia/nemotron-super:free', 'nemotron-super'],
  ['accounts/fireworks/models/glm', 'glm'],
  ['gpt-5', 'gpt-5'],
  ['llama3:8b', 'llama3:8b'],
  ['raro/', 'raro/'],
])('%s se enseña como %s', (id, name) => {
  expect(shortModelName(id)).toBe(name);
});
