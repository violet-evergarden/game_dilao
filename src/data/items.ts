/**
 * 被动道具表（M4 平衡设计，来源：docs/ARCHITECTURE.md 第 9.1 章）。
 * 纯属性道具只写 mods；带特殊效果的道具由 items/ItemEffects.ts 实现钩子（ITEM_HOOKS）。
 */
import { Rarity, type ItemDef } from '../core/contracts';
import { ITEM_HOOKS } from '../items/ItemEffects';

const { Common, Uncommon, Rare, Epic } = Rarity;

export const ITEM_DEFS: ItemDef[] = [
  // ---- 纯属性 ----
  { id: 'whetstone', name: '磨刀石', desc: '攻击力 +20%。', sprite: 'item_whetstone', rarity: Common, tags: ['might'], maxStacks: 5, mods: { attackPct: 20 }, price: 30 },
  { id: 'heart_seed', name: '生命种子', desc: '最大生命 +2。', sprite: 'item_heart_seed', rarity: Common, tags: ['vitality'], maxStacks: 5, mods: { maxHp: 2 }, price: 30 },
  { id: 'clockwork', name: '发条装置', desc: '攻击速度 +15%。', sprite: 'item_clockwork', rarity: Common, tags: ['haste'], maxStacks: 4, mods: { attackSpeedPct: 15 }, price: 35 },
  { id: 'feather_boots', name: '轻羽靴', desc: '移动速度 +10%。', sprite: 'item_feather_boots', rarity: Common, tags: ['swift'], maxStacks: 4, mods: { moveSpeedPct: 10 }, price: 30 },
  { id: 'hawk_eye', name: '鹰眼', desc: '暴击率 +5%。', sprite: 'item_hawk_eye', rarity: Common, tags: ['crit'], maxStacks: 5, mods: { critRate: 5 }, price: 35 },
  { id: 'assassin_creed', name: '刺客信条', desc: '暴击伤害 +50%。', sprite: 'item_assassin_creed', rarity: Uncommon, tags: ['crit'], maxStacks: 3, mods: { critDamage: 50 }, price: 55 },
  { id: 'magnet', name: '磁石', desc: '拾取范围 +40。', sprite: 'item_magnet', rarity: Common, tags: ['gold'], maxStacks: 2, mods: { pickupRange: 40 }, price: 25 },
  { id: 'greedy_hand', name: '贪婪之手', desc: '金币 +50%。', sprite: 'item_greedy_hand', rarity: Common, tags: ['gold'], maxStacks: 3, mods: { goldBonus: 50 }, price: 30 },
  { id: 'clover', name: '四叶草', desc: '幸运 +2。', sprite: 'item_clover', rarity: Uncommon, tags: ['luck'], maxStacks: 3, mods: { luck: 2 }, price: 45 },
  { id: 'giant_soul', name: '巨人之魂', desc: '最大生命 +4，攻击力 +10%，移动速度 −5%。', sprite: 'item_giant_soul', rarity: Rare, tags: ['might', 'vitality'], maxStacks: 1, mods: { maxHp: 4, attackPct: 10, moveSpeedPct: -5 }, price: 80 },
  { id: 'glass_cannon', name: '玻璃大炮', desc: '攻击力 +50%，暴击率 +10%，最大生命 −4。', sprite: 'item_glass_cannon', rarity: Epic, tags: ['might', 'crit'], maxStacks: 1, mods: { attackPct: 50, critRate: 10, maxHp: -4 }, price: 110 },
  { id: 'vampire_fang', name: '吸血獠牙', desc: '吸血 +4%。', sprite: 'item_vampire_fang', rarity: Uncommon, tags: ['vitality'], maxStacks: 3, mods: { lifesteal: 4 }, price: 60 },
  { id: 'regen_spring', name: '再生之泉', desc: '每秒回复 0.2 生命。', sprite: 'item_regen_spring', rarity: Uncommon, tags: ['vitality'], maxStacks: 2, mods: { regen: 0.2 }, price: 55 },
  // ---- 火焰 ----
  { id: 'fire_core', name: '火焰核心', desc: '攻击附加灼烧：每层 +2/秒，持续 3 秒。', sprite: 'item_fire_core', rarity: Uncommon, tags: ['fire'], maxStacks: 3, hooks: ITEM_HOOKS.fire_core, price: 50 },
  { id: 'oil_flask', name: '油瓶', desc: '灼烧中的敌人死亡时爆炸。', sprite: 'item_oil_flask', rarity: Uncommon, tags: ['fire'], maxStacks: 2, hooks: ITEM_HOOKS.oil_flask, price: 50 },
  { id: 'hot_blood', name: '炽热之血', desc: '灼烧伤害翻倍。', sprite: 'item_hot_blood', rarity: Rare, tags: ['fire'], maxStacks: 1, hooks: ITEM_HOOKS.hot_blood, price: 80 },
  { id: 'blast_rune', name: '爆炸符文', desc: '暴击时在目标处爆炸。', sprite: 'item_blast_rune', rarity: Rare, tags: ['crit', 'fire'], maxStacks: 2, hooks: ITEM_HOOKS.blast_rune, price: 85 },
  // ---- 冰霜 ----
  { id: 'frost_rune', name: '寒冰符文', desc: '攻击使敌人减速 30%，持续 2 秒。', sprite: 'item_frost_rune', rarity: Uncommon, tags: ['frost'], maxStacks: 2, hooks: ITEM_HOOKS.frost_rune, price: 50 },
  { id: 'ice_hammer', name: '碎冰锤', desc: '对减速或眩晕的敌人伤害 +40%。', sprite: 'item_ice_hammer', rarity: Rare, tags: ['frost'], maxStacks: 2, hooks: ITEM_HOOKS.ice_hammer, price: 75 },
  { id: 'frozen_heart', name: '冰霜之心', desc: '命中已减速的敌人时使其眩晕 1 秒。', sprite: 'item_frozen_heart', rarity: Epic, tags: ['frost'], maxStacks: 1, hooks: ITEM_HOOKS.frozen_heart, price: 110 },
  // ---- 雷电 ----
  { id: 'thunder_stone', name: '雷石', desc: '命中后 25% 几率释放连锁闪电。', sprite: 'item_thunder_stone', rarity: Uncommon, tags: ['storm'], maxStacks: 3, hooks: ITEM_HOOKS.thunder_stone, price: 55 },
  { id: 'storm_eye', name: '风暴之眼', desc: '闪避时电击周围敌人并使其短暂眩晕。', sprite: 'item_storm_eye', rarity: Rare, tags: ['storm', 'swift'], maxStacks: 2, hooks: ITEM_HOOKS.storm_eye, price: 80 },
  // ---- 召唤 ----
  { id: 'ghost_lantern', name: '幽灵灯笼', desc: '召唤鬼火，每 1.2 秒自动射击敌人。', sprite: 'item_ghost_lantern', rarity: Uncommon, tags: ['summon'], maxStacks: 3, hooks: ITEM_HOOKS.ghost_lantern, price: 60 },
  { id: 'bone_horn', name: '骷髅号角', desc: '击杀后有几率召唤骷髅友军。', sprite: 'item_bone_horn', rarity: Rare, tags: ['summon'], maxStacks: 2, hooks: ITEM_HOOKS.bone_horn, price: 85 },
  // ---- 守护 ----
  { id: 'thorn_armor', name: '荆棘甲', desc: '受伤时反弹伤害给攻击者。', sprite: 'item_thorn_armor', rarity: Uncommon, tags: ['guard'], maxStacks: 2, hooks: ITEM_HOOKS.thorn_armor, price: 50 },
  { id: 'guardian_shield', name: '守护之盾', desc: '每 8 秒获得 1 层护盾（最多 2 层）。', sprite: 'item_guardian_shield', rarity: Rare, tags: ['guard'], maxStacks: 1, hooks: ITEM_HOOKS.guardian_shield, price: 90 },
  // ---- 急速 / 暴击 / 毒素 ----
  { id: 'twin_rune', name: '双子符文', desc: '远程攻击有几率多发 1 颗。', sprite: 'item_twin_rune', rarity: Rare, tags: ['haste'], maxStacks: 2, hooks: ITEM_HOOKS.twin_rune, price: 80 },
  { id: 'pierce_arrow', name: '穿透箭矢', desc: '远程攻击穿透 +1。', sprite: 'item_pierce_arrow', rarity: Uncommon, tags: ['crit'], maxStacks: 3, hooks: ITEM_HOOKS.pierce_arrow, price: 50 },
  { id: 'berserk_mark', name: '狂战之证', desc: '生命低于 30% 时伤害 +50%。', sprite: 'item_berserk_mark', rarity: Uncommon, tags: ['haste'], maxStacks: 1, hooks: ITEM_HOOKS.berserk_mark, price: 55 },
  { id: 'venom_sac', name: '毒囊', desc: '攻击附加中毒：每层 +1.5/秒，持续 4 秒，可叠加。', sprite: 'item_venom_sac', rarity: Uncommon, tags: ['poison'], maxStacks: 4, hooks: ITEM_HOOKS.venom_sac, price: 45 },
];

export const ITEM_BY_ID: Record<string, ItemDef> = Object.fromEntries(ITEM_DEFS.map((d) => [d.id, d]));
