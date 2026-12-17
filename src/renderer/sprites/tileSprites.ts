import type { SpriteDef } from '../../core/contracts';

type Theme = 1 | 2 | 3;
type CharMap = Record<string, string>;

/** 把模板里的占位字符替换成调色板字符 */
const paint = (rows: string[], map: CharMap): string[] =>
  rows.map((row) => Array.from(row, (ch) => (ch === '.' ? '.' : map[ch] ?? ch)).join(''));

const def = (key: string, rows: string[]): SpriteDef => ({ key, rows });

/**
 * 对比度设计：地板压暗、降低纹理对比，墙顶与墙面提亮，形成"暗地面 / 亮墙体"的强区分，
 * 再配合 Renderer.buildChunk 的贴墙投影与墙沿高光，让障碍物一眼可辨。
 */
/** 地板：暗色石面，只有很淡的缝线与零星斑点 */
const FLOOR: Record<Theme, CharMap> = {
  1: { '0': '1', A: 'b', B: 'a', C: 'c', D: 'b', M: 'c', N: 'c' },
  2: { '0': '1', A: 'b', B: 'a', C: 'c', D: 'b', M: 'q', N: 'c' },
  3: { '0': '0', A: '1', B: 'y', C: 'y', D: '1', M: 'Y', N: 'z' },
};

/** 墙顶：明亮的石块顶面（亮 / 中 / 暗三档 + 石缝） */
const DARK: Record<Theme, CharMap> = {
  1: { '0': '1', A: 'd', B: 'c', C: 'e', D: 'b', M: 'e', N: 'b' },
  2: { '0': '1', A: 'd', B: 'c', C: 'e', D: 'b', M: 'e', N: 'b' },
  3: { '0': '0', A: 'Y', B: 'z', C: 'Z', D: '1', M: 'B', N: '1' },
};

/** 墙面（正对镜头的一侧）：砖块高光 + 深色砖缝 */
const WALL_FACE_MAP: Record<Theme, CharMap> = {
  1: { '0': '1', A: 'b', B: 'c', C: 'd', D: 'd', M: 'e', N: 'b' },
  2: { '0': '1', A: 'b', B: 'c', C: 'd', D: 'd', M: 'e', N: 'b' },
  3: { '0': '0', A: 'y', B: 'Y', C: 'z', D: 'z', M: 'Z', N: 'y' },
};

/** 柱顶比地板亮三档，形成可站立物件的层次 */
const PILLAR: Record<Theme, CharMap> = {
  1: { A: 'c', B: 'd', C: 'e', D: 'f', M: 'f', N: 'b' },
  2: { A: 'c', B: 'd', C: 'e', D: 'f', M: 'f', N: 'b' },
  3: { A: 'Y', B: 'z', C: 'Z', D: 'Z', M: 'Z', N: '1' },
};

/** 深坑：亮色坑沿 + 纯黑坑心（与地板形成强反差） */
const PIT: Record<Theme, CharMap> = {
  1: { A: 'c', B: 'd', C: 'e', D: 'e', H: '0', K: '0', S: '1' },
  2: { A: 'c', B: 'd', C: 'e', D: 'e', H: '0', K: '0', S: '1' },
  3: { A: 'Y', B: 'z', C: 'Z', D: 'Z', H: '0', K: '0', S: '1' },
};

const DOOR: Record<Theme, CharMap> = {
  1: { A: 'a', B: 'b', C: 'c', D: 'd', X: 'N', Y: '0', Z: '1', S: '1', K: '0' },
  2: { A: 'a', B: 'b', C: 'c', D: 'd', X: 'N', Y: '0', Z: '1', S: '1', K: '0' },
  3: { A: 'y', B: 'Y', C: 'z', D: 'Z', X: 'N', Y: '0', Z: '1', S: '1', K: '0' },
};

/* ---------------------------------------------------------------- 地板 */

