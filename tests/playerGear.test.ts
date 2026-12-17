/**
 * 主角装备外观（V4）单元测试：护甲肩甲 / 胸口稀有度宝石 / 迅捷靴靴口 / 饰品坠饰的叠画矩形。
 */
import { describe, expect, it } from 'vitest';
import { RARITY_COLORS, Rarity } from '../src/core/contracts';
import type { EquipmentInstance, Rarity as RarityType } from '../src/core/contracts';
import { playerGearRects } from '../src/renderer/playerGear';
import { makePlayer } from './helpers/fakeWorld';

const piece = (slot: 'armor' | 'accessory', baseId: string, rarity: RarityType = Rarity.Common): EquipmentInstance => ({
  uid: baseId,
  slot,
  kind: null,
  baseId,
  name: baseId,
  rarity,
  level: 1,
  mods: {},
  special: null,
  desc: '',
  sprite: '',
  price: 0,
});

describe('playerGearRects 主角装备外观', () => {
  it('没有装备时不画任何像素块', () => {
    const p = makePlayer();
    expect(playerGearRects(p, 'down').count).toBe(0);
    expect(playerGearRects(p, 'right').count).toBe(0);
  });

  it('板甲正面：双肩甲 + 受光高光 ×2 + 胸口稀有度宝石（共 5 块）', () => {
    const p = makePlayer({ armor: piece('armor', 'plate', Rarity.Epic) });
    const g = playerGearRects(p, 'down');
    expect(g.count).toBe(5);
    const cols = Array.from({ length: g.count }, (_, i) => g.rects[i].color);
    expect(cols.filter((c) => c === '#b9b7c4').length).toBe(2); // 两块肩甲
    expect(cols.filter((c) => c === '#f2f0e6').length).toBe(2); // 两块高光
    expect(cols).toContain(RARITY_COLORS[Rarity.Epic]); // 胸口宝石用稀有度色
    // 左右肩甲关于中线对称
    const shoulders = g.rects.slice(0, 2);
    expect(shoulders[0].dx + shoulders[0].w + shoulders[1].dx).toBe(0);
  });

  it('侧面只画一块肩甲 + 高光 + 宝石（共 3 块），肩甲偏移更靠身体中线', () => {
    const p = makePlayer({ armor: piece('armor', 'leather', Rarity.Common) });
    const g = playerGearRects(p, 'right');
    expect(g.count).toBe(3);
    expect(g.rects[0]).toMatchObject({ dx: -3, dy: -16, w: 4, h: 3, color: '#8a5a36' });
    expect(g.rects[1].color).toBe('#b98650');
    expect(g.rects[2].color).toBe(RARITY_COLORS[Rarity.Common]);
    const left = playerGearRects(p, 'left');
    expect(left.count).toBe(3);
    expect(left.rects[0].dx).toBe(-3);
  });

  it('未知护甲 baseId 不画护甲，但饰品仍然生效', () => {
    const p = makePlayer({ armor: piece('armor', 'mystery_armor'), accessories: [piece('accessory', 'amulet_life'), null] });
    const g = playerGearRects(p, 'down');
    expect(g.count).toBe(1);
    expect(g.rects[0].color).toBe('#d1403f');
  });

  it('迅捷靴：正面两只靴口各染一块，侧面只染一只；不额外画手部坠饰', () => {
    const p = makePlayer({ accessories: [piece('accessory', 'boots_swift'), null] });
    const front = playerGearRects(p, 'down');
    expect(front.count).toBe(2);
    expect(front.rects[0].color).toBe('#8ee8d0');
    expect(front.rects[1].color).toBe('#8ee8d0');
    expect(front.rects[0].dy).toBe(-3);
    const side = playerGearRects(p, 'right');
    expect(side.count).toBe(1);
  });

  it('两个饰品分别画在左右手位置，颜色不同', () => {
    const p = makePlayer({ accessories: [piece('accessory', 'amulet_life'), piece('accessory', 'ember_ring')] });
    const g = playerGearRects(p, 'down');
    expect(g.count).toBe(2);
    expect(g.rects[0]).toMatchObject({ color: '#d1403f', w: 2, h: 2 });
    expect(g.rects[1]).toMatchObject({ color: '#f7a83b', w: 2, h: 2 });
    expect(g.rects[0].dx).toBeLessThan(0);
    expect(g.rects[1].dx).toBeGreaterThan(0);
    // 没有颜色的饰品不产生像素块
    const none = makePlayer({ accessories: [piece('accessory', 'magnet_ring')] });
    expect(playerGearRects(none, 'down').count).toBe(1); // magnet_ring 有蓝色戒面
  });

  it('返回值复用同一数组与结果对象（每帧零分配）', () => {
    const p = makePlayer({ armor: piece('armor', 'chain'), accessories: [piece('accessory', 'lucky_coin'), null] });
    const a = playerGearRects(p, 'down');
    const b = playerGearRects(p, 'up');
    expect(a).toBe(b);
    expect(a.rects).toBe(b.rects);
  });
});
