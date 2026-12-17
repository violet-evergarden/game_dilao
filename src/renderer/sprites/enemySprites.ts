/**
 * 普通怪物与召唤物（16×16，朝右；鬼火 8×8）。
 *
 * 帧布局：0–1 idle，2–5 walk，6–7 attack，8 hurt，9–12 death。
 * 幽灵用深蓝 v 描边；其余用 0。所有帧先拼彩色矩阵，再统一描边，保证轮廓稳定。
 */
import type { AnimSet, SpriteDef, SpriteSheetDef } from '../../core/contracts';
import { PixelGrid } from '../PixelGrid';

const EMPTY16 = '................';
const EMPTY8 = '........';

/** 把任意行数组放进固定尺寸网格（保证每行等长）。 */
function fit(rows: string[], w: number, h: number): PixelGrid {
  const g = new PixelGrid(w, h);
  g.stamp(rows, 0, 0);
  return g;
}

function outlined(rows: string[], color = '0', w = 16, h = 16): string[] {
  return fit(rows, w, h).outline(color).rows();
}

function sheet16(key: string, frames: string[][]): SpriteSheetDef {
  return {
    key,
    frames: frames.map((rows, i): SpriteDef => ({ key: `${key}#${i}`, rows, anchorX: 8, anchorY: 15 })),
  };
}

function sheet8(key: string, frames: string[][], anchorY: number): SpriteSheetDef {
  return {
    key,
    frames: frames.map((rows, i): SpriteDef => ({ key: `${key}#${i}`, rows, anchorX: 4, anchorY })),
  };
}

// ---------------------------------------------------------------------------
// slime 史莱姆：绿色果冻，黑眼睛带高光，挤压回弹 / 前扑 / 摊平
// ---------------------------------------------------------------------------

/** 无描边的史莱姆本体（底部在第 14 行，下面留给描边）。 */
const SLIME_BASE = [
  EMPTY16,
  EMPTY16,
  EMPTY16,
  EMPTY16,
  '......RRsR......',
  '.....RRRsQQq....',
  '...qRRRsQQQqq...',
  '..qRRRsQQqqqq...',
  '..RRX0RRRX0QQ...',
  '..RR00RRR00QQQ..',
  '..qRRRRRQQqqqq..',
  '..qqRRRRQQqqqq..',
  '..qqQQRRQQqqqq..',
  '...qqQQQQqqqq...',
  '....qqQqqqqq....',
  EMPTY16,
];

function slimeRaw(mutate?: (g: PixelGrid) => void): PixelGrid {
  const g = fit(SLIME_BASE, 16, 16);
  if (mutate) mutate(g);
  return g;
}

/** 前扑用的大嘴：先擦掉嘴位置的果冻，再画深色口腔和红色舌头。 */
function slimeMouth(g: PixelGrid, wide: boolean): void {
  const x0 = wide ? 6 : 7;
  const x1 = wide ? 11 : 10;
  for (let x = x0; x <= x1; x++) {
    g.set(x, 10, '.');
    g.set(x, 11, '0');
    g.set(x, 12, '.');
  }
  g.hline(x0 + 1, x1 - 1, 12, 'g');
  if (wide) {
    g.set(x0, 9, '.');
    g.set(x1, 9, '.');
    g.hline(x0 + 1, x1 - 1, 9, '0');
  }
}

