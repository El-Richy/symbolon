import type { News } from '../../chat/store';
import { phaseOf, type Answer } from '../../core/turn';
import { Bolo, FEET_BELOW_CENTER, type Point } from './Bolo';
import { workingPose } from './poses';

/** Segundos sin que pase nada hasta que Bolo se duerme y la animación para. */
const SLEEPY = 14;
const CHEER = 1.7;
/** Lo que se queda junto a un fallo antes de volver al cuadro. */
const SULK = 6;
const BIG_PASTE = 60;
/** Cuánto se agacha detrás del cuadro: solo asoma los ojos. */
const DUCK = 25;
/** Lo que mueve la boca al contar algo. */
const TALK = 2.2;
/** El paso más largo que aguantan los muelles de Bolo. */
const MAX_STEP = 0.033;
/** Un hueco mayor no es un equipo lento, sino volver de otra pestaña: lo demás no cuenta. */
const MAX_GAP = 1;

interface Stage {
  /** La pantalla del chat. Todas las posiciones se miden desde su esquina. */
  main: HTMLElement;
  /** Capa fija, sobre el cuadro de texto. */
  dockLayer: HTMLElement;
  /** Igual, pero por detrás del cuadro. */
  behindLayer: HTMLElement;
  /** Capa que se desplaza con la conversación. */
  flowLayer: HTMLElement;
  lights: HTMLElement[];
  /** El dibujo de Bolo, o `null` si la persona prefiere no verlo. */
  figure: HTMLElement | null;
}

type Place = 'dock' | 'answer' | 'aside';

/**
 * Lleva la luz, y a Bolo si está, a donde hay que mirar: el cuadro de texto cuando te toca a
 * ti y la respuesta cuando le toca al modelo. En cada paso mira en qué va la respuesta y
 * decide; no lleva la cuenta de lo que pasó antes, así que no se descuadra.
 */
export class Director {
  /** Cuando tocan a Bolo. */
  onTouch: (() => void) | undefined;
  private readonly stage: Stage;
  private readonly bolo: Bolo | null;
  private readonly motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  private readonly events = new AbortController();
  private answer: Answer | undefined;
  private turnId: string | undefined;
  private place: Place = 'dock';
  /** Queda texto por leer debajo: Bolo se agacha para no taparlo. */
  private ducking = false;
  /** Hay una respuesta nueva que ver, aunque ya haya terminado: un fallo puede llegar al instante. */
  private due = false;
  /** Se acaba de enviar una pregunta. Si falla en el acto, nadie llega a verla en curso. */
  private asked = false;
  /** Segundos en el sitio actual. */
  private settled = 0;
  /** Lo que le queda por mover la boca. Solo corre con él en su sitio. */
  private talking = 0;
  /** Tiene un globo abierto: no se agacha, o se iría y volvería con él. */
  private saying = false;
  private working = 0;
  private quiet = 0;
  private words = 0;
  private typed = 0;
  private light: Point | null = null;
  private pointer: Point | null = null;
  private pointerFor = 0;
  private caretFor = 0;
  private frame = 0;
  private last = 0;

  constructor(stage: Stage) {
    this.stage = stage;
    const { main, figure } = stage;
    const { signal } = this.events;
    this.bolo = figure && new Bolo(figure, () => this.motion.matches, signal);
    if (figure && this.bolo) {
      stage.dockLayer.append(figure);
      this.bolo.spot = this.dockSpot;
      this.bolo.onTouch = () => {
        this.wake();
        this.onTouch?.();
      };
    }
    main.addEventListener('input', () => this.handleInput(), { signal });
    main.addEventListener('submit', () => (this.asked = true), { signal });
    main.addEventListener('focusin', () => this.wake(), { signal });
    main.addEventListener('pointerdown', (event) => this.handlePointer(event), { signal, passive: true });
    main.addEventListener('pointermove', (event) => this.handlePointer(event), { signal, passive: true });
    main.addEventListener('scroll', () => this.run(), { signal, passive: true, capture: true });
    window.addEventListener('resize', () => this.run(), { signal });
    this.run();
  }

  /** La respuesta en la que hay que fijarse, cada vez que cambia. */
  follow(answer: Answer | undefined, turnId: string | undefined) {
    if (answer && answer.id === this.answer?.id) {
      const news =
        answer.text.length + answer.reasoning.length - this.answer.text.length - this.answer.reasoning.length;
      if (news > 0) {
        this.bolo?.excite(Math.min(0.4, news / 15));
        this.lightLeaf(answer);
      }
    } else {
      this.working = 0;
      // Dentro de un turno, cambiar de respuesta es pasar a la que aún llega o a la elegida.
      const sameTurn = turnId !== undefined && turnId === this.turnId;
      this.due = sameTurn || this.asked || answer?.status === 'streaming';
      if (answer) this.asked = false;
    }
    this.turnId = turnId;
    this.answer = answer;
    this.run();
  }

