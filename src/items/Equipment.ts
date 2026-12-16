/**
 * 装备实例工厂：稀有度抽取、词条缩放、追加词条、武器 / 护甲 / 饰品实例生成与词条描述。
 * 数值规则见 docs/ARCHITECTURE.md 第 9.2 章。
 */
import { Rarity } from '../core/contracts';
import type { EquipmentDef, EquipmentInstance, IRng, StatMods, WeaponKind } from '../core/contracts';
import { fmt } from '../core/math';
import { WEAPON_DEFS } from '../data/weapons';

/** 词条缩放倍率（按稀有度） */
export const RARITY_MULT = [1, 1.25, 1.5, 1.8, 2.2];
/** 价格倍率（按稀有度） */
export const RARITY_PRICE = [1, 1.6, 2.6, 4.2, 7];
/** 名称前缀（按稀有度） */
export const RARITY_PREFIX = ['', '优秀的', '稀有的', '史诗的', '传说的'];
/** 稀有度权重（按稀有度） */
export const RARITY_WEIGHT = [60, 25, 10, 4, 1];
/** 武器攻击力百分比（按稀有度，另加 8% × (等级 − 1)） */
export const WEAPON_ATTACK_PCT = [0, 10, 22, 36, 55];

/** 稀有及以上装备追加的随机词条池 */
const EXTRA_AFFIXES: { key: keyof StatMods; value: number }[] = [
  { key: 'maxHp', value: 2 },
  { key: 'critRate', value: 3 },
  { key: 'attackPct', value: 5 },
  { key: 'moveSpeedPct', value: 5 },
  { key: 'attackSpeedPct', value: 6 },
  { key: 'defense', value: 1 },
];

/** 武器基础价格（武器表没有价格字段） */
const WEAPON_BASE_PRICE = 30;

/** 把数值缩放后取整；非零值至少为 1，负值保持符号 */
function scaleValue(v: number, mult: number): number {
  if (v === 0) return 0;
  const scaled = Math.round(Math.abs(v) * mult);
  const mag = Math.max(1, scaled);
  return v < 0 ? -mag : mag;
}

/** 缩放模板词条 */
function scaleMods(mods: StatMods, rarity: Rarity): StatMods {
  const out: StatMods = {};
  const mult = RARITY_MULT[rarity];
  const keys = Object.keys(mods) as (keyof StatMods)[];
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    const v = mods[k];
    if (v === undefined || v === 0) continue;
    out[k] = scaleValue(v, mult);
  }
  return out;
}

/** 给词条对象增加一条属性（同名相加） */
function addMod(mods: StatMods, key: keyof StatMods, value: number): void {
  mods[key] = (mods[key] ?? 0) + value;
}

/** 稀有及以上追加 1 条随机词条 */
function appendExtraAffix(mods: StatMods, rarity: Rarity, rng: IRng): void {
  if (rarity < Rarity.Rare) return;
  const affix = rng.pick(EXTRA_AFFIXES);
  addMod(mods, affix.key, affix.value);
}

/** 按稀有度权重抽稀有度；跳过低于 minRarity 的档位 */
export function rollRarity(rng: IRng, luck: number, minRarity: Rarity = Rarity.Common): Rarity {
  const candidates: Rarity[] = [];
  for (let r = minRarity; r <= Rarity.Legendary; r++) candidates.push(r as Rarity);
  return rng.weighted(candidates, (r) => RARITY_WEIGHT[r] * (1 + 0.15 * luck * r));
}

/** 用武器基础价、稀有度与等级计算价格 */
function equipmentPrice(basePrice: number, rarity: Rarity, level: number): number {
  const lv = Math.max(0, level - 1);
  return Math.round(basePrice * RARITY_PRICE[rarity] * (1 + 0.15 * lv));
}

/** 生成一件武器实例 */
export function createWeapon(
  kind: WeaponKind,
  rarity: Rarity,
  level: number,
  rng: IRng,
  uid: string
): EquipmentInstance {
  const def = WEAPON_DEFS[kind];
  const mods: StatMods = {};
  const atkPct = WEAPON_ATTACK_PCT[rarity] + 8 * Math.max(0, level - 1);
  if (atkPct !== 0) mods.attackPct = atkPct;
  appendExtraAffix(mods, rarity, rng);
  return {
    uid,
    slot: 'weapon',
    kind,
    baseId: kind,
    name: RARITY_PREFIX[rarity] + def.name,
    rarity,
    level,
    mods,
    special: null,
    desc: def.desc,
    sprite: def.sprite,
    price: equipmentPrice(WEAPON_BASE_PRICE, rarity, level),
  };
}

/** 生成一件护甲 / 饰品实例 */
export function createEquipment(
  def: EquipmentDef,
  rarity: Rarity,
  level: number,
  rng: IRng,
  uid: string
): EquipmentInstance {
  const mods = scaleMods(def.mods, rarity);
  appendExtraAffix(mods, rarity, rng);
  return {
    uid,
    slot: def.slot,
    kind: null,
    baseId: def.baseId,
    name: RARITY_PREFIX[rarity] + def.name,
    rarity,
    level,
    mods,
    special: def.special,
    desc: def.desc,
    sprite: def.sprite,
    price: equipmentPrice(def.price, rarity, level),
  };
}

/** 词条展示顺序与标签 */
const MOD_ORDER: { key: keyof StatMods; label: string; percent?: boolean }[] = [
  { key: 'maxHp', label: '最大生命' },
  { key: 'attack', label: '攻击力' },
  { key: 'attackPct', label: '攻击力', percent: true },
  { key: 'moveSpeedPct', label: '移动速度', percent: true },
  { key: 'attackSpeedPct', label: '攻击速度', percent: true },
  { key: 'critRate', label: '暴击率', percent: true },
  { key: 'critDamage', label: '暴击伤害', percent: true },
  { key: 'defense', label: '防御' },
  { key: 'luck', label: '幸运' },
  { key: 'pickupRange', label: '拾取范围' },
  { key: 'lifesteal', label: '吸血', percent: true },
  { key: 'goldBonus', label: '金币', percent: true },
  { key: 'regen', label: '每秒回复' },
];

/** 把词条格式化为一行文本，例如 "攻击力 +12%　暴击率 +3%" */
export function describeMods(mods: StatMods): string {
  const parts: string[] = [];
  for (let i = 0; i < MOD_ORDER.length; i++) {
    const item = MOD_ORDER[i];
    const v = mods[item.key];
    if (v === undefined || v === 0) continue;
    const sign = v > 0 ? '+' : '-';
    parts.push(`${item.label} ${sign}${fmt(Math.abs(v))}${item.percent ? '%' : ''}`);
  }
  return parts.join('　');
}
