import { useEffect, useRef } from "react";

import { useTheme } from "~/hooks/useTheme";
import { observeResize } from "~/lib/observeResize";
import { getThemeDefinition, OPENSTARS_THEME_ID, resolveThemeHalf } from "~/themePalette";

export type PixelCatsVariant = "classic" | "space";

export function pixelCatsVariantForTheme(themeId: string | null): PixelCatsVariant {
  return themeId === OPENSTARS_THEME_ID ? "space" : "classic";
}

interface CatPalette {
  readonly outline: string;
  readonly base: string;
  readonly stripe: string;
  readonly light: string;
  readonly eye: string;
  readonly nose: string;
  readonly suitAccent: string;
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
    suitAccent: "#ff7b47",
  },
  {
    // Tuxedo
    outline: "#121218",
    base: "#2d2d38",
    stripe: "#424252",
    light: "#f2f0e6",
    eye: "#f5c242",
    nose: "#e898a2",
    suitAccent: "#5cd6ff",
  },
  {
    // Calico
    outline: "#3d2b1f",
    base: "#f2eadc",
    stripe: "#d97736",
    light: "#fffaf0",
    eye: "#e8a838",
    nose: "#eb8f99",
    suitAccent: "#e879f9",
  },
  {
    // Grey tabby
    outline: "#2f3542",
    base: "#8c96a6",
    stripe: "#5b6475",
    light: "#dce1ea",
    eye: "#5fd4c4",
    nose: "#e696a0",
    suitAccent: "#4ee0b0",
  },
  {
    // Siamese
    outline: "#36251d",
    base: "#eadbc8",
    stripe: "#5c4234",
    light: "#f7efe4",
    eye: "#6cb4ee",
    nose: "#4b362b",
    suitAccent: "#f4c152",
  },
  {
    // Gruvbox amber
    outline: "#3c2f18",
    base: "#fabd2f",
    stripe: "#d65d0e",
    light: "#ebdbb2",
    eye: "#8ec07c",
    nose: "#fb4934",
    suitAccent: "#ff6b8b",
  },
  {
    // Midnight void
    outline: "#100e17",
    base: "#242030",
    stripe: "#38324a",
    light: "#5e5673",
    eye: "#b8bb26",
    nose: "#a87084",
    suitAccent: "#9b8cff",
  },
];

// Classic 16x12 pixel-art cat frames facing right.
// Legend: o=outline, b=base fur, s=stripes, w=belly/paws, e=eyes, p=nose, .=transparent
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

