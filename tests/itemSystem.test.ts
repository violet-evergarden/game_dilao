/**
 * 装备工厂、物品系统（属性重算、背包、装备/卸下、钩子与饰品特殊效果）单元测试。
 */
import { describe, expect, it } from 'vitest';
import { CombatSystem } from '../src/combat/CombatSystem';
import { DamageSystem } from '../src/combat/DamageSystem';
import { WeaponSystem } from '../src/combat/WeaponSystem';
import { Rarity } from '../src/core/contracts';
import type {
  AttackInfo,
  DamageInfo,
  EquipmentInstance,
  IRng,
  IRoom,
  IWorld,
} from '../src/core/contracts';
import { RNG } from '../src/core/RNG';
import { EQUIPMENT_BY_ID } from '../src/data/equipment';
import { ITEM_BY_ID } from '../src/data/items';
import {
  RARITY_WEIGHT,
  WEAPON_ATTACK_PCT,
  createEquipment,
  createWeapon,
  describeMods,
  rollRarity,
} from '../src/items/Equipment';
import { ITEM_HOOKS } from '../src/items/ItemEffects';
import { ItemSystem } from '../src/items/ItemSystem';
import { makeEnemy, makePlayer, makeWorld, wire } from './helpers/fakeWorld';
import type { FakeWorld } from './helpers/fakeWorld';

function setup(over: Partial<IWorld> = {}) {
  const world = makeWorld(over);
  const damage = new DamageSystem(world);
  const combat = new CombatSystem(world);
  const weapons = new WeaponSystem(world);
  const items = new ItemSystem(world);
  wire(world, { damage, combat, weapons, items, level: { addXp() {}, pending: () => 0, generateChoices: () => [], applyChoice() {}, levelOf: () => 0 } });
  return { world, damage, combat, weapons, items };
}

let uidSeq = 0;
function eq(over: Partial<EquipmentInstance> = {}): EquipmentInstance {
  return {
    uid: `t${++uidSeq}`,
    slot: 'armor',
    kind: null,
    baseId: 'cloth',
    name: '测试装备',
    rarity: Rarity.Common,
    level: 1,
    mods: {},
    special: null,
    desc: '',
    sprite: '',
    price: 0,
    ...over,
  };
}

