import type { SpriteDef } from '../../core/contracts';

/** 12×12 道具图标。行不足 12 时补空行，行尾自动补透明。 */
const icon = (key: string, rows: string[]): SpriteDef => {
  const out = rows.map((r) => r.padEnd(12, '.'));
  while (out.length < 12) out.push('............');
  return { key, rows: out };
};

/* ---------------------------------------------------------------- 属性 */

const WHETSTONE = [
  '........00',
  '.......0770',
  '......0770',
  '.....0770',
  '....0770',
  '...0770',
  '..0PP0',
  '.0OPP0',
  '.0OO0000000',
  '...0fefed0',
  '...0feddd0',
  '....00000',
];

const HEART_SEED = [
  '.....0r0',
  '..0RR0r0RR0',
  '..0RR0r0RR0',
  '.0000..0000',
  '0HHHH00HHhh0',
  '0HHHHHHHHhh0',
  '0HHHHHHHHhh0',
  '.0HHHHHHhh0',
  '..0HHHHhh0',
  '...0HHhh0',
  '....0h0',
];

const CLOCKWORK = [
  '....0000....',
  '...0J00J0...',
  '...0J00J0...',
  '....0JJ0....',
  '...0..0.....',
  '..0FJJF0....',
  '.0FJJJJF0...',
  '0FJ0JJ0JF0..',
  '0FJ0JJ0JF0..',
  '.0FJJJJF0...',
  '..0FJJF0....',
  '...0000.....',
];

const FEATHER_BOOTS = [
  '....0.......',
  '...070..000.',
  '..07770.0PP0',
  '..077700PP0.',
  '...07700PP0.',
  '....0.0PP0..',
  '......0PP000',
  '......0PPPP0',
  '.....0PPPPP0',
  '.....0PPPP0.',
  '......0000..',
];

const HAWK_EYE = [
  '....0000....',
  '..00FJJF00..',
  '.0FLL00JJF0.',
  '0FJLL00JJJF0',
  '0FJJJ00JJJF0',
  '.0FJJ00JJF0.',
  '..00FJJF00..',
  '....0000....',
];

const ASSASSIN_CREED = [
  '.......00...',
  '......0X70..',
  '.....0X70...',
  '....0X70....',
  '...0X70.....',
  '..0X70......',
  '..0JJ00Hh0..',
  '..0P00Hh0...',
  '.0PP00Hh0...',
  '..00..0h0...',
];

const MAGNET = [
  '....0000....',
  '..00hHHh00..',
  '.0HHHHHHHH0.',
  '0HHh0000hHH0',
  '0HH0....0HH0',
  '0HH0....0HH0',
  '0HH0....0HH0',
  '0660....0660',
  '0550....0550',
  '0000....0000',
];

const GREEDY_HAND = [
  '..000000....',
  '.0JJJJJJ0...',
  '0JFFJFFJJ0..',
  '0JFFJFFJJ0..',
  '0JJJJJJFJ0..',
  '.0JJJJJJ0...',
  '..0JJJJ0....',
  '...00000....',
  '..0FLKJF0...',
  '..0LKKKJ0...',
  '..0FKJKF0...',
  '...00000....',
];

const CLOVER = [
  '..00..00....',
  '.0RR0.0rr0..',
  '.0RRR0rrr0..',
  '..0RR0rr0...',
  '..0RR0rr0...',
  '.0RRR0rrr0..',
  '.0RR0.0rr0..',
  '..00..00....',
  '....0r0.....',
  '....0r0.....',
  '....0r0.....',
];

/* ---------------------------------------------------------------- 稀有掉落 */

const GIANT_SOUL = [
  '...000000...',
  '..0jjIIIIi0.',
  '.0jIIIIIIi0.',
  '0jIIhhhIIi0.',
  '0jIhIIIIii0.',
  '0jIhIIIIii0.',
  '0jIIhhhIii0.',
  '.0jIIIIii0..',
  '..0jjiii0...',
  '...000000...',
];

const GLASS_CANNON = [
  '...0000.....',
  '..0xWWw0....',
  '.0xWW1wV0...',
  '0xWWh1hwV0..',
  '0WWh1HhwV0..',
  '0WWh1HhwV0..',
  '0Wxx1hhxV0..',
  '.0xWWWWV0...',
  '..0xxxx0....',
  '...0000.....',
];