const FLOOR_0 = [
  'BBBBBBBBBBBBBBBB',
  'BBBBBBBBCBBBBBBB',
  'BBBBBBBBBBBBBBBB',
  'BBBBBBBBBBBBBBBB',
  'BBBBBABBBBBBABBB',
  'BBBBBABBBBBBABBB',
  'BBBBBABBBBBBABBB',
  'AAAAABAAAAAAABAA',
  'CCCCCBCCCCCCCBCC',
  'BBBBBABBBBBBABBB',
  'BBBBBABBBBBBABBB',
  'BBBBBBBBBBBBBBBB',
  'BABBBBBBBABBBBBB',
  'BABBBBBBBABBBBBB',
  'BBBBBBBBBBBBBBBB',
  'BBBBBBBBBBBBBBBB',
];

const FLOOR_1 = [
  'BBBBBBBBBBBBBBBB',
  'BBBBBBBBBBBBBBBB',
  'BBBBBBBBCBBBBBBB',
  'BBBBBBBBABBBBBBB',
  'BBBBBBBABBBBBBBB',
  'BBBBBBABBBBCBBBB',
  'BBBBBABBBBBBBBBB',
  'BBBBBABBBBBABBBB',
  'BBBBBABBBBBABBBB',
  'BBBBBBABBBBABBBB',
  'BBBBBBBABBABBBBB',
  'BBBBBBBBABBBBCBB',
  'BBBBBBBBBABBBBBB',
  'BBBBBBBBBBABBBBB',
  'BBBBBBBBBBBBBBBB',
  'BBBBBBBBBBBBBBBB',
];

const FLOOR_2 = [
  'BBBBBBBBBBBBBBBB',
  'BDCCCCCBBDCCCCCB',
  'BCCCCCCBBCCCCCCB',
  'BCCCCCCBBCCCCCCB',
  'BCCCCCCBBCCCCCCB',
  'BCCCCCCBBCCCCCCB',
  'BCCCCCCBBCCCCCCB',
  'BBBBBBBBBBBBBBBB',
  'BBBBBBBBBBBBBBBB',
  'BDCCCCCBBDCCCCCB',
  'BCCCCCCBBCCCCCCB',
  'BCCCCCCBBCCCCCCB',
  'BCCCCCCBBCCCCCCB',
  'BCCCCCCBBCCCCCCB',
  'BCCCCCCBBCCCCCCB',
  'BBBBBBBBBBBBBBBB',
];

const FLOOR_3 = [
  'BBBBBBBBBBBBBBBB',
  'BBBBBBBBBBBBMBBB',
  'BBBBBBBBBBBMNMBB',
  'BBBBBBBBBBMNNMBB',
  'BBBBBBBBBBBMNMBB',
  'BBBBBBBBBBBBMBBB',
  'BBBBBBBBBBBBBBBB',
  'BBBBBCCBBBBBBBBB',
  'BBBBCCCCBBBBBBBB',
  'BBBBBCCBBBBBBBBB',
  'BBBBBBBBBBBBBBBB',
  'BBBBBBBBBBMMBBBB',
  'BBBBBBBBBMMNBBBB',
  'BBBBBBBBBBMBBBBB',
  'BBBBBBBBBBBBBBBB',
  'BBBBBBBBBBBBBBBB',
];

/** 大石板：每格只露出 1/4 块大石板与一道错缝 */
const FLOOR_4 = [
  'BBBBBBBBBBBBBBBB',
  'BBBBBBBBBBBBBBBB',
  'BBBBCBBBBBBBBBBB',
  'BBBBBBBBBBBBBBBB',
  'BBBBBBBBBBBBBBBB',
  'BBBBBBBBBBBBBBBB',
  'BBBBBBBBBBBBBBBB',
  'AAAAAAAABAAAAAAA',
  'BBBBBBBBABBBBBBB',
  'BBBBBBBBABBBBBBB',
  'BBBBBBBBABBBBBBB',
  'BBBBBBBBABBBBBBB',
  'BBBBBBBBABBBBCCB',
  'BBBBBBBBABBBBBBB',
  'BBBBBBBBBBBBBBBB',
  'BBBBBBBBBBBBBBBB',
];

