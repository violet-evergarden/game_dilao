import type { SpriteDef } from '../../core/contracts';

const icon = (key: string, rows: string[]): SpriteDef => ({ key, rows });

const anchored = (key: string, rows: string[], anchorX: number, anchorY: number): SpriteDef => ({
  key,
  rows,
  anchorX,
  anchorY,
});

/* ---------------------------------------------------------------- 生命 */

const HEART_FULL = [
  '.00...00.',
  '0HHh0hHg0',
  '0HHHHHHh0',
  '0hHHHHHh0',
  '.0hHHHh0.',
  '..0hHh0..',
  '...0h0...',
  '....0....',
];

const HEART_HALF = [
  '.00...00.',
  '0HHh03221',
  '0HHHH3221',
  '0hHHH3221',
  '.0hHH321.',
  '..0hH21..',
  '...0h1...',
  '....0....',
];

const HEART_EMPTY = [
  '.33...33.',
  '344333423',
  '344444423',
  '333444423',
  '.3344433.',
  '..34443..',
  '...343...',
  '....3....',
];

/* ---------------------------------------------------------------- 通用 */

const COIN = [
  '..0000..',
  '.0LJJF0.',
  '0LJFFJE0',
  '0JFFJFE0',
  '0JFFJFE0',
  '0EFFJFE0',
  '.0EFFE0.',
  '..0000..',
];

const SHIELD = [
  '.000000.',
  '0WwwwwV0',
  '0WwwwwV0',
  '0WwwwwV0',
  '.0WwwV0.',
  '.0WwwV0.',
  '..0WV0..',
  '...00...',
];

const SKULL = [
  '.000000.',
  '0XXXXX60',
  '0X00X060',
  '0X00X060',
  '0XXXXX60',
  '.0X00X0.',
  '..0XX0..',
  '...00...',
];

const BAG = [
  '...00...',
  '..0OO0..',
  '.0PPPP0.',
  '0PpPPpO0',
  '0PpPPpO0',
  '0PpPPpO0',
  '.0pppp0.',
  '..0000..',
];

const PAUSE = [
  '........',
  '.00..00.',
  '.07..70.',
  '.07..70.',
  '.07..70.',
  '.07..70.',
  '.00..00.',
  '........',
];

const LOCK = [
  '..0000..',
  '.0FJF0..',
  '.0F0F0..',
  '.000000.',
  '0FJJJJF0',
  '0FJ00JF0',
  '0FJJJJF0',
  '.000000.',
];

/* ---------------------------------------------------------------- 属性图标 */

const SWORD = [
  '.....00.',
  '....0X70',
  '...0X70.',
  '..0X70..',
  '.0X70...',
  '0FJ0....',
  '0O0.....',
  '.0......',
];

const BOLT = [
  '....000.',
  '...0LKK0',
  '..0LK0..',
  '.0LKKKK0',
  '..0LK0..',
  '..0K0...',
  '..00....',
  '........',
];

const BOOT = [
  '..000...',
  '.0pPP0..',
  '.0pPP0..',
  '.0pPP0..',
  '.0pPP000',
  '0ppPPPP0',
  '0PPPPPP0',
  '.000000.',
];

const CRIT = [
  '..0000..',
  '.0HHHH0.',
  '0H0..0H0',
  '0H.HH.H0',
  '0H.HH.H0',
  '0H0..0H0',
  '.0HHHH0.',
  '..0000..',
];

const DEF = [
  '.000000.',
  '06777750',
  '06777750',
  '06666650',
  '.067750.',
  '.066650.',
  '..0650..',
  '...00...',
];

const HEART_PLUS = [
  '.00..00.',
  '0HH00HH0',
  '0HHXXHH0',
  '0HHXXHH0',
  '.0HXXH0.',
  '..0XX0..',
  '...00...',
  '........',
];

