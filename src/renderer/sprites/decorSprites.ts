import type { SpriteDef, SpriteSheetDef } from '../../core/contracts';
import { PixelGrid } from '../PixelGrid';

const def = (key: string, rows: string[], anchorX?: number, anchorY?: number): SpriteDef => ({
  key,
  rows,
  ...(anchorX === undefined ? {} : { anchorX }),
  ...(anchorY === undefined ? {} : { anchorY }),
});

const sheet = (key: string, frames: SpriteDef[]): SpriteSheetDef => ({ key, frames });

const frame = (key: string, index: number, rows: string[], ax: number, ay: number): SpriteDef =>
  def(`${key}#${index}`, rows, ax, ay);

/* ---------------------------------------------------------------- 地面装饰 */

const CRACK_0 = [
  '............',
  '..1...1.....',
  '.1.3.1.3.1..',
  '..1..1..1...',
  '...1..1...1.',
  '....1..3.1..',
  '.....1......',
  '............',
];

const CRACK_1 = [
  '............',
  '....1..1....',
  '...1.1......',
  '..1...1.....',
  '.1.1...1....',
  '...1....1...',
  '....1..1.1..',
  '.....1......',
];

const BONES_0 = [
  '............',
  '.44..44.....',
  '46644664....',
  '.44..44.....',
  '............',
  '...44..44...',
  '..46644664..',
  '...44..44...',
];

const BONES_1 = [
  '............',
  '...4444.....',
  '..466664....',
  '..400604....',
  '..466664....',
  '...4444.....',
  '............',
  '4.........4.',
  '.44444444...',
  '4.........4.',
];

const MOSS_0 = [
  '............',
  '....QQ......',
  '..QQrrQQ....',
  '.QrrRRrrQ...',
  '..QrrrrQ....',
  '...QQQQ.....',
  '............',
  '............',
];

const MOSS_1 = [
  '..........',
  '...QQ.....',
  '..QrrQ.QQ.',
  '.QrRRrQrQ.',
  '..QrrQQrQ.',
  '...QQ..Q..',
];

const PEBBLES = [
  '..........',
  '..44..33..',
  '.4663.466.',
  '.4443.333.',
  '..33......',
  '..........',
];

const BLOOD = [
  '............',
  '...GG.......',
  '..GggG..G...',
  '.GggggG.Gg..',
  '.GgggG..Gg..',
  '..GgG...G...',
  '...G........',
  '............',
];

const makeWeb = (): string[] => {
  const rows: string[] = [];
  for (let y = 0; y < 12; y++) {
    let row = '';
    for (let x = 0; x < 12; x++) {
      const dx = x - 5.5;
      const dy = y - 5.5;
      const d = Math.sqrt(dx * dx + dy * dy);
      const a = Math.atan2(dy, dx);
      let ch = '.';
      if (d < 5.9) {
        if (Math.abs(Math.sin(a * 4)) > 0.95 && d > 0.6) ch = '4';
        if (Math.abs(d - 2.9) < 0.5 || Math.abs(d - 5.0) < 0.5) ch = '5';
        if (d < 0.6) ch = '6';
      }
      row += ch;
    }
    rows.push(row);
  }
  return rows;
};

const PUDDLE = [
  '..............',
  '....vvvv......',
  '..vvVwwVvv....',
  '.vVwwwwwwVv...',
  '.vwwwwwwwwv...',
  '..vwVwwVwv....',
  '...vvvvvv.....',
  '..............',
];

/* ---------------------------------------------------------------- 环境小摆件（墙根 / 角落） */

/** 墙根的三支蜡烛 + 蜡油盘 */
const CANDLES = [
  '....j.......',
  '...iKi......',
  '...iFi...j..',
  '...oOo..iKi.',
  '...oPo..oOo.',
  '...oOo..oPo.',
  '.j.oOo..oOo.',
  'iKi.oOo.oPo.',
  'oPo.oOo.oOo.',
  '.oO.oOo.oOo.',
  '.OOOOOOOOOO.',
  '..000000000.',
];

