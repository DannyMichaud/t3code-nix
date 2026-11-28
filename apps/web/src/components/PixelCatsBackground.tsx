import { useEffect, useRef } from "react";

import { observeResize } from "~/lib/observeResize";

interface CatPalette {
  readonly outline: string;
  readonly base: string;
  readonly stripe: string;
  readonly light: string;
  readonly eye: string;
  readonly nose: string;
}

const CAT_PALETTES: readonly CatPalette[] = [
  {
    // Ginger tabby
    outline: "#5a2a0c",
    base: "#e88a3c",
    stripe: "#b8561c",
    light: "#f7e4c8",
    eye: "#68c860",
    nose: "#f09098",
  },
  {
    // Tuxedo
    outline: "#121218",
    base: "#2d2d38",
    stripe: "#424252",
    light: "#f2f0e6",
    eye: "#f5c242",
    nose: "#e898a2",
  },
  {
    // Calico
    outline: "#3d2b1f",
    base: "#f2eadc",
    stripe: "#d97736",
    light: "#fffaf0",
    eye: "#e8a838",
    nose: "#eb8f99",
  },
  {
    // Grey tabby
    outline: "#2f3542",
    base: "#8c96a6",
    stripe: "#5b6475",
    light: "#dce1ea",
    eye: "#5fd4c4",
    nose: "#e696a0",
  },
  {
    // Siamese
    outline: "#36251d",
    base: "#eadbc8",
    stripe: "#5c4234",
    light: "#f7efe4",
    eye: "#6cb4ee",
    nose: "#4b362b",
  },
  {
    // Gruvbox amber
    outline: "#3c2f18",
    base: "#fabd2f",
    stripe: "#d65d0e",
    light: "#ebdbb2",
    eye: "#8ec07c",
    nose: "#fb4934",
  },
  {
    // Midnight void
    outline: "#100e17",
    base: "#242030",
    stripe: "#38324a",
    light: "#5e5673",
    eye: "#b8bb26",
    nose: "#a87084",
  },
];

// 16x12 pixel-art cat frames facing right. Legend:
// o=outline, b=base fur, s=stripes/patches, w=belly/paws, e=eyes, p=nose, .=transparent
type SpriteGrid = readonly string[];

const WALK_FRAMES: readonly SpriteGrid[] = [
  [
    ".........o...o..",
    ".o.......ob.bo..",
    "o.o......obpbo..",
    "o........bbbbbo.",
    ".o..ooooobbeebe.",
    "..oobbsbsbbbpbo.",
    "..obbsbsbbbbbb..",
    "..obbbbbbbbwwo..",
    "...obbbwwwbbo...",
    "...ob.o...ob.o..",
    "..ow..o....o..w.",
    "..w...w....w....",
  ],
  [
    ".........o...o..",
    "..o......ob.bo..",
    ".o.o.....obpbo..",
    ".o.......bbbbbo.",
    ".o..ooooobbeebe.",
    "..oobbsbsbbbpbo.",
    "..obbsbsbbbbbb..",
    "..obbbbbbbbwwo..",
    "...obbbwwwbbo...",
    "....o.bo..o.bo..",
    "....o.w...o.w...",
    "....w.....w.....",
  ],
  [
    ".........o...o..",
    ".........ob.bo..",
    "oo.......obpbo..",
    "..o......bbbbbo.",
    ".o..ooooobbeebe.",
    "..oobbsbsbbbpbo.",
    "..obbsbsbbbbbb..",
    "..obbbbbbbbwwo..",
    "...obbbwwwbbo...",
    "....ob..o..ob.o.",
    ".....o..w..w..o.",
    ".....w........w.",
  ],
  [
    ".........o...o..",
    "..oo.....ob.bo..",
    ".o.......obpbo..",
    ".o.......bbbbbo.",
    "..o.ooooobbeebe.",
    "..oobbsbsbbbpbo.",
    "..obbsbsbbbbbb..",
    "..obbbbbbbbwwo..",
    "...obbbwwwbbo...",
    "...o.bo....o.bo.",
    "...w..o....w..o.",
    "......w.......w.",
  ],
];

