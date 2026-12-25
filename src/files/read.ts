import { detectKind } from '../core/file-kind';
import { MAX_FILE_CHARS, type ProjectFile } from '../core/project';
import { formatCount } from '../core/format';
import { estimateTokens } from '../core/tokens';

const MAX_BYTES = 20 * 1024 * 1024;
/** Los modelos reducen las imágenes más grandes, así que enviarlas enteras no aporta. */
const MAX_IMAGE_SIDE = 1_280;
/** Cada modelo cuenta las imágenes a su manera. Esta es la fórmula de Claude, de las más altas. */
const PIXELS_PER_TOKEN = 750;

export type ReadFile = Pick<ProjectFile, 'name' | 'kind' | 'content' | 'tokens'>;

/** Un motivo pensado para la persona, no un fallo del programa. */
class UnreadableError extends Error {}

/** Lee un archivo sin que salga del navegador. Si no se puede, el error dice por qué. */
export async function readFile(file: File): Promise<ReadFile> {
  try {
    return await read(file);
  } catch (cause) {
    const why = cause instanceof UnreadableError ? cause.message : 'está dañado o protegido con contraseña.';
    throw new Error(`«${file.name}»: ${why}`, { cause });
  }
}

async function read(file: File): Promise<ReadFile> {
  if (file.size > MAX_BYTES) throw new UnreadableError('pasa de 20 MB.');
  const data = await file.arrayBuffer();
  const kind = detectKind(new Uint8Array(data), file.name);
  if (kind === null)
    throw new UnreadableError(
      'no es un tipo que se pueda leer. Una hoja de cálculo sirve si la guardas como CSV.',
    );
  if (kind === 'image') return { name: file.name, kind, ...(await shrinkImage(file)) };

  const raw =
    kind === 'pdf' ? await pdfText(data) : kind === 'docx' ? await docxText(data) : decodeText(data);
  const content = (kind === 'html' ? htmlText(raw) : raw).replace(/\r\n?/g, '\n').trim();
  if (!content) {
    throw new UnreadableError(
      kind === 'pdf' ? 'no tiene texto. Si es un escaneo, súbelo como imagen.' : 'está vacío.',
    );
  }
  if (content.length > MAX_FILE_CHARS) {
    throw new UnreadableError(`tiene más de ${formatCount(MAX_FILE_CHARS)} caracteres. Divídelo en partes.`);
  }
  return { name: file.name, kind: 'text', content, tokens: estimateTokens(content) };
}

/** Casi todo es UTF-8. Lo que no, suele venir de Excel o de un Windows antiguo. */
function decodeText(data: ArrayBuffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(data);
  } catch {
    return new TextDecoder('windows-1252').decode(data);
  }
}

// Los lectores de PDF y Word pesan más que el resto de la app: se descargan al usarlos.
async function pdfText(data: ArrayBuffer): Promise<string> {
  const [pdfjs, worker] = await Promise.all([
    import('pdfjs-dist/legacy/build/pdf.mjs'),
    import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const task = pdfjs.getDocument({ data });
  try {
    const document = await task.promise;
    const pages: string[] = [];
    for (let number = 1; number <= document.numPages; number++) {
      const { items } = await (await document.getPage(number)).getTextContent();
      pages.push(items.map((item) => ('str' in item ? item.str + (item.hasEOL ? '\n' : '') : '')).join(''));
    }
    return pages.join('\n\n');
  } finally {
    await task.destroy();
  }
}

async function docxText(data: ArrayBuffer): Promise<string> {
  const { default: mammoth } = await import('mammoth');
  return (await mammoth.extractRawText({ arrayBuffer: data })).value;
}

/** El documento se interpreta aparte: ni corre sus scripts ni carga sus imágenes. */
function htmlText(html: string): string {
  const { body } = new DOMParser().parseFromString(html, 'text/html');
  for (const node of body.querySelectorAll('script, style, template, noscript')) node.remove();
  // Sin esto, dos párrafos seguidos quedarían pegados.
  for (const block of body.querySelectorAll('p, div, li, tr, br, h1, h2, h3, h4, h5, h6')) block.after('\n');
  return (body.textContent ?? '').replace(/[ \t]+/g, ' ').replace(/\s*\n\s*\n\s*/g, '\n\n');
}

/** Reduce la imagen y la recodifica, lo que además quita datos ocultos como el lugar de la foto. */
async function shrinkImage(file: Blob): Promise<{ content: string; tokens: number }> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext('2d')!;
  // JPEG no tiene transparencia, y lo transparente saldría negro.
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return {
    content: canvas.toDataURL('image/jpeg', 0.85),
    tokens: Math.ceil((canvas.width * canvas.height) / PIXELS_PER_TOKEN),
  };
}
