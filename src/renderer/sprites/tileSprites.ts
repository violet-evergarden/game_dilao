import type { SpriteDef } from '../../core/contracts';
import { PixelGrid } from '../PixelGrid';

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
  // 额外字符（第 8 批新增地板变体）：K 破损底色 / S 破损或水洼边缘 / V W 积水 / G E 苔藓（第三层为晶簇）
  1: { '0': '1', A: 'b', B: 'a', C: 'c', D: 'b', M: 'c', N: 'c', K: 'a', S: 'c', V: 'v', W: 'W', G: 'q', E: 'Q' },
  2: { '0': '1', A: 'b', B: 'a', C: 'c', D: 'b', M: 'q', N: 'c', K: 'a', S: 'c', V: 'V', W: 'W', G: 'Q', E: 'r' },
  3: { '0': '0', A: '1', B: 'y', C: 'y', D: '1', M: 'Y', N: 'z', K: '1', S: 'z', V: 'Y', W: 'Z', G: 'Y', E: 'Z' },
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

/** 破损地面：右下角塌陷出一块不规则的碎坑，深色底 + 亮边碎片 */
const FLOOR_6 = [
  'BBBBBBBBBBBBBBBB',
  'BBBBBBBBBBBBBBBB',
  'BBBBBBBBBBBBBBBB',
  'BBBBBBBBBBBCBBBB',
  'BBBBBBBBBBCABBBB',
  'BBBBBBBBBCABBBBB',
  'BBBBBBBBSSSBBBBB',
  'BBBBBBBSSKKSSBBB',
  'BBBBBBSSKKKKKSBB',
  'BBBBBSSKKKSKKSBB',
  'BBBBBSSKKKSKKSBB',
  'BBBBBBSSKKKKKSBB',
  'BBBBBBBSSKSSSBBB',
  'BBBBBBBBSSSBBBBB',
  'BBBBBBBBBBBBBBBB',
  'BBBBBBBBBBBBBBBB',
];

/** 苔藓地面：两三簇不规则苔藓斑（第三层替换为发光晶簇斑） */
const FLOOR_7 = [
  'BBBBBBBBBBBBBBBB',
  'BBBGGBBBBBBBBBBB',
  'BBGEQGGBBBBBBBBB',
  'BBGQQGGBBBBGGBBB',
  'BBBGQGBBBBGEQGBB',
  'BBBBBBBBBBGQQGBB',
  'BBBBBBBBBBBGGGBB',
  'BBBBBBBBBBBBBBBB',
  'BBBBBBBBBBBBBBBB',
  'BBBGGBBBBBBBBBBB',
  'BBGEGBBBBBBBBBBB',
  'BBGQGBBBBBBBBBBB',
  'BBBGBBBBBBBBBBBB',
  'BBBBBBBBBBBBBBBB',
  'BBBBBBBBBBBBBBBB',
  'BBBBBBBBBBBBBBBB',
];

/** 积水地面：浅水洼（左上高光、深色水心、湿润的亮边） */
const FLOOR_8 = [
  'BBBBBBBBBBBBBBBB',
  'BBBBBBBBBBBBBBBB',
  'BBBBBSSSSSSBBBBB',
  'BBBBSSVVVVSSBBBB',
  'BBBSSVWWVVVVSSBB',
  'BBBSSVWWVVVVVSBB',
  'BBBSSVVVVVVVVSBB',
  'BBBBSSVVVVVSSBBB',
  'BBBBBSSVVSSBBBBB',
  'BBBBBBSSSSBBBBBB',
  'BBBBBBBBBBBBBBBB',
  'BBBBBBBBBBBBBBBB',
  'BBBBBBBBBBBBBBBB',
  'BBBBBBBBBBBBBBBB',
  'BBBBBBBBBBBBBBBB',
  'BBBBBBBBBBBBBBBB',
];

const FLOORS = [FLOOR_0, FLOOR_1, FLOOR_2, FLOOR_3, FLOOR_4, FLOOR_5, FLOOR_6, FLOOR_7, FLOOR_8];

