/**
 * 护甲与饰品模板（M4 平衡设计，来源：docs/ARCHITECTURE.md 第 9.2 章）。
 * 具体装备实例由 LootSystem.rollEquipment 按稀有度缩放词条并追加随机词条。
 */
import type { EquipmentDef, EquipmentInstance } from '../core/contracts';

export const EQUIPMENT_DEFS: EquipmentDef[] = [
  // ---- 护甲 ----
  { baseId: 'cloth', slot: 'armor', name: '布甲', desc: '轻便的布衣，防御 +1。', sprite: 'eq_cloth', mods: { defense: 1 }, special: null, weight: 5, price: 35 },
  { baseId: 'leather', slot: 'armor', name: '皮甲', desc: '结实的皮甲，防御 +2。', sprite: 'eq_leather', mods: { defense: 2 }, special: null, setId: 'ember', weight: 4, price: 55 },
  { baseId: 'chain', slot: 'armor', name: '锁甲', desc: '铁环编成的锁子甲，防御 +4。', sprite: 'eq_chain', mods: { defense: 4 }, special: null, weight: 3, price: 85 },
  { baseId: 'plate', slot: 'armor', name: '板甲', desc: '厚重的钢制板甲，防御 +6，但移动速度 −5%。', sprite: 'eq_plate', mods: { defense: 6, moveSpeedPct: -5 }, special: null, setId: 'gravekeeper', weight: 2, price: 120 },
  // ---- 饰品：戒指 ----
  { baseId: 'ring_crit', slot: 'accessory', name: '暴击指环', desc: '暴击率 +8%。', sprite: 'eq_ring_crit', mods: { critRate: 8 }, special: null, setId: 'ranger', weight: 5, price: 40 },
  { baseId: 'ring_might', slot: 'accessory', name: '力量之戒', desc: '攻击力 +12%。', sprite: 'eq_ring_might', mods: { attackPct: 12 }, special: null, weight: 4, price: 60 },
  { baseId: 'ring_haste', slot: 'accessory', name: '急速指环', desc: '攻击速度 +12%。', sprite: 'eq_ring_haste', mods: { attackSpeedPct: 12 }, special: null, weight: 4, price: 60 },
  { baseId: 'magnet_ring', slot: 'accessory', name: '磁力戒指', desc: '拾取范围 +40，金币 +20%。', sprite: 'eq_magnet_ring', mods: { pickupRange: 40, goldBonus: 20 }, special: null, weight: 4, price: 35 },
  { baseId: 'fang_ring', slot: 'accessory', name: '吸血戒指', desc: '吸血 +3%。', sprite: 'eq_fang_ring', mods: { lifesteal: 3 }, special: null, weight: 3, price: 90 },
  { baseId: 'ember_ring', slot: 'accessory', name: '余烬之戒', desc: '攻击附加灼烧：1.5/秒，持续 2 秒。', sprite: 'eq_ember_ring', mods: {}, special: 'ember', setId: 'ember', weight: 3, price: 65 },
  { baseId: 'frost_ring', slot: 'accessory', name: '霜冻之戒', desc: '攻击使敌人减速 20%，持续 1.5 秒。', sprite: 'eq_frost_ring', mods: {}, special: 'chill', weight: 3, price: 65 },
  // ---- 饰品：其他 ----
  { baseId: 'amulet_life', slot: 'accessory', name: '生命护符', desc: '最大生命 +4。', sprite: 'eq_amulet_life', mods: { maxHp: 4 }, special: null, weight: 5, price: 40 },
  { baseId: 'boots_swift', slot: 'accessory', name: '迅捷靴', desc: '移动速度 +10%。', sprite: 'eq_boots_swift', mods: { moveSpeedPct: 10 }, special: null, setId: 'ranger', weight: 5, price: 40 },
  { baseId: 'lucky_coin', slot: 'accessory', name: '幸运金币', desc: '幸运 +2，金币 +25%。', sprite: 'eq_lucky_coin', mods: { luck: 2, goldBonus: 25 }, special: null, weight: 3, price: 55 },
  { baseId: 'shield_charm', slot: 'accessory', name: '护盾护符', desc: '进入房间时获得 1 层护盾。', sprite: 'eq_shield_charm', mods: {}, special: 'shield_room', setId: 'gravekeeper', weight: 2, price: 90 },
  { baseId: 'thorn_brooch', slot: 'accessory', name: '荆棘胸针', desc: '被近战击中时反弹 100% 伤害。', sprite: 'eq_thorn_brooch', mods: {}, special: 'thorns', weight: 3, price: 65 },
];

export const EQUIPMENT_BY_ID: Record<string, EquipmentDef> = Object.fromEntries(EQUIPMENT_DEFS.map((d) => [d.baseId, d]));

/** 装备套装（第 8 批 G3）：同时装备套装内全部件数时激活 */
export interface EquipmentSetDef {
  id: string;
  name: string;
  /** 组成套装的装备 baseId 列表 */
  pieces: string[];
  desc: string;
}

export const EQUIPMENT_SETS: Record<string, EquipmentSetDef> = {
  gravekeeper: { id: 'gravekeeper', name: '守墓人', pieces: ['plate', 'shield_charm'], desc: '防御 +2、最大生命 +2' },
  ember: { id: 'ember', name: '余烬契约', pieces: ['leather', 'ember_ring'], desc: '攻击 +5%、灼烧伤害 +20% 且灼烧延长 1 秒' },
  ranger: { id: 'ranger', name: '游侠', pieces: ['boots_swift', 'ring_crit'], desc: '移动速度 +5%、暴击率 +5%' },
};

/** 统计当前已装备的某套装件数（武器 / 护甲 / 双饰品） */
export function countEquippedSet(p: { weapons: (EquipmentInstance | null)[]; armor: EquipmentInstance | null; accessories: (EquipmentInstance | null)[] }, setId: string): number {
  let n = 0;
  const check = (inst: EquipmentInstance | null): void => {
    if (inst && EQUIPMENT_BY_ID[inst.baseId]?.setId === setId) n++;
  };
  for (const w of p.weapons) check(w);
  check(p.armor);
  for (const a of p.accessories) check(a);
  return n;
}

/** 当前激活的套装列表（背包界面 / 物品系统共用） */
export function getActiveSets(p: { weapons: (EquipmentInstance | null)[]; armor: EquipmentInstance | null; accessories: (EquipmentInstance | null)[] }): EquipmentSetDef[] {
  const out: EquipmentSetDef[] = [];
  for (const id of Object.keys(EQUIPMENT_SETS)) {
    const set = EQUIPMENT_SETS[id];
    if (countEquippedSet(p, id) >= set.pieces.length) out.push(set);
  }
  return out;
}
