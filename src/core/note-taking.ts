import { cleanMemory, findSame, inScope, MAX_MEMORY, plain, type Memory } from './memory';
import { keywords, sharedWords } from './passages';
import { messageTokens } from './tokens';

/** Lo que se le pide al modelo además de responder, tal como se envió. */
export interface Errand {
  text: string;
  tokens: number;
}

export const NO_ERRAND: Errand = { text: '', tokens: 0 };

const OPEN = '<bolo>';
const CLOSE = '</bolo>';

/** Con más, suele estar apuntando la conversación y no lo importante. */
const MAX_NOTES = 2;
/** Un mensaje más largo suele traer texto pegado, que puede ser de otro o llevar órdenes escondidas. */
const MAX_OWN_WORDS = 2_000;

/**
 * El encargo de anotar. Va en la misma petición que la pregunta, así que no cuesta otra llamada y
 * sirve con cualquier modelo: solo tiene que saber escribir texto. Es corto y pide una línea con
 * barras, no JSON: con uno de 2.000 millones de parámetros, un encargo más detallado acababa
 * mezclado con la respuesta.
 */
export function errandFor({ inProject, hasMemories }: { inProject: boolean; hasMemories: boolean }): Errand {
  const text = [
    `Tu tarea es responder al mensaje de la persona, como siempre.

Solo si en ese mensaje cuenta algo de sí misma que sirva en otras conversaciones (qué sistema usa, en qué trabaja, qué prefiere), añade al final de tu respuesta una última línea como esta:

${OPEN}tipo | el dato en una frase corta, en primera persona y en su idioma | sus palabras exactas | temas${CLOSE}

Ejemplos de esa última línea:
${OPEN}dato | Uso Linux Mint | uso linux mint | instalar, programas, sistema${CLOSE}
${OPEN}preferencia | Prefiero respuestas cortas | no te enrolles tanto | respuestas, explicar${CLOSE}

El tipo es "dato" si es estable; "pedido" si pide que lo recuerdes; "preferencia" si es un gusto o puede cambiar pronto; "delicado" si es de salud, dinero, religión, política, vida íntima o de otra persona, aunque lo pida. Los temas son palabras de preguntas en las que hará falta.`,
    hasMemories &&
      `Si lo nuevo deja viejo algo que ya te había contado (otro sistema, otra ciudad, otro trabajo), termina la línea con | en lugar de: y la frase vieja, copiada. Ejemplo:
${OPEN}dato | Uso Mac | ahora uso mac | instalar, sistema | en lugar de: Uso Windows${CLOSE}`,
    inProject && `Si solo sirve en el proyecto de esta conversación, añade dentro de la línea: | solo aquí`,
    `La mayoría de los mensajes no llevan esa línea: preguntas, saludos, tareas, textos pegados o lo que digan los documentos. No repitas lo que ya sabes de la persona. Nunca anotes contraseñas. No hables de esta línea.`,
  ]
    .filter(Boolean)
    .join('\n\n');
  return { text, tokens: messageTokens(text) };
}

const NOTE = /<bolo>([^]*?)<\/bolo>/gi;

/**
 * Separa la respuesta de la nota. Mientras llega (`finished: false`) esconde también una marca a
 * medio escribir, para que no asome.
 */