const SLIME_FRAMES: string[][] = [
  // idle：原形 / 轻压
  outlined(slimeRaw().rows()),
  outlined(slimeRaw((g) => g.scaleY(0.92)).rows()),
  // walk：拉伸 → 原形 → 压扁 → 再拉伸
  outlined(slimeRaw((g) => g.scaleY(1.05)).rows()),
  outlined(slimeRaw().rows()),
  outlined(slimeRaw((g) => g.scaleY(0.88)).rows()),
  outlined(slimeRaw((g) => g.scaleY(1.03)).rows()),
  // attack：小张嘴蓄力 / 大嘴前扑
  outlined(
    slimeRaw((g) => {
      g.shift(1, 0);
      slimeMouth(g, false);
      g.scaleY(1.02);
    }).rows()
  ),
  outlined(
    slimeRaw((g) => {
      g.shift(1, 0);
      slimeMouth(g, true);
      g.scaleY(0.9);
    }).rows()
  ),
  // hurt：压扁 + X 眼 + 小嘴
  outlined(
    slimeRaw((g) => {
      g.scaleY(0.8);
      g.set(5, 6, '1');
      g.set(6, 7, '1');
      g.set(10, 6, '1');
      g.set(11, 7, '1');
      g.set(8, 8, '0');
      g.set(9, 8, '0');
    }).rows()
  ),
  // death：逐渐摊开
  outlined(slimeRaw((g) => g.scaleY(0.58)).rows()),
  outlined(slimeRaw((g) => g.scaleY(0.36)).rows()),
  outlined(
    fit(
      [
        EMPTY16,
        EMPTY16,
        EMPTY16,
        EMPTY16,
        EMPTY16,
        EMPTY16,
        EMPTY16,
        EMPTY16,
        EMPTY16,
        EMPTY16,
        '....qRRRq.......',
        '..qRRRRRQqq.....',
        '.qRRRRRRQQqqq...',
        '.qQQRRRQQqqqqq..',
        '..qqQQqqqqqq....',
        EMPTY16,
      ],
      16,
      16
    ).rows()
  ),
  outlined(
    fit(
      [
        EMPTY16,
        EMPTY16,
        EMPTY16,
        EMPTY16,
        EMPTY16,
        EMPTY16,
        EMPTY16,
        EMPTY16,
        EMPTY16,
        EMPTY16,
        EMPTY16,
        '.....qq.........',
        '...qRRRQqq......',
        '..qRRQQqqqq.....',
        '...qqqqqq.......',
        EMPTY16,
      ],
      16,
      16
    ).rows()
  ),
];

// ---------------------------------------------------------------------------
// ally_wisp 鬼火：8×8，青色小火苗
// ---------------------------------------------------------------------------

const WISP_FRAMES: string[][] = [
  [
    EMPTY8,
    '...uU...',
    '..uUXu..',
    '..UXxu..',
    '...Uxu..',
    '..uUUu..',
    '...uu...',
    EMPTY8,
  ].map((r) => r),
  [
    EMPTY8,
    '....u...',
    '..uUx...',
    '..UXXu..',
    '..uUxu..',
    '..uuUu..',
    '...u....',
    EMPTY8,
  ],
  [
    EMPTY8,
    '..u.....',
    '..uUu...',
    '.uUXXu..',
    '..xUUu..',
    '...uuu..',
    '........',
    EMPTY8,
  ],
  [
    EMPTY8,
    '...u....',
    '...UUu..',
    '..uXXUu.',
    '...uUxu.',
    '..uuu...',
    '........',
    EMPTY8,
  ],
].map((rows) => fit(rows, 8, 8).rows());

// ---------------------------------------------------------------------------
// skeleton 骷髅兵 / ally_skeleton 骷髅友军：同一套骨架，换眼睛和围巾颜色
// ---------------------------------------------------------------------------

/** 眼窝暂时用 1 画，友军版本统一替换成青色 u，再描深色边。 */
const SK_HEAD = [
  '......776f......',
  '.....7766ff.....',
  '....7611611f....',
  '....7611611f.54.',
  '....f660066f.54.',
  '....f666666f.54.',
  '.....76067f..54.',
];

const SK_TORSO = [
  '.......ff....54.',
  '...67767767f445.',
  '...67077077f74..',
  '...6707707f674..',
  '....f670676f65..',
];

const SK_LEGS_A = '....76....6f....';
const SK_LEGS_B = '.....6f..f6.....';
const SK_FEET_A = '...76f....f67...';
const SK_FEET_B = '....76f..f67....';
const SK_FEET_L = '....76f.........'; // 右脚抬起
const SK_FEET_R = '.........f67....'; // 左脚抬起

function skRaw(shift: 0 | 1, legs = SK_LEGS_A, feet = SK_FEET_A): string[] {
  if (shift === 1) return [EMPTY16, EMPTY16, ...SK_HEAD, ...SK_TORSO, feet, EMPTY16];
  return [EMPTY16, ...SK_HEAD, ...SK_TORSO, legs, feet, EMPTY16];
}