/**
 * 地板变体权重（第 8 批 V2）：下标 = floor_${theme}_${variant} 的后缀 0..8
 *   0 平整石板 / 1 斜裂纹 / 2 小砖 / 3 斑点 / 4 大石板 / 5 裂纹旧砖 / 6 破损 / 7 苔藓（第三层为晶簇）/ 8 积水
 * 各主题倾向不同：石制地牢以平整石板为主；腐朽墓穴多裂纹、旧砖与苔藓；深渊多破损与旧砖、几乎不长苔藓。
 */
const FLOOR_WEIGHTS: Record<number, readonly number[]> = {
  1: [24, 14, 15, 10, 15, 13, 4, 3, 2],
  2: [12, 16, 12, 11, 10, 15, 8, 12, 4],
  3: [15, 14, 14, 9, 12, 16, 12, 2, 6],
};

/** 按主题权重把瓦片哈希（0..255）映射到地板变体下标；Renderer 与 ThreeWorld 共用（2D / WebGL 一致） */
export function pickFloorVariant(theme: number, hash: number): number {
  const w = FLOOR_WEIGHTS[theme] ?? FLOOR_WEIGHTS[1];
  let roll = hash % 100;
  for (let i = 0; i < w.length; i++) {
    roll -= w[i];
    if (roll < 0) return i;
  }
  return 0;
}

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

/** 可疑裂缝墙（隐藏房入口）：倒 U 形细缝 + 崩口，与普通裂纹墙区分但不突兀 */
const makeSecretFace = (t: Theme): string[] => {
  const rows = paint(WALL_FACE, WALL_FACE_MAP[t]).map((r) => r.split(''));
  const crack = t === 3 ? '0' : '1';
  const edge = t === 3 ? 'Z' : 'e';
  for (let y = 3; y <= 14; y++) {
    rows[y][4] = crack;
    rows[y][11] = crack;
  }
  for (let x = 5; x <= 10; x++) rows[3][x] = x === 7 || x === 8 ? edge : crack;
  // 门楣上方的一小段崩口与缝隙旁掉落的碎屑
  rows[2][7] = edge;
  rows[2][8] = 'd';
  rows[13][5] = crack;
  rows[14][5] = crack;
  rows[14][6] = crack;
  rows[10][10] = crack;
  rows[11][10] = crack;
  rows[6][4] = edge;
  rows[8][11] = edge;
  return rows.map((r) => r.join(''));
};

/** 拱门门楣（16×16 透明底叠层）：上半圆弧拱圈 + 楔石 + 两侧短门柱；盖在侧门门洞正上方的墙面瓦片上 */
const makeArch = (t: Theme): string[] => {
  const g = new PixelGrid(16, 16);
  const c = t === 3 ? { hi: 'Z', mid: 'Y', lo: 'z', edge: '0' } : { hi: 'f', mid: 'e', lo: 'c', edge: '0' };
  const cx = 7.5;
  const cy = 10;
  for (let y = 2; y <= 10; y++) {
    for (let x = 1; x <= 14; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d > 6.9 || d < 3.9 || dy > 0) continue;
      const light = -dx - dy;
      g.set(x, y, light > 5 ? c.hi : light < -3 ? c.lo : c.mid);
    }
  }
  // 拱顶楔石
  g.rect(7, 1, 2, 3, c.hi);
  g.set(7, 3, c.lo);
  // 两侧门柱
  g.rect(1, 8, 3, 8, c.mid);
  g.vline(1, 8, 15, c.hi);
  g.vline(3, 8, 15, c.lo);
  g.rect(12, 8, 3, 8, c.mid);
  g.vline(14, 8, 15, c.lo);
  // 门柱砖缝
  g.set(2, 11, c.lo);
  g.set(2, 14, c.lo);
  g.set(13, 11, c.lo);
  g.set(13, 14, c.lo);
  g.outline(c.edge);
  return g.rows();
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
    out.push(def(`wall_${t}_face_s`, makeSecretFace(t)));
    out.push(def(`door_${t}_arch`, makeArch(t)));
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
