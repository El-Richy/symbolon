import type { Phase } from '../../core/turn';

/** Las medidas del cuerpo de Bolo. Cada una se mueve por su cuenta hacia donde pida la postura. */
export interface Body {
  /** Altura del cuerpo sobre el suelo. Con 0 está sentado. */
  lift: number;
  legA: number;
  legB: number;
  legLength: number;
  armA: number;
  armB: number;
  armLength: number;
  tilt: number;
  /** Por debajo de 1 se aplasta; por encima, se estira. */
  squash: number;
  lookX: number;
  lookY: number;
  /** 0, ojos abiertos; 1, cerrados. */
  lid: number;
  smile: number;
  mouth: number;
  laptop: number;
}

export const REST: Body = {
  lift: 0,
  legA: 0,
  legB: 0,
  legLength: 13,
  armA: 0.35,
  armB: 0.35,
  armLength: 11,
  tilt: 0,
  squash: 1,
  lookX: 0,
  lookY: 0,
  lid: 0,
  smile: 0.6,
  mouth: 0,
  laptop: 0,
};

const STANDING = 11;

export interface Clock {
  time: number;
  /** Avanza más deprisa cuanta más energía hay: marca el paso de los pies y las manos. */
  beat: number;
  /** Sube con cada tecla o cada palabra que llega, y se apaga sola. */
  energy: number;
}

const { sin, abs, max, min } = Math;

export type Pose =
  'sit' | 'crouch' | 'air' | 'wait' | 'type' | 'pace' | 'join' | 'talk' | 'cheer' | 'fail' | 'sleep';

/** Cada postura dice solo en qué se aparta del reposo. */
export const POSES: Record<Pose, (clock: Clock) => Partial<Body>> = {
  sit: ({ time, beat }) => ({
    legA: 0.34 * sin(beat),
    legB: 0.34 * sin(beat + 2.4),
    armA: 0.55,
    armB: 0.45,
    tilt: 1.5 * sin(time * 1.3),
  }),
  crouch: () => ({ squash: 0.7, armA: 1.1, armB: 1.1 }),
  air: () => ({ legLength: 5, armA: 2.4, armB: 2.4, smile: 1, mouth: 0.8, squash: 1.1 }),
  wait: ({ time }) => ({
    lift: STANDING,
    legB: 0.45 * max(0, sin(time * 9)),
    armA: 0.9,
    armB: 0.9,
    lookX: 0.9,
    smile: 0.3,
  }),
  type: ({ time, beat, energy }) => ({
    laptop: 1,
    legA: -1.2,
    legB: 1.2,
    lookX: 0.7 * sin(beat * 0.55),
    lookY: 0.85,
    lid: 0.22,
    smile: 0.15,
    tilt: 1.2 * sin(beat),
    squash: 1 - 0.03 * min(1, energy) * abs(sin(time * 16)),
  }),
  pace: ({ beat }) => ({
    lift: STANDING + 1.6 * abs(sin(beat)),
    legA: 0.6 * sin(beat),
    legB: -0.6 * sin(beat),
    armA: 0.4 + 0.3 * sin(beat),
    armB: -2.5,
    lookX: 0.5,
    lookY: -0.8,
    smile: 0,
  }),
  join: ({ time, energy }) => ({
    legLength: 0,
    armLength: 0,
    mouth: min(1, energy * 1.1),
    smile: 0.8,
    squash: 1 + 0.03 * energy * sin(time * 18),
  }),
  // Cuenta algo: mueve la boca y señala su globo, que queda a la derecha.
  talk: ({ time }) => ({
    lift: STANDING,
    armA: 0.5,
    armB: 1.9 + 0.25 * sin(time * 7),
    tilt: 4 + 2 * sin(time * 5),
    lookX: 0.8,
    lookY: -0.3,
    smile: 0.7,
    mouth: 0.25 + 0.6 * abs(sin(time * 12)),
  }),
  cheer: ({ time }) => ({
    lift: STANDING + 9 * abs(sin(time * 7)),
    armA: 2.6,
    armB: 2.6,
    smile: 1,
  }),
  fail: ({ time }) => ({
    lift: STANDING,
    armA: 1.7,
    armB: 1.7,
    smile: -0.9,
    tilt: 3 * sin(time * 2.2),
    lookX: 0.6 * sin(time * 1.2),
    lookY: 0.3,
  }),
  sleep: () => ({ lid: 1, tilt: -7, smile: 0.2, armA: 0.2, armB: 0.2 }),
};

/** A qué ritmo avanza el paso: en reposo y lo que suma la energía. */
export const BEAT: Partial<Record<Pose, [rest: number, energy: number]>> = {
  sit: [2, 11],
  type: [3, 9],
  pace: [5.5, 2],
};

const STRIDE = 7;
const PATH = 80;

/** Al caminar va y vuelve: dónde está y hacia dónde mira. */
export function walk(beat: number): { x: number; facing: 1 | -1 } {
  const step = (beat * STRIDE) % (PATH * 2);
  return step < PATH ? { x: step, facing: 1 } : { x: PATH * 2 - step, facing: -1 };
}

/** Segundos de trabajo antes del primer paseo, y cada cuánto se repite. */
const PATIENCE = 14;
const ROUND = 22;

/**
 * Qué hace Bolo mientras llega una respuesta. Si se alarga, pasea a ratos: así se ve que
 * sigue en marcha aunque no haya nada nuevo.
 */
export function workingPose(phase: Phase, seconds: number): Pose {
  if (phase === 'writing') return 'join';
  if (seconds % ROUND > PATIENCE) return 'pace';
  return phase === 'reasoning' ? 'type' : 'wait';
}
