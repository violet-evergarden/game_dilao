/**
 * 技能图标（16×16，锚点默认中心）：HUD 技能栏与装备界面使用的角色动作图标。
 * - skill_attack   普攻（剑 + 斩击弧光）
 * - skill_dodge    闪避（青色疾冲双箭头）
 * - skill_swap     切换武器（青色与金色循环箭头）
 * - skill_interact 交互（伸出的手）
 * - skill_wave     剑气斩（青白色月牙剑气）——短剑 / 空手
 * - skill_whirl    旋风斩（金色环形刀光）——长剑
 * - skill_volley   箭雨（扇形三连箭）——弓箭
 * - skill_bolt     追踪魔弹（环绕魔纹的奥术法球）——法杖
 * - skill_nova     烈焰新星（迸发火星的爆裂火球）——火焰法术
 */
import type { SpriteDef } from '../../core/contracts';
import { PixelGrid } from '../PixelGrid';

const SKILL_ATTACK = [
  '.............00.',
  '............0770',
  '...........07760',
  '...l......07760.',
  '...lK....07760..',
  '....lK..07760...',
  '.....lK07760....',
  '......07760.....',
  '.....07760......',
  '....0FF760......',
  '...0EFEF0.......',
  '...0EE0.........',
  '..0FF0..........',
  '..0EE0..........',
  '...00...........',
  '................',
];

const SKILL_DODGE = [
  '................',
  '................',
  '..00........00..',
  '.0uu0......0uu0.',
  '.0uuU0....0uuU0.',
  '.0uuUU0..0uuUU0.',
  '.0uuuUU00uuuUU0.',
  '..0uuuUUuuuUU0..',
  '..0uuuUUuuuUU0..',
  '.0uuuUU00uuuUU0.',
  '.0uuUU0..0uuUU0.',
  '.0uuU0....0uuU0.',
  '.0uu0......0uu0.',
  '..00........00..',
  '................',
  '................',
];

const SKILL_INTERACT = [
  '................',
  '.......00.......',
  '......0nn0......',
  '......0nn0......',
  '......0nn0......',
  '...00.0nn0.00...',
  '..0nn00nn00nn0..',
  '..0nn0MnnM0nn0..',
  '..0nn0MnnM0nn0..',
  '..0nnMMnnMMnn0..',
  '..0nnMMnnMMnn0..',
  '...0nMMnnMMn0...',
  '....0nMnnMn0....',
  '.....0MnnM0.....',
  '......0000......',
  '................',
];

/** 切换武器：上下两个方向相反的循环箭头（上青下金） */
function buildSwap(): string[] {
  const g = new PixelGrid(16, 16);
  // 上箭头：青色，指向右（y 3..5 为箭杆，箭头在右端）
  g.rect(2, 3, 10, 3, 'u');
  g.hline(2, 11, 4, 'U');
  for (let i = 0; i < 3; i++) g.vline(11 + i, 4 - i, 4 + i, i === 0 ? 'U' : 'u');
  // 下箭头：金色，指向左（y 10..12 为箭杆，箭头在左端）
  g.rect(4, 10, 10, 3, 'K');
  g.hline(4, 13, 11, 'F');
  for (let i = 0; i < 3; i++) g.vline(4 - i, 11 - i, 11 + i, i === 0 ? 'F' : 'K');
  g.outline('0');
  return g.rows();
}

const SKILL_WAVE = [
  '.....0000.......',
  '...00UUUU00.....',
  '..0UUUUUUUU0....',
  '.0UUU000UUUU0...',
  '.0UU0...0UUUU0..',
  '.0UU0....0UUxW0.',
  '.0UU0....0UUxW0.',
  '.0UU0....0UUxW0.',
  '.0UU0....0UUxW0.',
  '.0UU0....0UUxW0.',
  '.0UU0...0UUUU0..',
  '.0UUU000UUUU0...',
  '..0UUUUUUUU0....',
  '...00UUUU00.....',
  '.....0000.......',
  '................',
];