/** 崩落的碎石堆 */
const RUBBLE = [
  '............',
  '..44...33...',
  '.4663.4c53..',
  '.4443.4453..',
  '..33...33...',
  '...44.......',
  '..4663..33..',
  '...33..444..',
];

/** 阴暗处发光的青色蘑菇 */
const MUSHROOMS = [
  '..........',
  '..uU......',
  '.uUUu..uU.',
  '..uU..uUUu',
  '..0T..uU0.',
  '..0T...0T.',
  '.0TT0.0TT0',
  '.0000.0000',
];

/** 角落的骷髅堆 */
const SKULLS = [
  '............',
  '..6666......',
  '.677776.44..',
  '.670076.44..',
  '.670076.44..',
  '.677776.44..',
  '..6666..44..',
  '...6.6.44...',
  '............',
  '............',
];

/** 挂在墙面上沿垂下的藤蔓（16×16，透明底，叠在墙面瓦片上） */
const makeVines = (): string[] => {
  const g = new PixelGrid(16, 16);
  const strands: [number, number][] = [[2, 10], [6, 13], [10, 7], [14, 11]];
  for (const [sx, len] of strands) {
    for (let k = 0; k < len; k++) {
      const x = sx + (k > 2 && k % 3 === 0 ? 1 : 0) - (k > 5 && k % 5 === 0 ? 1 : 0);
      const c = k % 3 === 0 ? 'r' : k % 3 === 1 ? 'Q' : 'q';
      g.set(x, k, c);
      if (k % 2 === 0 && x + 1 < 16) g.set(x + 1, k, 'Q');
      if (k % 3 === 2 && x - 1 >= 0) g.set(x - 1, k, 'q');
      if (k === 0) g.set(x, k, 'R');
    }
    g.set(sx, Math.min(15, len), 'R');
  }
  return g.rows();
};

/** 挂在墙面上的铁链（8×16，透明底） */
const makeChain = (): string[] => {
  const g = new PixelGrid(8, 16);
  for (let y = 0; y < 14; y += 3) {
    // 竖向链环
    g.set(3, y, '6');
    g.set(4, y, '6');
    g.set(3, y + 1, '5');
    g.set(4, y + 1, '5');
    // 横向链环
    g.hline(2, 5, y + 2, '4');
    g.set(2, y + 2, '5');
    g.set(5, y + 2, '5');
  }
  g.set(3, 14, '5');
  g.set(4, 14, '5');
  g.set(3, 15, '4');
  g.set(4, 15, '4');
  return g.rows();
};

/* ---------------------------------------------------------------- 场景摆件（第 8 批 V2 新增：木桶 / 木箱 / 石像 / 棺材 / 破损武器 / 吊灯 / 祭坛 / 神像 / 墙面符文） */

/** 木桶：木板桶身 + 两道铁箍（左上受光） */
const BARREL = [
  '...000000...',
  '..0PppppO0..',
  '.0PppppppO0.',
  '.0ppOppoOO0.',
  '.0ppOppoO00.',
  '05FF55555550',
  '055555555550',
  '.0ppOppoOO0.',
  '.0ppOppoOO0.',
  '05FF55555550',
  '055555555550',
  '.0pOppoOO00.',
  '.0OppoOOO00.',
  '..00000000..',
];

/** 木箱：木板 + 对角加固条 */
const CRATE = [
  '000000000000',
  '0PppppppppO0',
  '0pO0pppp0pO0',
  '0ppO0pp0OpO0',
  '0pppO00OppO0',
  '0ppppOOpppO0',
  '0ppppOOpppO0',
  '0pppO00OppO0',
  '0ppO0pp0OpO0',
  '0pO0pppp0pO0',
  '0Opooooooo00',
  '000000000000',
];

/** 石像：兜帽守卫石雕 + 底座 */
const STATUE = [
  '....0000....',
  '...0effe0...',
  '..0efddee0..',
  '..0ed00de0..',
  '..0ed00de0..',
  '..0efddee0..',
  '.0defddee0..',
  '.0ddeffed0..',
  '.0de0dde00..',
  '.0de0dde0...',
  '..0d0dd0....',
  '..0de0ed0...',
  '.0defedee0..',
  '.0ddccccd0..',
  '0ddccccccb0.',
  '00000000000.',
];