// Spacesuit 20x16 pixel-art astronaut cat frames facing right.
// Extra legend: g=helmet rim, h=glass glare, v=tinted visor, k=suit outline,
// u=suit white, d=suit shade/boots, r=gold collar/belt, a=mission accent,
// j=jetpack, f=cyan thruster flame, y=gold thruster core
const SPACE_WALK_FRAMES: readonly SpriteGrid[] = [
  [
    "..........gggggg....",
    ".........ghvvvvgg...",
    "........ghovvvovvg..",
    "........gvobvvbovg..",
    "........gvbbbbbbvg..",
    "........gvbbeebevg..",
    "..kk....gvbbbpbovg..",
    ".kuuk.kjjggwwwwgg...",
    ".kdk..kjaakrrrrrk...",
    "..kk.kkjjkuuuuuuk...",
    "...kkkkuuuuaauuuuk..",
    "....kuuuuuudduuuuk..",
    ".....krrrrrdddrrk...",
    ".....kuuk....kuuk...",
    "....kddk......kddk..",
    "....kkkk......kkkk..",
  ],
  [
    "..........gggggg....",
    ".........ghvvvvgg...",
    "........ghovvvovvg..",
    "........gvobvvbovg..",
    "........gvbbbbbbvg..",
    "........gvbbeebevg..",
    "...kk...gvbbbpbovg..",
    "..kuukkjjggwwwwgg...",
    "..kdk.kjaakrrrrrk...",
    "...kkkkjjkuuuuuuk...",
    "...kkkkuuuuaauuuuk..",
    "....kuuuuuudduuuuk..",
    ".....krrrrrdddrrk...",
    ".......kuuk.kuuk....",
    ".......kddk.kddk....",
    ".......kkkk.kkkk....",
  ],
  [
    "..........gggggg....",
    ".........ghvvvvgg...",
    "........ghovvvovvg..",
    "........gvobvvbovg..",
    "........gvbbbbbbvg..",
    "........gvbbeebevg..",
    "....kk..gvbbbpbovg..",
    "..kkuukjjggwwwwgg...",
    "..kdk.kjaakrrrrrk...",
    "...kkkkjjkuuuuuuk...",
    "...kkkkuuuuaauuuuk..",
    "....kuuuuuudduuuuk..",
    ".....krrrrrdddrrk...",
    "......kuuk...kuuk...",
    "......kddk...kddk...",
    "......kkkk...kkkk...",
  ],
  [
    "..........gggggg....",
    ".........ghvvvvgg...",
    "........ghovvvovvg..",
    "........gvobvvbovg..",
    "........gvbbbbbbvg..",
    "........gvbbeebevg..",
    "...kk...gvbbbpbovg..",
    ".kkuukkjjggwwwwgg...",
    ".kdk..kjaakrrrrrk...",
    "..kkkkkjjkuuuuuuk...",
    "...kkkkuuuuaauuuuk..",
    "....kuuuuuudduuuuk..",
    ".....krrrrrdddrrk...",
    ".....kuuk..kuuk.....",
    ".....kddk..kddk.....",
    ".....kkkk..kkkk.....",
  ],
];

const SPACE_BOOST_FRAMES: readonly SpriteGrid[] = [
  [
    "..........gggggg....",
    ".........ghvvvvgg...",
    "........ghovvvovvg..",
    "........gvobvvbovg..",
    "........gvbbbbbbvg..",
    "........gvbbeebevg..",
    "....kk..gvbbbpbovg..",
    "..ffkjjk.ggwwwwgg...",
    ".yffkjaak.krrrrrk...",
    "fffkkjjkuuuuuuuuuk..",
    ".yffkkuuuuaauuuuuk..",
    "..f.kuuuuuudduuuuk..",
    "....krrrrrrdddrrk...",
    "...kddk......kddk...",
    "...kkk........kkk...",
    "....................",
  ],
  [
    "..........gggggg....",
    ".........ghvvvvgg...",
    "........ghovvvovvg..",
    "........gvobvvbovg..",
    "........gvbbbbbbvg..",
    "........gvbbeebevg..",
    "....kk..gvbbbpbovg..",
    "...fkjjk.ggwwwwgg...",
    "..ffkjaak.krrrrrk...",
    ".yffkjjkuuuuuuuuuk..",
    "..ffkkuuuuaauuuuuk..",
    "...fkuuuuuudduuuuk..",
    "....krrrrrrdddrrk...",
    "...kddk......kddk...",
    "...kkk........kkk...",
    "....................",
  ],
];

const SPACE_HOP_FRAME: SpriteGrid = [
  "..........gggggg....",
  ".........ghvvvvgg...",
  "........ghovvvovvg..",
  "........gvobvvbovg..",
  "........gvbbbbbbvg..",
  "........gvbbeebevg..",
  ".kk.....gvbbbpbovg..",
  "kuuk..kjjggwwwwgg...",
  ".kdk..kjaakrrrrrk...",
  "..kk.kkjjkuuuuuuk...",
  "...kkkkuuuuaauuuuk..",
  "....kuuuuuudduuuuk..",
  "....krrrrrrdddrrk...",
  "...kddk.......kddk..",
  "...kkk.........kkk..",
  "....................",
];

