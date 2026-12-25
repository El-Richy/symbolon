import { readFileSync } from 'node:fs';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/**
 * Política de seguridad del sitio. La clave vive en el navegador, así que lo importante
 * es que no pueda correr ningún script ajeno. Las imágenes remotas se bloquean para que
 * una respuesta no pueda sacar datos en una URL.
 */
const POLICY = [
  "default-src 'self'",
  "img-src 'self' data: blob:",
  // Cualquier proveedor por https, y un modelo en el propio equipo (ver core/url.ts).
  "connect-src 'self' https: http://localhost:* http://127.0.0.1:*",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

/** Lo que no se puede poner en un <meta>. Lo leen Cloudflare Pages y Netlify. */
const HEADERS = `/*
  Content-Security-Policy: frame-ancestors 'none'
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), geolocation=(), microphone=()
`;

function security(): Plugin {
  return {
    name: 'security',
    apply: 'build',
    transformIndexHtml: () => [
      {
        tag: 'meta',
        attrs: { 'http-equiv': 'Content-Security-Policy', content: POLICY },
        injectTo: 'head-prepend',
      },
    ],
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: '_headers', source: HEADERS });
    },
  };
}

const LICENSES = 'licencias.txt';

/** Vite reúne las licencias del JavaScript. Faltan las de lo que acaba en el CSS. */
function styleLicenses(): Plugin {
  return {
    name: 'style-licenses',
    apply: 'build',
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        const file = bundle[LICENSES];
        if (file?.type !== 'asset') throw new Error(`Vite no generó ${LICENSES}`);
        for (const name of ['tailwindcss', '@fontsource-variable/schibsted-grotesk']) {
          file.source += `\n## ${name}\n\n${readFileSync(`node_modules/${name}/LICENSE`, 'utf8')}`;
        }
      },
    },
  };
}

export default defineConfig({
  // Rutas relativas: el sitio funciona en la raíz de un dominio o en una subcarpeta.
  base: './',
  plugins: [react(), tailwindcss(), security(), styleLicenses()],
  build: { license: { fileName: LICENSES } },
  server: { host: '127.0.0.1', port: 8110, strictPort: true },
  preview: { host: '127.0.0.1', port: 8164, strictPort: true },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}', 'deploy/*.test.ts'],
    setupFiles: ['src/test-setup.ts'],
  },
});