const JUMP_FRAME: SpriteGrid = [
  ".........o...o..",
  ".........ob.bo..",
  ".........obpbo..",
  "oo.......bbbbbo.",
  "..ooooooobbeebe.",
  "...obbsbsbbbpbo.",
  "..obbsbsbbbbbb..",
  "..obbbbbbbbwwo..",
  ".ob.bbbwwwbb.o..",
  "ow..o......o..w.",
  "w.............w.",
  "................",
];

const SIT_FRAMES: readonly SpriteGrid[] = [
  [
    "........o...o...",
    "........ob.bo...",
    "........obpbo...",
    ".......obbbbbo..",
    ".......obbeebe..",
    ".o.....obbbpbo..",
    "o.o...obbsbbb...",
    "o....obbsbsbbo..",
    ".o..oobbbbbwbo..",
    "..ooobbbbwwwbo..",
    "....obbbwwwwbo..",
    "....ooww..wwwo..",
  ],
  [
    "........o...o...",
    "........ob.bo...",
    "........obpbo...",
    ".......obbbbbo..",
    ".......obbeebe..",
    ".......obbbpbo..",
    "..o...obbsbbb...",
    ".o.o.obbsbsbbo..",
    "..o.oobbbbbwbo..",
    "..ooobbbbwwwbo..",
    "....obbbwwwwbo..",
    "....ooww..wwwo..",
  ],
];

const SIT_BLINK_FRAME: SpriteGrid = [
  "........o...o...",
  "........ob.bo...",
  "........obpbo...",
  ".......obbbbbo..",
  ".......obboobo..",
  "..o....obbbpbo..",
  ".o.o..obbsbbb...",
  ".o...obbsbsbbo..",
  "..o.oobbbbbwbo..",
  "..ooobbbbwwwbo..",
  "....obbbwwwwbo..",
  "....ooww..wwwo..",
];

const NAP_FRAMES: readonly SpriteGrid[] = [
  [
    "................",
    "................",
    "................",
    ".........o..o...",
    "....ooooob.bo...",
    "..oobbsbsbbpbo..",
    ".obbsbsbbboobo..",
    ".obbbbbbbbbbpo..",
    "oobbbbbbbwwwbo..",
    "o.obbbwwwwwwbo..",
    ".ooooooooooooo..",
    "................",
  ],
  [
    "................",
    "................",
    "................",
    "................",
    "....oooo.o..o...",
    "..oobbsbob.bo...",
    ".obbsbsbsbbpbo..",
    ".obbbbbbbboobo..",
    "oobbbbbbbbbpbo..",
    "o.obbbwwwwwwbo..",
    ".ooooooooooooo..",
    "................",
  ],
];

type CatAction = "walk" | "sprint" | "hop" | "sit" | "nap";

interface DustPuff {
  x: number;
  y: number;
  age: number;
  maxAge: number;
}

interface PixelCat {
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  pixelSize: number;
  palette: CatPalette;
  action: CatAction;
  actionTimer: number;
  animTime: number;
  hopProgress: number;
  hopDuration: number;
  blinkTimer: number;
}

const SPRITE_WIDTH = 16;
const SPRITE_HEIGHT = 12;
const TARGET_FPS = 15;
const FRAME_INTERVAL_MS = 1000 / TARGET_FPS;
const REDUCED_MOTION_INTERVAL_MS = 600;

function randomRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function randomPalette(): CatPalette {
  const index = Math.floor(Math.random() * CAT_PALETTES.length);
  return CAT_PALETTES[index] ?? CAT_PALETTES[0]!;
}

function desiredCatCount(width: number, height: number): number {
  const areaFactor = Math.round((width * height) / 220_000);
  return Math.max(3, Math.min(7, areaFactor + 2));
}