/** 磨损的旧地砖：细裂纹与小缺口 */
const FLOOR_5 = [
  'BBBBBBBBBBBBBBBB',
  'BBBBCBBBBBBBBBBB',
  'BBBCABBBBBBCBBBB',
  'BBCABBBBBBCABBBB',
  'BCABBBBBBBCABBBB',
  'BBBBBBBBBBBCABBB',
  'BBBBBBBBBBBBCBBB',
  'BBBBBBBBCBBBBBBB',
  'BBBBBBBCABBBBBBB',
  'BBBBBBCABBBBBBBB',
  'BBBBBCABBBBBBBBB',
  'BBBBBBBBBBBCBBBB',
  'BBBBBBBBBBBCABBB',
  'BBBBBBBBBBBCABBB',
  'BBBBBBBBBBBBCBBB',
  'BBBBBBBBBBBBBBBB',
];

const FLOORS = [FLOOR_0, FLOOR_1, FLOOR_2, FLOOR_3, FLOOR_4, FLOOR_5];

/* ---------------------------------------------------------------- 墙体 */

const WALL_TOP = [
  'DDDDDDDDDDDDDDDD',
  'DAAAAAAAAAAAAAAC',
  'DABAAAAAAAAABAAC',
  'DAAABAAAAAAAAAAC',
  'DAAAAAABAAAAAAAC',
  'DAAAAAAAAABAAAAC',
  'DAAAAAABAAAAAMAC',
  'DABAAAAAAAAAAAAC',
  'DAAAAAAAAAAABAAC',
  'DAAAABAAAAAAAAAC',
  'DAAAMAAAAAAAAAAC',
  'DAAAAAAAAAABAAAC',
  'DAAAAAABAAAAAAAC',
  'DAAAAAAAAABAAAAC',
  'DABAAAAAAAAABAAC',
  'CCCCCCCCCCCCCCCC',
];

const WALL_FACE = [
  'DDDDDDDDDDDDDDDD',
  'CCCCCCCCCCCCCCCC',
  'CCCCCBCCCCCCBCCC',
  'BBBBBBBBBBBBBBBB',
  'BBBBBBBBBBBBBBBB',
  'AAAAABAAAAAABAAA',
  'CCBCCCCCCBCCCCCC',
  'BBBBBBBBBBBBBBBB',
  'BBBBBBBBMBBBBBBB',
  'AAABAAAAAABAAAAA',
  'BBBCBBBCCBBBCBBB',
  'BBBBBBBBBBBBBNBB',
  'ABBBBBABBBBBABBB',
  'AAAAABAAAAAABAAA',
  'AAABAAAAAABAAAAA',
  'AAAAAAAAAAAAAAAA',
];

/* ---------------------------------------------------------------- 柱与坑 */

const makePillar = (t: Theme): string[] => {
  const m = PILLAR[t];
  const edge = t === 3 ? '0' : '1';
  const rows: string[] = [];
  for (let y = 0; y < 16; y++) {
    let row = '';
    for (let x = 0; x < 16; x++) {
      const dx = x - 7.5;
      const dy = y - 7.5;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d > 7.7) {
        row += '.';
        continue;
      }
      if (d > 6.9) {
        row += edge;
        continue;
      }
      const light = -dx - dy;
      let ch = m.B;
      if (d > 6.0) ch = light > 0 ? m.C : m.A;
      else if (light > 7) ch = m.D;
      else if (light > 2) ch = m.C;
      else if (light < -5) ch = m.A;
      const n = (x * 5 + y * 7 + x * y) % 19;
      if (n === 0 && ch === m.B) ch = m.A;
      if (n === 3 && ch === m.C) ch = m.D;
      if (n === 7) ch = m.N;
      row += ch;
    }
    rows.push(row);
  }
  return rows;
};

