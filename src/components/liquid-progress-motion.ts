/* The liquid inside LiquidProgress: one outline drawn on a canvas,
   timed by Anime.js. Units are bar units: the tube is always 12 tall, so one
   simulation paints a short phone bar and a long desktop one alike. */
import { motionDefaults, readMotion, type Motion } from "../lib/motion.js";
import { themedEase } from "../lib/motion-spring.js";
import {
  createTimeline,
  createTimer,
  type Timeline,
  type Timer,
} from "animejs";

const tall = 12;
const R = tall / 2;
/** Bar units in one percent of the full-size tube. */
const percent = 1.6;

/** Size of the front edge's wobble. */
const slosh = 1.05;
/** How quickly the wobble dies: 1 stops dead. */
const damping = 0.14;
/** How far the lost part thins as it is drawn back, 0 to 1. */
const neck = 0.66;
/** Radius of the drop at the tip of the lost part, as a share of the tube. */
const dropShare = 0.78;
/** Depth of the wave that runs along the top, in bar units. */
const waveDepth = 2.6;
/** Bubbles per event, before scaling with its size. */
const bubblesPerEvent = 4;
/** How far the middle of a colour change runs ahead of its edges. */
const dyeRun = 17;
/** Resting movement in bar units. */
const restMovement = 0.32;
/** Resting movement fades out over this long, then the liquid sleeps. */
const restSeconds = 4;

type Spring = { x: number; v: number; hz: number; damp: number };
type Packet = { from: number; dir: 1 | -1; age: number; size: number };
type Bubble = {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
};
type Dye = { color: string; tint: string; at: number };
type Point = [x: number, y: number];
type Surface = {
  canvas: HTMLCanvasElement;
  context: CanvasRenderingContext2D;
  unit: number;
  /** This tube's length against the full-size one. */
  scale: number;
};

const clamp = (value: number, low: number, high: number) =>
  Math.min(high, Math.max(low, value));
const smooth = (value: number) => {
  const t = clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
};
const white = (alpha: number) => `rgb(255 255 255 / ${alpha.toFixed(3)})`;
/** The larger of two, with the crease between them rounded off by `k`. */
const melt = (a: number, b: number, k: number) => {
  if (k <= 0.001) return Math.max(a, b);
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.max(a, b) + (h * h * k) / 4;
};
/** Half the height of a round-ended fill that stops at `end`. */
const pill = (x: number, end: number, radius: number) => {
  const into = x - (end - radius);
  if (into <= 0) return radius;
  return into >= radius ? 0 : Math.sqrt(radius * radius - into * into);
};

/** The liquid's colour and the pale one its lost part turns. */
export type LiquidColors = Readonly<{ color: string; tint: string }>;

/** One liquid on one canvas. All amounts are percentages of the tube. */
export class Liquid {
  /** Everything Anime.js moves. */
  private readonly drawn = { shown: 0, tint: 0, flash: 0, loose: 0, root: 0 };
  private left: number;
  private cut: number;
  /** What would be left after a spend still being decided. */
  private planned: number | null = null;
  private surface: Surface | undefined;
  private readonly bulge: Spring = { x: 0, v: 0, hz: 4.4, damp: damping };
  private readonly tilt: Spring = { x: 0, v: 0, hz: 2.9, damp: damping * 1.15 };
  private readonly ripple: Spring = {
    x: 0,
    v: 0,
    hz: 7.2,
    damp: damping * 0.9,
  };
  private packets: Packet[] = [];
  private bubbles: Bubble[] = [];
  private bands: { at: number }[] = [];
  private dyes: Dye[];
  private timeline: Timeline | undefined;
  private timer: Timer | undefined;
  private clock = 0;
  private lastShown: number;
  private speed = 0;
  private quiet = 0;
  private stillFor = 0;
  private seed = 7;
  private motion: Motion = motionDefaults;

  constructor(left: number, colors: LiquidColors) {
    this.left = this.cut = this.lastShown = left;
    this.drawn.shown = this.drawn.root = left;
    this.dyes = [{ ...colors, at: 1 }];
  }

  private get reduced() {
    return this.motion.reduced || this.motion.steps > 0;
  }
  private random() {
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 2147483647;
  }

