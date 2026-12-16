/**
 * 流派共鸣（装备/道具标签组合加成）的单元测试。
 */
import { describe, expect, it } from 'vitest';
import type { AttackInfo } from '../src/core/contracts';
import { ItemSystem, getActiveResonances, tagCount } from '../src/items/ItemSystem';
import { makePlayer, makeWorld, wire } from './helpers/fakeWorld';

function setup() {
  const world = makeWorld({ player: makePlayer() });
  const items = new ItemSystem(world);
  wire(world, { items });
  return { world, items };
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

describe('流派共鸣', () => {
  it('按标签累计层数，达到门槛才激活', () => {
    expect(getActiveResonances([])).toHaveLength(0);
    expect(tagCount([{ id: 'fire_core', count: 2 }], 'fire')).toBe(2);
    expect(getActiveResonances([{ id: 'fire_core', count: 2 }])).toHaveLength(0);
    const active = getActiveResonances([
      { id: 'fire_core', count: 2 },
      { id: 'hot_blood', count: 1 },
    ]);
    expect(active.map((r) => r.id)).toEqual(['fire']);
  });

  it('烈焰共鸣：灼烧伤害 +30%', () => {
    const { items } = setup();
    give(items, 'fire_core', 2);
    let info = attackInfo();
    items.hooks.attack(info);
    expect(info.burnDps).toBe(4); // 2 层，未激活共鸣
    give(items, 'hot_blood', 1); // 火焰标签 3 层
    info = attackInfo();
    items.hooks.attack(info);
    expect(info.burnDps).toBeCloseTo((2 * 2 * 2) * 1.3, 5);
  });

  it('寒冰共鸣：减速效果额外 +15%，封顶 60%', () => {
    const { items } = setup();
    give(items, 'frost_rune', 1);
    let info = attackInfo();
    items.hooks.attack(info);
    expect(info.slowPct).toBeCloseTo(0.3, 5);
    give(items, 'frost_rune', 1); // 冰霜标签 2 层
    info = attackInfo();
    items.hooks.attack(info);
    expect(info.slowPct).toBeCloseTo(0.6, 5);
  });

  it('疾风共鸣：攻击速度额外 +8%', () => {
    const { world, items } = setup();
    items.recompute();
    const baseSpeed = world.player.stats.attackSpeed;
    give(items, 'twin_rune', 2); // 急速标签 2 层
    expect(world.player.stats.attackSpeed).toBeCloseTo(baseSpeed * 1.08, 5);
  });

  it('守护共鸣：防御力额外 +2', () => {
    const { world, items } = setup();
    items.recompute();
    expect(world.player.stats.defense).toBe(0);
    give(items, 'thorn_armor', 2); // 守护标签 2 层
    expect(world.player.stats.defense).toBe(2);
  });

  it('锐眼共鸣：暴击率额外 +5%', () => {
    const { world, items } = setup();
    items.recompute();
    const baseCrit = world.player.stats.critRate;
    give(items, 'pierce_arrow', 3); // 暴击标签 3 层
    expect(world.player.stats.critRate).toBeCloseTo(baseCrit + 0.05, 5);
  });

  it('新激活共鸣时给出提示', () => {
    const { world, items } = setup();
    const toasts: string[] = [];
    world.events.on('ui:toast', (e) => toasts.push(e.text));
    give(items, 'twin_rune', 1);
    expect(toasts.some((t) => t.includes('共鸣'))).toBe(false);
    give(items, 'twin_rune', 1);
    expect(toasts.some((t) => t.includes('疾风共鸣'))).toBe(true);
  });
});
