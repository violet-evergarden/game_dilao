/**
 * 统一调色板（像素美术的唯一颜色来源）。
 *
 * 精灵矩阵里的每个字符对应一种颜色（CHAR_COLORS）。整套美术只用这里的颜色，
 * 不允许在精灵或 UI 里写任意十六进制色值（少数需要区分稀有度的地方用 SpriteDef.colors 覆盖）。
 *
 * 字符速查（暗 → 亮）：
 *   灰阶   0 黑  1 墨  2 暗  3 灰1  4 灰2  5 灰3  6 灰4  7 白
 *   石材   a b c d e f          （地牢的墙与地面）
 *   红     g G h H              （g 最暗）
 *   橙     i I j
 *   黄     k K l
 *   肤色   m M n
 *   棕     o O p P              （木头、皮革）
 *   绿     q Q r R s            （史莱姆、苔藓）
 *   青     t T u U
 *   蓝     v V w W x
 *   紫     y Y z Z              （深渊、幽灵）
 *   品红   A B C D              （D 为粉色）
 *   金     E F J L              （金币、传说）
 *   特殊   X 纯白  N 纯黑  '.' 透明
 */
export const Palette = {
  // 灰阶
  black: '#0d0b14',
  ink: '#1b1826',
  dark: '#2a2638',
  gray1: '#3d3a4f',
  gray2: '#5a5870',
  gray3: '#8a8899',
  gray4: '#b9b7c4',
  white: '#f2f0e6',
  // 石材（偏蓝紫的冷灰）
  stone1: '#23202e',
  stone2: '#34303f',
  stone3: '#4a4558',
  stone4: '#635d73',
  stone5: '#827c92',
  stone6: '#a6a1b3',
  // 红
  red1: '#5c1626',
  red2: '#9c2433',
  red3: '#d1403f',
  red4: '#f0705a',
  // 橙
  orange1: '#b5502a',
  orange2: '#e07a2f',
  orange3: '#f7a83b',
  // 黄
  yellow1: '#c98f22',
  yellow2: '#f2c94c',
  yellow3: '#fff0a0',
  // 肤色
  skin1: '#b06a4a',
  skin2: '#dc9a6c',
  skin3: '#f5c79a',
  // 棕
  brown1: '#3b2420',
  brown2: '#5e3a2a',
  brown3: '#8a5a36',
  brown4: '#b98650',
  // 绿
  green1: '#173b2e',
  green2: '#256b3f',
  green3: '#3fa34d',
  green4: '#8fd65a',
  green5: '#d3f08a',
  // 青
  teal1: '#12454f',
  teal2: '#1c7a7c',
  teal3: '#35b8a6',
  teal4: '#8ee8d0',
  // 蓝
  blue1: '#1a2456',
  blue2: '#28408f',
  blue3: '#3f6fd1',
  blue4: '#73a9f2',
  blue5: '#b9dcff',
  // 紫
  purple1: '#2c1747',
  purple2: '#4d2680',
  purple3: '#7b3fc4',
  purple4: '#b07cf0',
  purple5: '#dcb8ff',
  // 品红
  magenta1: '#6b1a4f',
  magenta2: '#b02c7a',
  magenta3: '#e85aa8',
  pink: '#ffa6cf',
  // 金
  gold1: '#8a5a14',
  gold2: '#d99a1e',
  gold3: '#ffd24a',
  gold4: '#fff3b0',
  // 特殊
  pureWhite: '#ffffff',
  pureBlack: '#000000',
} as const;

export type PaletteName = keyof typeof Palette;

/** 精灵矩阵字符 → 颜色 */
export const CHAR_COLORS: Record<string, string> = {
  '0': Palette.black,
  '1': Palette.ink,
  '2': Palette.dark,
  '3': Palette.gray1,
  '4': Palette.gray2,
  '5': Palette.gray3,
  '6': Palette.gray4,
  '7': Palette.white,
  a: Palette.stone1,
  b: Palette.stone2,
  c: Palette.stone3,
  d: Palette.stone4,
  e: Palette.stone5,
  f: Palette.stone6,
  g: Palette.red1,
  G: Palette.red2,
  h: Palette.red3,
  H: Palette.red4,
  i: Palette.orange1,
  I: Palette.orange2,
  j: Palette.orange3,
  k: Palette.yellow1,
  K: Palette.yellow2,
  l: Palette.yellow3,
  m: Palette.skin1,
  M: Palette.skin2,
  n: Palette.skin3,
  o: Palette.brown1,
  O: Palette.brown2,
  p: Palette.brown3,
  P: Palette.brown4,
  q: Palette.green1,
  Q: Palette.green2,
  r: Palette.green3,
  R: Palette.green4,
  s: Palette.green5,
  t: Palette.teal1,
  T: Palette.teal2,
  u: Palette.teal3,
  U: Palette.teal4,
  v: Palette.blue1,
  V: Palette.blue2,
  w: Palette.blue3,
  W: Palette.blue4,
  x: Palette.blue5,
  y: Palette.purple1,
  Y: Palette.purple2,
  z: Palette.purple3,
  Z: Palette.purple4,
  A: Palette.magenta1,
  B: Palette.magenta2,
  C: Palette.magenta3,
  D: Palette.pink,
  E: Palette.gold1,
  F: Palette.gold2,
  J: Palette.gold3,
  L: Palette.gold4,
  X: Palette.pureWhite,
  N: Palette.pureBlack,
};

/** UI 与文字使用的语义颜色（统一设计规范：深石面板 + 暗金边框 + 米白 / 灰褐文字） */
export const UI_COLORS = {
  bg: Palette.black,
  panel: '#1c1724',
  panelLight: Palette.dark,
  panelDeep: '#120f1a',
  panelRaised: '#2a2436',
  border: Palette.gold1,
  borderLight: Palette.gold2,
  borderFocus: Palette.gold3,
  text: Palette.white,
  textDim: '#b3a58f',
  textMuted: Palette.gray2,
  accent: Palette.gold3,
  danger: Palette.red3,
  good: Palette.green4,
  hp: Palette.red3,
  hpBack: Palette.red1,
  xp: Palette.teal3,
  xpBack: Palette.teal1,
  gold: Palette.gold3,
  shield: Palette.blue4,
  warn: Palette.red3,
  magic: Palette.purple4,
  soul: Palette.purple5,
} as const;
