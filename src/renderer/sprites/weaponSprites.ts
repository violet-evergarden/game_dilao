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

export const WEAPON_SPRITES: SpriteDef[] = [
  { key: 'proj_wave', rows: PROJ_WAVE },
  shortsword(),
  longsword(),
  BOW,
  staff(),
  fireStaff(),
  arrowProj(),
  boltProj(),
  fireProj(),
  enemyProj(),
  boneProj(),
  slimeProj(),
  abyssProj(),
];