const SPACE_SIT_FRAMES: readonly SpriteGrid[] = [
  [
    ".........gggggg.....",
    "........ghvvvvgg....",
    ".......ghovvvovvg...",
    ".......gvobvvbovg...",
    ".......gvbbbbbbvg...",
    ".......gvbbeebevg...",
    ".......gvbbbpbovg...",
    "........ggwwwwgg....",
    "..kk..kjjkrrrrrk....",
    ".kuuk.kjaauuuuuuk...",
    ".kdk..kjjkuuuaauuk..",
    "..kk.kkkuuuuuduuuk..",
    "...kkkkkuuuuuduuuk..",
    ".....kuuurrrrruuuk..",
    ".....kdddk...kdddk..",
    ".....kkkkk...kkkkk..",
  ],
  [
    ".........gggggg.....",
    "........ghvvvvgg....",
    ".......ghovvvovvg...",
    ".......gvobvvbovg...",
    ".......gvbbbbbbvg...",
    ".......gvbbeebevg...",
    ".......gvbbbpbovg...",
    "........ggwwwwgg....",
    "...kk.kjjkrrrrrk....",
    "..kuukkjaauuuuuuk...",
    "..kdk.kjjkuuuaauuk..",
    "...kkkkkuuuuuduuuk..",
    "...kkkkkuuuuuduuuk..",
    ".....kuuurrrrruuuk..",
    ".....kdddk...kdddk..",
    ".....kkkkk...kkkkk..",
  ],
];

const SPACE_SIT_BLINK_FRAME: SpriteGrid = [
  ".........gggggg.....",
  "........ghvvvvgg....",
  ".......ghovvvovvg...",
  ".......gvobvvbovg...",
  ".......gvbbbbbbvg...",
  ".......gvbboobovg...",
  ".......gvbbbpbovg...",
  "........ggwwwwgg....",
  "...kk.kjjkrrrrrk....",
  "..kuukkjaauuuuuuk...",
  "..kdk.kjjkuuuaauuk..",
  "...kkkkkuuuuuduuuk..",
  "...kkkkkuuuuuduuuk..",
  ".....kuuurrrrruuuk..",
  ".....kdddk...kdddk..",
  ".....kkkkk...kkkkk..",
];

const SPACE_NAP_FRAMES: readonly SpriteGrid[] = [
  [
    "....................",
    "....................",
    "....................",
    "....................",
    "..........gggggg....",
    ".........ghvvvvgg...",
    "........ghovvvovvg..",
    "....kkkkkvobvvbovg..",
    "..kkuuuukvbboobovg..",
    ".kuuuaauuvbbbpbovg..",
    ".kuuuuuuukgwwwwgg...",
    "kkdduuuuukrrrrrk....",
    "k.kddduuuuuuuuuuk...",
    "..krrrrrrrrrrrrrk...",
    "...kkkkkkkkkkkkk....",
    "....................",
  ],
  [
    "....................",
    "....................",
    "....................",
    "....................",
    "....................",
    "..........gggggg....",
    ".........ghvvvvgg...",
    "....kkkkghovvvovvg..",
    "..kkuuuukvobvvbovg..",
    ".kuuuaauuvbboobovg..",
    ".kuuuuuuuvbbbpbovg..",
    "kkdduuuuukgwwwwgg...",
    "k.kddduuuukrrrrrk...",
    "..krrrrrrrrrrrrrk...",
    "...kkkkkkkkkkkkk....",
    "....................",
  ],
];

type CatAction = "walk" | "sprint" | "hop" | "sit" | "nap";

interface DustPuff {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  maxAge: number;
  color: string;
  size: number;
}

