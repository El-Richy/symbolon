import { BEAT, POSES, REST, walk, type Body, type Pose } from './poses';

export type Point = [x: number, y: number];

interface Jump {
  /** Se pregunta en cada paso, porque el destino puede moverse mientras Bolo va por el aire. */
  to: () => Point;
  from: Point;
  crouch: number;
  progress: number;
  seconds: number;
  height: number;
  spins: number;
  onLand: () => void;
}

interface Spring {
  value: number;
  speed: number;
}

/** Rigidez y freno. Con menos freno, rebota. */
const SOFT = [240, 22] as const;
const SPRINGS: Partial<Record<keyof Body, readonly [stiffness: number, damping: number]>> = {
  squash: [420, 17],
  lookX: [260, 26],
  lookY: [260, 26],
  lid: [900, 50],
  tilt: [160, 15],
  mouth: [700, 40],
};

const KEYS = Object.keys(REST) as (keyof Body)[];
const EYES = [-13.4, -1.6];
/** Alto del centro de la moneda sobre el suelo. */
const CENTER = 26;
const GRAVITY = 900;

const { sin, cos, max, min, abs, hypot, sqrt, exp } = Math;
const n = (value: number) => value.toFixed(2);

/**
 * Mueve la figura de Bolo. No sabe nada del chat: recibe una postura, un sitio y algo de
 * energía, y cada parte del cuerpo va hacia su meta con un muelle. Por eso los cambios se
 * encadenan solos, sin animaciones grabadas.
 */
export class Bolo {
  x = 0;
  y = 0;
  pose: Pose = 'sit';
  /** Hacia dónde mirar, en píxeles desde los pies. Con `null` decide la postura. */
  gaze: Point | null = null;
  /** Dónde está de pie. Se pregunta en cada paso. */
  spot: () => Point = () => [0, 0];
  onTouch: () => void = () => {};

  private readonly host: HTMLElement;
  /** Con movimiento reducido cambia de postura sin animarse. */
  private readonly still: () => boolean;
  private readonly springs = {} as Record<keyof Body, Spring>;
  private readonly parts: Record<string, SVGElement[]> = {};
  private time = 0;
  private beat = 0;
  private energy = 0;
  private spin = 0;
  private facing: 1 | -1 = 1;
  private stroll = 0;
  private hop = 0;
  private hopSpeed = 0;
  private blink = 2;
  private joy = 0;
  private surprise = 0;
  private leap: Jump | null = null;
  private restless = true;
  /** La postura del último paso. En un salto no es la que toca, sino encogido o en el aire. */
  private shown: Pose = 'sit';

  constructor(host: HTMLElement, still: () => boolean, signal: AbortSignal) {
    this.host = host;
    this.still = still;
    for (const key of KEYS) this.springs[key] = { value: REST[key], speed: 0 };
    for (const part of host.querySelectorAll<SVGElement>('[data-part]')) {
      (this.parts[part.dataset.part ?? ''] ??= []).push(part);
    }
    this.parts.touch?.[0]?.addEventListener('click', () => this.touch(), { signal });
  }

  get jumping() {
    return this.leap !== null;
  }

  /** Nada se mueve ya: se puede parar la animación hasta que pase algo. */
  get calm() {
    return !this.leap && (this.still() || (this.pose === 'sleep' && !this.restless));
  }

  get liveliness() {
    return min(1, this.energy);
  }

  /** Una tecla o una palabra nueva. */
  excite(amount: number) {
    this.energy = min(1.4, this.energy + amount);
  }

  startle() {
    this.surprise = 0.9;
  }

  bounce() {
    this.springs.squash.speed -= 6;
  }

  jump(to: () => Point, options: Partial<Pick<Jump, 'seconds' | 'height' | 'spins' | 'onLand'>> = {}) {
    this.leap = {
      to,
      from: [this.x, this.y],
      crouch: 0.17,
      progress: 0,
      seconds: 0.8,
      height: 60,
      spins: 1,
      onLand: () => {},
      ...options,
    };
  }

  /** Avanza el movimiento, sin dibujarlo: puede dar varios pasos por fotograma. */
  step(seconds: number) {
    const still = this.still();
    this.time += seconds;
    this.energy *= exp(-seconds * 2.6);
    let pose = this.pose;
    if (this.leap) pose = this.advanceJump(this.leap, still ? Infinity : seconds);
    if (!this.leap) [this.x, this.y] = this.spot();

    const [rest, extra] = BEAT[pose] ?? [0, 0];
    if (!still) this.beat += seconds * (rest + extra * this.energy);
    const clock = still
      ? { time: 0, beat: 0, energy: 0 }
      : { time: this.time, beat: this.beat, energy: this.energy };
    const goal: Body = { ...REST, ...POSES[pose](clock) };

    const pacing = pose === 'pace' ? walk(clock.beat) : null;
    this.facing = pacing?.facing ?? 1;
    this.stroll += ((pacing?.x ?? 0) - this.stroll) * (still ? 1 : min(1, seconds * 9));

    this.react(goal, pose, seconds, still);
    this.settle(goal, seconds, still);
    this.shown = pose;
  }

  private touch() {
    this.joy = 1.1;
    this.bounce();
    if (!this.leap && !this.still()) this.hopSpeed = 170;
    this.onTouch();
  }

