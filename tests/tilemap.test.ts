import { describe, expect, it } from 'vitest';
import { TileType } from '../src/core/contracts';
import { hash2D } from '../src/core/math';
import { TileMap } from '../src/dungeon/TileMap';

describe('TileMap', () => {
  it('构造尺寸、数组长度与初始状态正确', () => {
    const map = new TileMap(10, 8, 123);
    expect(map.width).toBe(10);
    expect(map.height).toBe(8);
    expect(map.tiles.length).toBe(80);
    expect(map.decor.length).toBe(80);
    expect(map.variant.length).toBe(80);
    expect(map.decor.every((v) => v === 0)).toBe(true);
    expect(map.tiles.every((v) => v === 0)).toBe(true);
  });

  it('variant 由 hash2D 确定性生成且范围 0..255', () => {
    const map = new TileMap(16, 12, 777);
    for (let y = 0; y < 12; y++) {
      for (let x = 0; x < 16; x++) {
        const expected = Math.floor(hash2D(x, y, 777) * 256);
        const v = map.variant[map.index(x, y)];
        expect(v).toBe(expected);
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(255);
      }
    }
    const same = new TileMap(16, 12, 777);
    expect(Array.from(same.variant)).toEqual(Array.from(map.variant));
    const other = new TileMap(16, 12, 778);
    expect(Array.from(other.variant)).not.toEqual(Array.from(map.variant));
  });

  it('index / inBounds / get / set 与越界行为', () => {
    const map = new TileMap(10, 8, 1);
    expect(map.index(2, 3)).toBe(32);
    expect(map.inBounds(0, 0)).toBe(true);
    expect(map.inBounds(9, 7)).toBe(true);
    expect(map.inBounds(-1, 0)).toBe(false);
    expect(map.inBounds(10, 0)).toBe(false);
    expect(map.inBounds(0, 8)).toBe(false);

    expect(map.get(1, 1)).toBe(TileType.Void);
    expect(map.get(-1, 1)).toBe(TileType.Void);
    expect(map.get(10, 1)).toBe(TileType.Void);
    expect(map.get(1, 20)).toBe(TileType.Void);

    map.set(1, 1, TileType.Floor);
    expect(map.get(1, 1)).toBe(TileType.Floor);
    map.set(1, 1, TileType.Wall);
    expect(map.get(1, 1)).toBe(TileType.Wall);
    // 越界 set 不抛异常也不改变任何瓦片
    expect(() => map.set(-1, 0, TileType.Floor)).not.toThrow();
    expect(() => map.set(10, 10, TileType.Floor)).not.toThrow();
    expect(map.get(-1, 0)).toBe(TileType.Void);
  });

  it('isSolid 规则正确（含越界返回 true）', () => {
    const map = new TileMap(8, 8, 2);
    const cases: [TileType, boolean][] = [
      [TileType.Void, true],
      [TileType.Floor, false],
      [TileType.Wall, true],
      [TileType.Door, false],
      [TileType.Pillar, true],
      [TileType.Pit, true],
      [TileType.DoorLocked, true],
    ];
    cases.forEach(([type, solid], i) => {
      map.set(i, 0, type);
      expect(map.isSolid(i, 0)).toBe(solid);
    });
    expect(map.isSolid(-1, 0)).toBe(true);
    expect(map.isSolid(0, -1)).toBe(true);
    expect(map.isSolid(8, 0)).toBe(true);
    expect(map.isSolid(0, 8)).toBe(true);
  });

  it('blocksShot 规则正确（深坑不挡、门不挡、越界返回 true）', () => {
    const map = new TileMap(8, 8, 3);
    const cases: [TileType, boolean][] = [
      [TileType.Void, true],
      [TileType.Floor, false],
      [TileType.Wall, true],
      [TileType.Door, false],
      [TileType.Pillar, true],
      [TileType.Pit, false],
      [TileType.DoorLocked, true],
    ];
    cases.forEach(([type, blocks], i) => {
      map.set(i, 0, type);
      expect(map.blocksShot(i, 0)).toBe(blocks);
    });
    expect(map.blocksShot(-1, 0)).toBe(true);
    expect(map.blocksShot(0, -1)).toBe(true);
    expect(map.blocksShot(8, 0)).toBe(true);
    expect(map.blocksShot(0, 8)).toBe(true);
  });
});
