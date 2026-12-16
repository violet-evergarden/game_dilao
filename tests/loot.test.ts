/**
 * 掉落系统的单元测试：装备 / 道具 / 商店货架随机生成，敌人与宝箱掉落。
 */
import { describe, expect, it } from 'vitest';
import { Rarity } from '../src/core/contracts';
import type { IChest, IWorld } from '../src/core/contracts';
import { ENEMY_DEFS, scaleEnemyStats } from '../src/data/enemies';
import { EQUIPMENT_DEFS } from '../src/data/equipment';
import { ITEM_BY_ID, ITEM_DEFS } from '../src/data/items';
import { WEAPON_KINDS } from '../src/data/weapons';
import { ItemSystem } from '../src/items/ItemSystem';
import { LootSystem } from '../src/systems/LootSystem';
import { makeEnemy, makePlayer, makeWorld, wire } from './helpers/fakeWorld';

function setup(over: Partial<IWorld> = {}) {
  const world = makeWorld(over);
  const items = new ItemSystem(world);
  const loot = new LootSystem(world);
  wire(world, { items, loot });
  return { world, items, loot };
}

function chest(rarity: Rarity): IChest {
  return {
    id: 1,
    uid: 'c1',
    rarity,
    opened: true,
    x: 100,
    y: 100,
    radius: 14,
    prompt: '开启宝箱',
    enabled: false,
    canInteract: () => false,
    interact() {},
    render() {},
  } as unknown as IChest;
}

describe('LootSystem 随机生成', () => {
  it('装备稀有度不低于下限，幸运越高高稀有度越多', () => {
    const { loot } = setup();
    for (let i = 0; i < 200; i++) expect(loot.rollEquipment(1, Rarity.Rare).rarity).toBeGreaterThanOrEqual(Rarity.Rare);

    const base = makePlayer().stats;
    const mean = (luck: number): number => {
      const s = setup({ player: makePlayer({ stats: { ...base, luck } }) });
      let sum = 0;
      for (let i = 0; i < 400; i++) sum += s.loot.rollEquipment(1).rarity;
      return sum / 400;
    };
    expect(mean(10)).toBeGreaterThan(mean(0));
  });

  it('装备约 45% 是武器，其余来自护甲与饰品模板；uid 唯一、等级等于楼层', () => {
    const { loot } = setup();
    let weapons = 0;
    const uids = new Set<string>();
    for (let i = 0; i < 600; i++) {
      const e = loot.rollEquipment(2);
      uids.add(e.uid);
      expect(e.level).toBe(2);
      if (e.slot === 'weapon') {
        weapons++;
        expect(WEAPON_KINDS).toContain(e.kind);
      } else {
        expect(EQUIPMENT_DEFS.some((d) => d.baseId === e.baseId)).toBe(true);
      }
    }
    expect(weapons / 600).toBeGreaterThan(0.35);
    expect(weapons / 600).toBeLessThan(0.55);
    expect(uids.size).toBe(600);
  });

  it('道具抽取遵守稀有度下限，并排除已满层的道具', () => {
    const { loot, items } = setup();
    const maxed = ITEM_BY_ID.whetstone;
    for (let i = 0; i < maxed.maxStacks; i++) items.addItem('whetstone');
    for (let i = 0; i < 300; i++) {
      const id = loot.rollItemId(1, Rarity.Uncommon);
      expect(id).not.toBe('whetstone');
      expect(ITEM_BY_ID[id].rarity).toBeGreaterThanOrEqual(Rarity.Uncommon);
    }
    const any = new Set<string>();
    for (let i = 0; i < 300; i++) any.add(loot.rollItemId(1));
    expect(any.size).toBeGreaterThan(10);
    expect(any.size).toBeLessThanOrEqual(ITEM_DEFS.length);
  });

  it('商店货架固定 5 项：武器、护甲或饰品、两个道具、心；价格随楼层上涨', () => {
    const { loot } = setup();
    for (const floor of [1, 3]) {
      const stock = loot.rollShopStock(floor);
      expect(stock).toHaveLength(5);
      const [weapon, gear, item, item2, heart] = stock;
      expect(weapon.kind).toBe('equipment');
      expect(weapon.equipment?.slot).toBe('weapon');
      expect(weapon.equipment!.rarity).toBeGreaterThanOrEqual(Rarity.Uncommon);
      expect(gear.kind).toBe('equipment');
      expect(gear.equipment?.slot).not.toBe('weapon');
      expect(item.kind).toBe('item');
      expect(item.itemId && ITEM_BY_ID[item.itemId]).toBeDefined();
      expect(item2.kind).toBe('item');
      expect(item2.itemId && ITEM_BY_ID[item2.itemId]).toBeDefined();
      expect(item2.itemId).not.toBe(item.itemId);
      expect(heart.kind).toBe('heart');
      expect(heart.heal).toBe(4);
      expect(heart.price).toBe(15 + 5 * floor);
      const mult = 1 + 0.1 * (floor - 1);
      expect(weapon.price).toBe(Math.round(weapon.equipment!.price * mult));
      expect(item.price).toBe(Math.round(ITEM_BY_ID[item.itemId!].price * mult));
      expect(item2.price).toBe(Math.round(ITEM_BY_ID[item2.itemId!].price * mult));
      expect(stock.every((s) => !s.sold)).toBe(true);
    }
  });
});

