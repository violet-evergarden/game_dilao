/**
 * 武器与投射物。
 *
 * 武器 16×16，指向 +x；投射物 8×8，指向 +x。锚点按渲染器约定标在握柄/中心。
 * 全部用调色板字符，最后统一描 1 像素深色边。
 */
import type { SpriteDef } from '../../core/contracts';
import { PixelGrid } from '../PixelGrid';

const EMPTY16 = '................';
const EMPTY8 = '........';

function fromRows(key: string, rows: string[], anchorX: number, anchorY: number, w = 16, h = 16): SpriteDef {
  const g = new PixelGrid(w, h);
  g.stamp(rows, 0, 0);
  return { key, rows: g.outline('0').rows(), anchorX, anchorY };
}

function fromGrid(key: string, g: PixelGrid, anchorX: number, anchorY: number): SpriteDef {
  return { key, rows: g.outline('0').rows(), anchorX, anchorY };
}

// ---------------------------------------------------------------------------
// 近战武器
// ---------------------------------------------------------------------------

/** 短剑：短刃到第 14 列，握柄在锚点 (3,8)。 */
function shortsword(): SpriteDef {
  const g = new PixelGrid(16, 16);
  // 剑身：上亮、中间暗、下灰，右端收成 1 像素尖
  g.hline(6, 9, 7, '6');
  g.hline(6, 12, 8, '7');
  g.hline(6, 9, 9, 'f');
  g.set(11, 8, '7');
  g.set(12, 8, '7');
  // 金护手
  g.vline(5, 5, 11, 'F');
  g.set(4, 6, 'E');
  g.set(4, 10, 'E');
  g.set(4, 8, 'F');
  // 棕握柄与柄头
  g.hline(1, 3, 8, 'p');
  g.hline(1, 3, 9, 'o');
  g.set(1, 7, 'O');
  g.set(1, 10, 'O');
  return fromGrid('wpn_shortsword', g, 3, 8);
}

/** 长剑：剑身一直延伸到第 14 列，握柄更靠左。 */
function longsword(): SpriteDef {
  const g = new PixelGrid(16, 16);
  g.hline(4, 11, 7, '6');
  g.hline(4, 14, 8, '7');
  g.hline(4, 11, 9, 'f');
  g.set(13, 8, '7');
  g.set(14, 8, '7');
  g.vline(3, 5, 11, 'F');
  g.set(2, 6, 'E');
  g.set(2, 10, 'E');
  g.set(2, 8, 'F');
  g.hline(1, 2, 8, 'p');
  g.hline(1, 2, 9, 'o');
  g.set(1, 7, 'O');
  g.set(1, 10, 'O');
  return fromGrid('wpn_longsword', g, 2, 8);
}

/** 大剑（第 8 批 B1）：宽厚剑身 + 厚重金护手，攻击距离最长、出手最慢的近战武器 */
function greatsword(): SpriteDef {
  const g = new PixelGrid(16, 16);
  g.hline(6, 11, 6, '6');
  g.hline(6, 13, 7, '7');
  g.hline(6, 14, 8, 'X');
  g.hline(6, 13, 9, '7');
  g.hline(6, 12, 10, 'f');
  g.set(14, 8, 'X');
  g.set(13, 8, '7');
  // 厚重护手
  g.vline(5, 4, 12, 'F');
  g.set(5, 4, 'J');
  g.set(5, 12, 'E');
  g.set(4, 5, 'F');
  g.set(4, 11, 'E');
  g.hline(4, 6, 8, 'J');
  // 握柄与柄头
  g.hline(1, 3, 8, 'p');
  g.hline(1, 3, 9, 'o');
  g.set(1, 7, 'O');
  g.set(1, 10, 'O');
  g.set(0, 8, 'F');
  g.set(0, 9, 'E');
  return fromGrid('wpn_greatsword', g, 2, 8);
}

/** 木弓：弓背朝右凸，弦在左侧；锚点取整张弓的中心 (8,8)。 */
const BOW = fromRows(
  'wpn_bow',
  [
    EMPTY16,
    EMPTY16,
    '....66P.........',
    '....6..P........',
    '....6...P.......',
    '....6....P......',
    '....6.....P.....',
    '....6.....O.....',
    '....6.....p.....',
    '....6.....O.....',
    '....6....P......',
    '....6....P......',
    '....6...P.......',
    '....6..P........',
    '....66P.........',
    EMPTY16,
  ],
  8,
  8
);