const makePit = (t: Theme): string[] => {
  const m = PIT[t];
  const rows: string[] = [];
  for (let y = 0; y < 16; y++) {
    let row = '';
    for (let x = 0; x < 16; x++) {
      const dx = x - 7.5;
      const dy = y - 7.5;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d > 7.9) {
        row += '.';
        continue;
      }
      if (d > 7.2) {
        row += '0';
        continue;
      }
      if (d > 6.0) {
        const light = -dx - dy;
        row += light > 3 ? m.C : light < -3 ? m.A : m.B;
        continue;
      }
      if (d > 4.7) {
        // 上半圈的内壁受遮挡，留出一层内阴影
        row += dy < -1 ? m.S : m.K;
        continue;
      }
      row += m.H;
    }
    rows.push(row);
  }
  return rows;
};

/* ---------------------------------------------------------------- 门 */

const H_OPEN = [
  'AAAAAAAAAAAAAAAA',
  'BBBBBBBBBBBBBBBB',
  'BBCBBBBBBBBBBBBB',
  'BBBBBBBBBBBBBBBB',
  'BBBBBBBBBBBBBBBB',
  'BBBBBBBBBBBBBBBB',
  'BBBBBBBBBBBBBBBB',
  'CCCCCCCCCCCCCCCC',
  'BBBBBBBBBBBBBBBB',
  'BBBBBBBBBBBBBBBB',
  'BBBBBBBBBBBBBBBB',
  'BBBBBBBBBBBBBBBB',
  'BBBBBBBBBBBBBBBB',
  'BBCBBBBBBBBBBBBB',
  'BBBBBBBBBBBBBBBB',
  'AAAAAAAAAAAAAAAA',
];

const V_OPEN = [
  'CCCCCCCCCCCCCCCC',
  'CBBBBBBBBBBBBBBC',
  'CBBBBSSSSSSBBBBB',
  'CBBBSSSSSSSSBBBB',
  'CBBSSSSSSSSSSBBB',
  'CBKKKKKKKKKKKKBC',
  'CBKKKKKKKKKKKKBC',
  'CBKXXXXXXXXXXKBC',
  'CBKXXXXXXXXXXKBC',
  'CBKXXXXXXXXXXKBC',
  'CBKXXXXXXXXXXKBC',
  'CBKXXXXXXXXXXKBC',
  'CBKKKKKKKKKKKKBC',
  'BBBBBBBBBBBBBBBB',
  'CCCCCCCCCCCCCCCC',
  'BBBBBBBBBBBBBBBB',
];

const makeBars = (t: Theme, beam: boolean): string[] => {
  const bg = t === 3 ? 'y' : '1';
  const frame = t === 3 ? 'Y' : '0';
  const rows: string[] = [];
  for (let y = 0; y < 16; y++) {
    let row = '';
    for (let x = 0; x < 16; x++) {
      const bar = x === 1 || x === 2 || x === 5 || x === 6 || x === 9 || x === 10 || x === 13 || x === 14;
      let ch = bg;
      if (bar) ch = x % 4 === 1 ? '6' : '4';
      if (beam && (y === 7 || y === 8)) {
        ch = y === 7 ? '5' : '4';
        if (bar) ch = y === 7 ? '7' : '5';
      }
      if (y === 0 || y === 15) ch = frame;
      if (x === 0 || x === 15) ch = bg;
      row += ch;
    }
    rows.push(row);
  }
  return rows;
};

/* ---------------------------------------------------------------- 墙面 / 墙顶变体（裂纹、苔藓、缺角） */