/** 棺材：木质棺盖 + 十字金饰（俯视） */
const COFFIN = [
  '..0000000000..',
  '.0PppppppppO0.',
  '0PppFppppFppO0',
  '0pppFppppFppp0',
  '0pppFFppFFppp0',
  '0ppppFFFFpppp0',
  '0pppppFFppppp0',
  '0pppppFFppppO0',
  '0Oooooooooooo0',
  '.00000000000..',
];

/** 破损武器：插在地上的断剑与断箭 */
const BROKEN_WEAPON = [
  '............',
  '....6.......',
  '...676...6..',
  '...06F..676.',
  '....F...0F0.',
  '....7....O..',
  '...O7O...O..',
  '..0OO0..0O0.',
  '.000000.000.',
];

/** 吊灯：铁链吊着的三芯烛台（叠在墙顶瓦片上） */
const CHANDELIER = [
  '.......00.......',
  '.......65.......',
  '.......65.......',
  '.......65.......',
  '..0000.65.0000..',
  '.05555055055550.',
  '.05444444444450.',
  '..055444444550..',
  '...j..j..j......',
  '..iKi.iKi.iKi...',
  '..iFi.iFi.iFi...',
  '...O...O...O....',
];

/** 装饰性小祭坛：石台 + 紫布金边 + 一支蜡烛 */
const ALTAR = [
  '..............',
  '.....j........',
  '....iKi.......',
  '....oPo.......',
  '..000OOOOOO...',
  '.0efedddddc0..',
  '.0fedZzZzyd0..',
  '.0fedYYYYyd0..',
  '.0dddZzZzyd0..',
  '0ddcccccccb0..',
  '0dcccccccccb..',
  '000000000000..',
];

/** 小神像：石雕 + 发光眼窝 */
const IDOL = [
  '..000000..',
  '.0edffde0.',
  '.0ed00de0.',
  '.0edffde0.',
  '.0ddeed00.',
  '..0dde0...',
  '.0defed0..',
  '.0ddeed0..',
  '..0dde0...',
  '..0dde0...',
  '.0ccddc0..',
  '0ccccccb0.',
  '00000000..',
];

/** 墙面符文：发光的青色 / 金色刻痕（16×16 透明底叠层） */
const RUNES = [
  '................',
  '...1U1....1J1...',
  '...1U1....1J1...',
  '...1U1.1..1J1...',
  '...111.U1.111...',
  '....1U1..1.1....',
  '....1U1.1..1....',
  '....111.1U11....',
  '.....1..1U1.....',
  '....1U11111.....',
  '....1U1..J1.....',
  '....111..J1.....',
  '.....1...J1.....',
  '.....1..111.....',
  '.....1..........',
  '................',
];

/** 水洼微光（2 帧，叠在积水 / 水洼装饰上做"呼吸"反光） */
const PUDDLE_SHINE_0 = [
  '............',
  '..WWW..ww...',
  '.WWwwW.wwW..',
  '..www...WW..',
  '............',
  '............',
];

const PUDDLE_SHINE_1 = [
  '............',
  '....WWW..w..',
  '...Wwww.WW..',
  '....ww..ww..',
  '............',
  '............',
];

/* ---------------------------------------------------------------- 火把（3 帧） */

const TORCH_0 = [
  '...I....',
  '..iI....',
  '..jIi...',
  '.iKjI...',
  '.ijIi...',
  '..iI....',
  '...O....',
  '...P....',
  '..0p0...',
  '..000...',
];

const TORCH_1 = [
  '....I...',
  '...Ii...',
  '..iIj...',
  '..jKji..',
  '..iIji..',
  '...iI...',
  '...O....',
  '...P....',
  '..0p0...',
  '..000...',
];

const TORCH_2 = [
  '...i....',
  '..iIi...',
  '.iIKi...',
  '..jKj...',
  '..iji...',
  '...I....',
  '...O....',
  '...P....',
  '..0p0...',
  '..000...',
];

/* ---------------------------------------------------------------- 宝箱 */