  /** Lo que tiene que decir ahora, si tiene algo. */
  speak(news: News | undefined) {
    this.talking = news ? TALK : 0;
    this.saying = news !== undefined;
    this.wake();
    if (news) this.bolo?.bounce();
  }

  stop() {
    this.stage.main.removeAttribute('data-bolo-away');
    this.events.abort();
    cancelAnimationFrame(this.frame);
  }

  private wake() {
    this.quiet = 0;
    if (this.bolo?.pose === 'sleep') {
      this.bolo.pose = 'sit';
      this.bolo.bounce();
    }
    this.run();
  }

  private handleInput() {
    const length = this.draft.length;
    if (length - this.typed > BIG_PASTE) this.bolo?.startle();
    this.typed = length;
    this.caretFor = 1.6;
    this.bolo?.excite(0.4);
    this.wake();
  }

  private get draft() {
    return this.stage.main.querySelector('textarea')?.value ?? '';
  }

  private handlePointer(event: PointerEvent) {
    this.pointer = [event.clientX, event.clientY];
    this.pointerFor = 1.4;
    this.wake();
  }

  private run() {
    if (this.frame) return;
    this.last = performance.now();
    this.frame = requestAnimationFrame(this.tick);
  }

  private readonly tick = (now: number) => {
    const seconds = Math.min(MAX_GAP, Math.max(0.001, (now - this.last) / 1000));
    this.last = now;
    // Un equipo que dibuja despacio da varios pasos por fotograma: Bolo salta más a trompicones,
    // pero tarda lo mismo en llegar.
    const steps = Math.ceil(seconds / MAX_STEP);
    for (let step = 0; step < steps; step++) this.advance(seconds / steps);
    if (this.bolo) {
      this.bolo.draw();
      this.stage.main.toggleAttribute('data-bolo-away', !this.home);
    }
    const lit = this.moveLight(seconds);
    const still = lit && (this.bolo ? this.bolo.calm : !this.streaming);
    this.frame = still ? 0 : requestAnimationFrame(this.tick);
  };

  private advance(seconds: number) {
    this.quiet += seconds;
    this.settled += seconds;
    this.working += seconds;
    this.pointerFor -= seconds;
    this.caretFor -= seconds;
    const { bolo } = this;
    if (!bolo) return;
    if (!bolo.jumping) this.decide(bolo);
    bolo.gaze = this.gazeFor(bolo);
    bolo.step(seconds);
    if (this.home) this.talking -= seconds;
  }

  /** De pie en el cuadro de texto. El globo solo sale con él ahí. */
  private get home() {
    return this.place === 'dock' && !this.ducking && !this.bolo?.jumping;
  }

  private get streaming() {
    return this.answer?.status === 'streaming';
  }

  private decide(bolo: Bolo) {
    const { answer } = this;
    const phase = answer && phaseOf(answer);

    const strip = this.strip();
    if (strip && (this.due || (this.streaming && this.place !== 'answer'))) return this.goToAnswer(bolo);
    if (!this.streaming) this.due = false; // Está en otra pestaña: no hay a dónde ir.
    if (strip && this.streaming) {
      const pose = workingPose(phase!, this.working);
      if (pose === 'join' && bolo.pose !== 'join') {
        bolo.pose = pose;
        bolo.jump(this.answerSpot, { seconds: 0.4, height: 30, spins: 0, onLand: () => this.flash() });
      }
      bolo.pose = pose;
      return;
    }

    if (this.place === 'dock') {
      const hide = !this.saying && this.textBelow();
      if (hide !== this.ducking) return this.duck(bolo);
      if (this.talking > 0) bolo.pose = 'talk';
      else if (bolo.pose === 'talk') bolo.pose = 'sit';
      if (this.quiet > SLEEPY && !this.draft) bolo.pose = 'sleep';
      return;
    }
    if (!strip) return this.goToDock(bolo);
    if (this.place === 'aside') {
      if (this.settled > CHEER || this.talking > 0) this.goToDock(bolo);
    } else if (phase === 'failed') {
      if (bolo.pose !== 'fail') {
        bolo.pose = 'fail';
        bolo.bounce();
        this.settled = 0;
      } else if (this.settled > SULK || this.caretFor > 0) this.goToDock(bolo);
    } else if (phase === 'done' && !this.motion.matches && this.talking <= 0) {
      this.markStrip(false);
      this.place = 'aside';
      bolo.pose = 'cheer';
      bolo.spot = this.asideSpot;
      bolo.jump(this.asideSpot, { seconds: 0.45, height: 26, spins: 0, onLand: () => (this.settled = 0) });
    } else {
      this.goToDock(bolo);
    }
  }

