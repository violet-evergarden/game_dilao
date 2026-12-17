/**
 * 楼层主题表（V3）单元测试：三层配色 / 辉光 / Boss 氛围各不相同，环境粒子取样始终在屏幕内且确定可复现。
 */
import { describe, expect, it } from 'vitest';
import { LOGICAL_H, LOGICAL_W, RoomType } from '../src/core/contracts';
import { MAX_DUST, floorTheme, motifTint, roomAmbient, sampleDust } from '../src/renderer/floorTheme';

describe('楼层主题表（V3）', () => {
  it('三层主题齐全，夜色 / 玩家辉光 / Boss 场地色 / 粒子彼此不同', () => {
    const t1 = floorTheme(1);
    const t2 = floorTheme(2);
    const t3 = floorTheme(3);
    expect(new Set([t1.ambient, t2.ambient, t3.ambient]).size).toBe(3);
    expect(new Set([t1.playerGlow, t2.playerGlow, t3.playerGlow]).size).toBe(3);
    expect(new Set([t1.bossAmbient, t2.bossAmbient, t3.bossAmbient]).size).toBe(3);
    for (const t of [t1, t2, t3]) {
      expect(t.dust.count).toBeGreaterThan(8);
      expect(t.dust.count).toBeLessThanOrEqual(MAX_DUST);
      expect(t.dust.colors.length).toBeGreaterThan(0);
      expect(t.vignette).toBeGreaterThan(0.4);
      expect(t.vignette).toBeLessThan(0.9);
    }
    expect(floorTheme(99)).toBe(t1);
  });

  it('环境粒子漂移方向区分主题：1 层缓落尘埃、2 层上浮磷火、3 层火星上升更快', () => {
    expect(floorTheme(1).dust.drift).toBeGreaterThan(0);
    expect(floorTheme(2).dust.drift).toBeLessThan(0);
    expect(floorTheme(3).dust.drift).toBeLessThan(floorTheme(2).dust.drift);
    const out = { x: 0, y: 0, a: 0, c: 0 };
    for (const f of [1, 2, 3]) {
      const th = floorTheme(f);
      for (let t = 0; t < 40; t += 0.37) {
        for (let i = 0; i < th.dust.count; i++) {
          sampleDust(th, i, t, out);
          expect(out.x).toBeGreaterThanOrEqual(0);
          expect(out.x).toBeLessThan(LOGICAL_W);
          expect(out.y).toBeGreaterThanOrEqual(0);
          expect(out.y).toBeLessThan(LOGICAL_H);
          expect(out.a).toBeGreaterThan(0);
          expect(out.c).toBeGreaterThanOrEqual(0);
          expect(out.c).toBeLessThan(th.dust.colors.length);
        }
      }
    }
  });

  it('同一时刻同一粒子取样确定，不同时刻位置不同', () => {
    const th = floorTheme(2);
    const a = { x: 0, y: 0, a: 0, c: 0 };
    const b = { x: 0, y: 0, a: 0, c: 0 };
    sampleDust(th, 3, 5, a);
    sampleDust(th, 3, 5, b);
    expect(a).toEqual(b);
    const c = { x: 0, y: 0, a: 0, c: 0 };
    sampleDust(th, 3, 5.5, c);
    expect(c.x === a.x && c.y === a.y).toBe(false);
  });

  it('房间氛围：Boss 房用该层 Boss 场地色，商店偏暖，其余用楼层默认夜色', () => {
    const th = floorTheme(1);
    expect(roomAmbient(th, RoomType.Boss)).toBe(th.bossAmbient);
    expect(roomAmbient(th, RoomType.Shop)).not.toBe(th.ambient);
    expect(roomAmbient(th, RoomType.Elite)).toBe('rgba(22, 10, 16, 0.50)');
    expect(roomAmbient(th, RoomType.Elite)).not.toBe(th.ambient);
    expect(roomAmbient(th, RoomType.Normal)).toBe(th.ambient);
    expect(roomAmbient(th, null)).toBe(th.ambient);
  });

  it('房间修饰染色：五种修饰各有色调，未定义 / 未知返回 null', () => {
    for (const m of ['hidden', 'cursed', 'challenge', 'rest', 'teleport']) expect(motifTint(m)).not.toBeNull();
    expect(motifTint(undefined)).toBeNull();
    expect(motifTint('other')).toBeNull();
  });
});