const CHEST_CLOSED = [
  '................',
  '................',
  '...0000000000...',
  '..0SSRRRRRRSS0..',
  '.0RPPPPPPPPPPR0.',
  '.0RPPPPPPPPPPR0.',
  '.0RpppppppppPR0.',
  '.0RRRRRRRRRRRR0.',
  '.0pppppppppppP0.',
  '.0pppp0SS0pppP0.',
  '.0ppp0SSSS0ppP0.',
  '.0pppp0SS0pppP0.',
  '.0pppppppppppP0.',
  '.00000000000000.',
  '................',
  '................',
];

const CHEST_OPEN = [
  '................',
  '..000000000000..',
  '.0SRRRRRRRRRRS0.',
  '.0RPPPPPPPPPPR0.',
  '.0RppppppppppR0.',
  '.0RRRRRRRRRRRR0.',
  '.0p1111111111p0.',
  '.0p11llLLll11p0.',
  '.0p1lLLLLLLl1p0.',
  '.0p1llLLLLll1p0.',
  '.0pppppppppppP0.',
  '.0pppp0SS0pppP0.',
  '.0pppppppppppP0.',
  '.00000000000000.',
  '................',
  '................',
];

const RARITY: Record<number, { R: string; S: string }> = {
  0: { R: '5', S: '6' },
  1: { R: 'r', S: 'R' },
  2: { R: 'w', S: 'W' },
  3: { R: 'z', S: 'Z' },
  4: { R: 'F', S: 'J' },
};

const tint = (rows: string[], R: string, S: string): string[] =>
  rows.map((row) => Array.from(row, (ch) => (ch === 'R' ? R : ch === 'S' ? S : ch)).join(''));

/* ---------------------------------------------------------------- 商店货架 */

const SHOP_STAND = [
  '................',
  '......0000......',
  '.....0JJJJ0.....',
  '.....0JKKJ0.....',
  '.....0JJJJ0.....',
  '......0..0......',
  '..000000000000..',
  '.0GGGGGGGGGGGG0.',
  '.0hhhhhhhhhhhh0.',
  '.0OOOOOOOOOOOO0.',
  '.0OPPPPPPPPPPO0.',
  '.0OOOOOOOOOOOO0.',
  '..0O0......0O0..',
  '..0O0......0O0..',
  '..000......000..',
  '................',
];

/* ---------------------------------------------------------------- 店主（16×16，静态） */

const SHOP_KEEPER = [
  '................',
  '......0000......',
  '.....0YYYY0.....',
  '....0YzzzzY0....',
  '....0YzYYzY0....',
  '....0YnnnnY0....',
  '....0Y0nn0Y0....',
  '....0YnMMnY0....',
  '....0Yn00nY0....',
  '...0YzYnnYzY0...',
  '..0YYzYYYYzYY0..',
  '..0YzYYEFYYzY0..',
  '..0YzzYYYYzzY0..',
  '...0YzzYYzzY0...',
  '....0OO00OO0....',
  '....00000000....',
];

/* ---------------------------------------------------------------- 传送门（4 帧） */

const portalFrame = (f: number): string[] => {
  const ring = ['z', 'Z', 'C', 'D'];
  const rows: string[] = [];
  for (let y = 0; y < 16; y++) {
    let row = '';
    for (let x = 0; x < 16; x++) {
      const dx = x - 7.5;
      const dy = y - 7.5;
      const d = Math.sqrt(dx * dx + dy * dy);
      const a = Math.atan2(dy, dx);
      if (d > 7.8) {
        row += '.';
        continue;
      }
      if (d > 7.0) {
        row += '0';
        continue;
      }
      let ch = 'y';
      if (d > 6.2) {
        ch = f % 2 === 0 ? 'y' : 'Y';
      } else {
        const r = Math.max(0, Math.floor(d));
        ch = ring[(r + f * 2) % 4];
        if (d < 1.5) ch = 'y';
        if (Math.sin(a * 2 + d * 1.9 + f * 1.57) > 0.6) ch = 'Y';
        if (d > 5.2 && (x + y + f) % 3 === 0) ch = 'Y';
      }
      const spark = (x * 7 + y * 11 + f * 13) % 53;
      if (d > 4.2 && d < 7.0 && (spark === 0 || spark === 1)) ch = spark === 0 ? 'U' : 'u';
      row += ch;
    }
    rows.push(row);
  }
  return rows;
};