function pickNextAction(cat: PixelCat, reducedMotion: boolean): void {
  if (reducedMotion) {
    cat.action = Math.random() < 0.5 ? "sit" : "nap";
    cat.vx = 0;
    cat.vy = 0;
    cat.actionTimer = randomRange(4, 10);
    return;
  }

  const roll = Math.random();
  if (roll < 0.52) {
    cat.action = "walk";
    if (Math.random() < 0.25) {
      cat.facing = cat.facing === 1 ? -1 : 1;
    }
    const speed = randomRange(28, 52);
    cat.vx = cat.facing * speed;
    cat.vy = randomRange(-11, 11);
    cat.actionTimer = randomRange(2.4, 6.2);
  } else if (roll < 0.72) {
    cat.action = "sprint";
    if (Math.random() < 0.35) {
      cat.facing = cat.facing === 1 ? -1 : 1;
    }
    const speed = randomRange(82, 128);
    cat.vx = cat.facing * speed;
    cat.vy = randomRange(-18, 18);
    cat.actionTimer = randomRange(1.2, 2.8);
  } else if (roll < 0.82) {
    cat.action = "hop";
    const speed = randomRange(52, 84);
    cat.vx = cat.facing * speed;
    cat.vy = randomRange(-8, 8);
    cat.hopProgress = 0;
    cat.hopDuration = randomRange(0.45, 0.65);
    cat.actionTimer = cat.hopDuration;
  } else if (roll < 0.93) {
    cat.action = "sit";
    cat.vx = 0;
    cat.vy = 0;
    cat.actionTimer = randomRange(1.8, 4.2);
  } else {
    cat.action = "nap";
    cat.vx = 0;
    cat.vy = 0;
    cat.actionTimer = randomRange(3.2, 6.5);
  }
}

function createCat(
  width: number,
  height: number,
  fromEdge: boolean,
  reducedMotion: boolean,
): PixelCat {
  const pixelSize = Math.random() < 0.55 ? 3 : 2;
  const spritePxW = SPRITE_WIDTH * pixelSize;
  const spritePxH = SPRITE_HEIGHT * pixelSize;
  const facing: 1 | -1 = Math.random() < 0.5 ? 1 : -1;
  const minY = Math.max(48, Math.min(height - spritePxH - 24, 64));
  const maxY = Math.max(minY + 1, height - spritePxH - 20);
  const x = fromEdge
    ? facing === 1
      ? -spritePxW - randomRange(6, 40)
      : width + randomRange(6, 40)
    : randomRange(24, Math.max(32, width - spritePxW - 24));
  const y = randomRange(minY, maxY);

  const cat: PixelCat = {
    x,
    y,
    vx: 0,
    vy: 0,
    facing,
    pixelSize,
    palette: randomPalette(),
    action: "walk",
    actionTimer: 0,
    animTime: randomRange(0, 10),
    hopProgress: 0,
    hopDuration: 0.55,
    blinkTimer: randomRange(1.5, 4.5),
  };

  if (fromEdge && !reducedMotion) {
    cat.action = Math.random() < 0.3 ? "sprint" : "walk";
    cat.vx = facing * (cat.action === "sprint" ? randomRange(80, 118) : randomRange(32, 54));
    cat.vy = randomRange(-9, 9);
    cat.actionTimer = randomRange(2.5, 5.5);
  } else {
    pickNextAction(cat, reducedMotion);
  }

  return cat;
}

function resolveColor(code: string, palette: CatPalette): string | null {
  switch (code) {
    case "o":
      return palette.outline;
    case "b":
      return palette.base;
    case "s":
      return palette.stripe;
    case "w":
      return palette.light;
    case "e":
      return palette.eye;
    case "p":
      return palette.nose;
    default:
      return null;
  }
}

function drawSprite(
  ctx: CanvasRenderingContext2D,
  sprite: SpriteGrid,
  x: number,
  y: number,
  pixelSize: number,
  facing: 1 | -1,
  palette: CatPalette,
): void {
  const baseX = Math.round(x);
  const baseY = Math.round(y);

  for (let row = 0; row < sprite.length; row += 1) {
    const line = sprite[row];
    if (!line) continue;
    for (let col = 0; col < line.length; col += 1) {
      const code = line[col];
      if (!code || code === ".") continue;
      const fill = resolveColor(code, palette);
      if (!fill) continue;
      const drawCol = facing === 1 ? col : SPRITE_WIDTH - 1 - col;
      ctx.fillStyle = fill;
      ctx.fillRect(baseX + drawCol * pixelSize, baseY + row * pixelSize, pixelSize, pixelSize);
    }
  }
}