  /** Draw on `canvas` until the returned call; `tube` states the motion. */
  attach(tube: HTMLElement, canvas: HTMLCanvasElement) {
    const context = canvas.getContext("2d");
    if (!context) return () => undefined;
    const surface: Surface = { canvas, context, unit: 1, scale: 1 };
    // Size is read here and on resize only, never inside a frame.
    const measure = () => {
      if (!canvas.offsetHeight) return;
      canvas.height = Math.round(canvas.offsetHeight * devicePixelRatio);
      canvas.width = Math.round(canvas.offsetWidth * devicePixelRatio);
      surface.unit = canvas.height / tall;
      surface.scale = canvas.width / surface.unit / 160;
      this.paint(surface);
    };
    this.surface = surface;
    this.motion = readMotion(tube);
    const timer = createTimer({
      onUpdate: ({ deltaTime }) => {
        this.tick(deltaTime);
      },
    });
    this.timer = timer;
    measure();
    const resize = new ResizeObserver(measure);
    resize.observe(canvas);
    return () => {
      resize.disconnect();
      this.timeline?.cancel();
      timer.cancel();
      this.surface = this.timer = undefined;
    };
  }

  /** The amount last asked for, so a new liquid can start from it. */
  get amountNow() {
    return this.left;
  }

  /** Read the motion again at an event boundary, and wake for it. */
  private refresh() {
    if (this.surface) this.motion = readMotion(this.surface.canvas);
    this.wake();
  }
  private wake() {
    this.quiet = 0;
    this.stillFor = 0;
    this.timer?.resume();
  }
  /** A theme with less stretch gets a calmer liquid. */
  private get size() {
    return (slosh * this.motion.stretch) / motionDefaults.stretch;
  }

  /** The true amount changed. The picture starts from what is on screen. */
  amount(left: number) {
    if (left === this.left) return;
    this.refresh();
    const before = this.left;
    this.left = left;
    this.timeline?.cancel();
    if (left > this.drawn.shown) this.pour(left);
    else this.hit(Math.max(1, before - left), left);
  }

  private hit(lost: number, left: number) {
    const { drawn, motion } = this;
    this.cut = left;
    const size = clamp(lost / 14, 0.32, 1.5);
    if (this.reduced) {
      drawn.loose = drawn.flash = 0;
      this.timeline = createTimeline()
        .add(drawn, { tint: 1, duration: 0 })
        .add(drawn, { shown: left, root: left, tint: 0, duration: 0 }, "+=650");
      return;
    }
    const push = this.size * size;
    this.bulge.v -= 100 * push;
    this.tilt.v += 52 * push;
    this.ripple.v += 34 * push;
    this.wave(left, 1, 0.8 * size);
    this.wave(left, -1, size);
    // Only a lost part that is already loose has a root to move.
    if (drawn.loose < 0.02) drawn.root = left;
    const away = drawn.shown - left;
    const ease = (
      name: "outQuad" | "outCubic" | "inOutSine",
      duration: number,
    ) => themedEase(motion, { ease: name, duration });
    this.timeline = createTimeline()
      .add(drawn, { tint: 1, ...ease("outQuad", 70) }, 0)
      .add(drawn, { flash: [1, 0], ...ease("outQuad", 300) }, 0)
      .add(drawn, { root: left, ...ease("outCubic", 260) }, 0)
      // It works loose while it holds, then goes.
      .add(drawn, { loose: 1, ...ease("inOutSine", 520) }, 380)
      .add(
        drawn,
        {
          shown: left,
          ...themedEase(motion, {
            // It lets go slowly and arrives fast: the plop is where it stops.
            ease: "in(1.9)",
            duration: 400 + 9 * Math.min(away, 40),
          }),
          onComplete: () => {
            this.plop(size);
          },
        },
        650,
      );
  }

  /** The drop meets the fill again. */
  private plop(size: number) {
    this.drawn.loose = this.drawn.tint = 0;
    const push = this.size * size;
    this.bulge.v += 120 * push;
    this.tilt.v -= 42 * push;
    this.wave(this.left, -1, size);
    this.fizz(size, this.left - 6);
  }