const VAMPIRE_FANG = [
  '..00........',
  '.0X70.......',
  '.0XX70......',
  '.0XXX70.0h0.',
  '..0XX70.0Hh0',
  '...0X70.0Hh0',
  '....0X0..0h0',
  '.....00.....',
];

const REGEN_SPRING = [
  '....00......',
  '...0WW0.....',
  '..0WwwW0....',
  '.0WwwwwW0...',
  '.0wwwRwwV0..',
  '0WwwrRRRrwV0',
  '0wwwrRrwwwV0',
  '.0wwwwwV0...',
  '..0wwVV0....',
  '...0VV0.....',
  '....00......',
];

const FIRE_CORE = [
  '.....0......',
  '....0j0.....',
  '...0jI0.....',
  '..0jIII0....',
  '..0jIIIi0...',
  '.0jIIIIi0...',
  '.0jIIiiIi0..',
  '0jIIighiIi0.',
  '0jIighhgiI0.',
  '0jIighhhiI0.',
  '.0jjighiij0.',
  '..0000000...',
];

const OIL_FLASK = [
  '.....0......',
  '....0j0.....',
  '...0jIj0....',
  '...0OO0.....',
  '...0xx0.....',
  '..0xWWx0....',
  '.0xWwwWx0...',
  '.0xooooWx0..',
  '0xWoooooWx0.',
  '0xWooOooWx0.',
  '.0xoooooW0..',
  '..0xxxxx0...',
];

const HOT_BLOOD = [
  '.....0......',
  '....0j0.....',
  '...0jIj0....',
  '..0jIhIj0...',
  '.0jIhHhIj0..',
  '.0jIhHhIj0..',
  '0jIIhHhIIj0.',
  '0jIIhHhIIj0.',
  '0jIIhhhIIj0.',
  '.0jIIIIIj0..',
  '..0jIIIj0...',
  '...00000....',
];

const BLAST_RUNE = [
  '..0000000...',
  '.0GGGGGGG0..',
  '0GhhhhhhhG0.',
  '0Gh0hKh0hG0.',
  '0GhLKLKLhG0.',
  '0Gh0KKK0hG0.',
  '0GhLKLKLhG0.',
  '0GhhhhhhhG0.',
  '.0GGGGGGG0..',
  '..0000000...',
];

const FROST_RUNE = [
  '..0000000...',
  '.0TTTTTTT0..',
  '0TuuuuuuuT0.',
  '0Tuu0X0uuT0.',
  '0TuX0X0XuT0.',
  '0TuuXXXuuT0.',
  '0TuX0X0XuT0.',
  '0Tuu0X0uuT0.',
  '.0TTTTTTT0..',
  '..0000000...',
];

const ICE_HAMMER = [
  '..00000000..',
  '.0xWWWWWWx0.',
  '0xXWWWWWWwV0',
  '0WWWWWWWWwV0',
  '.0WWWWWWwV0.',
  '....0Pp0....',
  '....0Pp0....',
  '....0Pp0....',
  '....0Pp0....',
  '...0PPPP0...',
  '....0000....',
];

const FROZEN_HEART = [
  '.0000..0000.',
  '0XWWW00WWWw0',
  '0XWWWWWWWww0',
  '0WWWvWWWWww0',
  '0WWvWWvWWww0',
  '.0WWWWWWww0.',
  '..0WWWwww0..',
  '...0Www0....',
  '....0w0.....',
  '.....00.....',
];

/* ---------------------------------------------------------------- 元素 */

const THUNDER_STONE = [
  '.....0K0....',
  '....0KK0....',
  '...0KKKK0...',
  '....0KK0....',
  '...0KKK0....',
  '..0K00K0....',
  '..0000000...',
  '.0d55555d0..',
  '0d5555555d0.',
  '0d5555544d0.',
  '.0d55444d0..',
  '..0000000...',
];

const STORM_EYE = [
  '...000000...',
  '..0VVvvVV0..',
  '.0VvWWWWvV0.',
  '0VvWuuuuWvV0',
  '0VvWu0uuWvV0',
  '.0VvWWWWvV0.',
  '..0VVvvVV0..',
  '...000000...',
  '..0vv00vv0..',
  '.0vV0..0V0..',
  '..00....00..',
];

const GHOST_LANTERN = [
  '.....0......',
  '....0F0.....',
  '...0FJF0....',
  '..0FJJJF0...',
  '.0F11111F0..',
  '.0F1uUu1F0..',
  '.0F1u0u1F0..',
  '.0F1uuu1F0..',
  '.0F11111F0..',
  '..0FJJJF0...',
  '...0FJF0....',
  '....000.....',
];