  private goToAnswer(bolo: Bolo) {
    this.moveTo(this.stage.dockLayer, bolo);
    this.markStrip(true);
    this.place = 'answer';
    this.due = false;
    this.quiet = 0;
    this.caretFor = 0;
    bolo.pose = 'wait';
    const landing = (): Point => {
      const [x, y] = this.answerSpot();
      const [dx, dy] = this.layerOffset();
      return [x + dx, y + dy];
    };
    bolo.jump(landing, {
      seconds: 0.95,
      height: 60,
      spins: 2,
      onLand: () => {
        // Desde aquí se desplaza con la conversación, sin tener que perseguirla.
        this.moveTo(this.stage.flowLayer, bolo);
        bolo.spot = this.answerSpot;
      },
    });
  }

  private goToDock(bolo: Bolo) {
    this.moveTo(this.stage.dockLayer, bolo);
    this.markStrip(false);
    this.place = 'dock';
    this.quiet = 0;
    bolo.pose = 'sit';
    bolo.spot = this.dockSpot;
    this.ducking = false;
    bolo.jump(this.dockSpot, { seconds: 0.75, height: 46 });
  }

  private duck(bolo: Bolo) {
    this.ducking = !this.ducking;
    this.quiet = 0;
    this.moveTo(this.ducking ? this.stage.behindLayer : this.stage.dockLayer, bolo);
    bolo.pose = 'sit';
    bolo.jump(this.dockSpot, { seconds: 0.35, height: 10, spins: 0 });
  }

  private textBelow(): boolean {
    const scroller = this.stage.flowLayer.closest('.chat-scroll');
    if (!scroller) return false;
    const left = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
    // Con margen, para que no dude si se deja la página justo en el límite.
    return left > (this.ducking ? 8 : 40);
  }

  /** Cambia de capa sin que se note: mismo punto de la pantalla, otras coordenadas. */
  private moveTo(layer: HTMLElement, bolo: Bolo) {
    const { figure, flowLayer } = this.stage;
    if (!figure || figure.parentElement === layer) return;
    if (layer === flowLayer || figure.parentElement === flowLayer) {
      const [dx, dy] = this.layerOffset();
      const sign = layer === flowLayer ? -1 : 1;
      bolo.x += sign * dx;
      bolo.y += sign * dy;
    }
    layer.append(figure);
  }

  /** De las coordenadas de la conversación a las de la pantalla. */
  private layerOffset(): Point {
    const main = this.stage.main.getBoundingClientRect();
    const flow = this.stage.flowLayer.getBoundingClientRect();
    return [flow.left - main.left, flow.top - main.top];
  }

  private strip(): HTMLElement | null {
    return this.answer ? this.stage.main.querySelector(`[data-strip="${this.answer.id}"]`) : null;
  }

  /** Mientras Bolo hace de mitad naranja, la ficha esconde la suya. */
  private markStrip(here: boolean) {
    for (const strip of this.stage.main.querySelectorAll<HTMLElement>('[data-bolo]')) {
      delete strip.dataset.bolo;
      delete strip.dataset.leaf;
    }
    if (here) this.strip()?.setAttribute('data-bolo', '');
  }

  /** Cada palabra enciende una hoja de la rama. */
  private lightLeaf(answer: Answer) {
    const strip = this.strip();
    if (!strip) return;
    if (phaseOf(answer) === 'writing') strip.dataset.leaf = String(this.words++ % 5);
    else delete strip.dataset.leaf;
  }

  private flash() {
    if (this.motion.matches) return;
    this.strip()
      ?.querySelector('[data-flash]')
      ?.animate(
        [
          { opacity: 0.9, transform: 'scale(.85)' },
          { opacity: 0, transform: 'scale(1.9)' },
        ],
        { duration: 600, easing: 'ease-out' },
      );
  }

  private readonly dockSpot = (): Point => {
    const main = this.stage.main.getBoundingClientRect();
    const box = this.stage.main.querySelector('[data-dock]')?.getBoundingClientRect();
    return box
      ? [box.left - main.left + box.width * 0.2, box.top - main.top + (this.ducking ? DUCK : 1)]
      : [0, 0];
  };