const GOLD = [
  '..0000..',
  '.0LJFE0.',
  '0LJFFJE0',
  '00000000',
  '0LJFFJE0',
  '0LJFFJE0',
  '00000000',
  '........',
];

const XP = [
  '...00...',
  '..0xx0..',
  '.0xXXx0.',
  '0xXXXXW0',
  '0wXXXXW0',
  '.0wXXW0.',
  '..0wW0..',
  '...00...',
];

const STAR = [
  '...00...',
  '..0LL0..',
  '0LLLLLL0',
  '.0LKKL0.',
  '..0KK0..',
  '.0K00K0.',
  '.0K..K0.',
  '..0..0..',
];

const MAGNET = [
  '.000000.',
  '0hHHHHh0',
  '0hHHHHh0',
  '0hHHHHh0',
  '0hH..Hh0',
  '0hH..Hh0',
  '0hH..Hh0',
  '000..000',
];

const FANG = [
  '..000...',
  '.0XX70..',
  '.0XX70..',
  '.0XX70..',
  '..0X70..',
  '..0X0...',
  '...0....',
  '..0h0...',
];

const HEAL = [
  '..0000..',
  '..0RR0..',
  '..0RR0..',
  '000RR000',
  '0RRRRRR0',
  '000RR000',
  '..0RR0..',
  '..0RR0..',
];

const GIFT = [
  '..0J0J..',
  '.0J00J0.',
  '00000000',
  '0hhJJhh0',
  '0hhJJhh0',
  '0hhJJhh0',
  '0hhJJhh0',
  '00000000',
];

/* ---------------------------------------------------------------- 触摸按钮 */

const ATK = [
  '.....00.',
  '....0X70',
  '...0X70.',
  '..0X70..',
  '.0X70...',
  '0770....',
  '060.....',
  '.0......',
];

const DODGE = [
  '........',
  '...000..',
  '0..0770.',
  '0..07700',
  '.0077770',
  '..077770',
  '...00000',
  '........',
];

const INTERACT = [
  '...00...',
  '..0770..',
  '..0770..',
  '..0770..',
  '00077000',
  '07777770',
  '07777770',
  '.000000.',
];

const SWAP = [
  '...00...',
  '..0770..',
  '.077770.',
  '...77...',
  '...77...',
  '.077770.',
  '..0770..',
  '...00...',
];

/* ---------------------------------------------------------------- 菜单 */

const GEAR = [
  '..0..0..',
  '.077770.',
  '07700770',
  '07000070',
  '07000070',
  '07700770',
  '.077770.',
  '..0..0..',
];

const HELP = [
  '.0000...',
  '077770..',
  '00..70..',
  '...070..',
  '...70...',
  '...00...',
  '...00...',
  '........',
];

const PLAY = [
  '..00....',
  '..0770..',
  '..07770.',
  '..077770',
  '..07770.',
  '..0770..',
  '..00....',
  '........',
];

const BACK = [
  '....0...',
  '...07...',
  '..077...',
  '.0777777',
  '..077...',
  '...07...',
  '....0...',
  '........',
];

const CHECK = [
  '........',
  '.......r',
  '......rR',
  '.....rR.',
  'r...rR..',
  'Rr.rR...',
  '.RrR....',
  '..R.....',
];

const CROSS = [
  '........',
  '.00..00.',
  '.0h00h0.',
  '..0hh0..',
  '..0hh0..',
  '.0h00h0.',
  '.00..00.',
  '........',
];

const ARROW = [
  '....0...',
  '....70..',
  '...7770.',
  '.0777777',
  '...7770.',
  '....70..',
  '....0...',
  '........',
];

const SOUND = [
  '........',
  '...00...',
  '..0770..',
  '00777.0.',
  '00777..0',
  '..0770.0',
  '...00...',
  '........',
];

const MUSIC = [
  '....000.',
  '....0770',
  '....0770',
  '....07..',
  '..0000..',
  '.07770..',
  '077770..',
  '.0000...',
];