/** 旋风斩：两道由内向外盘旋的金色刀光，中心是剑柄 */
function buildWhirl(): string[] {
  const g = new PixelGrid(16, 16);
  for (let i = 0; i < 52; i++) {
    const a = (i / 52) * Math.PI * 2;
    const r = 3.2 + i * 0.062;
    g.set(7.5 + Math.cos(a) * r, 7.5 + Math.sin(a) * r, i % 4 === 0 ? 'l' : i % 2 === 0 ? 'K' : 'F');
  }
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * Math.PI * 2 + Math.PI;
    const r = 2.4 + i * 0.06;
    g.set(7.5 + Math.cos(a) * r, 7.5 + Math.sin(a) * r, i % 3 === 0 ? 'K' : 'J');
  }
  g.rect(7, 7, 2, 2, 'L');
  g.outline('0');
  return g.rows();
}

/** 箭雨：三支从底部呈扇形射出的金色利箭 */
function buildVolley(): string[] {
  const g = new PixelGrid(16, 16);
  const cx = 7.5;
  const cy = 14.5;
  const dirs = [-Math.PI / 2 - 0.5, -Math.PI / 2, -Math.PI / 2 + 0.5];
  for (const ang of dirs) {
    const len = Math.abs(ang + Math.PI / 2) < 0.01 ? 11.5 : 10;
    const ex = Math.round(cx + Math.cos(ang) * len);
    const ey = Math.round(cy + Math.sin(ang) * len);
    g.line(Math.round(cx), Math.round(cy), ex, ey, 'F');
    g.line(Math.round(cx) + 1, Math.round(cy), ex + 1, ey, 'K');
    // 箭头（以箭尖为中心的菱形）
    const ux = Math.cos(ang);
    const uy = Math.sin(ang);
    const nx = -uy;
    const ny = ux;
    g.set(ex + ux * 1.5, ey + uy * 1.5, 'L');
    g.set(ex + ux * 0.5 + nx * 1.2, ey + uy * 0.5 + ny * 1.2, 'L');
    g.set(ex + ux * 0.5 - nx * 1.2, ey + uy * 0.5 - ny * 1.2, 'L');
    g.set(ex, ey, 'L');
  }
  g.outline('0');
  return g.rows();
}

/** 追踪魔弹：奥术法球 + 环绕的魔力星点 */
function buildBolt(): string[] {
  const g = new PixelGrid(16, 16);
  g.circle(7.5, 7.5, 3.6, 'T');
  g.circle(7.5, 7.5, 2.8, 'u');
  g.circle(7.5, 7.5, 1.8, 'U');
  g.rect(7, 7, 2, 1, 'x');
  g.set(7, 8, 'x');
  g.set(8, 8, 'x');
  // 环绕的魔力点
  g.set(2, 4, 'U');
  g.set(2, 5, 'u');
  g.set(3, 2, 'u');
  g.set(12, 3, 'U');
  g.set(13, 4, 'u');
  g.set(13, 11, 'U');
  g.set(12, 12, 'u');
  g.set(3, 12, 'U');
  g.set(2, 11, 'u');
  g.outline('0');
  return g.rows();
}

/** 烈焰新星：迸发火星的爆裂火球 */
function buildNova(): string[] {
  const g = new PixelGrid(16, 16);
  g.circle(7.5, 8.5, 4.6, 'I');
  g.circle(7.5, 8, 3.6, 'j');
  g.circle(7.5, 7, 2.2, 'K');
  g.circle(7.5, 6.5, 1.1, 'L');
  // 四周飞溅的火星
  g.set(7, 1, 'j');
  g.set(8, 0, 'K');
  g.set(1, 5, 'j');
  g.set(0, 6, 'K');
  g.set(14, 4, 'j');
  g.set(15, 5, 'K');
  g.set(13, 12, 'K');
  g.set(14, 13, 'j');
  g.set(2, 12, 'K');
  g.set(1, 13, 'j');
  g.set(6, 14, 'j');
  g.set(9, 14, 'j');
  g.outline('0');
  return g.rows();
}

export const SKILL_SPRITES: SpriteDef[] = [
  { key: 'skill_attack', rows: SKILL_ATTACK },
  { key: 'skill_dodge', rows: SKILL_DODGE },
  { key: 'skill_swap', rows: buildSwap() },
  { key: 'skill_interact', rows: SKILL_INTERACT },
  { key: 'skill_wave', rows: SKILL_WAVE },
  { key: 'skill_whirl', rows: buildWhirl() },
  { key: 'skill_volley', rows: buildVolley() },
  { key: 'skill_bolt', rows: buildBolt() },
  { key: 'skill_nova', rows: buildNova() },
];
