/**
 * 等级系统的单元测试：经验曲线、升级、选项抽取与强化生效。
 */
import { describe, expect, it } from 'vitest';
import { Rarity } from '../src/core/contracts';
import type { IWorld } from '../src/core/contracts';
import { UPGRADE_DEFS } from '../src/data/upgrades';
import { ItemSystem } from '../src/items/ItemSystem';
import { LevelSystem, xpToNext } from '../src/systems/LevelSystem';
import { makePlayer, makeWorld, wire } from './helpers/fakeWorld';

function setup(over: Partial<IWorld> = {}) {
  const world = makeWorld(over);
  const items = new ItemSystem(world);
  const level = new LevelSystem(world);
  wire(world, { items, level });
  return { world, items, level };
}

describe('LevelSystem', () => {
  it('经验曲线：18 + 14 × (等级 − 1)', () => {
    expect(xpToNext(1)).toBe(18);
    expect(xpToNext(5)).toBe(74);
    const { world, level } = setup();
    expect(world.player.xpToNext).toBe(18);
    level.addXp(18);
    expect(world.player.level).toBe(2);
    expect(world.player.xp).toBe(0);
    expect(world.player.xpToNext).toBe(32);
  });

  it('经验加成生效；一次获得大量经验可以连升多级', () => {
    const base = makePlayer().stats;
    const { world, level } = setup({ player: makePlayer({ stats: { ...base, xpBonus: 0.5 } }) });
    let ups = 0;
    world.events.on('player:levelup', () => ups++);
    level.addXp(100); // 150 经验：18 + 32 + 46 = 96，剩 54
    expect(world.player.level).toBe(4);
    expect(world.player.xp).toBe(54);
    expect(ups).toBe(3);
    expect(level.pending()).toBe(3);
  });

  it('升级选项：3 个不重复、符合上限；生命已满时没有"治疗"', () => {
    const { world, level } = setup();
    for (let i = 0; i < 50; i++) {
      const choices = level.generateChoices(3);
      expect(choices).toHaveLength(3);
      expect(new Set(choices.map((c) => c.id)).size).toBe(3);
      expect(choices.every((c) => c.id !== 'heal')).toBe(true);
    }
    world.player.hp = 5;
    const ids = new Set<string>();
    for (let i = 0; i < 50; i++) level.generateChoices(3).forEach((c) => ids.add(c.id));
    expect(ids.has('heal')).toBe(true);

    // 达到上限的强化不再出现
    world.player.upgrades.edge = 8;
    for (let i = 0; i < 50; i++) expect(level.generateChoices(3).some((c) => c.id === 'edge')).toBe(false);
  });

  it('可用选项不足 3 个时返回剩下的全部', () => {
    const { world, level } = setup();
    for (const u of UPGRADE_DEFS) if (u.maxLevel > 0) world.player.upgrades[u.id] = u.maxLevel;
    world.player.hp = world.player.stats.maxHp;
    // 只剩没有上限的：治疗（满血排除）、贪婪、馈赠
    expect(level.generateChoices(3).map((c) => c.id).sort()).toEqual(['gift', 'greed']);
  });

  it('选择强化后属性生效并记录次数，待选次数减少', () => {
    const { world, level } = setup();
    level.addXp(18);
    const attack = world.player.stats.attack;
    level.applyChoice('edge');
    expect(world.player.stats.attack).toBeCloseTo(attack * 1.2);
    expect(level.levelOf('edge')).toBe(1);
    expect(level.pending()).toBe(0);
  });

  it('强健：生命上限 +2 并回复 2', () => {
    const { world, level } = setup();
    world.player.hp = 8;
    level.applyChoice('vigor');
    expect(world.player.stats.maxHp).toBe(14);
    expect(world.player.hp).toBe(10);
  });

  it('治疗、贪婪、博学、幸运、拾荒按描述生效', () => {
    const { world, level } = setup();
    world.player.hp = 3;
    level.applyChoice('heal');
    expect(world.player.hp).toBe(7);
    level.applyChoice('greed');
    expect(world.player.gold).toBe(30);
    level.applyChoice('wisdom');
    expect(world.player.stats.xpBonus).toBeCloseTo(0.15);
    level.applyChoice('fortune');
    expect(world.player.stats.luck).toBe(1);
    const range = world.player.stats.pickupRange;
    level.applyChoice('reach');
    expect(world.player.stats.pickupRange).toBeCloseTo(range * 1.5);
  });

  it('未知强化 id 被忽略', () => {
    const { level } = setup();
    expect(() => level.applyChoice('nope')).not.toThrow();
    expect(level.levelOf('nope')).toBe(0);
  });

  it('每次强化的效果都不会让属性越界', () => {
    const { world, level } = setup();
    for (const u of UPGRADE_DEFS) {
      if (u.id === 'gift' || u.id === 'heal') continue;
      for (let i = 0; i < (u.maxLevel || 2); i++) level.applyChoice(u.id);
    }
    const s = world.player.stats;
    expect(s.attackSpeed).toBeLessThanOrEqual(3);
    expect(s.critRate).toBeLessThanOrEqual(0.75);
    expect(s.defense).toBeLessThanOrEqual(30);
    expect(s.maxHp).toBeGreaterThanOrEqual(2);
    expect(Rarity.Common).toBe(0); // 确认常量对象按值可用
  });
});