function give(items: ItemSystem, id: string, n = 1): void {
  for (let i = 0; i < n; i++) expect(items.addItem(id)).toBe(true);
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

function dmgInfo(over: Partial<DamageInfo> = {}): DamageInfo {
  return { amount: 10, crit: false, kind: 'melee', from: null, knockX: 0, knockY: 0, armorPen: 0, ...over };
}

function rngWith(world: FakeWorld, patch: Partial<IRng>): void {
  const rng = Object.create(world.rng) as IRng;
  Object.assign(rng, patch);
  wire(world, { rng });
}

// ============================================================
// 装备工厂
// ============================================================

describe('Equipment 工厂', () => {
  it('rollRarity 跳过低于 minRarity 的档位，权重随幸运变化', () => {
    const rng = new RNG(123);
    for (let i = 0; i < 300; i++) {
      expect(rollRarity(rng, 0, Rarity.Rare)).toBeGreaterThanOrEqual(Rarity.Rare);
    }
    const seen: number[] = [];
    const fake = {
      weighted<T>(list: readonly T[], weight: (t: T) => number): T {
        for (const x of list) seen.push(weight(x));
        return list[0];
      },
    } as unknown as IRng;
    expect(rollRarity(fake, 2, Rarity.Uncommon)).toBe(Rarity.Uncommon);
    expect(seen.length).toBe(4);
    expect(seen[0]).toBeCloseTo(RARITY_WEIGHT[1] * (1 + 0.15 * 2 * 1));
    expect(seen[1]).toBeCloseTo(RARITY_WEIGHT[2] * (1 + 0.15 * 2 * 2));
    expect(seen[3]).toBeCloseTo(RARITY_WEIGHT[4] * (1 + 0.15 * 2 * 4));

    const r0 = new RNG(77);
    const r8 = new RNG(77);
    let s0 = 0;
    let s8 = 0;
    for (let i = 0; i < 2000; i++) {
      s0 += rollRarity(r0, 0);
      s8 += rollRarity(r8, 8);
    }
    expect(s8).toBeGreaterThan(s0);
  });

  it('createEquipment 缩放词条、稀有度追加词条与价格', () => {
    const rng = new RNG(5);
    const plate = createEquipment(EQUIPMENT_BY_ID.plate, Rarity.Common, 1, rng, 'a');
    expect(plate.mods).toEqual({ defense: 6, moveSpeedPct: -5 });
    expect(plate.name).toBe('板甲');
    expect(plate.slot).toBe('armor');
    expect(plate.baseId).toBe('plate');
    expect(plate.sprite).toBe('eq_plate');
    expect(plate.price).toBe(120);

    const rarePlate = createEquipment(EQUIPMENT_BY_ID.plate, Rarity.Rare, 3, rng, 'b');
    expect(rarePlate.name).toBe('稀有的板甲');
    expect(rarePlate.mods.defense).toBe(9);
    expect([-8, -3]).toContain(rarePlate.mods.moveSpeedPct); // -5×1.5=-8，若追加移速则 +5
    expect(rarePlate.price).toBe(Math.round(120 * 2.6 * 1.3));
    expect(rarePlate.level).toBe(3);
    expect(rarePlate.rarity).toBe(Rarity.Rare);

    // 稀有以下无追加词条
    const emberCommon = createEquipment(EQUIPMENT_BY_ID.ember_ring, Rarity.Common, 1, rng, 'c');
    expect(emberCommon.mods).toEqual({});
    expect(emberCommon.special).toBe('ember');
    const emberUncommon = createEquipment(EQUIPMENT_BY_ID.ember_ring, Rarity.Uncommon, 1, rng, 'd');
    expect(emberUncommon.mods).toEqual({});
    // 稀有追加 1 条随机词条
    const affixes: Record<string, number> = {
      maxHp: 2,
      critRate: 3,
      attackPct: 5,
      moveSpeedPct: 5,
      attackSpeedPct: 6,
      defense: 1,
    };
    for (let i = 0; i < 20; i++) {
      const rare = createEquipment(EQUIPMENT_BY_ID.ember_ring, Rarity.Rare, 1, rng, `r${i}`);
      const keys = Object.keys(rare.mods);
      expect(keys.length).toBe(1);
      const k = keys[0] as keyof typeof affixes;
      expect(affixes[k]).toBe(rare.mods[k as keyof typeof rare.mods]);
    }
  });

  it('createWeapon 攻击力百分比随稀有度与等级增长，并吃追加词条', () => {
    const rng = new RNG(9);
    const w1 = createWeapon('shortsword', Rarity.Common, 1, rng, 'w1');
    expect(w1.mods.attackPct ?? 0).toBe(0);
    expect(w1.name).toBe('短剑');
    expect(w1.slot).toBe('weapon');
    expect(w1.kind).toBe('shortsword');
    expect(w1.baseId).toBe('shortsword');
    expect(w1.sprite).toBe('wpn_shortsword');
    expect(w1.price).toBe(30);
    expect(w1.special).toBeNull();

    const w2 = createWeapon('bow', Rarity.Uncommon, 2, rng, 'w2');
    expect(w2.mods.attackPct).toBe(WEAPON_ATTACK_PCT[1] + 8);
    expect(w2.name).toBe('优秀的弓箭');
    expect(w2.price).toBe(Math.round(30 * 1.6 * 1.15));

    const w3 = createWeapon('staff', Rarity.Legendary, 3, rng, 'w3');
    expect(w3.mods.attackPct).toBeGreaterThanOrEqual(WEAPON_ATTACK_PCT[4] + 16);
    expect(w3.name).toBe('传说的法杖');

    // 追加词条与已有攻击力百分比同名时相加
    for (let i = 0; i < 20; i++) {
      const ring = createEquipment(EQUIPMENT_BY_ID.ring_might, Rarity.Legendary, 1, rng, `m${i}`);
      expect([Math.round(12 * 2.2), Math.round(12 * 2.2) + 5]).toContain(ring.mods.attackPct);
    }
  });

  it('describeMods 格式化词条', () => {
    expect(describeMods({ attackPct: 12, critRate: 3 })).toBe('攻击力 +12%　暴击率 +3%');
    expect(describeMods({ moveSpeedPct: -5 })).toBe('移动速度 -5%');
    expect(describeMods({ maxHp: 4, defense: 1 })).toBe('最大生命 +4　防御 +1');
    expect(describeMods({})).toBe('');
    expect(describeMods({ attackPct: 0, maxHp: 2 })).toBe('最大生命 +2');
  });
});

// ============================================================
// 道具与属性重算
// ============================================================

describe('ItemSystem 道具与属性重算', () => {
  it('道具层数上限、事件与移除', () => {
    const { world, items } = setup();
    const ids: string[] = [];
    world.events.on('item:acquired', (p) => ids.push(p.itemId));
    for (let i = 0; i < 5; i++) expect(items.addItem('whetstone')).toBe(true);
    expect(items.addItem('whetstone')).toBe(false);
    expect(items.count('whetstone')).toBe(5);
    expect(items.has('whetstone')).toBe(true);
    expect(ids.length).toBe(5);
    expect(ids[0]).toBe('whetstone');
    expect(world.player.stats.attack).toBeCloseTo(20); // 10 × (1 + 100%)
    items.removeItem('whetstone', 2);
    expect(items.count('whetstone')).toBe(3);
    expect(world.player.stats.attack).toBeCloseTo(16);
    items.removeItem('whetstone', 99);
    expect(items.has('whetstone')).toBe(false);
    expect(world.player.stats.attack).toBeCloseTo(10);
    expect(items.addItem('no_such_item')).toBe(false);
  });

  it('属性重算公式（装备 + 道具）', () => {
    const base = {
      maxHp: 20,
      attack: 10,
      moveSpeed: 60,
      attackSpeed: 1.2,
      critRate: 0.1,
      critDamage: 1.5,
      defense: 2,
      luck: 1,
      pickupRange: 26,
      lifesteal: 0.05,
      goldBonus: 0.1,
      xpBonus: 0.2,
      regen: 0.1,
    };
    const player = makePlayer({ base: { ...base }, stats: { ...base }, hp: 20 });
    const { items } = setup({ player });
    give(items, 'whetstone', 2); // +40% 攻击
    give(items, 'clockwork', 1); // +15% 攻速
    give(items, 'feather_boots', 1); // +10% 移速
    give(items, 'hawk_eye', 1); // +5 暴击
    give(items, 'assassin_creed', 1); // +50 暴伤
    give(items, 'heart_seed', 1); // +2 生命
    give(items, 'magnet', 1); // +40 拾取
    give(items, 'greedy_hand', 1); // +50% 金币
    give(items, 'vampire_fang', 1); // +4% 吸血
    give(items, 'regen_spring', 1); // +0.2 回复
    give(items, 'clover', 1); // +2 幸运
    give(items, 'giant_soul', 1); // +4 生命 +10% 攻 -5% 移速

    const armor = eq({ slot: 'armor', mods: { defense: 4, attack: 2 } });
    const weapon = eq({ slot: 'weapon', kind: 'shortsword', mods: { attackPct: 10 } });
    items.addToBag(armor);
    items.equip(armor);
    items.addToBag(weapon);
    items.equip(weapon);

    const s = player.stats;
    expect(s.maxHp).toBe(20 + 2 + 4);
    expect(s.attack).toBeCloseTo((10 + 2) * (1 + (40 + 10 + 10) / 100));
    expect(s.moveSpeed).toBeCloseTo(60 * (1 + (10 - 5) / 100));
    expect(s.attackSpeed).toBeCloseTo(1.2 * 1.15);
    expect(s.critRate).toBeCloseTo(0.1 + 0.05);
    expect(s.critDamage).toBeCloseTo(1.5 + 0.5);
    expect(s.defense).toBe(2 + 4);
    expect(s.luck).toBe(1 + 2);
    expect(s.pickupRange).toBe(26 + 40);
    expect(s.lifesteal).toBeCloseTo(0.05 + 0.04);
    // greedy_hand(+50%) + clover(金币 +25%) 同带 gold 标签 → 财富共鸣额外 +25%（第 8 批 G3）
    expect(s.goldBonus).toBeCloseTo(0.1 + 0.5 + 0.25);
    expect(s.xpBonus).toBeCloseTo(0.2);
    expect(s.regen).toBeCloseTo(0.1 + 0.2);
  });

  it('属性上限与生命下调', () => {
    const { items, world } = setup();
    const p = world.player;
    const armor = eq({ slot: 'armor', mods: { defense: 50, attackSpeedPct: 500, critRate: 200, moveSpeedPct: -100 } });
    items.addToBag(armor);
    items.equip(armor);
    expect(p.stats.defense).toBe(30);
    expect(p.stats.attackSpeed).toBe(3);
    expect(p.stats.critRate).toBe(0.75);
    expect(p.stats.moveSpeed).toBe(30);

    const negative = eq({ slot: 'armor', mods: { maxHp: -100 } });
    p.hp = 12;
    items.addToBag(negative);
    items.equip(negative);
    expect(p.stats.maxHp).toBe(2);
    expect(p.hp).toBe(2);
  });

  it('背包容量 8', () => {
    const { items } = setup();
    for (let i = 0; i < 8; i++) expect(items.addToBag(eq({ uid: `b${i}` }))).toBe(true);
    expect(items.bag.length).toBe(8);
    expect(items.addToBag(eq({ uid: 'extra' }))).toBe(false);
    items.removeFromBag(items.bag[0]);
    expect(items.bag.length).toBe(7);
    expect(items.addToBag(eq({ uid: 'extra2' }))).toBe(true);
  });

  it('武器栏位：填空栏、替换当前武器、指定栏位', () => {
    const { items, world } = setup();
    const p = world.player;
    let changed = 0;
    world.events.on('equipment:changed', () => changed++);
    const w1 = eq({ uid: 'w1', slot: 'weapon', kind: 'shortsword', mods: { attackPct: 20 } });
    const w2 = eq({ uid: 'w2', slot: 'weapon', kind: 'bow' });
    const w3 = eq({ uid: 'w3', slot: 'weapon', kind: 'staff' });
    const w4 = eq({ uid: 'w4', slot: 'weapon', kind: 'fire' });

    items.addToBag(w1);
    expect(items.equip(w1)).toBeNull();
    expect(p.weapons[0]).toBe(w1);
    expect(items.bag.includes(w1)).toBe(false);
    expect(p.stats.attack).toBeCloseTo(12);
    expect(changed).toBe(1);

    items.addToBag(w2);
    expect(items.equip(w2)).toBeNull();
    expect(p.weapons[1]).toBe(w2);

    // 都满则替换当前武器
    p.activeWeapon = 1;
    items.addToBag(w3);
    const old = items.equip(w3);
    expect(old).toBe(w2);
    expect(p.weapons[1]).toBe(w3);
    expect(p.weapons[0]).toBe(w1);
    expect(items.bag).toContain(w2);
    expect(items.bag).not.toContain(w3);

    // 指定栏位
    items.addToBag(w4);
    const old2 = items.equip(w4, 'weapon0');
    expect(old2).toBe(w1);
    expect(p.weapons[0]).toBe(w4);
    expect(items.bag).toContain(w1);
  });

  it('护甲与饰品栏位：替换规则', () => {
    const { items, world } = setup();
    const p = world.player;
    const a1 = eq({ slot: 'armor', uid: 'a1', mods: { defense: 2 } });
    const a2 = eq({ slot: 'armor', uid: 'a2', mods: { defense: 4 } });
    const ac1 = eq({ slot: 'accessory', uid: 'ac1', mods: { luck: 2 } });
    const ac2 = eq({ slot: 'accessory', uid: 'ac2', mods: { critRate: 8 } });
    const ac3 = eq({ slot: 'accessory', uid: 'ac3', mods: { pickupRange: 40 } });

    items.addToBag(a1);
    expect(items.equip(a1)).toBeNull();
    expect(p.armor).toBe(a1);
    expect(p.stats.defense).toBe(2);

    items.addToBag(a2);
    expect(items.equip(a2)).toBe(a1);
    expect(p.armor).toBe(a2);
    expect(items.bag).toContain(a1);
    expect(p.stats.defense).toBe(4);

    items.addToBag(ac1);
    expect(items.equip(ac1)).toBeNull();
    expect(p.accessories[0]).toBe(ac1);
    items.addToBag(ac2);
    expect(items.equip(ac2)).toBeNull();
    expect(p.accessories[1]).toBe(ac2);
    expect(p.stats.luck).toBe(2);
    expect(p.stats.critRate).toBeCloseTo(0.08);

    items.addToBag(ac3);
    expect(items.equip(ac3)).toBe(ac1);
    expect(p.accessories[0]).toBe(ac3);
    expect(p.accessories[1]).toBe(ac2);
    expect(p.stats.luck).toBe(0);
    expect(p.stats.pickupRange).toBe(26 + 40);
  });

  it('背包已满时替换下来的装备仍返回但不入包', () => {
    const { items, world } = setup();
    const p = world.player;
    const a1 = eq({ slot: 'armor', uid: 'a1' });
    items.equip(a1);
    for (let i = 0; i < 8; i++) items.addToBag(eq({ uid: `f${i}` }));
    expect(items.bag.length).toBe(8);
    const a2 = eq({ slot: 'armor', uid: 'a2' });
    const old = items.equip(a2);
    expect(old).toBe(a1);
    expect(p.armor).toBe(a2);
    expect(items.bag.length).toBe(8);
    expect(items.bag).not.toContain(a1);
  });

  it('卸下：背包满失败，否则放进背包并重算', () => {
    const { items, world } = setup();
    const p = world.player;
    const a1 = eq({ slot: 'armor', uid: 'a1', mods: { defense: 2 } });
    items.addToBag(a1);
    items.equip(a1);
    for (let i = 0; i < 8; i++) items.addToBag(eq({ uid: `x${i}` }));
    expect(items.unequip('armor')).toBe(false);
    expect(p.armor).toBe(a1);
    items.removeFromBag(items.bag[0]);
    expect(items.unequip('armor')).toBe(true);
    expect(p.armor).toBeNull();
    expect(items.bag).toContain(a1);
    expect(p.stats.defense).toBe(0);
    expect(items.unequip('armor')).toBe(false);
  });
});

// ============================================================
// 道具钩子
// ============================================================

describe('ItemSystem 钩子与道具效果', () => {
  it('攻击类道具：火核/炽血/寒冰/毒囊/穿透/双子/狂战', () => {
    {
      const { items } = setup();
      give(items, 'fire_core', 2);
      const info = attackInfo();
      items.hooks.attack(info);
      expect(info.burnDps).toBe(4);
      expect(info.burnTime).toBe(3);
      give(items, 'hot_blood', 1);
      const info2 = attackInfo();
      items.hooks.attack(info2);
      // 火焰核心 ×2 + 炽热之血 ×1 = 火焰标签 3 层，激活烈焰共鸣（灼烧 +30%）：8 × 1.3 = 10.4
      expect(info2.burnDps).toBeCloseTo(10.4, 5);
    }
    {
      // 获得顺序相反：炽热之血先于火焰核心时不翻倍
      const { items } = setup();
      give(items, 'hot_blood', 1);
      give(items, 'fire_core', 1);
      const info = attackInfo();
      items.hooks.attack(info);
      expect(info.burnDps).toBe(2);
    }
    {
      const { items } = setup();
      give(items, 'frost_rune', 1);
      let info = attackInfo();
      items.hooks.attack(info);
      expect(info.slowPct).toBe(0.3);
      expect(info.slowTime).toBe(2);
      give(items, 'frost_rune', 1);
      info = attackInfo();
      items.hooks.attack(info);
      // 寒冰符文 ×2 = 冰霜标签 2 层，激活寒冰共鸣（减速 +15%）：0.45 + 0.15 = 0.6
      expect(info.slowPct).toBeCloseTo(0.6, 5);
      expect(info.slowTime).toBe(2);
    }
    {
      const { items } = setup();
      give(items, 'venom_sac', 2);
      const info = attackInfo();
      items.hooks.attack(info);
      expect(info.poisonDps).toBe(3);
      expect(info.poisonTime).toBe(4);
    }
    {
      const { items } = setup();
      give(items, 'pierce_arrow', 3);
      let info = attackInfo({ ranged: true });
      items.hooks.attack(info);
      expect(info.pierce).toBe(3);
      info = attackInfo({ ranged: false });
      items.hooks.attack(info);
      expect(info.pierce).toBe(0);
    }
    {
      const { world, items } = setup();
      const probs: number[] = [];
      rngWith(world, {
        chance(p: number) {
          probs.push(p);
          return true;
        },
      });
      give(items, 'twin_rune', 1);
      let info = attackInfo({ ranged: true });
      items.hooks.attack(info);
      expect(info.extraProjectiles).toBe(1);
      expect(probs[0]).toBeCloseTo(0.3);
      give(items, 'twin_rune', 1);
      info = attackInfo({ ranged: true });
      items.hooks.attack(info);
      expect(info.extraProjectiles).toBe(1);
      expect(probs[1]).toBeCloseTo(0.5);
      info = attackInfo({ ranged: false });
      items.hooks.attack(info);
      expect(info.extraProjectiles).toBe(0);
      expect(probs.length).toBe(2);
    }
    {
      const { world, items } = setup();
      give(items, 'berserk_mark', 1);
      world.player.hp = 3; // 3 < 12 × 0.3
      let info = attackInfo();
      items.hooks.attack(info);
      expect(info.damageMult).toBeCloseTo(1.5);
      world.player.hp = 4;
      info = attackInfo();
      items.hooks.attack(info);
      expect(info.damageMult).toBe(1);
    }
  });

  it('油瓶：灼烧中的敌人死亡时原地爆炸', () => {
    const { world, items } = setup();
    give(items, 'oil_flask', 2);
    const a = makeEnemy(1, 0, 0, { hp: 50, maxHp: 50 });
    const b = makeEnemy(2, 10, 0, { hp: 50, maxHp: 50 });
    world.enemies.push(a, b);
    world.combat.applyStatus(a, 'burn', 2, 3);
    items.hooks.kill(a);
    // 10 × (0.75 + 0.25×2) = 12.5 → 13
    expect(b.hp).toBe(37);

    const c = makeEnemy(3, 30, 0, { hp: 50, maxHp: 50 });
    const d = makeEnemy(4, 35, 0, { hp: 50, maxHp: 50 });
    world.enemies.push(c, d);
    items.hooks.kill(c);
    expect(d.hp).toBe(50);
  });

  it('油瓶：真实击杀流程中，死亡前带灼烧也会爆炸', () => {
    const { world, damage, items } = setup();
    give(items, 'oil_flask', 1);
    const a = makeEnemy(1, 0, 0, { hp: 10, maxHp: 10 });
    const b = makeEnemy(2, 10, 0, { hp: 50, maxHp: 50 });
    world.enemies.push(a, b);
    world.combat.applyStatus(a, 'burn', 2, 3);
    damage.damageEnemy(a, 50, { kind: 'melee', from: world.player });
    expect(a.state).toBe('dead');
    expect(b.hp).toBe(40); // 10 × (0.75 + 0.25×1) = 10
  });

  it('爆炸符文：暴击时在目标处爆炸', () => {
    const { world, items } = setup();
    give(items, 'blast_rune', 1);
    const a = makeEnemy(1, 0, 0, { hp: 100, maxHp: 100 });
    const b = makeEnemy(2, 10, 0, { hp: 100, maxHp: 100 });
    world.enemies.push(a, b);
    items.hooks.dealtDamage(a, 10, dmgInfo({ crit: true }));
    expect(a.hp).toBe(92);
    expect(b.hp).toBe(92);
    const c = makeEnemy(3, 50, 0, { hp: 100, maxHp: 100 });
    world.enemies.push(c);
    items.hooks.dealtDamage(c, 10, dmgInfo({ crit: false }));
    expect(c.hp).toBe(100);
  });

  it('碎冰锤：对减速或眩晕的敌人追加伤害', () => {
    const { world, items } = setup();
    give(items, 'ice_hammer', 1);
    const e = makeEnemy(1, 0, 0, { hp: 100, maxHp: 100 });
    world.enemies.push(e);
    items.hooks.dealtDamage(e, 10, dmgInfo());
    expect(e.hp).toBe(100);
    world.combat.applyStatus(e, 'slow', 0.3, 2);
    items.hooks.dealtDamage(e, 10, dmgInfo());
    expect(e.hp).toBe(96); // +40% × 10
    give(items, 'ice_hammer', 1);
    items.hooks.dealtDamage(e, 10, dmgInfo());
    expect(e.hp).toBe(90); // +60% × 10

    const st = makeEnemy(2, 20, 0, { hp: 100, maxHp: 100 });
    world.enemies.push(st);
    world.combat.applyStatus(st, 'stun', 1, 1);
    items.hooks.dealtDamage(st, 10, dmgInfo());
    expect(st.hp).toBe(94);
  });

  it('冰霜之心：命中减速敌人时眩晕 1 秒', () => {
    const { world, items } = setup();
    give(items, 'frozen_heart', 1);
    const e = makeEnemy(1, 0, 0, { hp: 100, maxHp: 100 });
    world.enemies.push(e);
    items.hooks.dealtDamage(e, 5, dmgInfo());
    expect(world.combat.hasStatus(e, 'stun')).toBe(false);
    world.combat.applyStatus(e, 'slow', 0.3, 2);
    items.hooks.dealtDamage(e, 5, dmgInfo());
    const stun = e.statuses.find((s) => s.type === 'stun');
    expect(stun).toBeTruthy();
    expect(stun!.time).toBeCloseTo(1);

    // 已眩晕或免疫中不再眩晕
    const e2 = makeEnemy(2, 20, 0, { hp: 100, maxHp: 100 });
    world.enemies.push(e2);
    world.combat.applyStatus(e2, 'slow', 0.3, 2);
    items.hooks.dealtDamage(e2, 5, dmgInfo());
    items.hooks.dealtDamage(e2, 5, dmgInfo());
    expect(e2.statuses.filter((s) => s.type === 'stun').length).toBe(1);
    const e3 = makeEnemy(3, 40, 0, { hp: 100, maxHp: 100, freezeImmune: 2 });
    world.enemies.push(e3);
    world.combat.applyStatus(e3, 'slow', 0.3, 2);
    items.hooks.dealtDamage(e3, 5, dmgInfo());
    expect(world.combat.hasStatus(e3, 'stun')).toBe(false);
  });

  it('雷石：25% 几率连锁闪电，命中最近的最多 2+n 个敌人并播放 zap', () => {
    const { world, items } = setup();
    give(items, 'thunder_stone', 1);
    let chanceP = 0;
    rngWith(world, {
      chance(p: number) {
        chanceP = p;
        return true;
      },
    });
    let zaps = 0;
    world.fx.burst = (kind) => {
      if (kind === 'zap') zaps++;
    };
    const a = makeEnemy(1, 0, 0, { hp: 100, maxHp: 100 });
    const b = makeEnemy(2, 20, 0, { hp: 100, maxHp: 100 });
    const c = makeEnemy(3, 30, 0, { hp: 100, maxHp: 100 });
    const d = makeEnemy(4, 45, 0, { hp: 100, maxHp: 100 });
    const e = makeEnemy(5, 70, 0, { hp: 100, maxHp: 100 });
    world.enemies.push(a, b, c, d, e);
    items.hooks.dealtDamage(a, 5, dmgInfo());
    expect(chanceP).toBeCloseTo(0.25);
    expect(b.hp).toBe(94);
    expect(c.hp).toBe(94);
    expect(d.hp).toBe(94);
    expect(e.hp).toBe(100); // 超出 60 像素
    expect(zaps).toBe(3);

    // 第 2 层：最多 2 + 2 = 4 个目标
    give(items, 'thunder_stone', 1);
    const f = makeEnemy(6, 55, 0, { hp: 100, maxHp: 100 });
    world.enemies.push(f);
    zaps = 0;
    items.hooks.dealtDamage(a, 5, dmgInfo());
    expect(f.hp).toBe(94);
    expect(e.hp).toBe(100);
    expect(zaps).toBe(4);

    // 未触发几率时不造成伤害
    const s2 = setup();
    give(s2.items, 'thunder_stone', 1);
    rngWith(s2.world, { chance: () => false });
    const x = makeEnemy(1, 0, 0, { hp: 100, maxHp: 100 });
    const y = makeEnemy(2, 10, 0, { hp: 100, maxHp: 100 });
    s2.world.enemies.push(x, y);
    s2.items.hooks.dealtDamage(x, 5, dmgInfo());
    expect(y.hp).toBe(100);
  });

  it('风暴之眼：闪避时电击并眩晕 48 像素内所有敌人', () => {
    const { world, items } = setup();
    give(items, 'storm_eye', 1);
    const near = makeEnemy(1, 30, 0, { hp: 100, maxHp: 100 });
    const far = makeEnemy(2, 60, 0, { hp: 100, maxHp: 100 });
    world.enemies.push(near, far);
    items.hooks.dodge();
    expect(near.hp).toBe(88); // 10 × 1.2
    expect(world.combat.hasStatus(near, 'stun')).toBe(true);
    expect(near.statuses.find((s) => s.type === 'stun')!.time).toBeCloseTo(0.4);
    expect(far.hp).toBe(100);
    expect(world.combat.hasStatus(far, 'stun')).toBe(false);
  });

  it('荆棘甲：受伤反弹给 80 像素内的攻击者', () => {
    const { world, items } = setup();
    give(items, 'thorn_armor', 1);
    const enemy = makeEnemy(1, 50, 0, { hp: 100, maxHp: 100 });
    const far = makeEnemy(2, 100, 0, { hp: 100, maxHp: 100 });
    world.enemies.push(enemy, far);
    items.hooks.playerHurt(enemy, 4);
    expect(enemy.hp).toBe(92); // ×2
    items.hooks.playerHurt(far, 4);
    expect(far.hp).toBe(100);
    items.hooks.playerHurt(null, 4);
    give(items, 'thorn_armor', 1);
    items.hooks.playerHurt(enemy, 4);
    expect(enemy.hp).toBe(80); // 92 − 4×3
  });

  it('守护之盾：每 8 秒获得 1 层护盾，最多 2 层', () => {
    const { world, items } = setup();
    give(items, 'guardian_shield', 1);
    const p = world.player;
    expect(p.shield).toBe(0);
    items.hooks.update(7.9);
    expect(p.shield).toBe(0);
    items.hooks.update(0.1);
    expect(p.shield).toBe(1);
    items.hooks.update(8);
    expect(p.shield).toBe(2);
    items.hooks.update(8);
    expect(p.shield).toBe(2);
    // 不同世界的计时互不影响
    const other = setup();
    give(other.items, 'guardian_shield', 1);
    other.items.hooks.update(8);
    expect(other.world.player.shield).toBe(1);
  });

  it('幽灵灯笼：维持 min(层数, 3) 个鬼火', () => {
    const { world, items } = setup();
    give(items, 'ghost_lantern', 2);
    items.hooks.update(0.016);
    expect(world.allies.filter((a) => a.kind === 'wisp').length).toBe(2);
    expect(world.allyLogs.filter((a) => a.kind === 'wisp').length).toBe(2);
    expect(world.allyLogs[0].life).toBe(Infinity);
    expect(world.allyLogs[0].x).toBe(world.player.x);
    expect(world.allyLogs[0].y).toBe(world.player.y);
    items.hooks.update(0.016);
    expect(world.allies.length).toBe(2);

    give(items, 'ghost_lantern', 1);
    items.hooks.update(0.016);
    expect(world.allies.filter((a) => a.kind === 'wisp').length).toBe(3);

    // 多余鬼火从 world.allies 移除，且不影响其他友军
    world.spawnAlly('wisp', 10, 10, Infinity);
    world.spawnAlly('wisp', 10, 10, Infinity);
    world.spawnAlly('skeleton', 10, 10, 12);
    items.hooks.update(0.016);
    expect(world.allies.filter((a) => a.kind === 'wisp').length).toBe(3);
    expect(world.allies.filter((a) => a.kind === 'skeleton').length).toBe(1);
  });

  it('骷髅号角：击杀后按几率召唤持续 12 秒的骷髅', () => {
    const { world, items } = setup();
    give(items, 'bone_horn', 1);
    const probs: number[] = [];
    rngWith(world, {
      chance(p: number) {
        probs.push(p);
        return true;
      },
    });
    const e = makeEnemy(1, 12, 34);
    items.hooks.kill(e);
    expect(probs[0]).toBeCloseTo(0.2);
    expect(world.allyLogs.length).toBe(1);
    expect(world.allyLogs[0]).toEqual({ kind: 'skeleton', x: 12, y: 34, life: 12 });
    give(items, 'bone_horn', 1);
    items.hooks.kill(e);
    expect(probs[1]).toBeCloseTo(0.3);
    expect(world.allyLogs.length).toBe(2);
    rngWith(world, { chance: () => false });
    items.hooks.kill(e);
    expect(world.allyLogs.length).toBe(2);
  });

  it('钩子按获得顺序派发；dealtDamage / kill 派发期间防递归', () => {
    const { world, items } = setup();
    give(items, 'hot_blood', 1);
    give(items, 'fire_core', 1);
    const info = attackInfo();
    items.hooks.attack(info);
    expect(info.burnDps).toBe(2); // 炽血先获得，不翻倍火焰核心

    const calls: string[] = [];
    const enemy = makeEnemy(99, 0, 0);
    ITEM_HOOKS.__test_guard = {
      dealtDamage(w) {
        calls.push('dealt');
        w.items.hooks.kill(enemy);
        w.items.hooks.dealtDamage(enemy, 1, dmgInfo());
      },
    };
    items.items.push({ id: '__test_guard', count: 1 });
    items.hooks.dealtDamage(enemy, 5, dmgInfo());
    expect(calls).toEqual(['dealt']);
    items.items.pop();

    calls.length = 0;
    ITEM_HOOKS.__test_guard = {
      kill(w) {
        calls.push('kill');
        w.items.hooks.dealtDamage(enemy, 1, dmgInfo());
        w.items.hooks.kill(enemy);
      },
      dealtDamage() {
        calls.push('dealt');
      },
    };
    items.items.push({ id: '__test_guard', count: 1 });
    items.hooks.kill(enemy);
    expect(calls).toEqual(['kill']);
    items.items.pop();
    delete ITEM_HOOKS.__test_guard;
    void world;
  });
});

// ============================================================
// 饰品特殊效果
// ============================================================

describe('ItemSystem 饰品特殊效果', () => {
  it('ember / chill 修改攻击参数', () => {
    const { items } = setup();
    const ember = eq({ slot: 'accessory', special: 'ember', baseId: 'ember_ring' });
    items.addToBag(ember);
    items.equip(ember);
    let info = attackInfo();
    items.hooks.attack(info);
    expect(info.burnDps).toBeCloseTo(1.5);
    expect(info.burnTime).toBeCloseTo(2);

    const chill = eq({ slot: 'accessory', special: 'chill', baseId: 'frost_ring' });
    items.addToBag(chill);
    items.equip(chill);
    info = attackInfo();
    items.hooks.attack(info);
    expect(info.slowPct).toBeCloseTo(0.2);
    expect(info.slowTime).toBeCloseTo(1.5);

    // 不会降低武器或道具已有的更高数值
    give(items, 'fire_core', 1);
    const info2 = attackInfo({ burnDps: 5, burnTime: 5 });
    items.hooks.attack(info2);
    expect(info2.burnDps).toBe(7);
    expect(info2.burnTime).toBe(5);
  });

  it('thorns 反弹 80 像素内的攻击者 100% 伤害', () => {
    const { world, items } = setup();
    const ring = eq({ slot: 'accessory', special: 'thorns', baseId: 'thorn_brooch' });
    items.addToBag(ring);
    items.equip(ring);
    const near = makeEnemy(1, 40, 0, { hp: 100, maxHp: 100 });
    const far = makeEnemy(2, 100, 0, { hp: 100, maxHp: 100 });
    world.enemies.push(near, far);
    items.hooks.playerHurt(near, 5);
    expect(near.hp).toBe(95);
    items.hooks.playerHurt(far, 5);
    expect(far.hp).toBe(100);
  });

  it('shield_room 进入新房间获得 1 层护盾', () => {
    const { items, world } = setup();
    const roomA = { id: 1 } as IRoom;
    const roomB = { id: 2 } as IRoom;
    // 没有护符时进房不加护盾
    world.currentRoom = roomA;
    items.hooks.update(0.016);
    expect(world.player.shield).toBe(0);

    const charm = eq({ slot: 'accessory', special: 'shield_room', baseId: 'shield_charm' });
    items.addToBag(charm);
    items.equip(charm);
    expect(world.player.shield).toBe(0);
    world.player.shield = 0;
    world.currentRoom = roomB;
    items.hooks.update(0.016);
    expect(world.player.shield).toBe(1);

    world.player.shield = 0;
    items.hooks.update(0.016); // 同一房间不触发
    expect(world.player.shield).toBe(0);

    world.currentRoom = null;
    items.hooks.update(0.016);
    expect(world.player.shield).toBe(0);

    world.currentRoom = roomA;
    items.hooks.update(0.016);
    expect(world.player.shield).toBe(1);

    world.player.shield = 2;
    world.currentRoom = roomB;
    items.hooks.update(0.016);
    expect(world.player.shield).toBe(2);
  });

  it('ITEM_BY_ID 中的钩子道具都已实现', () => {
    const withHooks = Object.values(ITEM_BY_ID).filter((d) => d.hooks);
    expect(withHooks.length).toBe(17);
    for (const d of withHooks) {
      expect(ITEM_HOOKS[d.id]).toBe(d.hooks);
    }
  });
});
