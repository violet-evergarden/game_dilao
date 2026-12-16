/**
 * 商店出售（ShopTrade）单元测试：定价规则、出售装备 / 道具、事件与边界情况。
 */
import { describe, expect, it } from 'vitest';
import { Rarity } from '../src/core/contracts';
import type { EquipmentInstance, ItemStack } from '../src/core/contracts';
import { ITEM_BY_ID } from '../src/data/items';
import { sellEquipment, sellItem, sellPriceOfEquipment, sellPriceOfItem } from '../src/items/ShopTrade';
import { makeWorld } from './helpers/fakeWorld';
import type { FakeWorld } from './helpers/fakeWorld';

function makeInst(over: Partial<EquipmentInstance> = {}): EquipmentInstance {
  return {
    uid: 'e1',
    slot: 'weapon',
    kind: 'shortsword',
    baseId: 'shortsword',
    name: '短剑',
    rarity: Rarity.Common,
    level: 1,
    mods: {},
    special: null,
    desc: '',
    sprite: 'wpn_shortsword',
    price: 100,
    ...over,
  };
}

/** 给假世界装一个可用的物品栏替身（背包 + 道具堆叠） */
function setup(bag: EquipmentInstance[], items: ItemStack[]): { world: FakeWorld; gold: number[]; events: string[] } {
  const world = makeWorld();
  const gold: number[] = [];
  const events: string[] = [];
  world.events.on('equipment:changed', () => events.push('equipment:changed'));
  world.events.on('ui:toast', (e) => events.push(`toast:${e.text}`));
  const origAddGold = world.player.addGold.bind(world.player);
  world.player.addGold = (n: number) => {
    gold.push(n);
    origAddGold(n);
  };
  (world as unknown as { items: unknown }).items = {
    bag,
    items,
    count(id: string) {
      const s = items.find((i) => i.id === id);
      return s ? s.count : 0;
    },
    removeFromBag(inst: EquipmentInstance) {
      const i = bag.indexOf(inst);
      if (i >= 0) bag.splice(i, 1);
    },
    removeItem(id: string, n = 1) {
      const i = items.findIndex((s) => s.id === id);
      if (i < 0) return;
      items[i].count -= n;
      if (items[i].count <= 0) items.splice(i, 1);
    },
  };
  return { world, gold, events };
}

describe('商店出售定价', () => {
  it('装备按原价四成、道具按三成半出售，最低 1 金币', () => {
    expect(sellPriceOfEquipment(makeInst({ price: 100 }))).toBe(40);
    expect(sellPriceOfEquipment(makeInst({ price: 65 }))).toBe(26);
    expect(sellPriceOfEquipment(makeInst({ price: 1 }))).toBe(1);
    expect(sellPriceOfItem('whetstone')).toBe(Math.max(1, Math.round(ITEM_BY_ID.whetstone.price * 0.35)));
    expect(sellPriceOfItem('heart_seed')).toBe(11);
    expect(sellPriceOfItem('unknown_item')).toBe(0);
  });
});

describe('出售装备与道具', () => {
  it('出售背包装备：移出背包、获得金币、播放音效并发出事件', () => {
    const a = makeInst({ uid: 'a', price: 100 });
    const b = makeInst({ uid: 'b', name: '长剑', price: 200 });
    const { world, gold, events } = setup([a, b], []);
    const gained = sellEquipment(world, a);
    expect(gained).toBe(40);
    expect(gold).toEqual([40]);
    expect(world.player.gold).toBe(40);
    expect(world.items.bag).toEqual([b]);
    expect(world.calls.audio).toContain('coin');
    expect(events).toContain('equipment:changed');
    expect(events.some((e) => e.startsWith('toast:出售 短剑'))).toBe(true);
  });

  it('不在背包里的装备无法出售', () => {
    const inBag = makeInst({ uid: 'a', price: 100 });
    const notInBag = makeInst({ uid: 'z', price: 500 });
    const { world, gold, events } = setup([inBag], []);
    expect(sellEquipment(world, notInBag)).toBe(0);
    expect(gold).toEqual([]);
    expect(world.items.bag).toEqual([inBag]);
    expect(events).not.toContain('equipment:changed');
  });

  it('出售道具按层扣减，卖光后从道具栏移除，可重复出售', () => {
    const { world, gold, events } = setup([], [{ id: 'whetstone', count: 2 }]);
    const price = sellPriceOfItem('whetstone');
    expect(sellItem(world, 'whetstone')).toBe(price);
    expect(world.items.count('whetstone')).toBe(1);
    expect(sellItem(world, 'whetstone')).toBe(price);
    expect(world.items.count('whetstone')).toBe(0);
    expect(world.items.items).toHaveLength(0);
    expect(gold).toEqual([price, price]);
    expect(events.filter((e) => e === 'equipment:changed')).toHaveLength(2);
    // 没有该道具时返回 0
    expect(sellItem(world, 'whetstone')).toBe(0);
    expect(sellItem(world, 'not_exist')).toBe(0);
    expect(gold).toHaveLength(2);
  });
});
