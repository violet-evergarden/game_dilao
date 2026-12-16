/**
 * 永久成长（灵魂结晶 / 灵魂祭坛）的单元测试。用内存版 Storage 替身，不依赖浏览器。
 */
import { describe, expect, it } from 'vitest';
import { META_KEY, META_UPGRADES, MetaProgress } from '../src/systems/MetaProgress';
import { makePlayer, makeWorld } from './helpers/fakeWorld';

class MemoryStorage implements Storage {
  private readonly map = new Map<string, string>();
  get length(): number {
    return this.map.size;
  }
  clear(): void {
    this.map.clear();
  }
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  key(index: number): string | null {
    return [...this.map.keys()][index] ?? null;
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
}

describe('MetaProgress 永久成长', () => {
  it('没有存档或存储不可用时返回空存档', () => {
    expect(new MetaProgress(new MemoryStorage()).read()).toEqual({ souls: 0, levels: {} });
    expect(new MetaProgress(null).read()).toEqual({ souls: 0, levels: {} });
    expect(new MetaProgress(null).buy('vitality')).toBe(false);
  });

  it('灵魂结晶结算公式：层数、击杀、通关奖励，至少 1 个', () => {
    expect(MetaProgress.soulsFor(0, 0, false)).toBe(1);
    expect(MetaProgress.soulsFor(1, 3, false)).toBe(2);
    expect(MetaProgress.soulsFor(2, 20, false)).toBe(4 + 5);
    expect(MetaProgress.soulsFor(3, 40, true)).toBe(6 + 10 + 12);
  });

  it('award 累加灵魂结晶并写入存储，跨实例可读', () => {
    const storage = new MemoryStorage();
    const meta = new MetaProgress(storage);
    expect(meta.award(2, 10, false)).toBe(6);
    expect(meta.award(1, 0, false)).toBe(2);
    expect(meta.read().souls).toBe(8);
    expect(new MetaProgress(storage).read().souls).toBe(8);
    expect(storage.getItem(META_KEY)).toContain('"souls":8');
  });

  it('buy：灵魂不足失败，足够时扣费升级，满级后不能再买', () => {
    const storage = new MemoryStorage();
    const meta = new MetaProgress(storage);
    storage.setItem(META_KEY, JSON.stringify({ souls: 30, levels: {} }));
    expect(meta.nextCost('vitality')).toBe(4);
    expect(meta.buy('vitality')).toBe(true);
    expect(meta.levelOf('vitality')).toBe(1);
    expect(meta.read().souls).toBe(26);
    expect(meta.nextCost('vitality')).toBe(8);

    // 买到满级（5 级）：4 + 8 + 12 + 16 + 20 = 60
    storage.setItem(META_KEY, JSON.stringify({ souls: 100, levels: { vitality: 4 } }));
    expect(meta.nextCost('vitality')).toBe(20);
    expect(meta.buy('vitality')).toBe(true);
    expect(meta.nextCost('vitality')).toBeNull();
    expect(meta.canBuy('vitality')).toBe(false);
    expect(meta.buy('vitality')).toBe(false);
    expect(meta.read().souls).toBe(80);

    // 灵魂不足
    storage.setItem(META_KEY, JSON.stringify({ souls: 1, levels: {} }));
    expect(meta.canBuy('might')).toBe(false);
    expect(meta.buy('might')).toBe(false);
    expect(meta.levelOf('might')).toBe(0);

    // 未知强化
    expect(meta.buy('nope')).toBe(false);
    expect(meta.nextCost('nope')).toBeNull();
  });

  it('read 会过滤非法等级与负数灵魂', () => {
    const storage = new MemoryStorage();
    const meta = new MetaProgress(storage);
    storage.setItem(META_KEY, JSON.stringify({ souls: -5, levels: { vitality: 99, might: -2, x: 3 } }));
    expect(meta.read()).toEqual({ souls: 0, levels: { vitality: 5 } });
    storage.setItem(META_KEY, '{bad json');
    expect(meta.read()).toEqual({ souls: 0, levels: {} });
  });

  it('applyTo：把已购永久强化应用到玩家身上', () => {
    const storage = new MemoryStorage();
    storage.setItem(META_KEY, JSON.stringify({ souls: 0, levels: { vitality: 2, might: 2, fortune: 3, luck: 1, regen: 2 } }));
    const meta = new MetaProgress(storage);
    const player = makePlayer();
    const goldBefore = player.gold;
    const world = makeWorld({ player });
    meta.applyTo(world);
    expect(player.base.maxHp).toBe(12 + 4);
    expect(player.base.attack).toBeCloseTo(10 * 1.1, 5);
    expect(player.gold).toBe(goldBefore + 45);
    expect(player.base.luck).toBe(1);
    expect(player.base.regen).toBeCloseTo(0.3, 5);
  });

  it('每个强化定义都有合法图标、价格与等级上限', () => {
    for (const u of META_UPGRADES) {
      expect(u.icon.startsWith('ui_')).toBe(true);
      expect(u.costs.length).toBe(u.maxLevel);
      expect(u.costs.every((c) => c > 0)).toBe(true);
    }
  });
});
