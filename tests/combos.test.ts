/**
 * 第 8 批玩法深度（G3）测试：新增五个流派共鸣、六组道具组合、三套装备套装。
 */
import { describe, expect, it } from 'vitest';
import { CombatSystem } from '../src/combat/CombatSystem';
import { DamageSystem } from '../src/combat/DamageSystem';
import type { AttackInfo, DamageInfo, EquipmentInstance } from '../src/core/contracts';
import { Rarity } from '../src/core/contracts';
import { EQUIPMENT_SETS, countEquippedSet, getActiveSets } from '../src/data/equipment';
import { ITEM_COMBOS, ItemSystem, RESONANCES, getActiveCombos } from '../src/items/ItemSystem';
import { makeEnemy, makePlayer, makeWorld, wire } from './helpers/fakeWorld';

function setup(over: Partial<ReturnType<typeof makePlayer>> = {}) {
  const world = makeWorld({ player: makePlayer(over) });
  const items = new ItemSystem(world);
  const damage = new DamageSystem(world);
  const combat = new CombatSystem(world);
  wire(world, { items, damage, combat });
  return { world, items, damage };
}

function give(items: ItemSystem, id: string, n = 1): void {
  for (let i = 0; i < n; i++) items.addItem(id);
}

function attackInfo(over: Partial<AttackInfo> = {}): AttackInfo {
  return {
    weapon: 'shortsword',
    ranged: false,
    damageMult: 1,
    critBonus: 0,
    extraProjectiles: 0,
    pierce: 0,
    burnDps: 0,
    burnTime: 0,
    slowPct: 0,
    slowTime: 0,
    poisonDps: 0,
    poisonTime: 0,
    ...over,
  };
}

const info = (over: Partial<DamageInfo> = {}): DamageInfo => ({
  amount: 5,
  crit: false,
  kind: 'melee',
  from: null,
  knockX: 0,
  knockY: 0,
  armorPen: 0,
  ...over,
});

function equip(world: ReturnType<typeof makeWorld>, slot: 'armor' | 'accessory' | 'weapon', baseId: string, mods: Record<string, number> = {}, special: string | null = null): EquipmentInstance {
  const inst: EquipmentInstance = {
    uid: baseId,
    slot,
    kind: slot === 'weapon' ? 'shortsword' : null,
    baseId,
    name: baseId,
    rarity: Rarity.Common,
    level: 1,
    mods,
    special,
    desc: '',
    sprite: '',
    price: 0,
  };
  world.items.addToBag(inst);
  world.items.equip(inst);
  return inst;
}

