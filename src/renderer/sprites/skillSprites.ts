/**
 * 技能图标（16×16，锚点默认中心）：HUD 技能栏与装备界面使用的角色动作图标。
 * - skill_attack   普攻（剑 + 斩击弧光）
 * - skill_dodge    闪避（青色疾冲双箭头）
 * - skill_swap     切换武器（青色与金色循环箭头）
 * - skill_interact 交互（伸出的手）
 * - skill_wave     剑气斩（青白色月牙剑气）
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

export const SKILL_SPRITES: SpriteDef[] = [
  { key: 'skill_attack', rows: SKILL_ATTACK },
  { key: 'skill_dodge', rows: SKILL_DODGE },
  { key: 'skill_swap', rows: buildSwap() },
  { key: 'skill_interact', rows: SKILL_INTERACT },
  { key: 'skill_wave', rows: SKILL_WAVE },
];