/** 举剑 / 劈下：先擦掉侧挂的短剑，再画新的剑。 */
function skAttack(kind: 'up' | 'down'): string[] {
  const g = fit(skRaw(0, SK_LEGS_A, SK_FEET_A), 16, 16);
  for (let y = 1; y <= 12; y++) {
    g.set(13, y, '.');
    g.set(14, y, '.');
  }
  if (kind === 'up') {
    g.line(12, 6, 14, 1, '5');
    g.line(11, 7, 13, 2, '4');
    g.hline(10, 13, 7, '4');
    g.set(12, 8, 'O');
  } else {
    g.line(10, 8, 14, 13, '5');
    g.line(9, 9, 13, 14, '4');
    g.hline(9, 12, 7, '4');
  }
  return g.rows();
}

const SK_HURT = fit(skRaw(0), 16, 16)
  .shift(-1, 0)
  .set(9, 2, '0')
  .set(9, 3, '0')
  .set(8, 4, '0')
  .rows();

const SK_DEATH_CROUCH = fit(skRaw(1), 16, 16).replace('1', '0').rows();

const SK_DEATH_KNEEL = [
  EMPTY16,
  EMPTY16,
  EMPTY16,
  EMPTY16,
  EMPTY16,
  '......776f......',
  '.....7766ff.....',
  '....7611611f....',
  '....7611611f....',
  '....f660066f....',
  '.....76067f.....',
  '...67767767f....',
  '...6707707f.....',
  '....f670676f....',
  '...76f....f67...',
  EMPTY16,
];

const SK_DEATH_PILE = [
  EMPTY16,
  EMPTY16,
  EMPTY16,
  EMPTY16,
  EMPTY16,
  EMPTY16,
  EMPTY16,
  EMPTY16,
  EMPTY16,
  EMPTY16,
  '.....7766.......',
  '....76116116....',
  '...f66666f7766..',
  '..7676677677f...',
  '...66ff66776....',
  EMPTY16,
];

const SK_DEATH_REMAINS = [
  EMPTY16,
  EMPTY16,
  EMPTY16,
  EMPTY16,
  EMPTY16,
  EMPTY16,
  EMPTY16,
  EMPTY16,
  EMPTY16,
  EMPTY16,
  EMPTY16,
  '......776.......',
  '....7667666.....',
  '...f6677677f....',
  '....66ff66......',
  EMPTY16,
];

interface RawFrame {
  rows: string[];
  /** 友军围巾所在行（null 表示这一帧不戴/看不出） */
  scarfY: number | null;
}

const SKELETON_RAW: RawFrame[] = [
  { rows: skRaw(0), scarfY: 9 },
  { rows: skRaw(1), scarfY: 10 },
  { rows: skRaw(0, SK_LEGS_A, SK_FEET_A), scarfY: 9 },
  { rows: skRaw(1, SK_LEGS_A, SK_FEET_R), scarfY: 10 },
  { rows: skRaw(0, SK_LEGS_B, SK_FEET_B), scarfY: 9 },
  { rows: skRaw(1, SK_LEGS_A, SK_FEET_L), scarfY: 10 },
  { rows: skAttack('up'), scarfY: 9 },
  { rows: skAttack('down'), scarfY: 9 },
  { rows: SK_HURT, scarfY: 9 },
  { rows: SK_DEATH_CROUCH, scarfY: 10 },
  { rows: SK_DEATH_KNEEL, scarfY: 11 },
  { rows: SK_DEATH_PILE, scarfY: null },
  { rows: SK_DEATH_REMAINS, scarfY: null },
];

/** 友军版：眼窝换成青色 u，并在肩颈处围一圈青围巾 U。 */
function allyify(raw: string[], scarfY: number | null): string[] {
  const g = fit(raw, 16, 16);
  g.replace('1', 'u');
  if (scarfY !== null) g.hline(4, 11, scarfY, 'U');
  return g.rows();
}

const SKELETON_FRAMES: string[][] = SKELETON_RAW.map((f) => outlined(f.rows));
const ALLY_SKELETON_FRAMES: string[][] = SKELETON_RAW.map((f) => outlined(allyify(f.rows, f.scarfY)));

// ---------------------------------------------------------------------------
// archer 弓箭手：红兜帽 + 皮甲，手持木弓；帧布局与玩家一致
// ---------------------------------------------------------------------------