function drawNapZ(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  pixelSize: number,
  animTime: number,
  color: string,
): void {
  const phase = (animTime * 0.7) % 1;
  const zx = Math.round(x + phase * pixelSize * 3);
  const zy = Math.round(y - phase * pixelSize * 5);
  const s = Math.max(2, Math.floor(pixelSize * 0.8));
  ctx.fillStyle = color;
  ctx.fillRect(zx, zy, s * 3, s);
  ctx.fillRect(zx + s, zy + s, s, s);
  ctx.fillRect(zx, zy + s * 2, s * 3, s);
}

export function PixelCatsBackground() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- drives the background pixel-cat canvas animation loop, resize listener, and tab-visibility pause
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    let reducedMotion = motionQuery.matches;
    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      const parent = canvas.parentElement;
      width = parent?.clientWidth || window.innerWidth;
      height = parent?.clientHeight || window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.imageSmoothingEnabled = false;
    };
    resize();

    const cats: PixelCat[] = [];
    const targetInitialCount = desiredCatCount(width, height);
    for (let i = 0; i < targetInitialCount; i += 1) {
      cats.push(createCat(width, height, false, reducedMotion));
    }

    const puffs: DustPuff[] = [];
    let rafId = 0;
    let lastFrameTime = performance.now();
    let lastDrawTime = 0;
    let puffCooldown = 0;

    const update = (dt: number) => {
      const wanted = desiredCatCount(width, height);
      while (cats.length < wanted) {
        cats.push(createCat(width, height, true, reducedMotion));
      }
      if (cats.length > wanted + 2) {
        cats.length = wanted;
      }

      puffCooldown = Math.max(0, puffCooldown - dt);

      for (let i = 0; i < cats.length; i += 1) {
        const cat = cats[i]!;
        cat.animTime += dt;
        cat.actionTimer -= dt;
        cat.blinkTimer -= dt;
        if (cat.blinkTimer < -0.18) {
          cat.blinkTimer = randomRange(2.2, 5.2);
        }

        const spriteW = SPRITE_WIDTH * cat.pixelSize;
        const spriteH = SPRITE_HEIGHT * cat.pixelSize;

        if (cat.action === "hop") {
          cat.hopProgress = Math.min(1, cat.hopProgress + dt / cat.hopDuration);
        }

        cat.x += cat.vx * dt;
        cat.y += cat.vy * dt;

        if (cat.action === "sprint" && puffCooldown <= 0 && Math.random() < 0.45) {
          puffs.push({
            x: cat.x + (cat.facing === 1 ? 2 * cat.pixelSize : spriteW - 3 * cat.pixelSize),
            y: cat.y + spriteH - cat.pixelSize,
            age: 0,
            maxAge: 0.45,
          });
          puffCooldown = 0.08;
        }

        const minY = 52;
        const maxY = Math.max(minY + 1, height - spriteH - 16);
        if (cat.y < minY) {
          cat.y = minY;
          cat.vy = Math.abs(cat.vy);
        } else if (cat.y > maxY) {
          cat.y = maxY;
          cat.vy = -Math.abs(cat.vy);
        }

        const margin = spriteW + 56;
        if (cat.x < -margin || cat.x > width + margin) {
          cats[i] = createCat(width, height, true, reducedMotion);
          continue;
        }

        if (cat.actionTimer <= 0) {
          pickNextAction(cat, reducedMotion);
        }
      }

      for (let i = puffs.length - 1; i >= 0; i -= 1) {
        const puff = puffs[i]!;
        puff.age += dt;
        puff.y -= 10 * dt;
        if (puff.age >= puff.maxAge) {
          puffs.splice(i, 1);
        }
      }
    };

    const draw = () => {
      ctx.clearRect(0, 0, width, height);

      for (const puff of puffs) {
        const alpha = Math.max(0, 1 - puff.age / puff.maxAge) * 0.45;
        ctx.fillStyle = `rgba(220, 210, 190, ${alpha.toFixed(2)})`;
        ctx.fillRect(Math.round(puff.x), Math.round(puff.y), 3, 3);
      }

      const sorted = [...cats].sort((a, b) => a.y - b.y);
      for (const cat of sorted) {
        let sprite: SpriteGrid;
        let hopOffsetY = 0;

        if (cat.action === "hop") {
          sprite = JUMP_FRAME;
          hopOffsetY = -Math.sin(cat.hopProgress * Math.PI) * cat.pixelSize * 6;
        } else if (cat.action === "sit") {
          if (cat.blinkTimer < 0) {
            sprite = SIT_BLINK_FRAME;
          } else {
            const sitIdx = Math.floor(cat.animTime * 2.5) % SIT_FRAMES.length;
            sprite = SIT_FRAMES[sitIdx] ?? SIT_FRAMES[0]!;
          }
        } else if (cat.action === "nap") {
          const napIdx = Math.floor(cat.animTime * 1.1) % NAP_FRAMES.length;
          sprite = NAP_FRAMES[napIdx] ?? NAP_FRAMES[0]!;
        } else {
          const speedRate = cat.action === "sprint" ? 12 : 6.5;
          const walkIdx = Math.floor(cat.animTime * speedRate) % WALK_FRAMES.length;
          sprite = WALK_FRAMES[walkIdx] ?? WALK_FRAMES[0]!;
        }

        // Subtle grounded shadow directly beneath the cat
        ctx.fillStyle = "rgba(0, 0, 0, 0.16)";
        const shadowW = SPRITE_WIDTH * cat.pixelSize * 0.62;
        const shadowX = cat.x + SPRITE_WIDTH * cat.pixelSize * 0.2;
        const shadowY = cat.y + SPRITE_HEIGHT * cat.pixelSize - cat.pixelSize * 0.5;
        ctx.fillRect(Math.round(shadowX), Math.round(shadowY), Math.round(shadowW), cat.pixelSize);

        drawSprite(ctx, sprite, cat.x, cat.y + hopOffsetY, cat.pixelSize, cat.facing, cat.palette);

        if (cat.action === "nap") {
          const headX = cat.facing === 1 ? cat.x + 12 * cat.pixelSize : cat.x + 2 * cat.pixelSize;
          drawNapZ(
            ctx,
            headX,
            cat.y + 2 * cat.pixelSize,
            cat.pixelSize,
            cat.animTime,
            cat.palette.light,
          );
        }
      }
    };

    const tick = (now: number) => {
      if (document.hidden) {
        rafId = 0;
        return;
      }

      const interval = reducedMotion ? REDUCED_MOTION_INTERVAL_MS : FRAME_INTERVAL_MS;
      if (now - lastDrawTime >= interval) {
        const dt = Math.min((now - lastFrameTime) / 1000, 0.1);
        lastFrameTime = now;
        lastDrawTime = now;
        update(dt);
        draw();
      }
      rafId = window.requestAnimationFrame(tick);
    };

    const startLoop = () => {
      if (rafId !== 0 || document.hidden) return;
      lastFrameTime = performance.now();
      lastDrawTime = 0;
      rafId = window.requestAnimationFrame(tick);
    };

    const stopLoop = () => {
      if (rafId !== 0) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        stopLoop();
      } else {
        startLoop();
      }
    };

    const onReducedMotionChange = (event: MediaQueryListEvent) => {
      reducedMotion = event.matches;
      for (const cat of cats) {
        pickNextAction(cat, reducedMotion);
      }
    };

    const stopObservingResize = canvas.parentElement
      ? observeResize(canvas.parentElement, resize)
      : undefined;
    window.addEventListener("resize", resize);
    document.addEventListener("visibilitychange", onVisibilityChange);
    motionQuery.addEventListener("change", onReducedMotionChange);

    draw();
    startLoop();

    return () => {
      stopLoop();
      stopObservingResize?.();
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      motionQuery.removeEventListener("change", onReducedMotionChange);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-testid="pixel-cats-background"
      className="pointer-events-none absolute inset-0 z-0 h-full w-full opacity-40 [image-rendering:pixelated] dark:opacity-45"
    />
  );
}
