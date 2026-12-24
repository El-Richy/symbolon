import { expect, test } from 'vitest';
import { POSES, REST, walk, workingPose, type Pose } from './poses';

test('ninguna postura da una medida rota', () => {
  for (const pose of Object.keys(POSES) as Pose[]) {
    for (let time = 0; time < 20; time += 0.7) {
      const body = { ...REST, ...POSES[pose]({ time, beat: time * 3, energy: 1.4 }) };
      expect(Object.values(body).every(Number.isFinite), pose).toBe(true);
    }
  }
});

test('dormido no se mueve: así la animación puede parar', () => {
  const at = (time: number) => POSES.sleep({ time, beat: time, energy: 0 });
  expect(at(1)).toEqual(at(9));
});

test('espera de pie, teclea al razonar y encaja al escribir', () => {
  expect(workingPose('waiting', 1)).toBe('wait');
  expect(workingPose('reasoning', 1)).toBe('type');
  expect(workingPose('writing', 1)).toBe('join');
});

test('si se alarga, pasea a ratos, pero nunca mientras escribe', () => {
  expect(workingPose('waiting', 16)).toBe('pace');
  expect(workingPose('reasoning', 16)).toBe('pace');
  expect(workingPose('reasoning', 23)).toBe('type');
  expect(workingPose('writing', 16)).toBe('join');
});

test('al pasear va y vuelve sin saltos', () => {
  let last = walk(0).x;
  for (let beat = 0; beat < 100; beat += 0.1) {
    const { x } = walk(beat);
    expect(x).toBeGreaterThanOrEqual(0);
    expect(Math.abs(x - last)).toBeLessThan(1);
    last = x;
  }
});