  private pour(left: number) {
    const { drawn, motion } = this;
    const from = drawn.shown;
    const more = left - from;
    if (this.reduced) {
      Object.assign(drawn, {
        shown: left,
        root: left,
        tint: 0,
        loose: 0,
        flash: 0,
      });
      this.cut = left;
      return;
    }
    const gulps = clamp(Math.round(more / 13), 2, 4);
    const line = createTimeline().add(
      drawn,
      {
        tint: 0,
        loose: 0,
        flash: 0,
        ...themedEase(motion, { ease: "outQuad", duration: 160 }),
      },
      0,
    );
    for (let gulp = 0; gulp < gulps; gulp += 1) {
      const last = gulp === gulps - 1;
      line.add(
        drawn,
        {
          shown: last ? left : from + (more * (gulp + 1)) / gulps,
          ...themedEase(motion, {
            ease: last ? "outCubic" : "inOut(2.4)",
            duration: last ? 340 : 235,
          }),
          onBegin: () => {
            this.bands.push({ at: 0 });
            this.wave(0, 1, 0.55);
          },
          onComplete: () => {
            this.bulge.v += (last ? 74 : 46) * this.size;
            this.tilt.v += (gulp % 2 ? -34 : 34) * this.size;
            this.wave(drawn.shown, -1, last ? 0.8 : 0.45);
            this.fizz(last ? 1 : 0.5, drawn.shown - 8);
            if (last) this.cut = drawn.root = left;
          },
        },
        gulp * 235,
      );
    }
    this.timeline = line;
  }

  /** Tint what would be spent down to `left`, or nothing. Nothing moves yet. */
  tintTo(left: number | null) {
    if (left === this.planned) return;
    this.planned = left;
    this.refresh();
  }

  /** Run a new colour through the liquid from its closed end. */
  color(colors: LiquidColors) {
    const current = this.dyes.at(-1);
    if (current?.color === colors.color && current.tint === colors.tint) return;
    this.refresh();
    const next = { ...colors, at: this.reduced ? 1 : 0 };
    this.dyes = this.reduced ? [next] : [...this.dyes, next].slice(-4);
    if (!this.reduced) this.bulge.v += 26 * this.size;
  }

  private wave(from: number, dir: 1 | -1, size: number) {
    this.packets = [
      ...this.packets,
      { from: from * percent, dir, age: 0, size },
    ].slice(-10);
  }
  private fizz(size: number, near: number) {
    const count = Math.round(bubblesPerEvent * clamp(size, 0.3, 1.3));
    for (let index = 0; index < count; index += 1)
      this.bubbles.push({
        x: near * percent - this.random() * 34,
        y: R - 2 - this.random() * 3,
        r: 0.55 + this.random() * 0.85,
        vx: -10 + this.random() * 16,
        vy: -4 - this.random() * 6,
        age: -this.random() * 0.25,
        life: 0.7 + this.random() * 0.8,
      });
    this.bubbles = this.bubbles.slice(-28);
  }

  private get springs() {
    return [this.bulge, this.tilt, this.ripple];
  }
  private tick(elapsed: number) {
    const seconds = Math.min(elapsed, 40) / 1000;
    if (seconds <= 0) return;
    if (this.reduced) {
      for (const spring of this.springs) spring.x = spring.v = 0;
      this.packets = [];
      this.bubbles = [];
      this.bands = [];
      this.dyes = this.dyes.slice(-1);
      this.lastShown = this.drawn.shown;
      this.speed = 0;
    } else this.step(seconds);
    const busy =
      this.timeline?.completed === false ||
      this.packets.length + this.bubbles.length + this.bands.length > 0 ||
      this.dyes.length > 1 ||
      Math.abs(this.speed) > 0.01 ||
      this.drawn.tint > 0 ||
      this.springs.some(({ v }) => Math.abs(v) > 0.4);
    this.quiet = busy ? 0 : this.quiet + 1;
    this.stillFor = busy ? 0 : this.stillFor + seconds;
    const asleep = this.stillFor >= (this.reduced ? 0.1 : restSeconds);
    // Resting movement is under a pixel a second, so a few frames are enough.
    if (!asleep && this.quiet > 2 && this.quiet % 4) return;
    if (this.surface) this.paint(this.surface);
    if (asleep) this.timer?.pause();
  }

  /** The resting movement, fading to none before the liquid sleeps. */
  private get rest() {
    if (this.reduced) return 0;
    return restMovement * clamp(restSeconds - this.stillFor, 0, 1);
  }