const FULLSCREEN = [
  '000..000',
  '0......0',
  '........',
  '........',
  '........',
  '........',
  '0......0',
  '000..000',
];

const SHAKE = [
  '........',
  '.00..00.',
  '0..00..0',
  '........',
  '0..00..0',
  '.00..00.',
  '........',
  '........',
];

const NUMBERS = [
  '........',
  '..7..7..',
  '..7..7..',
  '.777777.',
  '..7..7..',
  '.777777.',
  '..7..7..',
  '..7..7..',
];

/* ---------------------------------------------------------------- 槽位 */

const slotRows = (border: string, rivet: string): string[] => [
  border.repeat(16),
  `${border}${rivet}${rivet}${'1'.repeat(10)}${rivet}${rivet}${border}`,
  `${border}${rivet}1${'2'.repeat(10)}1${rivet}${border}`,
  ...Array.from({ length: 11 }, () => `${border}1${'2'.repeat(12)}1${border}`),
  `${border}${rivet}${rivet}${'1'.repeat(10)}${rivet}${rivet}${border}`,
  border.repeat(16),
];

const SLOT = slotRows('4', '6');
const SLOT_SEL = slotRows('F', 'J');

/* ---------------------------------------------------------------- 导出 */

/** 主菜单纹章（16×16）：金冠 + 红宝石盾徽（第 8 批 U1） */
const CREST = [
  '..0..........0..',
  '.0J0........0J0.',
  '.0JF0.0000.0FJ0.',
  '..0JF0JLLJ0FJ0..',
  '..0JFF0JJ0FFJ0..',
  '...0JJFFFFJJ0...',
  '...0FEEEEEEF0...',
  '..0FEFFhhFFEF0..',
  '..0FEF0hh0FEF0..',
  '..0FEFFhhFFEF0..',
  '..0FFEFhhFEFF0..',
  '...0FFFEEFFF0...',
  '....0FFEEFF0....',
  '.....0FFFF0.....',
  '......0EE0......',
  '.......00.......',
];

export const UI_SPRITES: SpriteDef[] = [
  anchored('ui_heart_full', HEART_FULL, 4, 4),
  anchored('ui_heart_half', HEART_HALF, 4, 4),
  anchored('ui_heart_empty', HEART_EMPTY, 4, 4),
  icon('ui_coin', COIN),
  icon('ui_shield', SHIELD),
  icon('ui_skull', SKULL),
  icon('ui_bag', BAG),
  icon('ui_pause', PAUSE),
  icon('ui_lock', LOCK),
  icon('ui_sword', SWORD),
  icon('ui_bolt', BOLT),
  icon('ui_boot', BOOT),
  icon('ui_crit', CRIT),
  icon('ui_def', DEF),
  icon('ui_heart_plus', HEART_PLUS),
  icon('ui_gold', GOLD),
  icon('ui_xp', XP),
  icon('ui_star', STAR),
  icon('ui_magnet', MAGNET),
  icon('ui_fang', FANG),
  icon('ui_heal', HEAL),
  icon('ui_gift', GIFT),
  icon('ui_atk', ATK),
  icon('ui_dodge', DODGE),
  icon('ui_interact', INTERACT),
  icon('ui_swap', SWAP),
  icon('ui_gear', GEAR),
  icon('ui_help', HELP),
  icon('ui_play', PLAY),
  icon('ui_back', BACK),
  icon('ui_check', CHECK),
  icon('ui_cross', CROSS),
  icon('ui_arrow', ARROW),
  icon('ui_sound', SOUND),
  icon('ui_music', MUSIC),
  icon('ui_fullscreen', FULLSCREEN),
  icon('ui_shake', SHAKE),
  icon('ui_numbers', NUMBERS),
  icon('ui_crest', CREST),
  anchored('ui_slot', SLOT, 0, 0),
  anchored('ui_slot_sel', SLOT_SEL, 0, 0),
];