  /** Encima de la mitad naranja de la ficha, en coordenadas de la conversación. */
  private readonly answerSpot = (): Point => {
    const coin = this.strip()?.querySelector('.coin')?.getBoundingClientRect();
    if (!coin) return [this.bolo?.x ?? 0, this.bolo?.y ?? 0];
    const flow = this.stage.flowLayer.getBoundingClientRect();
    return [
      coin.left - flow.left + coin.width / 2,
      coin.top - flow.top + coin.height / 2 + FEET_BELOW_CENTER,
    ];
  };

  /** Después del nombre del modelo, para no taparlo. */
  private readonly asideSpot = (): Point => {
    const [, y] = this.answerSpot();
    const strip = this.strip()?.getBoundingClientRect();
    const label = this.strip()?.querySelector('[data-label]')?.getBoundingClientRect();
    if (!strip || !label) return this.answerSpot();
    const flow = this.stage.flowLayer.getBoundingClientRect();
    return [Math.min(label.right + 44, strip.right - 26) - flow.left, y];
  };

  /** Sigue lo que se escribe: tú, el modelo o el puntero. */
  private gazeFor(bolo: Bolo): Point | null {
    const target =
      bolo.pose === 'join'
        ? this.pen()
        : this.caretFor > 0
          ? this.caret()
          : this.pointerFor > 0
            ? this.pointer
            : null;
    if (!target) return null;
    const layer = this.stage.figure?.parentElement?.getBoundingClientRect();
    return layer ? [target[0] - layer.left - bolo.x, target[1] - layer.top - bolo.y] : null;
  }

  /** Dónde va escribiendo el modelo. */
  private pen(): Point | null {
    const last = this.strip()?.parentElement?.querySelector('.markdown > :last-child');
    if (!last) return null;
    const end = document.createRange();
    end.selectNodeContents(last);
    const line = [...end.getClientRects()].at(-1);
    return line ? [line.right, line.bottom] : null;
  }

  /** Dónde va escribiendo la persona, más o menos: el navegador no lo dice. */
  private caret(): Point | null {
    const box = this.stage.main.querySelector('textarea');
    if (!box) return null;
    const { left, right, bottom, width } = box.getBoundingClientRect();
    const line = box.value.slice(0, box.selectionStart).split('\n').at(-1) ?? '';
    const LETTER = 8.2;
    return [Math.min(right, left + ((line.length * LETTER) % width)), bottom - 20];
  }

  /** Acerca la luz a su sitio. Devuelve si ya llegó. */
  private moveLight(seconds: number): boolean {
    const { bolo } = this;
    const [x, y] = this.lightTarget();
    const from = this.light ?? [x, y];
    const ease = this.motion.matches ? 1 : Math.min(1, seconds * (bolo?.jumping ? 9 : 4));
    this.light = [from[0] + (x - from[0]) * ease, from[1] + (y - from[1]) * ease];
    const energy = bolo?.liveliness ?? 0.5;
    const asleep = bolo?.pose === 'sleep';
    const failed = this.answer?.status === 'failed' && bolo?.pose === 'fail';
    const strength = [asleep ? 0.35 : 0.72 + 0.28 * energy, asleep || failed ? 0.15 : 0.5 + 0.5 * energy];
    this.stage.lights.forEach((light, index) => {
      light.style.transform = `translate(${this.light![0].toFixed(1)}px, ${this.light![1].toFixed(1)}px)`;
      light.style.opacity = strength[index]!.toFixed(2);
    });
    return Math.hypot(x - this.light[0], y - this.light[1]) < 0.5;
  }

  private lightTarget(): Point {
    const main = this.stage.main.getBoundingClientRect();
    const middle = (element: Element | null | undefined): Point => {
      if (!element) return [main.width / 2, main.height];
      const box = element.getBoundingClientRect();
      return [box.left - main.left + box.width / 2, box.top - main.top + box.height / 2];
    };
    const { bolo } = this;
    if (bolo && (bolo.jumping || this.place !== 'dock')) {
      const [dx, dy] =
        this.stage.figure?.parentElement === this.stage.flowLayer ? this.layerOffset() : [0, 0];
      return [bolo.x + dx, bolo.y + dy - 30];
    }
    if (!bolo && this.streaming) return middle(this.strip()?.querySelector('.coin'));
    return middle(this.stage.main.querySelector('[data-dock]'));
  }
}
