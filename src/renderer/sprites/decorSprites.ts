import type { SpriteDef, SpriteSheetDef } from '../../core/contracts';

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
