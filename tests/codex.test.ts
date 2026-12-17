/**
 * 第 8 批 F1 测试：图鉴解锁、成就判定与跨局持久化。
 */
import { describe, expect, it } from 'vitest';
import { Rarity } from '../src/core/contracts';
import type { EquipmentInstance } from '../src/core/contracts';
import { ACHIEVEMENTS, CODEX_ENTRIES, CodexSystem } from '../src/systems/CodexSystem';
import { makeEnemy, makePlayer, makeWorld, wire } from './helpers/fakeWorld';

function setup() {
  const world = makeWorld({ player: makePlayer() });
  let store = { entries: [] as string[], achievements: [] as string[] };
  (world as unknown as { save: unknown }).save = {
    readCodex: () => ({ entries: store.entries.slice(), achievements: store.achievements.slice() }),
    writeCodex: (d: { entries: string[]; achievements: string[] }) => {
      store = { entries: d.entries.slice(), achievements: d.achievements.slice() };
    },
  };
  const codex = new CodexSystem(world);
  wire(world, { codex });
  codex.attach();
  return { world, codex, getStore: () => store };
}

const weapon = (kind: EquipmentInstance['kind'], baseId: string): EquipmentInstance => ({
  uid: baseId,
  slot: 'weapon',
  kind,
  baseId,
  name: baseId,
  rarity: Rarity.Common,
  level: 1,
  mods: {},
  special: null,
  desc: '',
  sprite: '',
  price: 0,
});

describe('图鉴与成就（F1）', () => {
  it('条目总数与类别：怪物 6 / 首领 3 / 武器 6 / 道具 30 / 装备 16', () => {
    const byKind = (k: string): number => CODEX_ENTRIES.filter((e) => e.kind === k).length;
    expect(byKind('monster')).toBe(6);
    expect(byKind('boss')).toBe(3);
    expect(byKind('weapon')).toBe(6);
    expect(byKind('item')).toBe(30);
    expect(byKind('equipment')).toBe(16);
    expect(ACHIEVEMENTS).toHaveLength(12);
  });

  it('事件驱动解锁：受击 / 击杀解锁怪物、获得道具解锁道具、装备变更扫描武器与护甲饰品', () => {
    const { world, codex } = setup();
    expect(codex.unlockedCount()).toBe(0);
    const slime = makeEnemy(1, 0, 0);
    world.events.emit('enemy:hurt', { enemy: slime, amount: 1, crit: false });
    expect(codex.isUnlocked('monster:slime')).toBe(true);
    world.events.emit('enemy:died', { enemy: makeEnemy(2, 0, 0) });
    expect(codex.isUnlocked('monster:slime')).toBe(true);
    world.events.emit('item:acquired', { itemId: 'whetstone' });
    expect(codex.isUnlocked('item:whetstone')).toBe(true);
    expect(codex.unlock('item', 'not_a_real_item')).toBe(false);

    const p = world.player;
    p.weapons[0] = weapon('greatsword', 'greatsword');
    p.armor = weapon(null, 'plate');
    world.events.emit('equipment:changed');
    expect(codex.isUnlocked('weapon:greatsword')).toBe(true);
    expect(codex.isUnlocked('equipment:plate')).toBe(true);
    expect(codex.unlockedCount()).toBe(4);
  });

  it('成就：初战告捷在首次击杀时解锁并弹提示 + 播放音效，且只触发一次', () => {
    const { world, codex } = setup();
    const toasts: string[] = [];
    world.events.on('ui:toast', (e) => toasts.push(e.text));
    world.stats.kills = 1;
    world.events.emit('enemy:died', { enemy: makeEnemy(1, 0, 0) });
    expect(codex.isAchievementUnlocked('first_blood')).toBe(true);
    expect(toasts.some((t) => t.includes('成就解锁：初战告捷'))).toBe(true);
    expect(world.calls.audio).toContain('levelup');
    world.events.emit('enemy:died', { enemy: makeEnemy(2, 0, 0) });
    expect(toasts.filter((t) => t.includes('成就解锁：初战告捷'))).toHaveLength(1);
    expect(codex.achievementsUnlocked()).toBe(1);
  });

  it('成就：连击 / 进化 / 通关等条件按当前局状态判定', () => {
    const { world, codex } = setup();
    world.player.maxCombo = 20;
    world.events.emit('player:levelup', { level: 6 });
    expect(codex.isAchievementUnlocked('combo_20')).toBe(true);
    world.player.weapons[0] = weapon('shortsword', 'shortsword');
    world.player.weapons[0].mods.evolved = 1;
    world.events.emit('equipment:changed');
    expect(codex.isAchievementUnlocked('evolved')).toBe(true);
    world.state = 'victory';
    world.floor = 3;
    world.stats.bossKills = 1;
    world.events.emit('game:over', { victory: true });
    expect(codex.isAchievementUnlocked('conqueror')).toBe(true);
    expect(codex.isAchievementUnlocked('floor_3')).toBe(true);
    expect(codex.isAchievementUnlocked('boss_slain')).toBe(true);
  });

  it('跨局持久：解锁写入存档，新建 CodexSystem 能读回', () => {
    const { world, codex, getStore } = setup();
    world.events.emit('item:acquired', { itemId: 'fire_core' });
    world.stats.kills = 1;
    world.events.emit('enemy:died', { enemy: makeEnemy(1, 0, 0) });
    expect(getStore().entries).toContain('item:fire_core');
    expect(getStore().achievements).toContain('first_blood');
    // 模拟重开游戏：新 world 用同一份存储
    const world2 = makeWorld();
    (world2 as unknown as { save: unknown }).save = {
      readCodex: () => getStore(),
      writeCodex() {},
    };
    const codex2 = new CodexSystem(world2);
    expect(codex2.isUnlocked('item:fire_core')).toBe(true);
    expect(codex2.isUnlocked('monster:slime')).toBe(true);
    expect(codex2.isAchievementUnlocked('first_blood')).toBe(true);
    expect(codex.unlockedCount()).toBe(2);
  });
});
