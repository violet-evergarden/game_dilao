/**
 * 统一 UI 设计规范（暗黑奇幻 · 像素地牢）。
 *
 * 颜色 token、字体层级、稀有度色、流派色全部集中在这里，各界面不再自行定义颜色：
 *   - 背景：深黑 / 石板
 *   - 面板：深石质（略偏暖的暗紫棕）+ 暗金边框 + 金色四角铆钉 + 右下方投影
 *   - 文字：米白正文 / 灰褐次级文字 / 暗金强调
 *   - 语义：生命红、魔法蓝紫、经验青绿、危险暗红
 *   - 稀有度：普通灰白、优秀绿、稀有蓝、史诗紫、传说金
 */
import { RARITY_COLORS } from '../core/contracts';
import type { ItemTag, Rarity } from '../core/contracts';
import { Palette } from '../renderer/Palette';

export const THEME = {
  // ---- 背景与面板 ----
  bgDeep: '#06050a',
  shadow: '#06050a',
  panel: '#1c1724',
  panelDeep: '#120f1a',
  panelRaised: '#2a2436',
  panelHover: '#353049',
  // ---- 边框 ----
  border: Palette.gold1,
  borderBright: Palette.gold2,
  borderFocus: Palette.gold3,
  borderInner: Palette.gray1,
  // ---- 文字 ----
  text: Palette.white,
  textDim: '#b3a58f',
  textMuted: Palette.gray2,
  parchment: '#e6d6b0',
  // ---- 语义色 ----
  accent: Palette.gold3,
  danger: Palette.red3,
  dangerDark: Palette.red2,
  hp: Palette.red3,
  hpDark: Palette.red1,
  hpLight: Palette.red4,
  mana: Palette.purple4,
  manaDeep: Palette.purple1,
  manaLight: Palette.purple5,
  xp: Palette.teal3,
  xpLight: Palette.teal4,
  xpDeep: Palette.teal1,
  good: Palette.green4,
  soul: Palette.purple5,
  gold: Palette.gold3,
} as const;

/** 流派标签的中文名 */
export const TAG_NAMES: Record<ItemTag, string> = {
  might: '力量',
  vitality: '生命',
  haste: '急速',
  swift: '迅捷',
  crit: '暴击',
  fire: '烈焰',
  frost: '寒冰',
  storm: '雷电',
  summon: '召唤',
  guard: '守护',
  gold: '财富',
  luck: '幸运',
  poison: '毒素',
};

/** 流派标签的代表色（烈焰红橙 / 寒冰蓝 / 疾风青绿 / 守护金 / 锐眼紫 …） */
export const SCHOOL_COLORS: Record<ItemTag, string> = {
  fire: Palette.orange3,
  frost: Palette.blue4,
  haste: Palette.teal4,
  guard: Palette.gold3,
  crit: Palette.purple4,
  swift: Palette.teal3,
  might: Palette.red4,
  vitality: Palette.green4,
  storm: Palette.blue5,
  summon: Palette.purple5,
  gold: Palette.gold2,
  luck: Palette.green5,
  poison: Palette.green3,
};

/** 稀有度颜色（0 普通 → 4 传说） */
export function rarityColor(rarity: Rarity | number): string {
  return RARITY_COLORS[rarity] ?? Palette.gray4;
}

/** 强化卡的流派（决定卡片强调色） */
const UPGRADE_SCHOOL: Record<string, ItemTag> = {
  edge: 'might',
  vigor: 'vitality',
  haste: 'haste',
  step: 'swift',
  keen: 'crit',
  tough: 'guard',
  deadly: 'crit',
  heal: 'vitality',
  greed: 'gold',
  wisdom: 'storm',
  fortune: 'luck',
  reach: 'swift',
  gift: 'summon',
};

export function upgradeColor(id: string): string {
  return SCHOOL_COLORS[UPGRADE_SCHOOL[id] ?? 'guard'];
}

/** 字体层级：字号倍数 + 颜色（配合 PixelFont 的 12px 点阵字） */
export const TYPE = {
  /** 界面大标题：2 倍字号 + 金色 + 深棕投影 */
  title: { scale: 2, color: THEME.accent, shadow: Palette.brown1 },
  /** 分区小标题 */
  heading: { color: THEME.accent },
  /** 正文 */
  body: { color: THEME.text },
  /** 次级说明（灰褐） */
  dim: { color: THEME.textDim },
  /** 最弱的提示 */
  muted: { color: THEME.textMuted },
  /** 品质 / 金币等强调数字 */
  value: { color: THEME.text },
  danger: { color: THEME.danger },
  good: { color: THEME.good },
} as const;
