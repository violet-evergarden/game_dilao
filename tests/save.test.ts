/**
 * 存档系统的单元测试：用内存版 Storage 替身，不依赖浏览器。
 */
import { describe, expect, it } from 'vitest';
import { SAVE_VERSION } from '../src/core/contracts';
import type { BestRecord, SaveData, Settings } from '../src/core/contracts';
import { DEFAULT_SETTINGS, SaveSystem } from '../src/systems/SaveSystem';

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

function sampleSave(over: Partial<SaveData> = {}): SaveData {
  return {
    v: SAVE_VERSION,
    seed: 12345,
    floor: 2,
    elapsed: 321,
    kills: 17,
    player: {
      base: { maxHp: 14, attack: 12, moveSpeed: 78, attackSpeed: 1.15, critRate: 0.1, critDamage: 1.5, defense: 2, luck: 1, pickupRange: 26, lifesteal: 0, goldBonus: 0, xpBonus: 0, regen: 0 },
      hp: 9,
      level: 5,
      xp: 20,
      gold: 77,
      weapons: [null, null],
      activeWeapon: 0,
      armor: null,
      accessories: [null, null],
      bag: [],
      items: [{ id: 'whetstone', count: 2 }],
      upgrades: { edge: 2 },
    },
    clearedRooms: [1, 3],
    visitedRooms: [0, 1, 3],
    openedChests: ['1-4'],
    soldShop: ['2-6-1'],
    bossDefeated: false,
    ...over,
  };
}

describe('SaveSystem', () => {
  it('没有存档时 hasSave 为 false，read 返回 null', () => {
    const save = new SaveSystem(new MemoryStorage());
    expect(save.hasSave()).toBe(false);
    expect(save.read()).toBeNull();
  });

  it('写入后能完整读回', () => {
    const save = new SaveSystem(new MemoryStorage());
    const data = sampleSave();
    expect(save.write(data)).toBe(true);
    expect(save.hasSave()).toBe(true);
    expect(save.read()).toEqual(data);
  });

  it('clearSave 之后没有存档', () => {
    const save = new SaveSystem(new MemoryStorage());
    save.write(sampleSave());
    save.clearSave();
    expect(save.hasSave()).toBe(false);
  });

  it('版本不符或数据损坏的存档被丢弃', () => {
    const storage = new MemoryStorage();
    const save = new SaveSystem(storage);
    save.write(sampleSave({ v: SAVE_VERSION + 1 }));
    expect(save.read()).toBeNull();
    expect(storage.getItem('abyss-dungeon:save')).toBeNull();

    storage.setItem('abyss-dungeon:save', '{不是 JSON');
    expect(save.read()).toBeNull();
    storage.setItem('abyss-dungeon:save', JSON.stringify({ v: SAVE_VERSION, seed: 1 }));
    expect(save.read()).toBeNull();
  });

  it('存储不可用或写入抛错时静默降级', () => {
    const none = new SaveSystem(null);
    expect(none.write(sampleSave())).toBe(false);
    expect(none.read()).toBeNull();
    expect(none.readSettings()).toEqual(DEFAULT_SETTINGS);

    const broken = new SaveSystem({
      getItem() {
        throw new Error('denied');
      },
      setItem() {
        throw new Error('quota');
      },
      removeItem() {
        throw new Error('denied');
      },
      clear() {},
      key() {
        return null;
      },
      length: 0,
    });
    expect(broken.write(sampleSave())).toBe(false);
    expect(broken.read()).toBeNull();
    expect(() => broken.clearSave()).not.toThrow();
    expect(() => broken.writeSettings(DEFAULT_SETTINGS)).not.toThrow();
  });

  it('设置：默认值的部分字段被合法值覆盖，非法值被忽略', () => {
    const storage = new MemoryStorage();
    const save = new SaveSystem(storage);
    expect(save.readSettings()).toEqual(DEFAULT_SETTINGS);
    const s: Settings = { master: 0.2, sfx: 0, music: 1, shake: false, damageNumbers: false, fullscreen: true, quality: 'high', highContrast: true };
    save.writeSettings(s);
    expect(save.readSettings()).toEqual(s);
    // 旧版本存档没有 quality / highContrast 字段：回落到默认值
    storage.setItem('abyss-dungeon:settings', JSON.stringify({ master: 0.2, sfx: 0, music: 1, shake: false, damageNumbers: false, fullscreen: true }));
    expect(save.readSettings()).toEqual({ master: 0.2, sfx: 0, music: 1, shake: false, damageNumbers: false, fullscreen: true, quality: 'auto', highContrast: false });
    // 非法字段被忽略
    storage.setItem('abyss-dungeon:settings', JSON.stringify({ master: 5, sfx: 'x', shake: 'yes', music: 0.4, quality: 'ultra', highContrast: 'y' }));
    expect(save.readSettings()).toEqual({ ...DEFAULT_SETTINGS, music: 0.4 });
  });

  it('图鉴与成就持久化：读写往返，坏数据回落空表', () => {
    const storage = new MemoryStorage();
    const save = new SaveSystem(storage);
    expect(save.readCodex()).toEqual({ entries: [], achievements: [] });
    save.writeCodex({ entries: ['monster:slime', 'item:whetstone'], achievements: ['first_blood'] });
    expect(save.readCodex()).toEqual({ entries: ['monster:slime', 'item:whetstone'], achievements: ['first_blood'] });
    storage.setItem('abyss-dungeon:codex', '{bad json');
    expect(save.readCodex()).toEqual({ entries: [], achievements: [] });
    storage.setItem('abyss-dungeon:codex', JSON.stringify({ entries: ['a', 5, null], achievements: 'x' }));
    expect(save.readCodex()).toEqual({ entries: ['a'], achievements: [] });
  });

  it('最佳纪录读写', () => {
    const save = new SaveSystem(new MemoryStorage());
    expect(save.readBest()).toEqual({ floor: 0, level: 0, kills: 0, victory: false });
    const b: BestRecord = { floor: 3, level: 12, kills: 88, victory: true };
    save.writeBest(b);
    expect(save.readBest()).toEqual(b);
  });
});
