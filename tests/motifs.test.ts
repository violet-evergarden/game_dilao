/**
 * 第 8 批 G2 测试：诅咒房 / 挑战房修饰的生成、刷怪规划与可复现性。
 */
import { describe, expect, it } from 'vitest';
import { generate } from '../src/dungeon/DungeonGenerator';
import { CHALLENGE_WAVES, planChallengeWave, planRoom } from '../src/dungeon/EnemySpawner';
import type { IRoom } from '../src/core/contracts';

describe('诅咒房 / 挑战房修饰（G2）', () => {
  it('按种子确定性分配修饰，只落在深度 ≥ 2 的普通房，各至多一间且互不重叠', () => {
    for (const floor of [1, 2, 3]) {
      const d = generate(12345, floor);
      const modded = d.rooms.filter((r) => r.motif);
      const cursed = modded.filter((r) => r.motif === 'cursed');
      const challenge = modded.filter((r) => r.motif === 'challenge');
      expect(cursed.length).toBeLessThanOrEqual(1);
      expect(challenge.length).toBeLessThanOrEqual(1);
      for (const r of modded) {
        expect(r.type, `${floor}/${r.id}`).toBe(1);
        if (r.motif === 'hidden') {
          // 隐藏房是普通叶子房（只有一扇门，便于封门）
          expect(r.neighbors.length, `${floor}/${r.id}`).toBe(1);
          expect(r.depth, `${floor}/${r.id}`).toBeGreaterThanOrEqual(1);
        } else {
          expect(r.depth, `${floor}/${r.id}`).toBeGreaterThanOrEqual(2);
        }
      }
      // 各种修饰互不重叠
      const ids = modded.map((r) => r.id);
      expect(new Set(ids).size).toBe(ids.length);
      expect(modded.filter((r) => r.motif === 'rest').length).toBeLessThanOrEqual(1);
      if (cursed.length === 1 && challenge.length === 1) expect(cursed[0].id).not.toBe(challenge[0].id);
      const again = generate(12345, floor);
      expect(again.rooms.map((r) => r.motif ?? '')).toEqual(d.rooms.map((r) => r.motif ?? ''));
    }
  });

  it('挑战房不预生成怪物；按波次生成、同种子可复现，第三波带 1 只精英', () => {
    const room = { type: 1, seed: 777, motif: 'challenge' } as unknown as IRoom;
    expect(planRoom(room, 2)).toEqual([]);
    // 隐藏房 / 休息房同样没有怪物
    expect(planRoom({ type: 1, seed: 777, motif: 'hidden' } as unknown as IRoom, 2)).toEqual([]);
    expect(planRoom({ type: 1, seed: 777, motif: 'rest' } as unknown as IRoom, 2)).toEqual([]);
    const w1 = planChallengeWave(room, 2, 1);
    const w2 = planChallengeWave(room, 2, 2);
    const w3 = planChallengeWave(room, 2, 3);
    expect(w1.length).toBeGreaterThan(0);
    expect(w2.length).toBeGreaterThanOrEqual(w1.length);
    expect(w3.filter((x) => x.elite)).toHaveLength(1);
    expect(w1.some((x) => x.elite)).toBe(false);
    expect(planChallengeWave(room, 2, 1)).toEqual(w1);
    expect(CHALLENGE_WAVES).toBe(3);
  });

  it('诅咒房刷怪预算放大 1.4 倍：同种子下怪物数不少于普通房', () => {
    const base = { type: 1, seed: 4242 } as unknown as IRoom;
    const cursed = { type: 1, seed: 4242, motif: 'cursed' } as unknown as IRoom;
    const b = planRoom(base, 2);
    const c = planRoom(cursed, 2);
    expect(b.length).toBeGreaterThan(0);
    expect(c.length).toBeGreaterThanOrEqual(b.length);
  });
});