  private step(seconds: number) {
    this.clock += seconds;
    // The front edge is dragged by the amount's own movement.
    const speed = ((this.drawn.shown - this.lastShown) * percent) / seconds;
    const pull = clamp(speed - this.speed, -260, 260);
    this.lastShown = this.drawn.shown;
    this.speed = speed;
    this.bulge.v += pull * 0.16 * this.size;
    this.tilt.v -= pull * 0.1 * this.size;
    const steps = Math.ceil(seconds / 0.004);
    const dt = seconds / steps;
    for (const spring of this.springs) {
      const w = spring.hz * Math.PI * 2;
      for (let index = 0; index < steps; index += 1) {
        spring.v += (-w * w * spring.x - 2 * spring.damp * w * spring.v) * dt;
        spring.x += spring.v * dt;
      }
    }
    for (const packet of this.packets) packet.age += seconds;
    this.packets = this.packets.filter(({ age }) => age < 1.5);
    for (const band of this.bands) band.at += seconds / 0.42;
    this.bands = this.bands.filter(({ at }) => at < 1);
    for (const dye of this.dyes) dye.at = Math.min(1, dye.at + seconds / 0.8);
    // The newest colour that has run the whole tube hides all before it.
    let done = 0;
    this.dyes.forEach(({ at }, index) => {
      if (at >= 1) done = index;
    });
    if (done > 0) this.dyes = this.dyes.slice(done);
    for (const bubble of this.bubbles) {
      bubble.age += seconds;
      if (bubble.age < 0) continue;
      bubble.x +=
        (bubble.vx + Math.sin(bubble.age * 9 + bubble.r * 20) * 4) * seconds;
      bubble.vx *= 1 - 1.6 * seconds;
      bubble.y += bubble.vy * seconds;
      // It bursts at the top instead of queueing there.
      if (bubble.y < -R + 2.4)
        bubble.life = Math.min(bubble.life, bubble.age + 0.05);
    }
    this.bubbles = this.bubbles.filter(({ age, life }) => age < life);
  }

  /** How far the top of the liquid dips at `x`. The tube hides any rise. */
  private dip(x: number, tip: number, scale: number) {
    let sum = 0;
    for (const { from, dir, age, size } of this.packets) {
      let at = from * scale + dir * age * 150;
      // The closed end and the front edge send it back, weaker.
      let echo = 1;
      if (at < 0) {
        at = -at;
        echo = 0.6;
      }
      if (at > tip) {
        at = 2 * tip - at;
        echo *= 0.6;
      }
      const off = (x - at) / 13;
      if (Math.abs(off) > 2.6) continue;
      sum +=
        size *
        echo *
        Math.exp(-age * 3.1 - off * off) *
        Math.cos(off * 1.9) *
        Math.min(1, age * 14);
    }
    const depth = waveDepth * sum;
    return depth <= 0 ? 0 : 5.4 * Math.tanh(depth / 5.4);
  }

  /** The front edge at height `y`. Every term averages to about nothing. */
  private edge(y: number) {
    const n = clamp(y / R, -1, 1);
    const rest = this.rest;
    const limit = (value: number, most: number) =>
      most * Math.tanh(value / most);
    const bulge = limit(this.bulge.x, 5.2) + rest * Math.sin(this.clock * 1.7);
    const tilt =
      limit(this.tilt.x, 4.2) + rest * 1.3 * Math.sin(this.clock * 1.13 + 1);
    const ripple = limit(this.ripple.x, 1.3);
    // A blunt nose rather than a beak, and a lean that eases off at the wall.
    const nose = 0.7 * (1 / 3 - n * n) + 0.75 * (1 / 5 - n ** 4);
    const lean = Math.sin((n * Math.PI) / 2) * (1 - 0.35 * n * n);
    return bulge * nose + tilt * lean + ripple * Math.sin(n * Math.PI);
  }

  private outline(tip: number, scale: number) {
    const start = this.drawn.root * percent * scale;
    const away = Math.max(0, tip - start);
    const q = smooth(this.drawn.loose) * smooth(away / 3);
    const drop = R * (1 - (1 - dropShare) * smooth(away / 9));
    const thin = R * neck * smooth(away / 24);
    const k = 4 * smooth(away / 10);
    const reach = Math.max(1, away - drop);
    const upper: Point[] = [];
    const lower: Point[] = [];
    const count = 120;
    for (let index = 0; index <= count; index += 1) {
      const u = 1 - index / count;
      const x = tip * (1 - u * u);
      let half = pill(x, tip, R);
      if (q > 0.001 && index < count) {
        // Like pulled gum: wide where it leaves the fill, thinnest near the drop.
        const along = clamp((x - start + 3) / (reach + 3), 0, 1);
        const gum =
          R - thin * Math.sin((Math.PI / 2) * Math.min(1, along * 1.45)) ** 1.5;
        const bead =
          pill(x, tip, drop) * smooth((x - tip + drop * 3) / (drop * 2.1));
        const goo = melt(
          (gum * pill(x, tip - 0.6, drop)) / drop,
          bead,
          k * smooth((tip - x) / drop - 0.7),
        );
        half += (Math.min(R, goo) - half) * q;
      }
      const near = smooth(1 - (tip - x) / 17);
      const top = Math.max(-R + 2, half - this.dip(x, tip, scale));
      upper.push([x + near * this.edge(-top), -top]);
      lower.push([x + near * this.edge(half), half]);
    }
    return { upper, lower };
  }

