import { fold } from './conversation';
import { estimateTokens } from './tokens';

/** Un texto donde buscar. */
export interface Source {
  /** Sus palabras cuentan en todos los fragmentos. */
  name: string;
  content: string;
}

/** Un trozo de un archivo: desde dónde y hasta dónde, sin copiar el texto. */
export type Range = [start: number, end: number];

export interface Passage<T extends Source> {
  file: T;
  /** Su lugar en el archivo: 0 es el principio. */
  index: number;
  range: Range;
}

/** Caracteres por fragmento: unos párrafos, lo justo para que se entienda solo. */
const PASSAGE_CHARS = 1_200;

/** Dónde cortar, de mejor a peor: entre párrafos, líneas, frases o palabras. */
const BREAKS = ['\n\n', '\n', '. ', ' '];

/** Parte un texto en fragmentos seguidos, sin saltarse nada. */
export function splitPassages(text: string): Range[] {
  const ranges: Range[] = [];
  for (let start = 0; start < text.length;) {
    const end = cutPoint(text, start);
    ranges.push([start, end]);
    start = end;
  }
  return ranges;
}

function cutPoint(text: string, start: number): number {
  const limit = start + PASSAGE_CHARS;
  if (limit >= text.length) return text.length;
  const window = text.slice(start, limit);
  for (const mark of BREAKS) {
    const at = window.lastIndexOf(mark);
    if (at > PASSAGE_CHARS / 3) return start + at + mark.length;
  }
  // Un emoji ocupa dos posiciones: no se parte por la mitad.
  return /[\uD800-\uDBFF]/.test(text[limit - 1]!) ? limit - 1 : limit;
}

interface Indexed extends Passage<Source> {
  /** Cuántas veces sale cada palabra. */
  words: Map<string, number>;
  length: number;
  /** Lo que ocupa, cuando ya se contó. */
  tokens?: number;
}

/** Un archivo no cambia, así que basta con prepararlo una vez. */
const indexed = new WeakMap<Source, Indexed[]>();

function passagesOf<T extends Source>(file: T): (Indexed & Passage<T>)[] {
  let passages = indexed.get(file);
  if (!passages) {
    const name = wordsOf(file.name);
    passages = splitPassages(file.content).map((range, index) => {
      const words = new Map<string, number>();
      const all = wordsOf(file.content.slice(...range));
      for (const word of [...all, ...name]) words.set(word, (words.get(word) ?? 0) + 1);
      return { file, index, range, words, length: all.length };
    });
    indexed.set(file, passages);
  }
  return passages as (Indexed & Passage<T>)[];
}

/**
 * Lo que ocupa un fragmento. Se cuenta una sola vez: leyendo mucho de un documento largo son miles,
 * y el costo se calcula mientras se escribe.
 */
export function passageTokens<T extends Source>({ file, index }: Passage<T>): number {
  const passage = passagesOf(file)[index]!;
  return (passage.tokens ??= estimateTokens(file.content.slice(...passage.range)));
}

/** Lo que pesa la pregunta anterior: «¿y el segundo?» no se entiende sin ella. */
const PREVIOUS_WEIGHT = 0.4;
/** Los que se quedan muy por debajo del mejor coinciden por casualidad. */
const MIN_SCORE = 0.2;

/**
 * Los fragmentos que comparten palabras con la pregunta, del que más al que menos. Es BM25, el
 * método clásico de los buscadores: una palabra vale más cuanto más rara es en los archivos y
 * menos cuanto más largo es el fragmento. Busca palabras, no significados: «coche» no encuentra
 * «automóvil». A cambio no hace falta otra llamada ni descargar un modelo.
 */
export function searchPassages<T extends Source>(
  files: T[],
  question: string,
  previousQuestion = '',
): Passage<T>[] {
  const passages = files.flatMap(passagesOf);
  const wanted = new Map<string, number>();
  for (const word of wordsOf(previousQuestion)) wanted.set(word, PREVIOUS_WEIGHT);
  for (const word of wordsOf(question)) wanted.set(word, 1);

  const rarity = new Map<string, number>();
  for (const [word, weight] of wanted) {
    const having = passages.filter(({ words }) => words.has(word)).length;
    // Lo que está en más de la mitad («de», «que») no ayuda a elegir.
    if (having === 0 || (passages.length > 3 && having > passages.length / 2)) continue;
    rarity.set(word, weight * Math.log(1 + (passages.length - having + 0.5) / (having + 0.5)));
  }

  const average = passages.reduce((sum, { length }) => sum + length, 0) / passages.length || 1;
  const scored = passages.map((passage) => ({ passage, score: score(passage, rarity, average) }));
  const best = Math.max(0, ...scored.map(({ score }) => score));
  if (best === 0) return [];
  return scored
    .filter(({ score }) => score >= best * MIN_SCORE)
    .sort((a, b) => b.score - a.score)
    .map(({ passage: { file, index, range } }) => ({ file, index, range }));
}

function score({ words, length }: Indexed, rarity: Map<string, number>, average: number): number {
  let total = 0;
  for (const [word, value] of rarity) {
    const times = words.get(word) ?? 0;
    total += (value * times * 2.2) / (times + 1.2 * (0.25 + (0.75 * length) / average));
  }
  return total;
}

/** El principio de cada archivo por turnos. Para cuando la pregunta no señala nada: «resúmelo». */
export function openingPassages<T extends Source>(files: T[]): Passage<T>[] {
  return files.flatMap(passagesOf).sort((a, b) => a.index - b.index);
}

/** Las que no dicen de qué se habla, en español y en inglés. */
const FILLER =
  'a al algo ante aqui asi aun cada como con cosa cual cuando cuanto de del desde donde el ella en entre era es esta este esto estoy fue ha hace hacer hago hay he hola la las le lo los mas me mi mis mucho muy nada ni no nos o otra otro para pero poco por porque puede puedo que quien quiero se ser si sin sobre solo son soy su sus tambien te tengo tener tiene todo tu tus un una uso usa usar va voy y ya yo ' +
  'an and are as at be but by can do does for from had has have how i if in is it me my not of on or so that the this to use using was we what when where which who why will with you your';
const filler = new Set(wordsOf(FILLER));

/** Las palabras de un texto que dicen de qué habla. */
export function keywords(text: string): string[] {
  return [...new Set(wordsOf(text))].filter((word) => !filler.has(word));
}

/** Letras a partir de las que un mismo comienzo es la misma palabra: «instalo» e «instalar». */
const ROOT = 5;

/** Cuáles de unas palabras están también en otras, aunque cambie la terminación. */
export function sharedWords(words: string[], others: string[]): string[] {
  return words.filter((word) =>
    others.some((other) => {
      const [short, long] = word.length < other.length ? [word, other] : [other, word];
      return short === long || (short.length >= ROOT && long.startsWith(short));
    }),
  );
}

/** Las palabras de un texto, sin acentos y casi sin plural ni género, para que «facturas» encuentre «factura». */
function wordsOf(text: string): string[] {
  return (fold(text).match(/[\p{L}\p{N}]+/gu) ?? []).map((word) =>
    word.length > 3 ? word.replace(/s$/, '').replace(/[aeo]$/, '') : word,
  );
}