/** 青宝珠法杖：木杆 + 右端青色宝珠。 */
function staff(): SpriteDef {
  const g = new PixelGrid(16, 16);
  g.rect(1, 7, 10, 3, 'O');
  g.hline(1, 10, 7, 'p');
  g.hline(1, 10, 9, 'o');
  g.ellipse(12.5, 8, 2.5, 3, 'u');
  g.ellipse(12.5, 8, 1.5, 2, 'U');
  g.set(12, 7, 'X');
  g.set(13, 8, 'x');
  return fromGrid('wpn_staff', g, 2, 8);
}

/** 火焰法杖：木杆 + 右端橙黄火焰。 */
function fireStaff(): SpriteDef {
  const g = new PixelGrid(16, 16);
  g.rect(1, 7, 9, 3, 'O');
  g.hline(1, 9, 7, 'p');
  g.hline(1, 9, 9, 'o');
  g.ellipse(12.5, 8.5, 2.5, 4, 'I');
  g.ellipse(12.5, 9, 1.5, 2.5, 'j');
  g.ellipse(12.5, 10, 1, 1.5, 'l');
  g.set(13, 3, 'i');
  g.set(12, 2, 'I');
  g.set(14, 5, 'i');
  g.set(10, 5, 'j');
  g.set(13, 7, 'K');
  g.set(12, 11, 'K');
  return fromGrid('wpn_fire', g, 2, 8);
}

// ---------------------------------------------------------------------------
// 投射物（8×8，中心锚点 4,4）
// ---------------------------------------------------------------------------

function arrowProj(): SpriteDef {
  const g = new PixelGrid(8, 8);
  // 箭杆
  g.hline(1, 5, 4, 'P');
  g.set(1, 3, 'P');
  g.set(2, 3, 'P');
  g.set(1, 5, 'O');
  g.set(2, 5, 'O');
  // 箭头
  g.set(6, 3, '5');
  g.set(6, 4, '7');
  g.set(7, 4, '5');
  g.set(6, 5, '5');
  // 尾羽
  g.set(1, 2, 'h');
  g.set(1, 6, 'G');
  g.set(2, 2, 'h');
  return fromGrid('proj_arrow', g, 4, 4);
}

function boltProj(): SpriteDef {
  const g = new PixelGrid(8, 8);
  g.ellipse(4, 4, 2.5, 2.5, 'u');
  g.ellipse(4, 4, 1.5, 1.5, 'U');
  g.set(4, 4, 'X');
  g.set(3, 3, 'X');
  g.set(2, 4, 'x');
  g.set(1, 4, 'u');
  return fromGrid('proj_bolt', g, 4, 4);
}

function fireProj(): SpriteDef {
  const g = new PixelGrid(8, 8);
  g.ellipse(4, 4, 2.5, 2.5, 'I');
  g.ellipse(4, 4, 1.5, 1.5, 'j');
  g.set(4, 4, 'l');
  g.set(3, 3, 'K');
  g.set(2, 2, 'i');
  g.set(1, 3, 'i');
  g.set(2, 5, 'K');
  g.set(5, 2, 'I');
  return fromGrid('proj_fire', g, 4, 4);
}

function enemyProj(): SpriteDef {
  const g = new PixelGrid(8, 8);
  g.ellipse(4, 4, 2.5, 2.5, 'G');
  g.ellipse(4, 4, 1.5, 1.5, 'h');
  g.ellipse(4, 4, 0.5, 0.5, '1');
  g.set(4, 4, '0');
  g.set(3, 3, 'H');
  g.set(2, 4, 'G');
  g.set(1, 4, 'g');
  return fromGrid('proj_enemy', g, 4, 4);
}

function boneProj(): SpriteDef {
  const g = new PixelGrid(8, 8);
  // 横着的骨弹，右端是尖头
  g.hline(2, 5, 4, '6');
  g.set(2, 3, '7');
  g.set(2, 5, 'f');
  g.set(1, 3, '7');
  g.set(1, 4, '6');
  g.set(1, 5, 'f');
  g.set(5, 3, '7');
  g.set(5, 5, 'f');
  g.set(6, 4, '7');
  g.set(6, 3, '6');
  g.set(6, 5, '6');
  g.set(7, 4, 'f');
  return fromGrid('proj_bone', g, 4, 4);
}

function slimeProj(): SpriteDef {
  const g = new PixelGrid(8, 8);
  g.ellipse(4, 4, 2.5, 2.5, 'r');
  g.ellipse(3, 3, 1.5, 1.5, 'R');
  g.set(3, 2, 's');
  g.set(5, 4, 'Q');
  g.set(4, 6, 'Q');
  g.set(3, 6, 'q');
  g.set(5, 6, 'q');
  return fromGrid('proj_slime', g, 4, 4);
}