const ARC_HEAD = [
  '......hGGh......',
  '.....hGGGgg.....',
  '....hGGggggg.6P.',
  '....hGggmnMMm6P.',
  '....GGggm1n1M6P.',
  '....Ggggm1n1M6P.',
  '....ggggmnMMm6P.',
];

const ARC_HEAD_HURT = [
  '......hGGh......',
  '.....hGGGgg.....',
  '....hGGggggg.6P.',
  '....hGggmnMMm6P.',
  '....GGgg1nn1MkP.',
  '....Ggggn1nM1kP.',
  '....ggggmnMMm6P.',
];

const ARC_COLLAR = '....GGggggggMkP.';
const ARC_ARMOR_A = '....OoOppOooM6P.';
const ARC_ARMOR_B = '....oOoppOooM6P.';
const ARC_BELT = '....pooOEFooO6P.';
const ARC_HIPS = '....poO..Oop.6P.';
const ARC_SHIN = '.....oO..Oo..P..';
const ARC_BOOT = '....Ooo..ooO....';

const ARC_SHIN_STRIDE = '....Oo....oO..P.';
const ARC_BOOT_STRIDE = '...Ooo....ooO...';
const ARC_BOOT_L = '....Ooo.........'; // 右脚抬起
const ARC_BOOT_R = '.........ooO....'; // 左脚抬起

function arcCompose(shift: 0 | 1, shin: string, boot: string, head = ARC_HEAD, armorB = ARC_ARMOR_B): string[] {
  if (shift === 1) {
    return [EMPTY16, EMPTY16, ...head, ARC_COLLAR, ARC_ARMOR_A, armorB, ARC_BELT, shin, boot, EMPTY16];
  }
  return [EMPTY16, ...head, ARC_COLLAR, ARC_ARMOR_A, armorB, ARC_BELT, ARC_HIPS, shin, boot, EMPTY16];
}

/** 拉弓 / 放箭：擦掉原来的直线弦，重画被拉开的弦和箭。 */
function arcAttack(draw: boolean): string[] {
  const g = fit(arcCompose(0, ARC_SHIN, ARC_BOOT), 16, 16);
  for (let y = 3; y <= 12; y++) g.set(13, y, '.');
  if (draw) {
    g.line(13, 3, 10, 8, 'k');
    g.line(13, 12, 10, 8, 'k');
    g.hline(9, 13, 8, 'P');
    g.set(14, 8, '5');
    g.set(9, 7, 'h');
    g.set(9, 9, 'h');
    g.set(10, 9, 'M');
    g.set(11, 9, 'M');
  } else {
    g.vline(13, 3, 12, '6');
    g.set(12, 8, 'M');
  }
  return g.rows();
}

const ARC_HURT = fit(arcCompose(0, ARC_SHIN, ARC_BOOT, ARC_HEAD_HURT), 16, 16).shift(-1, 0).rows();

const ARC_DEATH_CROUCH = fit(
  [
    EMPTY16,
    EMPTY16,
    EMPTY16,
    ...ARC_HEAD,
    ARC_COLLAR,
    ARC_ARMOR_A,
    ARC_BELT,
    ARC_SHIN,
    ARC_BOOT,
    EMPTY16,
  ],
  16,
  16
)
  .replace('1', 'n')
  .rows();

const ARC_DEATH_KNEEL = fit(
  [
    EMPTY16,
    EMPTY16,
    EMPTY16,
    EMPTY16,
    EMPTY16,
    EMPTY16,
    '.....hGGGgg.....',
    '....hGGggggg....',
    '....hGggmnMMm...',
    '....GGggnnnMM...',
    '....ggggmnMMm...',
    '....GGggggggg...',
    '....OoOppOoo....',
    '.....oO..Oo.....',
    '....Ooo..ooO....',
    EMPTY16,
  ],
  16,
  16
).rows();

const ARC_DEATH_LIE = fit(
  [
    EMPTY16,
    EMPTY16,
    EMPTY16,
    EMPTY16,
    EMPTY16,
    EMPTY16,
    EMPTY16,
    EMPTY16,
    EMPTY16,
    EMPTY16,
    '....hGGgg.......',
    '...hGGGGggOOO...',
    '...gggmnMopoOO..',
    '...GGgggOOOOo...',
    '....gg..ooop....',
    EMPTY16,
  ],
  16,
  16
).rows();