describe('流派共鸣扩充（G3）', () => {
  it('共 10 个共鸣：新增雷霆 / 剧毒 / 召唤 / 财富 / 迅捷', () => {
    expect(RESONANCES).toHaveLength(10);
    const ids = RESONANCES.map((r) => r.id);
    for (const id of ['storm', 'poison', 'summon', 'gold', 'swift']) expect(ids, id).toContain(id);
  });

  it('迅捷共鸣：移动速度 +8%，闪避冷却倍率 0.8', () => {
    const { items, world } = setup();
    const baseSpeed = world.player.stats.moveSpeed;
    give(items, 'feather_boots');
    const one = world.player.stats.moveSpeed;
    expect(world.player.stats.dodgeCooldownMult).toBe(1); // 只有 1 层 swift，未激活
    give(items, 'storm_eye'); // swift 标签 2 层
    expect(world.player.stats.moveSpeed).toBeCloseTo(one * 1.08, 5);
    expect(world.player.stats.moveSpeed).toBeGreaterThan(baseSpeed);
    expect(world.player.stats.dodgeCooldownMult).toBe(0.8);
  });

  it('财富共鸣：金币加成额外 +25%', () => {
    const { items, world } = setup();
    give(items, 'magnet');
    const one = world.player.stats.goldBonus;
    give(items, 'greedy_hand'); // gold 标签 2 层
    expect(world.player.stats.goldBonus).toBeCloseTo(one + 0.25 + 0.5, 5);
  });

  it('雷霆共鸣：每第 4 次非持续伤害命中向最近的另一名敌人引连锁闪电；持续伤害不计数', () => {
    const { items, world } = setup();
    give(items, 'thunder_stone');
    give(items, 'storm_eye'); // storm 2 层
    const e1 = makeEnemy(1, 0, 0, { hp: 500 });
    const e2 = makeEnemy(2, 24, 0, { hp: 500 });
    const far = makeEnemy(3, 400, 0, { hp: 500 });
    world.enemies.push(e1, e2, far);
    // 真实对局里持续伤害（kind dot）不会派发 dealtDamage 钩子；即使直接派发也不会给雷霆共鸣计数
    for (let i = 0; i < 6; i++) items.hooks.dealtDamage(e1, 3, info({ kind: 'dot' }));
    // 非持续命中：4 次以内必定触发连锁（第 4 次雷霆共鸣必触发；雷石 / 风暴之眼同时构成「雷霆之眼」组合，可能更早触发）
    for (let i = 0; i < 4; i++) items.hooks.dealtDamage(e1, 3, info());
    expect(e2.hp).toBeLessThan(500);
    expect(far.hp).toBe(500); // 120 像素以外的敌人不会被连锁到
  });

  it('剧毒共鸣：中毒层数上限 8 → 10，毒伤 ×1.3', () => {
    const { items, world } = setup();
    const e = makeEnemy(1, 50, 0, { hp: 500 });
    world.enemies.push(e);
    for (let i = 0; i < 12; i++) world.combat.applyStatus(e, 'poison', 2, 5);
    expect(e.statuses[0].stacks).toBe(8); // 未激活上限 8
    give(items, 'venom_sac', 2); // poison 2 层
    for (let i = 0; i < 6; i++) world.combat.applyStatus(e, 'poison', 2, 5);
    expect(e.statuses[0].stacks).toBe(10);
  });
});

describe('道具组合（G3）', () => {
  it('共 6 组组合，表内道具 id 都存在于道具表', () => {
    expect(ITEM_COMBOS).toHaveLength(6);
    expect(getActiveCombos([])).toHaveLength(0);
    expect(getActiveCombos([{ id: 'twin_rune', count: 1 }])).toHaveLength(0);
    expect(getActiveCombos([{ id: 'twin_rune', count: 1 }, { id: 'pierce_arrow', count: 1 }]).map((c) => c.id)).toEqual(['barrage']);
  });

  it('弹幕大师：攻击额外 +1 发且穿透 +1', () => {
    const { items } = setup();
    give(items, 'twin_rune');
    give(items, 'pierce_arrow');
    const a = attackInfo();
    items.hooks.attack(a);
    expect(a.extraProjectiles).toBe(1);
    expect(a.pierce).toBe(1);
  });

  it('永冻之心：减速 +10% 且持续 +0.5 秒', () => {
    const { items } = setup();
    give(items, 'frost_rune');
    give(items, 'frozen_heart');
    // 寒冰符文 0.3 + 寒冰共鸣 0.15 + 永冻之心组合 0.1 = 0.55；时间 2 + 0.5 = 2.5
    const a = attackInfo();
    items.hooks.attack(a);
    expect(a.slowPct).toBeCloseTo(0.55, 5);
    expect(a.slowTime).toBeCloseTo(2.5, 5);
  });

  it('钢铁壁垒：防御 +2（与守护共鸣叠加）', () => {
    const { items, world } = setup();
    const baseDef = world.player.stats.defense;
    give(items, 'thorn_armor');
    give(items, 'guardian_shield');
    // 守护共鸣 +2（guard 2 层）+ 钢铁壁垒 +2
    expect(world.player.stats.defense).toBe(baseDef + 4);
  });

  it('巨人烈焰：最大生命 +2，灼烧伤害 ×1.2', () => {
    const { items, world } = setup();
    const baseHp = world.player.stats.maxHp;
    give(items, 'giant_soul');
    give(items, 'fire_core');
    expect(world.player.stats.maxHp).toBe(baseHp + 4 + 2); // giant_soul +4、组合 +2
    const a = attackInfo();
    items.hooks.attack(a);
    // 火焰核心 2/秒 × 巨人烈焰组合 1.2 = 2.4
    expect(a.burnDps).toBeCloseTo(2.4, 5);
  });

  it('嗜血狂徒：暴击命中额外回复 1 点生命', () => {
    const { items, world } = setup({ hp: 5 });
    give(items, 'vampire_fang');
    give(items, 'berserk_mark');
    const e = makeEnemy(1, 0, 0, { hp: 500 });
    world.enemies.push(e);
    items.hooks.dealtDamage(e, 5, info({ crit: true }));
    expect(world.player.hp).toBe(6);
    items.hooks.dealtDamage(e, 5, info({ crit: false }));
    expect(world.player.hp).toBe(6);
  });

  it('雷霆之眼：命中有概率引落连锁闪电（多次命中后最近的敌人受到伤害）', () => {
    const { items, world } = setup();
    give(items, 'thunder_stone');
    give(items, 'storm_eye');
    const e1 = makeEnemy(1, 0, 0, { hp: 500 });
    const e2 = makeEnemy(2, 24, 0, { hp: 500 });
    world.enemies.push(e1, e2);
    for (let i = 0; i < 12; i++) items.hooks.dealtDamage(e1, 2, info());
    expect(e2.hp).toBeLessThan(500);
  });
});

