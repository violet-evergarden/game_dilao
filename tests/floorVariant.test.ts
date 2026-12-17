/**
 * 主题化地板变体权重（V2）单元测试：9 种地板变体齐全、哈希全覆盖、各主题倾向不同。
 */
import { describe, expect, it } from 'vitest';
import { TILE_SPRITES, pickFloorVariant } from '../src/renderer/sprites/tileSprites';

describe('pickFloorVariant 主题化地板变体', () => {
  it('每个主题 0..8 共 9 个地板变体齐全', () => {
    for (const t of [1, 2, 3]) {
      for (let v = 0; v < 9; v++) expect(TILE_SPRITES.some((s) => s.key === `floor_${t}_${v}`), `floor_${t}_${v}`).toBe(true);
    }
  });

  it('哈希 0..255 覆盖全部 9 种变体，各主题倾向不同', () => {
    const counts = new Map<number, number[]>();
    for (const t of [1, 2, 3]) {
      const c = new Array<number>(9).fill(0);
      for (let h = 0; h < 256; h++) c[pickFloorVariant(t, h)]++;
      counts.set(t, c);
      expect(c.every((n) => n > 0), `主题 ${t} 有变体取不到`).toBe(true);
      expect(c.reduce((a, b) => a + b, 0)).toBe(256);
    }
    // 腐朽墓穴（2）的苔藓（7）多于石制地牢（1）；深渊（3）的苔藓最少
    expect(counts.get(2)![7]).toBeGreaterThan(counts.get(1)![7]);
    expect(counts.get(3)![7]).toBeLessThan(counts.get(1)![7]);
    // 深渊（3）的破损（6）多于石制地牢（1）
    expect(counts.get(3)![6]).toBeGreaterThan(counts.get(1)![6]);
  });

  it('哈希取模、未知主题回退到主题 1', () => {
    expect(pickFloorVariant(1, 300)).toBe(pickFloorVariant(1, 0));
    for (let h = 0; h < 20; h++) expect(pickFloorVariant(99, h)).toBe(pickFloorVariant(1, h));
  });
});