/** 裂纹墙面：在基础砖纹上刻一条自上而下的裂缝，并在右上方崩掉一块砖角 */
const makeCrackedFace = (t: Theme): string[] => {
  const rows = paint(WALL_FACE, WALL_FACE_MAP[t]).map((r) => r.split(''));
  const crack = t === 3 ? '0' : '1';
  const path: [number, number][] = [
    [4, 0], [4, 1], [5, 2], [5, 3], [6, 4], [6, 5], [7, 6], [6, 7], [6, 8], [5, 9], [5, 10], [4, 11], [4, 12],
  ];
  for (const [x, y] of path) rows[y][x] = crack;
  const path2: [number, number][] = [
    [11, 5], [12, 6], [12, 7], [11, 8], [10, 9], [10, 10], [11, 11],
  ];
  for (const [x, y] of path2) rows[y][x] = crack;
  // 崩角：右上角缺一小块
  const chip = t === 3 ? '1' : 'a';
  rows[1][13] = chip;
  rows[1][14] = chip;
  rows[2][14] = chip;
  rows[3][15] = chip;
  return rows.map((r) => r.join(''));
};

/** 苔藓 / 晶簇墙面：砖缝里垂挂几簇苔藓（第三层为发光晶簇） */
const makeMossyFace = (t: Theme): string[] => {
  const rows = paint(WALL_FACE, WALL_FACE_MAP[t]).map((r) => r.split(''));
  const moss = t === 3 ? ['Z', 'z', 'Y'] : ['Q', 'q', 'r'];
  const seeds: [number, number][] = [
    [2, 1], [8, 2], [12, 1], [4, 9],
  ];
  for (const [sx, sy] of seeds) {
    const len = 2 + ((sx * 3 + sy) % 4);
    for (let k = 0; k < len; k++) {
      const x = (sx + (k % 2)) % 16;
      const y = sy + k;
      if (y >= 16) break;
      rows[y][x] = moss[k % 3];
      if (k === 0 && x + 1 < 16) rows[y][x + 1] = moss[1];
    }
  }
  return rows.map((r) => r.join(''));
};

/** 墙顶变体：多几道裂缝与缺口 */
const makeChippedTop = (t: Theme): string[] => {
  const rows = paint(WALL_TOP, DARK[t]).map((r) => r.split(''));
  const crack = t === 3 ? '0' : '1';
  const path: [number, number][] = [
    [3, 4], [4, 5], [4, 6], [5, 7], [6, 8], [5, 9], [5, 10],
  ];
  for (const [x, y] of path) rows[y][x] = crack;
  const path2: [number, number][] = [
    [12, 7], [11, 8], [11, 9], [12, 10], [13, 11],
  ];
  for (const [x, y] of path2) rows[y][x] = crack;
  // 缺角：补上比墙面更暗的缺口色
  const chip = t === 3 ? '1' : 'b';
  rows[2][9] = chip;
  rows[2][10] = chip;
  rows[3][10] = chip;
  rows[11][5] = chip;
  rows[12][5] = chip;
  return rows.map((r) => r.join(''));
};

/* ---------------------------------------------------------------- 导出 */

const build = (): SpriteDef[] => {
  const out: SpriteDef[] = [];
  const themes: Theme[] = [1, 2, 3];

  for (const t of themes) {
    for (let v = 0; v < FLOORS.length; v++) {
      out.push(def(`floor_${t}_${v}`, paint(FLOORS[v], FLOOR[t])));
    }
    out.push(def(`wall_${t}_top`, paint(WALL_TOP, DARK[t])));
    out.push(def(`wall_${t}_top_b`, makeChippedTop(t)));
    out.push(def(`wall_${t}_face`, paint(WALL_FACE, WALL_FACE_MAP[t])));
    out.push(def(`wall_${t}_face_b`, makeCrackedFace(t)));
    out.push(def(`wall_${t}_face_c`, makeMossyFace(t)));
    out.push(def(`pillar_${t}`, makePillar(t)));
    out.push(def(`pit_${t}`, makePit(t)));

    out.push(def(`door_${t}_h_open`, paint(H_OPEN, DARK[t])));
    out.push(def(`door_${t}_v_open`, paint(V_OPEN, DOOR[t])));
    out.push(def(`door_${t}_h_locked`, makeBars(t, false)));
    out.push(def(`door_${t}_v_locked`, makeBars(t, true)));
  }

  return out;
};

export const TILE_SPRITES: SpriteDef[] = build();