  private body(upper: readonly Point[], lower: readonly Point[], from = -2) {
    const body = new Path2D();
    const trace = (points: readonly Point[]) => {
      let previous: Point | undefined;
      for (const point of points) {
        if (previous)
          body.quadraticCurveTo(
            previous[0],
            previous[1],
            (previous[0] + point[0]) / 2,
            (previous[1] + point[1]) / 2,
          );
        previous = point;
      }
    };
    body.moveTo(from, upper[0]?.[1] ?? 0);
    trace(upper);
    trace([...lower].reverse());
    body.lineTo(from, lower[0]?.[1] ?? 0);
    body.closePath();
    return body;
  }

  /** The tube on one side of a line across it; `at` gives x for each height. */
  private region(at: (n: number) => number, far: number) {
    const path = new Path2D();
    path.moveTo(far, -R - 1);
    for (let index = 0; index <= 20; index += 1) {
      // Closer together near the wall, where the curves are tightest.
      const n = Math.sin(((index / 10 - 1) * Math.PI) / 2);
      path.lineTo(at(n), n * (R + 0.5));
    }
    path.lineTo(far, R + 1);
    path.closePath();
    return path;
  }

  private paint({ context: c, canvas, unit, scale }: Surface) {
    const { shown, flash } = this.drawn;
    const tint = this.planned === null ? this.drawn.tint : 1;
    const tip = shown * percent * scale;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1;
    c.globalCompositeOperation = "source-over";
    c.clearRect(0, 0, canvas.width, canvas.height);
    const [base] = this.dyes;
    if (tip < 0.2 || !base) return;
    c.setTransform(unit, 0, 0, unit, 0, unit * R);
    const { upper, lower } = this.outline(tip, scale);
    c.fillStyle = base.color;
    const fill = this.body(upper, lower);
    c.fill(fill);
    // From here on paint only lands on liquid, so nothing can leave its shape.
    c.globalCompositeOperation = "source-atop";
    this.paintDyes(c, tip);
    // Caps' beads cast a soft shadow in their own colour; so does this one.
    c.globalCompositeOperation = "destination-over";
    const last = this.dyes.at(-1) ?? base;
    const arrived = (smooth((last.at - 0.6) / 0.4) * 100).toFixed(1);
    const glow = `color-mix(in oklab, ${last.color} ${arrived}%, ${base.color})`;
    c.fillStyle = glow;
    c.shadowColor = `color-mix(in srgb, ${glow} 55%, transparent)`;
    c.shadowBlur = 2.6 * unit;
    c.shadowOffsetX = 0.9 * unit;
    c.shadowOffsetY = 0.9 * unit;
    // Only the front has empty tube beside it, so only the front is blurred.
    const front = ([x]: Point) => x > tip - 16;
    c.fill(this.body(upper.filter(front), lower.filter(front), tip - 16));
    c.shadowColor = "transparent";
    c.globalCompositeOperation = "source-atop";
    const actualCut =
      Math.min(this.planned ?? this.cut, shown) * percent * scale;
    // A nonzero preview must remain visible on a short phone tube. Widen only
    // its paint, never the progress value or the actual-spend animation.
    const cut =
      this.planned !== null && actualCut < tip
        ? Math.max(0, Math.min(actualCut, tip - (8 * devicePixelRatio) / unit))
        : actualCut;
    if (tint > 0 && tip > cut) {
      const near = smooth((tip - cut) / 8);
      const lost = this.region(
        (n) => cut + near * (2.4 * (1 / 3 - n * n) + this.edge(n * R) * 0.45),
        tip + 20,
      );
      const { color, tint: pale } = this.dyes.at(-1) ?? base;
      const soft = smooth(this.drawn.loose);
      const pull = c.createLinearGradient(
        cut - 3,
        0,
        cut + 4 + (tip - cut) * 0.75,
        0,
      );
      pull.addColorStop(
        0,
        `color-mix(in oklab, ${color} ${(soft * 100).toFixed(1)}%, ${pale})`,
      );
      pull.addColorStop(1, pale);
      c.globalAlpha = tint * (0.3 + 0.7 * smooth((tip - cut) / 9));
      c.fillStyle = pull;
      c.fill(lost);
      if (flash > 0) {
        c.globalAlpha = flash * 0.75;
        c.fillStyle = "white";
        c.fill(lost);
      }
      c.globalAlpha = 1;
    }
    this.paintLight(c, tip, upper);
  }