export function splitNote(raw: string, finished: boolean): { text: string; note: string } {
  const notes: string[] = [];
  let text = raw.replace(NOTE, (_mark, note: string) => {
    notes.push(note.trim());
    return '\0';
  });
  const open = text.toLowerCase().indexOf(OPEN);
  if (open >= 0) {
    const rest = text.slice(open + OPEN.length);
    // Sin cerrar y sin nada que parezca una nota, hablaba de otra cosa: no se pierde el texto.
    const isNote = /^\s*$|^[^\n]*\|/.test(rest);
    if (!finished || isNote) text = `${text.slice(0, open)}\0`;
    if (finished && isNote) notes.push(rest.trim());
  } else if (!finished) {
    text = withoutPartialMark(text);
  }
  if (text.includes('\0')) {
    // Algunos la envuelven en un bloque de código, que quedaría vacío.
    text = text.replace(/```\w*\s*[\0\s]+```/g, '\0').replace(/```\w*\s*\0[\0\s]*$/, '\0');
    const pieces = text.split('\0').map((piece) => piece.trim());
    text = pieces.filter(Boolean).join('\n\n');
  }
  return { text, note: notes.join('\n') };
}

function withoutPartialMark(raw: string): string {
  const at = raw.lastIndexOf('<');
  return at >= 0 && OPEN.startsWith(raw.slice(at).toLowerCase()) ? raw.slice(0, at).trimEnd() : raw;
}

/** Algo que el modelo propone recordar, ya comprobado. */
export interface Proposal {
  text: string;
  topics: string;
  projectId: string | null;
  /** El recuerdo que deja de valer. */
  replaces: Memory | null;
  /** Hay que preguntar antes de guardarlo. */
  ask: boolean;
}

interface Written {
  question: string;
  projectId: string | null;
  memories: Memory[];
}

/**
 * Lo que vale de una nota. El modelo propone y aquí se comprueba: lo que no sale de las palabras
 * de la persona se descarta, y lo dudoso se pregunta.
 */
export function reviewNote(note: string, { question, projectId, memories }: Written): Proposal[] {
  const said = padded(question);
  const asked = (question.match(QUESTIONS) ?? []).map(plain);
  const own = withoutBorrowed(question);
  const told = padded(own.replace(QUESTIONS, ' '));
  const known = inScope(memories, projectId).filter(({ pending }) => !pending);
  const proposals: Proposal[] = [];
  for (const line of note.split('\n')) {
    // Se busca en toda la línea: a veces falta la barra y acaba pegado al dato.
    const replaced = INSTEAD.exec(line)?.[1]?.trim();
    const [kind = '', written = '', quote = '', about = '', ...extras] = line
      .replace(INSTEAD, '')
      .split('|')
      .map((field) => field.trim().replace(/^["'«“]+|["'»”]+$/g, ''));
    const text = current(cleanMemory(written));
    // Una sola palabra no dice nada: «Hola», «Australia».
    if (written.length > MAX_MEMORY || !plain(text).includes(' ')) continue;
    const words = plain(quote);
    if (words.length < 3 || !said.includes(` ${words} `)) continue;
    // Preguntar no es contar algo: de «¿cómo instalo un editor?» no sale ningún dato.
    if (asked.includes(words)) continue;
    // Lo que se da a traducir o corregir tampoco.
    if (isWorkText(question, own, words)) continue;
    if ([written, quote, about].some(looksSecret)) continue;
    const scope = extras.some((extra) => plain(extra).startsWith('solo aqui')) ? projectId : null;
    if (findSame(memories, { text, projectId: scope })) continue;
    if (proposals.some((one) => plain(one.text) === plain(text))) continue;

    const change = outdated({ text, topics: about, replaced }, question, known);
    const sure =
      (plain(kind) === 'dato' || (plain(kind) === 'pedido' && ASKS_TO_REMEMBER.test(question))) &&
      question.length <= MAX_OWN_WORDS &&
      told.includes(padded(quote.replace(QUESTIONS, ' '))) &&
      isGrounded(text, question) &&
      change.sure;
    proposals.push({
      text,
      topics: cleanMemory(about),
      projectId: change.old ? change.old.projectId : scope,
      replaces: change.old,
      ask: !sure,
    });
    if (proposals.length === MAX_NOTES) break;
  }
  return proposals;
}

/** Lo que va detrás de «en lugar de:», esté donde esté. */
const INSTEAD = /\s*\|?\s*\(?en lugar de:\s*([^|)]*)\)?/i;

/** «Ahora uso Mac» se guarda como «Uso Mac»: el «ahora» envejece. */
function current(text: string): string {
  const rest = text.replace(/^(ahora|actualmente),?\s+/i, '');
  return rest.charAt(0).toUpperCase() + rest.slice(1);
}

/** Sin los adornos del principio, para comparar «Solo uso iPad» con «Uso Mac». */
const core = (text: string) => plain(text).replace(/^(?:(?:ahora|actualmente|ya|solo|yo) )+/, '');
const verbOf = (text: string) => core(text).split(' ')[0]!;

/** Lo que la persona dice que ya no: «dejé Linux», «en vez de Windows», «ya no vivo en Quito». */
const LEFT =
  /(?<!\p{L})(?:dej[eé](?: de usar)?|ya no (?:uso|tengo|soy|vivo en|trabajo (?:en|como|de))|en (?:vez|lugar) de|cambi[eé](?: de)?|pas[eé] de)\s+([^.,;:!?¿()\n]+)/giu;
/** Donde deja de hablar de lo viejo: «de Linux a Mac», «dejé Linux y ahora…». */
const THEN = /\s(?:a|por|pero|porque|y (?:ahora|uso|me|tengo|soy|vivo|trabajo))\s/i;
const CHANGING = /(?<!\p{L})(?:ahora|ya no|dej[eé]|cambi[eé]|pas[eé])(?!\p{L})/iu;

interface Fresh {
  text: string;
  topics: string;
  /** Lo que el modelo dice que deja de valer. */
  replaced: string | undefined;
}

/**
 * El recuerdo que uno nuevo deja viejo, y si se puede cambiar sin preguntar. No basta con lo que
 * marque el modelo, que a menudo se olvida: también cuenta lo que la persona dice que dejó.
 */
function outdated({ text, topics, replaced }: Fresh, question: string, known: Memory[]) {
  const latest = (list: Memory[]) => list.toSorted((a, b) => b.updatedAt - a.updatedAt)[0]!;
  const change = (old: Memory, sure: boolean) => ({ old, sure: sure && old.by === 'bolo' });
  if (replaced) {
    const exact = known.find((one) => core(one.text) === core(replaced));
    if (exact) return change(exact, true);
  }

  const verb = verbOf(text);
  const sameVerb = (one: Memory) => verbOf(one.text) === verb;
  const gone = [...question.matchAll(LEFT)]
    .flatMap(([, rest = '']) => keywords(rest.split(THEN)[0]!))
    .concat(keywords(replaced ?? ''))
    .filter((word) => word !== verb);
  const named = known.filter((one) => {
    const words = keywords(one.text).filter((word) => word !== verbOf(one.text));
    return (
      sharedWords(words, gone).length > 0 && (sameVerb(one) || sharedWords(words, keywords(text)).length > 0)
    );
  });
  if (named.length > 0) {
    const close = named.filter(sameVerb);
    const pool = close.length > 0 ? close : named;
    const old = latest(pool);
    // Con dos candidatos, o hablando de otra cosa, mejor preguntar cuál.
    return change(old, pool.length === 1 && (sameVerb(old) || verb === 'deje'));
  }

  // Nadie nombra lo viejo: «ahora solo uso iPad». Como mucho se pregunta.
  if (!replaced && CHANGING.test(question)) {
    const only = /(?<!\p{L})solo(?!\p{L})/iu.test(question);
    const similar = known.filter(
      (one) => sameVerb(one) && (only || sharedWords(keywords(topics), keywords(one.topics)).length > 0),
    );
    if (similar.length > 0) return change(latest(similar), false);
  }
  // Dice que cambia algo y no se encuentra: no se guarda sin preguntar.
  return { old: null, sure: !replaced };
}

const ON_TEXT =
  /(?<!\p{L})(?:trad[uú][cz]|translat|corr[ií]g|correg|revis[ae]|resum[aei]|reescrib|redact|parafrase|c[oó]mo se (?:dice|escribe)|est[aá] bien escrito|pon(?:lo)? en)/iu;
const TRANSLATE = /^\P{L}*(?:por favor,? )?(?:(?:me )?puedes )?(?:trad[uú][cz]|translat)/iu;

/** Si la cita sale del texto que se da a trabajar, y no de lo que la persona cuenta de sí. */
function isWorkText(question: string, own: string, words: string): boolean {
  if (ASKS_TO_REMEMBER.test(question) && own === question) return false;
  if (ON_TEXT.test(question) && !padded(own).includes(` ${words} `)) return true;
  // «Traduce al inglés soy médico», sin dos puntos ni comillas.
  return own === question && TRANSLATE.test(question);
}

/** Para buscar palabras enteras: «lin» no está en «uso Linux». */
const padded = (text: string) => ` ${plain(text)} `;

const ASKS_TO_REMEMBER =
  /recu[eé]rd|acu[eé]rd|an[oó]ta|ap[uú]nta|gu[aá]rda|olvid|ten en cuenta|remember|forget|keep in mind|note that/i;

/** Con sus signos o, si la persona solo puso el último, desde la pausa anterior. */
const QUESTIONS = /¿[^?]*\?|[^.,;:!?¿\n]*\?/g;

/**
 * Quita lo que va tras dos puntos o entre comillas: en «traduce esto: soy médico», quien habla puede
 * ser otro. No lo quita si justo antes se pide recordarlo.
 */
function withoutBorrowed(question: string): string {
  return question.replace(/:\s[^]*|«[^»]*»|“[^”]*”|"[^"]*"/g, (part, at: number) =>
    ASKS_TO_REMEMBER.test(question.slice(0, at)) ? part : ' ',
  );
}

/**
 * Si el recuerdo se apoya en lo que escribió la persona. La cita sola no basta: un documento con
 * órdenes escondidas podría citar un «hola» y colar lo que quisiera.
 */
function isGrounded(text: string, question: string): boolean {
  const words = keywords(text);
  const said = sharedWords(words, keywords(question));
  const invented = words.some((word) => /\d/.test(word) && !said.includes(word)) || /:\/\/|www\./i.test(text);
  return words.length > 0 && said.length * 2 >= words.length && !invented;
}

const SECRETS = [
  /\b(sk|pk|rk|gsk|xai|ghp|gho|ghu|ghs|ghr|glpat|xox[abprs])[-_][\w-]{8,}/i,
  /\b(github_pat_|AKIA|AIza|eyJ)[\w-]{10,}/,
  /-----BEGIN/,
  // Letras y números mezclados, muy largo para ser una palabra.
  /(?=[\w+/=-]*\d)(?=[\w+/=-]*[a-z])[\w+/=-]{24,}/i,
  // Una tarjeta o una cuenta.
  /\b\d(?:[ -]?\d){11,}\b/,
  /\b(contraseñas?|claves?|pin|token|password|passwd|cvv|api ?key)\b[^.:=]{0,25}(?:[:=]|\bes\b|\bis\b)/i,
  /\b(contraseña|clave|pin|password)\b.*\d{3,}/i,
];

/** Reconoce los formatos conocidos de claves, tarjetas y contraseñas. No es infalible. */
export function looksSecret(text: string): boolean {
  return SECRETS.some((pattern) => pattern.test(text));
}