interface BackgroundStar {
  x: number;
  y: number;
  size: number;
  color: string;
  baseAlpha: number;
  twinkleSpeed: number;
  twinklePhase: number;
  sparkle: boolean;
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

const CLASSIC_SPRITE_WIDTH = 16;
const CLASSIC_SPRITE_HEIGHT = 12;
const SPACE_SPRITE_WIDTH = 20;
const SPACE_SPRITE_HEIGHT = 16;
const TARGET_FPS = 15;
const FRAME_INTERVAL_MS = 1000 / TARGET_FPS;
const REDUCED_MOTION_INTERVAL_MS = 600;

const STAR_COLORS = ["#e6eefb", "#e6eefb", "#9ce8ff", "#c7d8ff", "#f4c152"] as const;

function spriteDimensions(variant: PixelCatsVariant): { width: number; height: number } {
  return variant === "space"
    ? { width: SPACE_SPRITE_WIDTH, height: SPACE_SPRITE_HEIGHT }
    : { width: CLASSIC_SPRITE_WIDTH, height: CLASSIC_SPRITE_HEIGHT };
}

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

function createStarfield(width: number, height: number): BackgroundStar[] {
  const count = Math.max(36, Math.min(96, Math.round((width * height) / 18_000)));
  const stars: BackgroundStar[] = [];
  let seed = 0x51a7_c0de;
  const nextRand = () => {
    seed = (seed * 1_664_525 + 1_013_904_223) >>> 0;
    return seed / 0xffff_ffff;
  };

  for (let i = 0; i < count; i += 1) {
    const color = STAR_COLORS[Math.floor(nextRand() * STAR_COLORS.length)] ?? STAR_COLORS[0];
    const sparkle = nextRand() < 0.14;
    stars.push({
      x: Math.floor(nextRand() * Math.max(1, width)),
      y: Math.floor(nextRand() * Math.max(1, height)),
      size: sparkle || nextRand() < 0.22 ? 2 : 1,
      color,
      baseAlpha: 0.24 + nextRand() * 0.42,
      twinkleSpeed: 0.7 + nextRand() * 1.9,
      twinklePhase: nextRand() * Math.PI * 2,
      sparkle,
    });
  }
  return stars;
}

function drawSpaceBackdrop(
  ctx: CanvasRenderingContext2D,
  stars: readonly BackgroundStar[],
  width: number,
  height: number,
  elapsedSec: number,
  reducedMotion: boolean,
): void {
  for (const star of stars) {
    const twinkle = reducedMotion
      ? 1
      : 0.65 + 0.35 * Math.sin(elapsedSec * star.twinkleSpeed + star.twinklePhase);
    ctx.globalAlpha = Math.max(0.08, Math.min(0.85, star.baseAlpha * twinkle));
    ctx.fillStyle = star.color;

    if (star.sparkle) {
      ctx.fillRect(star.x, star.y - 2, 2, 6);
      ctx.fillRect(star.x - 2, star.y, 6, 2);
    } else {
      ctx.fillRect(star.x, star.y, star.size, star.size);
    }
  }

  // Subtle distant pixel ringed planet in the upper-right sky
  if (width >= 420 && height >= 240) {
    const px = Math.round(width * 0.84);
    const py = Math.round(height * 0.18);
    ctx.globalAlpha = 0.26;
    ctx.fillStyle = "#6c86c4";
    ctx.fillRect(px + 2, py, 8, 2);
    ctx.fillRect(px, py + 2, 12, 8);
    ctx.fillRect(px + 2, py + 10, 8, 2);
    ctx.fillStyle = "#9ce8ff";
    ctx.fillRect(px + 2, py + 2, 4, 2);
    ctx.globalAlpha = 0.3;
    ctx.fillStyle = "#f4c152";
    ctx.fillRect(px - 6, py + 7, 8, 2);
    ctx.fillRect(px + 10, py + 4, 8, 2);
    ctx.fillRect(px - 2, py + 5, 16, 2);
  }

  // Subtle distant pixel crescent moon in the upper-left sky
  if (width >= 600 && height >= 320) {
    const mx = Math.round(width * 0.18);
    const my = Math.round(height * 0.22);
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = "#d9e8ff";
    ctx.fillRect(mx + 2, my, 6, 2);
    ctx.fillRect(mx, my + 2, 4, 6);
    ctx.fillRect(mx + 2, my + 8, 6, 2);
  }

  ctx.globalAlpha = 1;
}

function pickNextAction(cat: PixelCat, reducedMotion: boolean, variant: PixelCatsVariant): void {
  if (reducedMotion) {
    cat.action = Math.random() < 0.5 ? "sit" : "nap";
    cat.vx = 0;
    cat.vy = 0;
    cat.actionTimer = randomRange(4, 10);
    return;
  }

  const isSpace = variant === "space";
  const roll = Math.random();
  if (roll < 0.48) {
    cat.action = "walk";
    if (Math.random() < 0.25) {
      cat.facing = cat.facing === 1 ? -1 : 1;
    }
    const speed = isSpace ? randomRange(22, 42) : randomRange(28, 52);
    cat.vx = cat.facing * speed;
    cat.vy = isSpace ? randomRange(-14, 14) : randomRange(-11, 11);
    cat.actionTimer = randomRange(2.4, 6.2);
  } else if (roll < 0.72) {
    cat.action = "sprint";
    if (Math.random() < 0.35) {
      cat.facing = cat.facing === 1 ? -1 : 1;
    }
    const speed = isSpace ? randomRange(76, 118) : randomRange(82, 128);
    cat.vx = cat.facing * speed;
    cat.vy = isSpace ? randomRange(-24, 24) : randomRange(-18, 18);
    cat.actionTimer = randomRange(1.2, 2.8);
  } else if (roll < 0.84) {
    cat.action = "hop";
    const speed = isSpace ? randomRange(42, 72) : randomRange(52, 84);
    cat.vx = cat.facing * speed;
    cat.vy = isSpace ? randomRange(-12, 12) : randomRange(-8, 8);
    cat.hopProgress = 0;
    cat.hopDuration = isSpace ? randomRange(0.7, 1.05) : randomRange(0.45, 0.65);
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
  variant: PixelCatsVariant,
): PixelCat {
  const { width: spriteCols, height: spriteRows } = spriteDimensions(variant);
  const pixelSize = Math.random() < 0.55 ? 3 : 2;
  const spritePxW = spriteCols * pixelSize;
  const spritePxH = spriteRows * pixelSize;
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
    hopDuration: variant === "space" ? 0.85 : 0.55,
    blinkTimer: randomRange(1.5, 4.5),
  };

  if (fromEdge && !reducedMotion) {
    cat.action = Math.random() < 0.3 ? "sprint" : "walk";
    cat.vx = facing * (cat.action === "sprint" ? randomRange(80, 118) : randomRange(32, 54));
    cat.vy = randomRange(-9, 9);
    cat.actionTimer = randomRange(2.5, 5.5);
  } else {
    pickNextAction(cat, reducedMotion, variant);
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
    case "g":
      return "#9ce8ff";
    case "h":
      return "#ffffff";
    case "v":
      return "rgba(148, 224, 255, 0.24)";
    case "k":
      return "#172038";
    case "u":
      return "#eef4fc";
    case "d":
      return "#a9bbd6";
    case "r":
      return "#f4c152";
    case "a":
      return palette.suitAccent;
    case "j":
      return "#7388ad";
    case "f":
      return "#5cd6ff";
    case "y":
      return "#ffd166";
    default:
      return null;
  }
}

function drawSprite(
  ctx: CanvasRenderingContext2D,
  sprite: SpriteGrid,
  spriteWidth: number,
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
      const drawCol = facing === 1 ? col : spriteWidth - 1 - col;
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
  const { theme, resolvedTheme, themeHalves } = useTheme();
  const activeThemeId =
    getThemeDefinition(resolveThemeHalf(theme, themeHalves, resolvedTheme))?.id ?? null;
  const variant = pixelCatsVariantForTheme(activeThemeId);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- drives the background pixel-cat canvas animation loop, resize listener, and tab-visibility pause
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const isSpace = variant === "space";
    const { width: spriteCols, height: spriteRows } = spriteDimensions(variant);
    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    let reducedMotion = motionQuery.matches;
    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let stars: BackgroundStar[] = [];

    const resize = () => {
      const parent = canvas.parentElement;
      width = parent?.clientWidth || window.innerWidth;
      height = parent?.clientHeight || window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.imageSmoothingEnabled = false;
      stars = isSpace ? createStarfield(width, height) : [];
    };
    resize();

    const cats: PixelCat[] = [];
    const targetInitialCount = desiredCatCount(width, height);
    for (let i = 0; i < targetInitialCount; i += 1) {
      cats.push(createCat(width, height, false, reducedMotion, variant));
    }

    const puffs: DustPuff[] = [];
    let rafId = 0;
    let lastFrameTime = performance.now();
    let lastDrawTime = 0;
    let elapsedSec = 0;
    let puffCooldown = 0;

    const update = (dt: number) => {
      elapsedSec += dt;
      const wanted = desiredCatCount(width, height);
      while (cats.length < wanted) {
        cats.push(createCat(width, height, true, reducedMotion, variant));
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

        const spriteW = spriteCols * cat.pixelSize;
        const spriteH = spriteRows * cat.pixelSize;

        if (cat.action === "hop") {
          cat.hopProgress = Math.min(1, cat.hopProgress + dt / cat.hopDuration);
        }

        cat.x += cat.vx * dt;
        cat.y += cat.vy * dt;

        if (
          cat.action === "sprint" &&
          puffCooldown <= 0 &&
          Math.random() < (isSpace ? 0.65 : 0.45)
        ) {
          const puffX = isSpace
            ? cat.x + (cat.facing === 1 ? 2 * cat.pixelSize : spriteW - 3 * cat.pixelSize)
            : cat.x + (cat.facing === 1 ? 2 * cat.pixelSize : spriteW - 3 * cat.pixelSize);
          const puffY = isSpace ? cat.y + 9 * cat.pixelSize : cat.y + spriteH - cat.pixelSize;
          puffs.push({
            x: puffX,
            y: puffY,
            vx: isSpace ? -cat.facing * randomRange(18, 34) : 0,
            vy: isSpace ? randomRange(-8, 8) : -10,
            age: 0,
            maxAge: isSpace ? 0.52 : 0.45,
            color: isSpace
              ? Math.random() < 0.65
                ? "92, 214, 255"
                : "255, 209, 102"
              : "220, 210, 190",
            size: isSpace ? Math.max(2, cat.pixelSize) : 3,
          });
          puffCooldown = isSpace ? 0.05 : 0.08;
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
          cats[i] = createCat(width, height, true, reducedMotion, variant);
          continue;
        }

        if (cat.actionTimer <= 0) {
          pickNextAction(cat, reducedMotion, variant);
        }
      }

      for (let i = puffs.length - 1; i >= 0; i -= 1) {
        const puff = puffs[i]!;
        puff.age += dt;
        puff.x += puff.vx * dt;
        puff.y += puff.vy * dt;
        if (puff.age >= puff.maxAge) {
          puffs.splice(i, 1);
        }
      }
    };

    const draw = () => {
      ctx.clearRect(0, 0, width, height);

      if (isSpace) {
        drawSpaceBackdrop(ctx, stars, width, height, elapsedSec, reducedMotion);
      }

      for (const puff of puffs) {
        const alpha = Math.max(0, 1 - puff.age / puff.maxAge) * (isSpace ? 0.65 : 0.45);
        ctx.fillStyle = `rgba(${puff.color}, ${alpha.toFixed(2)})`;
        ctx.fillRect(Math.round(puff.x), Math.round(puff.y), puff.size, puff.size);
      }

      const sorted = [...cats].sort((a, b) => a.y - b.y);
      for (const cat of sorted) {
        let sprite: SpriteGrid;
        let verticalOffsetY = 0;

        if (cat.action === "hop") {
          sprite = isSpace ? SPACE_HOP_FRAME : JUMP_FRAME;
          const hopHeight = isSpace ? 9 : 6;
          verticalOffsetY = -Math.sin(cat.hopProgress * Math.PI) * cat.pixelSize * hopHeight;
        } else if (cat.action === "sit") {
          if (cat.blinkTimer < 0) {
            sprite = isSpace ? SPACE_SIT_BLINK_FRAME : SIT_BLINK_FRAME;
          } else {
            const sitFrames = isSpace ? SPACE_SIT_FRAMES : SIT_FRAMES;
            const sitIdx = Math.floor(cat.animTime * 2.5) % sitFrames.length;
            sprite = sitFrames[sitIdx] ?? sitFrames[0]!;
          }
        } else if (cat.action === "nap") {
          const napFrames = isSpace ? SPACE_NAP_FRAMES : NAP_FRAMES;
          const napIdx = Math.floor(cat.animTime * 1.1) % napFrames.length;
          sprite = napFrames[napIdx] ?? napFrames[0]!;
        } else if (isSpace && cat.action === "sprint") {
          const boostIdx = Math.floor(cat.animTime * 10) % SPACE_BOOST_FRAMES.length;
          sprite = SPACE_BOOST_FRAMES[boostIdx] ?? SPACE_BOOST_FRAMES[0]!;
          verticalOffsetY = Math.sin(cat.animTime * 7) * cat.pixelSize * 0.9;
        } else {
          const walkFrames = isSpace ? SPACE_WALK_FRAMES : WALK_FRAMES;
          const speedRate = cat.action === "sprint" ? 12 : isSpace ? 5.2 : 6.5;
          const walkIdx = Math.floor(cat.animTime * speedRate) % walkFrames.length;
          sprite = walkFrames[walkIdx] ?? walkFrames[0]!;
          if (isSpace && !reducedMotion) {
            verticalOffsetY = -Math.abs(Math.sin(cat.animTime * 3.8)) * cat.pixelSize * 1.1;
          }
        }

        // Subtle shadow beneath the cat (softer orbital halo in low-G space mode)
        ctx.fillStyle = isSpace ? "rgba(92, 214, 255, 0.14)" : "rgba(0, 0, 0, 0.16)";
        const shadowScale = isSpace && cat.action === "sprint" ? 0.45 : 0.62;
        const shadowW = spriteCols * cat.pixelSize * shadowScale;
        const shadowX = cat.x + spriteCols * cat.pixelSize * ((1 - shadowScale) / 2);
        const shadowY = cat.y + spriteRows * cat.pixelSize - cat.pixelSize * 0.5;
        ctx.fillRect(Math.round(shadowX), Math.round(shadowY), Math.round(shadowW), cat.pixelSize);

        drawSprite(
          ctx,
          sprite,
          spriteCols,
          cat.x,
          cat.y + verticalOffsetY,
          cat.pixelSize,
          cat.facing,
          cat.palette,
        );

        if (cat.action === "nap") {
          const headX =
            cat.facing === 1
              ? cat.x + (isSpace ? 15 : 12) * cat.pixelSize
              : cat.x + (isSpace ? 3 : 2) * cat.pixelSize;
          drawNapZ(
            ctx,
            headX,
            cat.y + (isSpace ? 3 : 2) * cat.pixelSize,
            cat.pixelSize,
            cat.animTime,
            isSpace ? "#9ce8ff" : cat.palette.light,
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
        pickNextAction(cat, reducedMotion, variant);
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
  }, [variant]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-testid="pixel-cats-background"
      data-pixel-cats-variant={variant}
      className={
        variant === "space"
          ? "pointer-events-none absolute inset-0 z-0 h-full w-full opacity-55 [image-rendering:pixelated] dark:opacity-60"
          : "pointer-events-none absolute inset-0 z-0 h-full w-full opacity-40 [image-rendering:pixelated] dark:opacity-45"
      }
    />
  );
}