const ARC_DEATH_REMAINS = fit(
  [
    EMPTY16,
    EMPTY16,
    EMPTY16,
    EMPTY16,
    EMPTY16,
    EMPTY16,
    EMPTY16,
    EMPTY16,
    EMPTY16,
    EMPTY16,
    EMPTY16,
    '.....gg.........',
    '...hGGGgg.OO....',
    '..ggGGgggOOo.p..',
    '...gggggOoo.....',
    EMPTY16,
  ],
  16,
  16
).rows();

const ARCHER_FRAMES: string[][] = [
  outlined(arcCompose(0, ARC_SHIN, ARC_BOOT)),
  outlined(arcCompose(1, ARC_SHIN, ARC_BOOT)),
  outlined(arcCompose(0, ARC_SHIN_STRIDE, ARC_BOOT_STRIDE)),
  outlined(arcCompose(1, ARC_SHIN, ARC_BOOT_R)),
  outlined(arcCompose(0, ARC_SHIN, ARC_BOOT_STRIDE)),
  outlined(arcCompose(1, ARC_SHIN, ARC_BOOT_L)),
  outlined(arcAttack(true)),
  outlined(arcAttack(false)),
  outlined(ARC_HURT),
  outlined(ARC_DEATH_CROUCH),
  outlined(ARC_DEATH_KNEEL),
  outlined(ARC_DEATH_LIE),
  outlined(ARC_DEATH_REMAINS),
];

// ---------------------------------------------------------------------------
// ghost 幽灵：淡蓝白半透明，深蓝 v 描边；眼睛是空洞的黑色 2×2
// ---------------------------------------------------------------------------

const GHOST_BASE = [
  EMPTY16,
  EMPTY16,
  '......wWWw......',
  '.....wWWWwx.....',
  '....wWWxxxxw....',
  '....WWxxxxxw....',
  '...wW11xx11xw...',
  '...wW11xx11xw...',
  '...wWWxxxxxxw...',
  '...WWxxxxxxZz...',
  '...wWWxxxxxZz...',
  '...wWWxxxxZz....',
  '...WWx..xxZ.....',
  '...wW....xw.....',
  '....w......w....',
  EMPTY16,
];

function ghostRaw(mutate?: (g: PixelGrid) => void): PixelGrid {
  const g = fit(GHOST_BASE, 16, 16);
  if (mutate) mutate(g);
  return g;
}

const GHOST_MOUTH = [EMPTY16, EMPTY16, EMPTY16, EMPTY16, EMPTY16, EMPTY16, EMPTY16, EMPTY16, EMPTY16, EMPTY16, '......0..0......', EMPTY16, EMPTY16, EMPTY16, EMPTY16, EMPTY16];

const GHOST_FRAMES: string[][] = [
  outlined(ghostRaw().rows(), 'v'),
  outlined(ghostRaw((g) => g.shift(0, -1)).rows(), 'v'),
  outlined(ghostRaw((g) => g.shift(-1, 0)).rows(), 'v'),
  outlined(ghostRaw((g) => g.shift(0, -1)).rows(), 'v'),
  outlined(ghostRaw((g) => g.shift(1, 0)).rows(), 'v'),
  outlined(ghostRaw((g) => g.shift(0, 1)).rows(), 'v'),
  outlined(
    ghostRaw((g) => {
      g.shift(1, 0);
      g.stamp(GHOST_MOUTH, 0, 0);
    }).rows(),
    'v'
  ),
  outlined(
    ghostRaw((g) => {
      g.shift(2, -1);
      g.stamp(GHOST_MOUTH, 0, 0);
      g.set(6, 10, '0');
      g.set(9, 10, '0');
    }).rows(),
    'v'
  ),
  outlined(
    ghostRaw((g) => {
      g.shift(-1, 0);
      g.stamp(GHOST_MOUTH, 0, 0);
      g.set(10, 6, '1');
      g.set(10, 7, '1');
    }).rows(),
    'v'
  ),
  // death：越来越淡，最后只剩几缕光
  outlined(
    ghostRaw((g) => {
      g.scaleY(0.72);
      g.replace('w', 'W');
      g.replace('W', 'x');
    }).rows(),
    'v'
  ),
  outlined(
    ghostRaw((g) => {
      g.scaleY(0.45);
      g.replace('w', 'W');
      g.replace('W', 'x');
      g.replace('x', 'X');
    }).rows(),
    'v'
  ),
  outlined(
    fit(
      [
        EMPTY16,
        EMPTY16,
        EMPTY16,
        EMPTY16,
        EMPTY16,
        EMPTY16,
        EMPTY16,
        EMPTY16,
        EMPTY16,
        EMPTY16,
        '....xWWx........',
        '..xWWxxWWx......',
        '.WxXXXxWWx......',
        '..xWWxxWx.......',
        '....x..x........',
        EMPTY16,
      ],
      16,
      16
    ).rows(),
    'v'
  ),
  outlined(
    fit(
      [
        EMPTY16,
        EMPTY16,
        EMPTY16,
        EMPTY16,
        EMPTY16,
        EMPTY16,
        EMPTY16,
        EMPTY16,
        EMPTY16,
        EMPTY16,
        '.....xWWx.......',
        '...xWWxxWWx.....',
        '..WWxXXXxWWx....',
        '...xWWxxWx......',
        '.....x..x.......',
        EMPTY16,
      ],
      16,
      16
    ).rows(),
    'v'
  ),
];

