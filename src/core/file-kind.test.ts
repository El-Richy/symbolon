import { expect, test } from 'vitest';
import { detectKind } from './file-kind';

const bytes = (text: string) => Uint8Array.from(text, (letter) => letter.charCodeAt(0));

test.each([
  ['un PDF aunque se llame .txt', '%PDF-1.7\n', 'a.txt', 'pdf'],
  ['un PNG', '\x89PNG\r\n\x1a\n', 'a.png', 'image'],
  ['un WebP', 'RIFF\0\0\0\0WEBPVP8 ', 'a.webp', 'image'],
  ['un Word', 'PK\x03\x04\0\0', 'a.docx', 'docx'],
  ['código', 'const a = 1;', 'a.ts', 'text'],
  ['una página web', '<p>Hola</p>', 'a.HTML', 'html'],
  ['un .zip', 'PK\x03\x04\0\0', 'a.zip', null],
  ['un programa que se llama .md', 'MZ\0\0', 'a.md', null],
])('reconoce %s', (_, content, name, kind) => {
  expect(detectKind(bytes(content), name)).toBe(kind);
});