const BONE_HORN = [
  '.......00...',
  '......0XX0..',
  '.....0XX70..',
  '....0XX70...',
  '...0XX70....',
  '..0XX70.....',
  '.0XX70......',
  '0XXXXX0.....',
  '0X00X00.....',
  '0XXXXX0.....',
  '.00000......',
];

/* ---------------------------------------------------------------- 防具与符文 */

const THORN_ARMOR = [
  '..00....00..',
  '.0rR0..0560.',
  '0666600rr60.',
  '065555555560',
  '055555555550',
  '.0555555550.',
  '.0544444550.',
  '..03555550..',
  '..05544550..',
  '...000000...',
];

const GUARDIAN_SHIELD = [
  '.000000000..',
  '067WWFJWW60.',
  '07WWWFJWWw0.',
  '07FFFJJFFF0.',
  '07WWWFJWWw0.',
  '.0WWWFJWW0..',
  '.0WWWFJWW0..',
  '..0WWFJW0...',
  '...0WFW0....',
  '....0W0.....',
  '.....0......',
];

const TWIN_RUNE = [
  '....0.......',
  '...0z0......',
  '..0zZz0.....',
  '.0zZZZz0....',
  '..0zZz00....',
  '...0z0w0....',
  '....0wWw0...',
  '...0wWWWw0..',
  '....0wWw0...',
  '.....0w0....',
  '......0.....',
];

const PIERCE_ARROW = [
  '.........00.',
  '........0X70',
  '.......0X70.',
  '......0P0...',
  '.....0P0....',
  '....0P0.....',
  '...0P0......',
  '..0P0.......',
  '.0P0........',
  '0K0.........',
  '0KJ0........',
  '.00.........',
];

const BERSERK_MARK = [
  '.0........0.',
  '.0g0....0g0.',
  '..0hhhhhh0..',
  '.0gHHHHHHg0.',
  '0gHK0HH0KHg0',
  '0gHHHHHHHHg0',
  '0gH0H00H0Hg0',
  '.0gHHHHHg0..',
  '..0ghhhg0...',
  '...0000.....',
];

const VENOM_SAC = [
  '...0000.....',
  '..0Qqq0.....',
  '.0QyYrq0....',
  '0QrYyrrrq0..',
  '0Qrrrrrrq0..',
  '0QrrrRrrq0..',
  '0QrrYsYrq0..',
  '.0Qrrrrq0...',
  '..0Qqqq0....',
  '...0000.....',
];

/* ---------------------------------------------------------------- 导出 */

export const ITEM_SPRITES: SpriteDef[] = [
  icon('item_whetstone', WHETSTONE),
  icon('item_heart_seed', HEART_SEED),
  icon('item_clockwork', CLOCKWORK),
  icon('item_feather_boots', FEATHER_BOOTS),
  icon('item_hawk_eye', HAWK_EYE),
  icon('item_assassin_creed', ASSASSIN_CREED),
  icon('item_magnet', MAGNET),
  icon('item_greedy_hand', GREEDY_HAND),
  icon('item_clover', CLOVER),
  icon('item_giant_soul', GIANT_SOUL),
  icon('item_glass_cannon', GLASS_CANNON),
  icon('item_vampire_fang', VAMPIRE_FANG),
  icon('item_regen_spring', REGEN_SPRING),
  icon('item_fire_core', FIRE_CORE),
  icon('item_oil_flask', OIL_FLASK),
  icon('item_hot_blood', HOT_BLOOD),
  icon('item_blast_rune', BLAST_RUNE),
  icon('item_frost_rune', FROST_RUNE),
  icon('item_ice_hammer', ICE_HAMMER),
  icon('item_frozen_heart', FROZEN_HEART),
  icon('item_thunder_stone', THUNDER_STONE),
  icon('item_storm_eye', STORM_EYE),
  icon('item_ghost_lantern', GHOST_LANTERN),
  icon('item_bone_horn', BONE_HORN),
  icon('item_thorn_armor', THORN_ARMOR),
  icon('item_guardian_shield', GUARDIAN_SHIELD),
  icon('item_twin_rune', TWIN_RUNE),
  icon('item_pierce_arrow', PIERCE_ARROW),
  icon('item_berserk_mark', BERSERK_MARK),
  icon('item_venom_sac', VENOM_SAC),
];