/* ---------------------------------------------------------------- 金币（4 帧旋转） */

const COIN_0 = [
  '..0000..',
  '.0LJJF0.',
  '0LJFFJE0',
  '0JFFJFE0',
  '0JFFJFE0',
  '0EFFJFE0',
  '.0EFFE0.',
  '..0000..',
];

const COIN_1 = [
  '...00...',
  '..0LJ0..',
  '..0JF0..',
  '..0JF0..',
  '..0JF0..',
  '..0JF0..',
  '..0EF0..',
  '...00...',
];

const COIN_2 = [
  '...00...',
  '...0L0..',
  '...0J0..',
  '...0J0..',
  '...0J0..',
  '...0F0..',
  '...0E0..',
  '...00...',
];

const COIN_3 = [
  '...00...',
  '..0JL0..',
  '..0FJ0..',
  '..0FJ0..',
  '..0FJ0..',
  '..0FJ0..',
  '..0FE0..',
  '...00...',
];

/* ---------------------------------------------------------------- 红心 */

const PICKUP_HEART = [
  '.00..00.',
  '0HH00Hh0',
  '0HHHHhh0',
  '0GHHHhh0',
  '.0GHhh0.',
  '..0Gh0..',
  '...00...',
  '........',
];

/* ---------------------------------------------------------------- 导出 */

const build = (): (SpriteDef | SpriteSheetDef)[] => {
  const out: (SpriteDef | SpriteSheetDef)[] = [
    def('decor_crack_0', CRACK_0),
    def('decor_crack_1', CRACK_1),
    def('decor_bones_0', BONES_0),
    def('decor_bones_1', BONES_1),
    def('decor_moss_0', MOSS_0),
    def('decor_moss_1', MOSS_1),
    def('decor_pebbles', PEBBLES),
    def('decor_blood', BLOOD),
    def('decor_web', makeWeb()),
    def('decor_puddle', PUDDLE),
    def('decor_candles', CANDLES),
    def('decor_rubble', RUBBLE),
    def('decor_mushrooms', MUSHROOMS),
    def('decor_skulls', SKULLS),
    def('decor_vines', makeVines()),
    def('decor_chain', makeChain()),
    def('decor_barrel', BARREL),
    def('decor_crate', CRATE),
    def('decor_statue', STATUE),
    def('decor_coffin', COFFIN),
    def('decor_broken_weapon', BROKEN_WEAPON),
    def('decor_chandelier', CHANDELIER),
    def('decor_altar', ALTAR),
    def('decor_idol', IDOL),
    def('decor_runes', RUNES),
    sheet('decor_puddle_shine', [PUDDLE_SHINE_0, PUDDLE_SHINE_1].map((rows, i) => frame('decor_puddle_shine', i, rows, 6, 3))),
    sheet('torch', [TORCH_0, TORCH_1, TORCH_2].map((rows, i) => frame('torch', i, rows, 4, 9))),
  ];

  for (let r = 0; r <= 4; r++) {
    const { R, S } = RARITY[r];
    out.push(def(`chest_${r}_closed`, tint(CHEST_CLOSED, R, S), 8, 15));
    out.push(def(`chest_${r}_open`, tint(CHEST_OPEN, R, S), 8, 15));
  }

  out.push(def('shop_stand', SHOP_STAND, 8, 15));
  out.push(def('shopkeeper', SHOP_KEEPER, 8, 15));
  out.push(sheet('portal', [0, 1, 2, 3].map((i) => frame('portal', i, portalFrame(i), 8, 8))));
  out.push(sheet('pickup_coin', [COIN_0, COIN_1, COIN_2, COIN_3].map((rows, i) => frame('pickup_coin', i, rows, 4, 4))));
  out.push(def('pickup_heart', PICKUP_HEART, 4, 4));

  return out;
};

export const DECOR_SPRITES: (SpriteDef | SpriteSheetDef)[] = build();
