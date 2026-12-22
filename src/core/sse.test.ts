import { expect, test } from 'vitest';
import { parseSse } from './sse';

test('guarda un evento a medias hasta que llega el resto', () => {
  const first = parseSse('', 'data: {"a":');
  expect(first).toEqual({ pending: 'data: {"a":', events: [] });
  expect(parseSse(first.pending, '1}\n\n')).toEqual({ pending: '', events: ['{"a":1}'] });
});

test('acepta varios eventos juntos, saltos \\r\\n y comentarios', () => {
  const { events } = parseSse('', ': PROCESSING\r\n\r\ndata: uno\r\n\r\ndata: dos\r\n\r\n');
  expect(events).toEqual(['uno', 'dos']);
});

test('un \\r\\n partido entre dos trozos sigue separando eventos', () => {
  const first = parseSse('', 'data: uno\r\n\r');
  expect(parseSse(first.pending, '\ndata: dos\r\n\r\n').events).toEqual(['uno', 'dos']);
});