  /** Devuelve la postura de este paso: encogido, en el aire o, al caer, la que tocaba. */
  private advanceJump(jump: Jump, seconds: number): Pose {
    if (jump.crouch > 0 && seconds !== Infinity) {
      jump.crouch -= seconds;
      return 'crouch';
    }
    jump.progress = min(1, jump.progress + seconds / jump.seconds);
    const p = jump.progress;
    const [fromX, fromY] = jump.from;
    const [toX, toY] = jump.to();
    // Al subir frena y al bajar acelera, como algo que pesa.
    const vertical = toY < fromY ? 1 - (1 - p) ** 2 : p ** 1.7;
    this.x = fromX + (toX - fromX) * p * p * (3 - 2 * p);
    this.y = fromY + (toY - fromY) * vertical - jump.height * 4 * p * (1 - p);
    this.spin = 360 * jump.spins * (1 - (1 - p) ** 1.6);
    if (p < 1) return 'air';
    this.leap = null;
    this.spin = 0;
    this.bounce();
    jump.onLand();
    return this.pose;
  }

  /** Lo que se suma a cualquier postura: mirar, parpadear, alegrarse y sorprenderse. */
  private react(goal: Body, pose: Pose, seconds: number, still: boolean) {
    if (this.gaze && pose !== 'type' && pose !== 'pace' && pose !== 'sleep') {
      const x = this.gaze[0] / 70;
      const y = (this.gaze[1] + 30) / 70;
      const length = max(1, hypot(x, y));
      goal.lookX = x / length;
      goal.lookY = y / length;
    }
    if (this.surprise > 0) {
      this.surprise -= seconds;
      Object.assign(goal, { mouth: 0.9, armA: 2, armB: 2, tilt: -9 });
    }
    if (this.joy > 0) {
      this.joy -= seconds;
      Object.assign(goal, { lid: 1, smile: 1, armA: 2.2, armB: 2.2 });
    }
    if (still) return;
    this.blink -= seconds;
    if (this.blink < 0) goal.lid = 1;
    if (this.blink < -0.11) this.blink = 1.5 + Math.random() * 4;
    if (this.hop > 0 || this.hopSpeed !== 0) {
      this.hop += this.hopSpeed * seconds;
      this.hopSpeed -= GRAVITY * seconds;
      if (this.hop <= 0) {
        this.hop = 0;
        this.hopSpeed = 0;
        this.bounce();
      }
    }
  }

  private settle(goal: Body, seconds: number, still: boolean) {
    this.restless = this.hop > 0;
    for (const key of KEYS) {
      const spring = this.springs[key];
      if (still) {
        spring.value = goal[key];
        spring.speed = 0;
        continue;
      }
      const [stiffness, damping] = SPRINGS[key] ?? SOFT;
      spring.speed += ((goal[key] - spring.value) * stiffness - spring.speed * damping) * seconds;
      spring.value += spring.speed * seconds;
      if (abs(spring.speed) > 0.02 || abs(goal[key] - spring.value) > 0.02) this.restless = true;
    }
  }

  draw() {
    const body = {} as Body;
    for (const key of KEYS) body[key] = this.springs[key].value;
    const set = (part: string, name: string, value: string, index = 0) =>
      this.parts[part]?.[index]?.setAttribute(name, value);

    this.host.style.transform = `translate(${n(this.x + this.stroll)}px, ${n(this.y - this.hop)}px)`;
    const tall = max(0.5, body.squash);
    set(
      'body',
      'transform',
      `rotate(${n(this.spin)} 0 -28) rotate(${n(body.tilt)}) scale(${n(this.facing / sqrt(tall))} ${n(tall)})`,
    );
    set('trunk', 'transform', `translate(0 ${n(-body.lift - CENTER)})`);

    const leg = (x: number, angle: number) => {
      const length = max(0, body.legLength);
      if (length < 1.5) return '';
      const foot = cos(angle) * length + (body.lift > 5 ? 1 : 0);
      return `M${x} ${n(-body.lift - 4)}l${n(sin(angle) * length)} ${n(foot)}l3.2 0`;
    };
    set('legs', 'd', leg(-12, body.legA) + leg(-1, body.legB));

    // Con el portátil delante, los brazos quedan detrás.
    const reach = body.laptop > 0.5 ? 0 : max(0, body.armLength);
    const arm = (start: string, side: 1 | -1, angle: number) =>
      reach < 1.5 ? '' : `M${start}l${n(side * sin(angle) * reach)} ${n(cos(angle) * reach)}`;
    set('armA', 'd', arm('-22 7', -1, body.armA));
    set('armB', 'd', arm('4.5 9', 1, body.armB));

    const lid = min(1, max(0, body.lid));
    const glad = this.shown === 'cheer' || this.joy > 0;
    const shut = glad || lid > 0.7;
    EYES.forEach((x, index) => {
      set('eye', 'visibility', shut ? 'hidden' : 'visible', index);
      set('eye', 'transform', `translate(0 ${n(-4 * lid)}) scale(1 ${n(1 - lid)})`, index);
      set('pupil', 'cx', n(x + body.lookX * 2), index);
      set('pupil', 'cy', n(-4 + body.lookY * 3), index);
      set('lid', 'd', shut ? `M${x - 3.8}-3q3.8 ${glad ? -5 : 3.4} 7.6 0` : '', index);
    });

    const open = max(0, body.mouth);
    const jaw = open > 0.15 ? `q-3.8 ${n(open * 9)}-7.6 0z` : '';
    set('mouth', 'd', `M-11.3 6.6q3.8 ${n(body.smile * 4)} 7.6 0${jaw}`);
    set('mouth', 'fill-opacity', jaw ? '1' : '0');

    const laptop = min(1.1, max(0, body.laptop));
    set('laptop', 'visibility', laptop < 0.05 ? 'hidden' : 'visible');
    set('laptop', 'transform', `translate(-6 26) scale(${n(laptop)}) translate(6 -26)`);
    this.host.toggleAttribute('data-asleep', this.shown === 'sleep');
  }
}

/** Para colocar a Bolo justo sobre la mitad naranja de una ficha: del centro al suelo. */
export const FEET_BELOW_CENTER = CENTER;