// ---------------------------------------------------------------------------
// guard 地牢守卫：灰铁重甲，红缨，一手盾一手锤，占满画布
// ---------------------------------------------------------------------------

/** 用坐标字典拼一行，避免手数字符。 */
function paint(w: number, px: Record<number, string>): string {
  const a = new Array<string>(w).fill('.');
  for (const [x, ch] of Object.entries(px)) a[Number(x)] = ch;
  return a.join('');
}

const GUARD_TOP = [
  EMPTY16,
  paint(16, { 8: 'h' }),
  paint(16, { 7: 'h', 8: 'G', 9: 'h', 12: '0', 13: '5', 14: '4' }),
  paint(16, { 4: '5', 5: '6', 6: '6', 7: '6', 8: '6', 9: '6', 10: '6', 11: '5', 12: '0', 13: '6', 14: '5' }),
  paint(16, { 3: '4', 4: '5', 5: '6', 6: '6', 7: '6', 8: '6', 9: '6', 10: '5', 11: '4', 12: '0', 13: '5', 14: '4' }),
  paint(16, { 3: '4', 4: '5', 5: '1', 6: '1', 7: '1', 8: '1', 9: '1', 10: '1', 11: '5', 12: '4', 13: '3' }),
  paint(16, { 3: '4', 4: '5', 5: '6', 6: '5', 7: '5', 8: '5', 9: '5', 10: '6', 11: '5', 12: '4', 13: '3' }),
  paint(16, { 2: '4', 3: '5', 4: '6', 5: '6', 6: '5', 7: '5', 8: '5', 9: '5', 10: '6', 11: '6', 12: '5', 13: '3' }),
  paint(16, { 1: '0', 2: '0', 3: '0', 4: '0', 5: '0', 6: '6', 7: '5', 8: '5', 9: '5', 10: '5', 11: '6', 12: '5', 13: '3' }),
  paint(16, { 1: '0', 2: '6', 3: '5', 4: '5', 5: '0', 6: '5', 7: '5', 8: '4', 9: '4', 10: '6', 11: '6', 12: '5', 13: '3' }),
  paint(16, { 1: '0', 2: '5', 3: '6', 4: '5', 5: '0', 6: '5', 7: '5', 8: '4', 9: '4', 10: '5', 11: '6', 12: '5', 13: '3' }),
  paint(16, { 1: '0', 2: '5', 3: '3', 4: '5', 5: '0', 6: '4', 7: '5', 8: '5', 9: '4', 10: '5', 11: '5', 12: '5', 13: '3' }),
  paint(16, { 1: '0', 2: '5', 3: '5', 4: '5', 5: '0', 6: '3', 7: '4', 8: '4', 9: '3', 10: '4', 11: '4', 12: '3', 13: '3' }),
];