describe('LootSystem 掉落', () => {
  it('普通敌人掉落金币在数值范围内，分成 1～3 枚', () => {
    const { world, loot } = setup();
    for (let i = 0; i < 100; i++) {
      world.pickupLogs.length = 0;
      loot.dropFromEnemy(makeEnemy(1, 50, 60));
      const gold = world.pickupLogs.filter((p) => p.kind === 'gold');
      const total = gold.reduce((s, p) => s + p.value, 0);
      expect(total).toBeGreaterThanOrEqual(ENEMY_DEFS.slime.goldMin);
      expect(total).toBeLessThanOrEqual(ENEMY_DEFS.slime.goldMax);
      expect(gold.length).toBeGreaterThanOrEqual(1);
      expect(gold.length).toBeLessThanOrEqual(3);
    }
  });

  it('金币加成提高掉落；精英掉落装备与道具的概率明显更高', () => {
    const base = makePlayer().stats;
    const rich = setup({ player: makePlayer({ stats: { ...base, goldBonus: 1 } }) });
    let sum = 0;
    for (let i = 0; i < 200; i++) {
      rich.world.pickupLogs.length = 0;
      rich.loot.dropFromEnemy(makeEnemy(1, 0, 0));
      sum += rich.world.pickupLogs.filter((p) => p.kind === 'gold').reduce((s, p) => s + p.value, 0);
    }
    expect(sum / 200).toBeGreaterThan(3.5); // 无加成时均值 2

    const drop = (elite: boolean): { equip: number; item: number; heart: number } => {
      const s = setup();
      const out = { equip: 0, item: 0, heart: 0 };
      for (let i = 0; i < 400; i++) {
        s.world.droppedEquipment.length = 0;
        s.world.pickupLogs.length = 0;
        s.loot.dropFromEnemy(makeEnemy(1, 40, 40, { elite }));
        out.equip += s.world.droppedEquipment.length;
        out.item += s.world.pickupLogs.filter((p) => p.kind === 'item').length;
        out.heart += s.world.pickupLogs.filter((p) => p.kind === 'heart').length;
      }
      return out;
    };
    const normal = drop(false);
    const elite = drop(true);
    expect(elite.equip).toBeGreaterThan(normal.equip * 5);
    expect(elite.item).toBeGreaterThan(normal.item * 5);
    expect(elite.heart).toBeGreaterThan(normal.heart * 3);
    expect(normal.equip).toBeGreaterThan(0);
  });

  it('精英掉落的装备至少是优秀品质，位置在敌人附近', () => {
    const { world, loot } = setup();
    for (let i = 0; i < 100; i++) {
      world.droppedEquipment.length = 0;
      loot.dropFromEnemy(makeEnemy(1, 40, 40, { elite: true, def: ENEMY_DEFS.guard }));
      for (const d of world.droppedEquipment) {
        expect(d.equipment.rarity).toBeGreaterThanOrEqual(Rarity.Uncommon);
        expect(Math.abs(d.x - 40)).toBeLessThanOrEqual(8);
        expect(Math.abs(d.y - 40)).toBeLessThanOrEqual(8);
      }
    }
  });

  it('按层缩放的金币范围用于掉落', () => {
    const scaled = scaleEnemyStats(ENEMY_DEFS.guard, 3, false);
    const { world, loot } = setup({ floor: 3 });
    world.pickupLogs.length = 0;
    loot.dropFromEnemy(makeEnemy(1, 0, 0, { def: ENEMY_DEFS.guard }));
    const total = world.pickupLogs.filter((p) => p.kind === 'gold').reduce((s, p) => s + p.value, 0);
    expect(total).toBeGreaterThanOrEqual(scaled.goldMin);
    expect(total).toBeLessThanOrEqual(scaled.goldMax);
  });

  it('宝箱掉落 3 枚金币、1 件装备和 1 个道具', () => {
    const { world, loot } = setup();
    loot.dropFromChest(chest(Rarity.Uncommon));
    const gold = world.pickupLogs.filter((p) => p.kind === 'gold');
    const total = gold.reduce((s, p) => s + p.value, 0);
    expect(gold).toHaveLength(3);
    expect(total).toBeGreaterThanOrEqual(10);
    expect(total).toBeLessThanOrEqual(18);
    expect(world.droppedEquipment).toHaveLength(1);
    expect(world.droppedEquipment[0].equipment.rarity).toBeGreaterThanOrEqual(Rarity.Uncommon);
    expect(world.pickupLogs.filter((p) => p.kind === 'item')).toHaveLength(1);
  });

  it('Boss 宝箱（金色）金币更多，装备至少稀有', () => {
    const { world, loot } = setup();
    loot.dropFromChest(chest(Rarity.Legendary));
    const total = world.pickupLogs.filter((p) => p.kind === 'gold').reduce((s, p) => s + p.value, 0);
    expect(total).toBeGreaterThanOrEqual(30);
    expect(total).toBeLessThanOrEqual(45);
    expect(world.droppedEquipment[0].equipment.rarity).toBeGreaterThanOrEqual(Rarity.Rare);
  });
});