  /** Like dye in a pipe, the middle of a new colour runs ahead of its edges. */
  private paintDyes(c: CanvasRenderingContext2D, tip: number) {
    const run = dyeRun;
    for (const dye of this.dyes.slice(1)) {
      // It starts at the closed end and is past the front edge when it is done.
      const head = -9 + smooth(dye.at) * (tip + 24 + run * 0.3);
      const lead = run * Math.sin(Math.min(1, dye.at * 1.3) * Math.PI);
      c.fillStyle = dye.color;
      for (let pass = 0; pass < 16; pass += 1) {
        c.globalAlpha = 0.1 + pass * 0.045;
        c.fill(
          this.region(
            (n) =>
              head +
              7 -
              pass * 0.95 +
              // A round nose, with a slow curl so it is never quite straight.
              lead * Math.sqrt(Math.max(0, 1 - n * n * 0.98)) +
              run * 0.13 * Math.sin(n * 3.4 + this.clock * 7 + pass * 0.12),
            -3,
          ),
        );
      }
    }
    c.globalAlpha = 1;
  }

  private paintLight(
    c: CanvasRenderingContext2D,
    tip: number,
    upper: readonly Point[],
  ) {
    // Caps' own plastic shading, from styles/progress/material.css.
    const shade = c.createLinearGradient(0, -R, 0, R);
    shade.addColorStop(0, "rgb(0 0 0 / 0.12)");
    shade.addColorStop(0.45, white(0.08));
    shade.addColorStop(0.65, white(0));
    shade.addColorStop(1, "rgb(0 0 0 / 0.18)");
    c.fillStyle = shade;
    c.fillRect(-2, -R - 1, tip + 24, tall + 2);
    for (const { x, y, r, age, life } of this.bubbles) {
      if (age < 0) continue;
      c.fillStyle = white(0.42 * Math.sin((age / life) * Math.PI));
      c.beginPath();
      c.arc(x, y, r, 0, Math.PI * 2);
      c.fill();
    }
    // The bead light from Caps' gooey parts (components/gooey.tsx), stretched
    // along the fill: one broad soft shine, high and a little to the left.
    const reach = Math.max(9, tip * 0.62);
    const light = (
      x: number,
      y: number,
      rx: number,
      ry: number,
      strong: number,
    ) => {
      c.save();
      c.translate(x, y);
      c.scale(rx, ry);
      const shine = c.createRadialGradient(0, 0, 0, 0, 0, 1);
      shine.addColorStop(0, white(strong));
      shine.addColorStop(0.45, white(strong * 0.62));
      shine.addColorStop(1, white(0));
      c.fillStyle = shine;
      c.fillRect(-1, -1, 2, 2);
      c.restore();
    };
    const top = (x: number) => {
      const u = 1 - Math.sqrt(clamp(1 - x / tip, 0, 1));
      return upper[Math.round(u * (upper.length - 1))]?.[1] ?? -R;
    };
    light(tip * 0.42, -1.9, reach, 4.6, 0.34);
    // Each gulp of a refill is a pale lump swallowed along the tube.
    for (const { at } of this.bands)
      light(at * (tip + 14) - 7, 0.4, 15, 6.4, 0.6 * Math.sin(at * Math.PI));
    // The wet part: a small bright glint that rides the front edge.
    const front = this.edge(-2.4);
    if (tip > 8) {
      const x = tip - 5.6;
      light(x + front * 0.6, Math.min(0, top(x) + 3), 3.6, 1.7, 0.8);
      light(x + 1.2 + front * 0.5, 3.1, 5.4, 2.4, 0.17);
    }
    // Where a wave has opened the top, its lip catches the light.
    c.beginPath();
    for (const [x, y] of upper) {
      if (x > tip - 7) break;
      // Flush with the tube it sits out of sight, so it never starts abruptly.
      c.lineTo(x, y + 0.6 - 1.4 * (1 - smooth((y + R) / 1.8)));
    }
    c.lineWidth = 0.9;
    c.strokeStyle = white(0.4);
    c.stroke();
  }
}