const GUARD_LOWER_A = [
  paint(16, { 4: '4', 5: '4', 6: '3', 9: '3', 10: '4', 11: '4' }),
  paint(16, { 3: '3', 4: '5', 5: '4', 6: '3', 9: '3', 10: '4', 11: '5', 12: '3' }),
];
const GUARD_LOWER_B = [
  paint(16, { 5: '4', 6: '3', 9: '3', 10: '4' }),
  paint(16, { 4: '3', 5: '5', 6: '4', 9: '4', 10: '5', 11: '3' }),
];
const GUARD_LOWER_L = [
  paint(16, { 4: '4', 5: '4', 6: '3' }),
  paint(16, { 3: '3', 4: '5', 5: '4', 6: '3' }),
];
const GUARD_LOWER_R = [
  paint(16, { 9: '3', 10: '4', 11: '4' }),
  paint(16, { 9: '3', 10: '4', 11: '5', 12: '3' }),
];

function guardCompose(lower: string[], top = GUARD_TOP): string[] {
  return [...top, ...lower, EMPTY16];
}

function guardBase(): PixelGrid {
  return fit(guardCompose(GUARD_LOWER_A), 16, 16);
}

/** 举锤 / 落锤：擦掉右侧锤子重画。 */
function guardAttack(down: boolean): string[] {
  const g = guardBase();
  for (let y = 0; y <= 13; y++) {
    g.set(12, y, '.');
    g.set(13, y, '.');
    g.set(14, y, '.');
  }
  if (down) {
    g.rect(12, 8, 3, 3, '4');
    g.rect(12, 9, 3, 1, '6');
    g.vline(13, 4, 8, '4');
    g.set(12, 9, '5');
  } else {
    g.rect(12, 1, 3, 3, '4');
    g.rect(12, 2, 3, 1, '6');
    g.vline(13, 4, 8, '4');
    g.set(12, 8, '5');
  }
  g.set(12, 8, '5');
  g.set(13, 8, '5');
  return g.rows();
}

const GUARD_HURT = fit(guardCompose(GUARD_LOWER_A), 16, 16)
  .shift(-1, 0)
  .set(9, 5, '0')
  .set(9, 6, '0')
  .set(8, 7, '0')
  .rows();

const GUARD_FRAMES: string[][] = [
  outlined(guardCompose(GUARD_LOWER_A)),
  outlined(guardBase().scaleY(0.94).rows()),
  outlined(guardCompose(GUARD_LOWER_A)),
  outlined(guardCompose(GUARD_LOWER_R)),
  outlined(guardCompose(GUARD_LOWER_B)),
  outlined(guardCompose(GUARD_LOWER_L)),
  outlined(guardAttack(false)),
  outlined(guardAttack(true)),
  outlined(GUARD_HURT),
  // death：重甲砸在地上，逐渐摊成一堆
  outlined(guardBase().scaleY(0.62).rows()),
  outlined(guardBase().scaleY(0.38).rows()),
  outlined(
    fit(
      [
        EMPTY16,
        EMPTY16,
        EMPTY16,
        EMPTY16,
        EMPTY16,
        EMPTY16,
        EMPTY16,
        EMPTY16,
        EMPTY16,
        EMPTY16,
        '..45565556......',
        '.45666666554....',
        '.453456656654...',
        '..4555665554....',
        EMPTY16,
        EMPTY16,
      ],
      16,
      16
    ).rows()
  ),
  outlined(
    fit(
      [
        EMPTY16,
        EMPTY16,
        EMPTY16,
        EMPTY16,
        EMPTY16,
        EMPTY16,
        EMPTY16,
        EMPTY16,
        EMPTY16,
        EMPTY16,
        EMPTY16,
        '....455654......',
        '..4556666554....',
        '...4565554......',
        EMPTY16,
        EMPTY16,
      ],
      16,
      16
    ).rows()
  ),
];

/**
 * bomber 自爆虫（第 8 批 B5）：16×16，赤红圆滚滚的爆裂虫——头顶引线、凶眼、小短腿；
 * 13 帧由同一基础造型经像素网格变换得到（idle 2 / walk 4 / attack 2 鼓胀 / hurt 1 / death 4 塌落成灰）。
 */