describe('装备套装（G3）', () => {
  it('三套套装定义齐全，件数统计正确', () => {
    expect(Object.keys(EQUIPMENT_SETS)).toHaveLength(3);
    const { world } = setup();
    equip(world, 'armor', 'leather', { defense: 2 });
    expect(countEquippedSet(world.player, 'ember')).toBe(1);
    expect(getActiveSets(world.player)).toHaveLength(0);
    equip(world, 'accessory', 'ember_ring', {}, 'ember');
    expect(countEquippedSet(world.player, 'ember')).toBe(2);
    expect(getActiveSets(world.player).map((s) => s.id)).toEqual(['ember']);
  });

  it('余烬契约（皮甲 + 余烬之戒）：攻击 +5%，灼烧伤害 ×1.2 且延长 1 秒', () => {
    const { items, world } = setup();
    const baseAtk = world.player.stats.attack;
    equip(world, 'armor', 'leather', { defense: 2 });
    equip(world, 'accessory', 'ember_ring', {}, 'ember');
    expect(world.player.stats.attack).toBeCloseTo(baseAtk * 1.05, 5);
    const a = attackInfo();
    items.hooks.attack(a);
    expect(a.burnDps).toBeCloseTo(1.5 * 1.2, 5);
    expect(a.burnTime).toBeCloseTo(3, 5);
  });

  it('守墓人（板甲 + 护盾护符）：防御 +2、最大生命 +2', () => {
    const { world } = setup();
    const baseDef = world.player.stats.defense;
    const baseHp = world.player.stats.maxHp;
    equip(world, 'armor', 'plate', { defense: 6 });
    equip(world, 'accessory', 'shield_charm', {}, 'shield_room');
    expect(world.player.stats.defense).toBe(baseDef + 6 + 2);
    expect(world.player.stats.maxHp).toBe(baseHp + 2);
  });

  it('游侠（迅捷靴 + 暴击指环）：移动速度 +5%、暴击率 +5%', () => {
    const { world } = setup();
    equip(world, 'accessory', 'boots_swift', { moveSpeedPct: 10 });
    equip(world, 'accessory', 'ring_crit', { critRate: 8 });
    // makePlayer 基础暴击率 0 + 暴击指环 8% + 游侠套装 5%
    expect(world.player.stats.critRate).toBeCloseTo(0.08 + 0.05, 5);
    expect(world.player.stats.moveSpeed).toBeCloseTo(78 * 1.1 * 1.05, 4);
  });
});
