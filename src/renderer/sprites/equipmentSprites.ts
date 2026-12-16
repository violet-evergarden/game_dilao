import type { SpriteDef } from '../../core/contracts';

/** 12×12 装备图标。行不足 12 时补空行，行尾自动补透明。 */
const icon = (key: string, rows: string[]): SpriteDef => {
  const out = rows.map((r) => r.padEnd(12, '.'));
  while (out.length < 12) out.push('............');
  return { key, rows: out };
};

/* ---------------------------------------------------------------- 护甲（上衣轮廓） */

const CLOTH = [
  '..00000000..',
  '.0nPP00PPp0.',
  '.0nPP00PPp0.',
  '.0nPPPPPPp0.',
  '0nPPPPPPPPp0',
  '0PPPPPPPPPp0',
  '0pPPPPPPPPp0',
  '.0pPPPPPPp0.',
  '..0PPPPpp0..',
  '..0PPPPpp0..',
  '..0PPnnpp0..',
  '...000000...',
];

const LEATHER = [
  '..00000000..',
  '.0pOO00OOo0.',
  '.0pOO00OOo0.',
  '.0pOOOOOOo0.',
  '0pOOOOOOOoo0',
  '0OpOOpOOpOo0',
  '0OOOOOOOOoo0',
  '.0OOOOOOoo0.',
  '..0OOpOOo0..',
  '..0OOOOoo0..',
  '..0OpppOo0..',
  '...000000...',
];

const CHAIN = [
  '..00000000..',
  '.0565005650.',
  '.0565005650.',
  '.0656565650.',
  '065656565540',
  '055656565560',
  '055656565540',
  '.0556565540.',
  '..05565440..',
  '..04554440..',
  '..04444440..',
  '...000000...',
];

const PLATE = [
  '..00000000..',
  '.0f76006650.',
  '.0f76006650.',
  '.077f666550.',
  '07fff6466550',
  '07ff66466550',
  '0fff66466550',
  '.0f44444450.',
  '..0f666550..',
  '..06646550..',
  '..05666550..',
  '...000000...',
];

/* ---------------------------------------------------------------- 戒指（金戒圈 + 宝石） */

/** 戒圈共用底（圆孔金环），宝石区域在 0-3 行。 */
const ring = (gem: string[]): string[] => [
  ...gem,
  '...000000...',
  '..0LJJJFF0..',
  '.0LJJ..FFE0.',
  '.0JJ....FE0.',
  '.0JJ....FE0.',
  '.0JJJ..FFE0.',
  '..0JFFFEE0..',
  '...000000...',
];

const RING_CRIT = ring([
  '.....00.....',
  '....0HH0....',
  '...0hHHh0...',
  '..0hHHHHh0..',
]);

const RING_MIGHT = ring([
  '...000000...',
  '..0jIIIIi0..',
  '..0jIIIIi0..',
  '..0iIIIii0..',
]);

const RING_HASTE = ring([
  '...000000...',
  '..0lkkkkk0..',
  '..0llkkkk0..',
  '..0kKkkkk0..',
]);

const MAGNET_RING = ring([
  '...000000...',
  '..0WW00ww0..',
  '..0WW00ww0..',
  '..0WWWWww0..',
]);

const FANG_RING = ring([
  '...000000...',
  '...067760...',
  '...067760...',
  '....0670....',
]);

const EMBER_RING = ring([
  '.....0......',
  '....0K0.....',
  '...0jKK0....',
  '..0iIjKKj0..',
]);

const FROST_RING = ring([
  '.....00.....',
  '....0xU0....',
  '...0xUUu0...',
  '..0xUUUuu0..',
]);

/* ---------------------------------------------------------------- 其他饰品 */

const AMULET_LIFE = [
  '..F......F..',
  '...F....F...',
  '....F..F....',
  '.....FF.....',
  '....0FF0....',
  '...00..00...',
  '..0HH00hh0..',
  '..0HHHHhh0..',
  '...0HHhh0...',
  '....0Hh0....',
  '.....00.....',
];

const BOOTS_SWIFT = [
  '..0.........',
  '.070..000...',
  '.07700pO0...',
  '.07760pO0...',
  '.07760pO0...',
  '..0760pO0...',
  '...000pO0...',
  '.....0pOO0..',
  '....0pOOOO0.',
  '....0OOOOO0.',
  '....0000000.',
];

const LUCKY_COIN = [
  '............',
  '...000000...',
  '..0LJJJJF0..',
  '.0FJJJJJJF0.',
  '.0FJJJEJJF0.',
  '.0FJJJEJJF0.',
  '.0FJJEEEJF0.',
  '.0FJEEEEEF0.',
  '.0FJJEJEJF0.',
  '.0FJEJJJEF0.',
  '..0FJJJJF0..',
  '...000000...',
];

const SHIELD_CHARM = [
  '..J......J..',
  '...F....F...',
  '....J..J....',
  '.....FF.....',
  '..00000000..',
  '..0xWWWWw0..',
  '..0xWWWWw0..',
  '..0xWWWWw0..',
  '...0xWWw0...',
  '...0xWww0...',
  '....0Ww0....',
  '.....00.....',
];

const THORN_BROOCH = [
  '..r......r..',
  '..rq....qr..',
  '...000000...',
  '..0rQrQrQ0..',
  'rq0QPPppQ0qr',
  '..0QPppoQ0..',
  '..0QOppoQ0..',
  '..0QOpooQ0..',
  'rq0QOOooQ0qr',
  '..0rQrQrQ0..',
  '...000000...',
];

/* ---------------------------------------------------------------- 导出 */

export const EQUIPMENT_SPRITES: SpriteDef[] = [
  icon('eq_cloth', CLOTH),
  icon('eq_leather', LEATHER),
  icon('eq_chain', CHAIN),
  icon('eq_plate', PLATE),
  icon('eq_ring_crit', RING_CRIT),
  icon('eq_ring_might', RING_MIGHT),
  icon('eq_ring_haste', RING_HASTE),
  icon('eq_magnet_ring', MAGNET_RING),
  icon('eq_fang_ring', FANG_RING),
  icon('eq_ember_ring', EMBER_RING),
  icon('eq_frost_ring', FROST_RING),
  icon('eq_amulet_life', AMULET_LIFE),
  icon('eq_boots_swift', BOOTS_SWIFT),
  icon('eq_lucky_coin', LUCKY_COIN),
  icon('eq_shield_charm', SHIELD_CHARM),
  icon('eq_thorn_brooch', THORN_BROOCH),
];