function bomberFrames(): string[][] {
  const base = new PixelGrid(16, 16);
  // 圆滚滚的赤红身体：暗红底 → 主体红 → 左上受光高光
  base.ellipse(7.5, 9.5, 6, 5, 'G');
  base.ellipse(7.5, 9, 5.2, 4.2, 'h');
  base.ellipse(6.2, 7.6, 3.2, 2.2, 'H');
  base.ellipse(5.2, 6.9, 1.4, 0.8, 'l');
  // 腹部暗面
  base.ellipse(9.8, 11.8, 3.2, 2.0, 'G');
  // 引信与火花
  base.rect(7, 1, 2, 4, '6');
  base.set(8, 1, '7');
  base.set(8, 0, 'j');
  base.set(9, 0, 'K');
  // 凶眼
  base.rect(4, 8, 2, 2, '0');
  base.rect(9, 8, 2, 2, '0');
  base.set(4, 8, '7');
  base.set(9, 9, '7');
  // 小短腿
  for (const x of [3, 6, 9, 12]) base.set(x, 14, 'o');
  const b = base.outline('0');
  const frames: string[][] = [];
  frames[0] = b.clone().rows();
  frames[1] = b.clone().scaleY(0.93).rows();
  // walk：左右摇晃并挤压
  frames[2] = b.clone().shift(-1, 0).scaleY(0.95).rows();
  frames[3] = b.clone().scaleY(0.9).rows();
  frames[4] = b.clone().shift(1, 0).scaleY(0.95).rows();
  frames[5] = b.clone().scaleY(0.92).rows();
  // attack：鼓胀、通体发亮（引信点燃）
  frames[6] = b.clone().scaleY(1.05).replace('h', 'j').rows();
  frames[7] = b.clone().scaleY(1.1).replace('h', 'K').replace('j', 'X').rows();
  // hurt：压扁 + 发暗
  frames[8] = b.clone().scaleY(0.8).replace('H', 'h').rows();
  // death：炸扁塌落成灰
  frames[9] = b.clone().scaleY(0.62).replace('j', 'i').rows();
  frames[10] = b.clone().scaleY(0.42).replace('h', 'g').replace('j', 'i').rows();
  frames[11] = b.clone().scaleY(0.26).replace('h', 'g').replace('H', 'g').rows();
  const ash = new PixelGrid(16, 16);
  ash.ellipse(7.5, 13, 5, 1.6, 'G');
  ash.ellipse(7.5, 13, 3, 0.9, 'g');
  ash.set(5, 12, '4');
  ash.set(10, 12, '4');
  frames[12] = ash.outline('0').rows();
  return frames;
}

const BOMBER_FRAMES: string[][] = bomberFrames();

// __MORE_ENEMY_FRAMES__// __MORE_ENEMY_FRAMES__

const CHAR_ANIMS: AnimSet = {
  idle: { frames: [0, 1], fps: 3, loop: true },
  walk: { frames: [2, 3, 4, 5], fps: 10, loop: true },
  // 追击：复用步行 4 帧但步频更快（第 8 批 V5），追玩家时与巡逻 / 走位区分开
  chase: { frames: [2, 3, 4, 5], fps: 15, loop: true },
  attack: { frames: [6, 7], fps: 14, loop: false },
  hurt: { frames: [8], fps: 8, loop: false },
  death: { frames: [9, 10, 11, 12], fps: 7, loop: false },
};

export const ENEMY_SPRITES: SpriteSheetDef[] = [
  sheet16('slime', SLIME_FRAMES),
  sheet16('skeleton', SKELETON_FRAMES),
  sheet16('archer', ARCHER_FRAMES),
  sheet16('ghost', GHOST_FRAMES),
  sheet16('guard', GUARD_FRAMES),
  sheet16('bomber', BOMBER_FRAMES),
  sheet8('ally_wisp', WISP_FRAMES, 4),
  sheet16('ally_skeleton', ALLY_SKELETON_FRAMES),
];

export const ENEMY_ANIMS: Record<string, AnimSet> = {
  slime: CHAR_ANIMS,
  skeleton: CHAR_ANIMS,
  archer: CHAR_ANIMS,
  ghost: CHAR_ANIMS,
  guard: CHAR_ANIMS,
  bomber: CHAR_ANIMS,
  ally_skeleton: CHAR_ANIMS,
  // 鬼火本体只有 idle/walk；attack/death 是为了兼容统一的动画校验（导演系统不会用到）。
  ally_wisp: {
    idle: { frames: [0, 1], fps: 6, loop: true },
    walk: { frames: [2, 3], fps: 8, loop: true },
    attack: { frames: [0, 1], fps: 10, loop: false },
    death: { frames: [1, 2, 3], fps: 8, loop: false },
  },
};