function abyssProj(): SpriteDef {
  const g = new PixelGrid(8, 8);
  g.ellipse(4, 4, 2.5, 2.5, 'y');
  g.ellipse(4, 4, 2, 2, 'Y');
  g.ellipse(4, 4, 1.2, 1.2, 'z');
  g.set(4, 4, 'C');
  g.set(3, 4, 'D');
  g.set(4, 3, 'C');
  g.set(2, 3, 'z');
  g.set(1, 4, 'y');
  return fromGrid('proj_abyss', g, 4, 4);
}

/** 剑气斩的月牙剑气（8×8，朝右；飞行时按蓄力大小放大 2～4 倍） */
const PROJ_WAVE = [
  '..000...',
  '.0uuu0..',
  '0uuUUu0.',
  '0uUUUu0.',
  '0uUUUu0.',
  '0uuUUu0.',
  '.0uuu0..',
  '..000...',
];

// ---------------------------------------------------------------------------
// 世界层手持武器（24×24，锚点在握柄处，指向 +x —— 比 16×16 的 UI 图标更大更细，
// 配合 32×32 的主角与「手」像素使用，解决武器拿在手里像一根细棍的问题）
// ---------------------------------------------------------------------------

/** 短剑：剑身 4px 宽，亮刃 + 中脊 + 暗刃，金护手、棕握柄 */
function worldShortsword(): SpriteDef {
  const g = new PixelGrid(24, 24);
  // 剑身
  g.hline(7, 20, 10, '7');
  g.hline(7, 22, 11, '6');
  g.hline(7, 22, 12, '6');
  g.hline(7, 20, 13, 'f');
  g.set(21, 10, '7');
  g.set(21, 13, 'f');
  g.set(22, 11, 'X');
  g.set(23, 12, 'X');
  g.set(22, 12, '7');
  // 护手
  g.vline(6, 7, 16, 'F');
  g.set(6, 7, 'J');
  g.set(6, 16, 'E');
  g.set(5, 8, 'F');
  g.set(5, 15, 'E');
  // 握柄与柄头
  g.hline(1, 4, 11, 'p');
  g.hline(1, 4, 12, 'o');
  g.set(1, 10, 'O');
  g.set(1, 13, 'O');
  g.set(3, 12, 'p');
  g.set(0, 11, 'F');
  g.set(0, 12, 'E');
  return fromGrid('wpnw_shortsword', g, 4, 12);
}

/** 长剑：更长的剑身与更大的金护手 */
function worldLongsword(): SpriteDef {
  const g = new PixelGrid(24, 24);
  g.hline(7, 21, 9, '7');
  g.hline(7, 23, 10, '6');
  g.hline(7, 23, 11, '6');
  g.hline(7, 23, 12, 'f');
  g.hline(7, 21, 13, 'f');
  g.set(22, 9, '7');
  g.set(22, 13, 'f');
  g.set(23, 11, 'X');
  g.set(23, 12, 'X');
  g.set(21, 11, '7');
  // 大护手
  g.vline(6, 5, 18, 'F');
  g.set(6, 5, 'J');
  g.set(6, 18, 'E');
  g.vline(5, 6, 17, 'E');
  g.set(5, 6, 'F');
  g.set(5, 17, 'o');
  g.hline(4, 5, 11, 'F');
  // 长握柄与柄头
  g.hline(1, 4, 11, 'p');
  g.hline(1, 4, 12, 'o');
  g.set(1, 10, 'O');
  g.set(1, 13, 'O');
  g.set(3, 12, 'p');
  g.set(0, 10, 'F');
  g.set(0, 11, 'J');
  g.set(0, 12, 'E');
  g.set(0, 13, 'E');
  return fromGrid('wpnw_longsword', g, 4, 12);
}

/** 木弓：弓背朝右凸，弦在左侧，握点在弓背中部 (16,12) */
function worldBow(): SpriteDef {
  const g = new PixelGrid(24, 24);
  // 弓弦
  for (let y = 2; y <= 21; y++) g.set(6, y, y % 2 === 0 ? '6' : '5');
  // 弓身：由两端的弓梢向中部弯出
  for (let y = 0; y < 24; y++) {
    const t = (y - 11.5) / 11.5;
    const x = Math.round(16 - t * t * 10);
    g.set(x, y, 'P');
    g.set(x - 1, y, 'p');
    g.set(x + 1, y, 'O');
  }
  // 两端弓梢
  g.set(5, 1, 'P');
  g.set(5, 22, 'P');
  g.set(6, 1, 'p');
  g.set(6, 22, 'p');
  g.set(5, 2, 'p');
  g.set(5, 21, 'p');
  // 握把缠皮
  g.rect(14, 10, 3, 4, 'O');
  g.set(15, 10, 'p');
  g.set(15, 11, 'p');
  g.set(15, 12, 'p');
  return fromGrid('wpnw_bow', g, 15, 12);
}

