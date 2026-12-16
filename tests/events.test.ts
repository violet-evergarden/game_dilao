/**
 * 事件房神龛（EventShrine）与地刺陷阱（SpikeTrap）的单元测试。
 */
import { describe, expect, it } from 'vitest';
import type { IWorld } from '../src/core/contracts';
import { RNG } from '../src/core/RNG';
import { DamageSystem } from '../src/combat/DamageSystem';
import { EventShrine } from '../src/items/EventShrine';
import type { EventKind } from '../src/items/EventShrine';
import { ItemSystem } from '../src/items/ItemSystem';
import { SpikeTrap } from '../src/items/SpikeTrap';
import { LootSystem } from '../src/systems/LootSystem';
import { makePlayer, makeWorld, wire } from './helpers/fakeWorld';

function setup(over: Partial<IWorld> = {}) {
  const world = makeWorld({
    player: makePlayer({ gold: 100, hp: 6 }),
    fog: { isVisibleAt: () => true } as unknown as IWorld['fog'],
    addInteractable(obj) {
      world.interactables.push(obj);
    },
    removeInteractable(obj) {
      const i = world.interactables.indexOf(obj);
      if (i >= 0) world.interactables.splice(i, 1);
    },
    ...over,
  });
  const damage = new DamageSystem(world);
  const items = new ItemSystem(world);
  const loot = new LootSystem(world);
  wire(world, { damage, items, loot });
  return { world, items, loot, damage };
}

function shrine(kind: EventKind): EventShrine {
  return new EventShrine({} as IWorld, '1-5-ev', 100, 100, kind);
}

describe('EventShrine 事件神龛', () => {
  it('提示文案按类型区分，使用一次后不可再用', () => {
    const kinds: EventKind[] = ['spring', 'altar', 'cup', 'forge'];
    const prompts = kinds.map((k) => shrine(k).prompt);
    expect(new Set(prompts).size).toBe(4);
    const s = shrine('spring');
    expect(s.canInteract()).toBe(true);
    const { world } = setup();
    world.player.hp = 2;
    world.player.stats.maxHp = 12;
    s.interact(world);
    expect(s.used).toBe(true);
    expect(s.canInteract()).toBe(false);
    expect(s.enabled).toBe(false);
  });

  it('治愈泉水：回复 40% 最大生命；满血时不消耗', () => {
    const { world } = setup();
    const p = world.player;
    p.hp = 2;
    p.stats.maxHp = 12;
    const s = shrine('spring');
    s.interact(world);
    expect(p.hp).toBe(2 + 5); // ceil(12 × 0.4) = 5
    expect(s.used).toBe(true);

    const s2 = shrine('spring');
    p.hp = p.stats.maxHp;
    s2.interact(world);
    expect(s2.used).toBe(false);
  });

  it('恶魔祭坛：扣 3 点生命换取一个随机被动道具；生命不足时拒绝', () => {
    const { world, items } = setup();
    const p = world.player;
    p.hp = 6;
    const s = shrine('altar');
    s.interact(world);
    expect(s.used).toBe(true);
    expect(p.hp).toBe(3); // 6 − 3（无防御）
    expect(items.items.length).toBe(1);

    const { world: w2 } = setup();
    w2.player.hp = 3;
    const s2 = shrine('altar');
    s2.interact(w2);
    expect(s2.used).toBe(false);
    expect(w2.player.hp).toBe(3);
  });

  it('命运圣杯：金币不足拒绝；下注 20 金币后必得四种结果之一', () => {
    const { world } = setup();
    world.player.gold = 10;
    const poor = shrine('cup');
    poor.interact(world);
    expect(poor.used).toBe(false);
    expect(world.player.gold).toBe(10);

    // 固定随机数：0 → 获得道具
    const s1 = setup();
    wire(s1.world, { rng: Object.assign(new RNG(1), { next: () => 0.1 }) });
    const cup1 = shrine('cup');
    cup1.interact(s1.world);
    expect(cup1.used).toBe(true);
    expect(s1.world.player.gold).toBe(80);
    expect(s1.items.items.length).toBe(1);

    // 固定随机数：0.7 → 中 45 金币
    const s2 = setup();
    wire(s2.world, { rng: Object.assign(new RNG(1), { next: () => 0.7 }) });
    shrine('cup').interact(s2.world);
    expect(s2.world.player.gold).toBe(100 - 20 + 45);
  });

  it('锻造台：花 30 金强化当前武器（攻击力词条 +10%），没有武器时拒绝', () => {
    const { world, items } = setup();
    const p = world.player;
    // 没有武器
    const s0 = shrine('forge');
    s0.interact(world);
    expect(s0.used).toBe(false);
    expect(p.gold).toBe(100);

    // 装上一把短剑
    const weapon = { uid: 'w', slot: 'weapon' as const, kind: 'shortsword' as const, baseId: 'shortsword', name: '短剑', rarity: 0 as const, level: 1, mods: { attackPct: 10 }, special: null, desc: '', sprite: 'wpn_shortsword', price: 10 };
    p.weapons[0] = weapon;
    items.recompute();
    const before = p.stats.attack;
    const s = shrine('forge');
    s.interact(world);
    expect(s.used).toBe(true);
    expect(weapon.mods.attackPct).toBe(20);
    expect(p.stats.attack).toBeCloseTo(before * (1.2 / 1.1), 4);
    expect(p.gold).toBe(70);

    // 金币不足
    p.gold = 5;
    const s2 = shrine('forge');
    s2.interact(world);
    expect(s2.used).toBe(false);
    expect(p.gold).toBe(5);
  });
});

describe('SpikeTrap 地刺陷阱', () => {
  it('循环：安全 → 预警 → 出刺；出刺瞬间伤害站在上面的玩家一次', () => {
    const { world } = setup();
    const p = world.player;
    p.hp = 12;
    p.stats.maxHp = 12;
    const trap = new SpikeTrap(world, p.x + 2, p.y, 0);
    // 安全期不受伤
    for (let i = 0; i < 38; i++) trap.update(0.05, world); // 1.9 秒
    expect(trap.currentPhase).toBe(0);
    expect(p.hp).toBe(12);

    trap.update(0.05, world); // 1.95s
    trap.update(0.05, world); // 2.0s → 预警
    expect(trap.currentPhase).toBe(1);
    expect(p.hp).toBe(12);

    for (let i = 0; i < 12; i++) trap.update(0.05, world); // ≈2.5s → 出刺
    expect(trap.currentPhase).toBe(2);
    expect(p.hp).toBe(10); // 第 1 层伤害 2 + floor(1/2) = 2

    // 出刺期间不会反复结算
    for (let i = 0; i < 6; i++) trap.update(0.05, world);
    expect(p.hp).toBe(10);
  });

  it('玩家不在陷阱上时不出伤害；错开的相位决定初始状态', () => {
    const { world } = setup();
    const p = world.player;
    p.hp = 12;
    const far = new SpikeTrap(world, p.x + 60, p.y, 0);
    for (let i = 0; i < 60; i++) far.update(0.05, world);
    expect(p.hp).toBe(12);

    // offset = 2.5 时一开始就处于出刺阶段
    const offset = new SpikeTrap(world, p.x, p.y, 2.5);
    offset.update(0.01, world);
    expect(offset.currentPhase).toBe(2);
    expect(p.hp).toBe(10);
  });
});