/** 青宝珠法杖：木杆 + 右端青宝珠与金属托 */
function worldStaff(): SpriteDef {
  const g = new PixelGrid(24, 24);
  g.rect(1, 11, 14, 3, 'O');
  g.hline(1, 14, 11, 'p');
  g.hline(1, 14, 13, 'o');
  g.rect(3, 11, 1, 3, 'E');
  g.rect(4, 11, 1, 3, 'F');
  // 宝珠托
  g.rect(15, 10, 2, 4, 'F');
  g.set(15, 10, 'J');
  g.set(15, 13, 'E');
  // 宝珠
  g.ellipse(19.5, 12, 3.4, 4, 'u');
  g.ellipse(19.5, 12, 2.4, 2.8, 'U');
  g.ellipse(18.6, 10.8, 1.1, 1.2, 'X');
  g.set(21, 14, 'x');
  g.set(17, 14, 'x');
  g.set(22, 11, 'u');
  g.set(16, 9, 'u');
  return fromGrid('wpnw_staff', g, 4, 12);
}

/** 火焰法杖：木杆 + 右端燃烧的火焰与火星 */
function worldFire(): SpriteDef {
  const g = new PixelGrid(24, 24);
  g.rect(1, 11, 13, 3, 'O');
  g.hline(1, 13, 11, 'p');
  g.hline(1, 13, 13, 'o');
  g.rect(3, 11, 1, 3, 'F');
  g.rect(14, 10, 2, 4, 'E');
  // 火焰主体
  g.ellipse(19, 12.5, 3.6, 4.6, 'I');
  g.ellipse(19, 13, 2.4, 3.2, 'j');
  g.ellipse(19, 13.5, 1.3, 1.8, 'l');
  // 火舌与火星
  g.set(18, 7, 'i');
  g.set(19, 6, 'I');
  g.set(20, 7, 'i');
  g.set(17, 8, 'j');
  g.set(21, 9, 'I');
  g.set(15, 6, 'j');
  g.set(22, 5, 'i');
  g.set(21, 16, 'K');
  g.set(18, 17, 'j');
  return fromGrid('wpnw_fire', g, 4, 12);
}

/** 世界武器：大剑（24×24，宽刃与厚护手，锚点在握柄 (4,12)） */
function worldGreatsword(): SpriteDef {
  const g = new PixelGrid(24, 24);
  g.hline(7, 20, 8, '6');
  g.hline(7, 22, 9, '7');
  g.hline(7, 23, 10, 'X');
  g.hline(7, 23, 11, '7');
  g.hline(7, 23, 12, '6');
  g.hline(7, 22, 13, '6');
  g.hline(7, 21, 14, 'f');
  g.hline(7, 19, 15, 'f');
  g.set(21, 8, '7');
  g.set(21, 14, 'f');
  // 宽厚护手（上下各伸出一截）
  g.vline(6, 4, 19, 'F');
  g.set(6, 4, 'J');
  g.set(6, 19, 'E');
  g.vline(5, 5, 18, 'E');
  g.set(5, 5, 'J');
  g.set(5, 18, 'o');
  g.hline(4, 6, 11, 'J');
  g.hline(4, 6, 12, 'F');
  // 长握柄与柄头
  g.hline(1, 4, 11, 'p');
  g.hline(1, 4, 12, 'o');
  g.set(1, 10, 'O');
  g.set(1, 13, 'O');
  g.set(3, 12, 'p');
  g.set(0, 10, 'F');
  g.set(0, 11, 'J');
  g.set(0, 12, 'E');
  g.set(0, 13, 'E');
  return fromGrid('wpnw_greatsword', g, 4, 12);
}

export const WEAPON_SPRITES: SpriteDef[] = [
  { key: 'proj_wave', rows: PROJ_WAVE },
  shortsword(),
  longsword(),
  greatsword(),
  BOW,
  staff(),
  fireStaff(),
  worldShortsword(),
  worldLongsword(),
  worldGreatsword(),
  worldBow(),
  worldStaff(),
  worldFire(),
  arrowProj(),
  boltProj(),
  fireProj(),
  enemyProj(),
  boneProj(),
  slimeProj(),
  abyssProj(),
];
