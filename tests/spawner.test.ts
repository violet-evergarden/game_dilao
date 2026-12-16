/**
 * 刷怪规划与生成单元测试（纯逻辑，不依赖 DOM）。
 */
import { describe, expect, it } from 'vitest';
import { RoomType } from '../src/core/contracts';
import type { IRoom } from '../src/core/contracts';
import { RNG } from '../src/core/RNG';
import { FLOOR_SPAWN } from '../src/data/enemies';
import { planRoom, spawnRoom } from '../src/dungeon/EnemySpawner';
import { makeWorld } from './helpers/fakeWorld';

function makeRoom(seed: number, type: number = RoomType.Normal): IRoom {
  return {
    id: 3,
    type,
    x: 10,
    y: 10,
    w: 12,
    h: 10,
    slotX: 0,
    slotY: 0,
    depth: 1,
    neighbors: [],
    doors: [],
    layout: 'open',
    centerX: 256,
    centerY: 200,
    seed,
    cleared: false,
    visited: false,
    active: false,
    contains: () => true,
  } as IRoom;
}

describe('planRoom', () => {
  it('起点 / 宝箱 / 商店 / Boss 房间返回空数组', () => {
    for (const type of [RoomType.Start, RoomType.Treasure, RoomType.Shop, RoomType.Boss]) {
      expect(planRoom(makeRoom(42, type), 2)).toEqual([]);
    }
  });

  it('普通房间遵守预算、数量与同种上限', () => {
    for (let floor = 1; floor <= 3; floor++) {
      const table = FLOOR_SPAWN[Math.min(floor, FLOOR_SPAWN.length) - 1];
      for (let seed = 1; seed <= 40; seed++) {
        const room = makeRoom(seed, RoomType.Normal);
        const plan = planRoom(room, floor);
        expect(plan.length).toBeGreaterThanOrEqual(1);

        const budget = new RNG(room.seed).int(table.budgetMin, table.budgetMax);
        let spent = 0;
        const counts: Record<string, number> = {};
        for (const item of plan) {
          expect(item.elite).toBe(false);
          const entry = table.pool.find((p) => p.id === item.defId);
          expect(entry).toBeDefined();
          spent += entry!.cost;
          counts[item.defId] = (counts[item.defId] ?? 0) + 1;
          expect(counts[item.defId]).toBeLessThanOrEqual(4);
        }
        expect(spent).toBeLessThanOrEqual(budget);
      }
    }
  });

  it('精英房间恰有 1 个精英 + 预算一半的随从', () => {
    for (let floor = 1; floor <= 3; floor++) {
      const table = FLOOR_SPAWN[Math.min(floor, FLOOR_SPAWN.length) - 1];
      for (let seed = 1; seed <= 20; seed++) {
        const room = makeRoom(seed, RoomType.Elite);
        const plan = planRoom(room, floor);
        const elites = plan.filter((p) => p.elite);
        expect(elites).toHaveLength(1);
        expect(table.pool.some((p) => p.id === elites[0].defId)).toBe(true);

        const budget = new RNG(room.seed).int(table.budgetMin, table.budgetMax);
        const minions = plan.filter((p) => !p.elite);
        expect(minions.length).toBeGreaterThanOrEqual(1);
        let cost = 0;
        const counts: Record<string, number> = {};
        for (const item of minions) {
          const entry = table.pool.find((p) => p.id === item.defId)!;
          cost += entry.cost;
          counts[item.defId] = (counts[item.defId] ?? 0) + 1;
          expect(counts[item.defId]).toBeLessThanOrEqual(4);
        }
        expect(cost).toBeLessThanOrEqual(Math.floor(budget / 2));
      }
    }
  });

  it('同一房间两次规划结果相同，超出层数时使用最后一层配置', () => {
    const normal = makeRoom(777, RoomType.Normal);
    expect(planRoom(normal, 2)).toEqual(planRoom(normal, 2));
    const elite = makeRoom(778, RoomType.Elite);
    expect(planRoom(elite, 3)).toEqual(planRoom(elite, 3));

    const plan = planRoom(makeRoom(1, RoomType.Normal), 99);
    for (const item of plan) {
      expect(FLOOR_SPAWN[FLOOR_SPAWN.length - 1].pool.some((p) => p.id === item.defId)).toBe(true);
    }
  });
});

describe('spawnRoom', () => {
  it('按计划数量调用 spawnEnemy，位置在房间内且离门至少 4 格', () => {
    const world = makeWorld({ floor: 2 });
    const room = makeRoom(55, RoomType.Normal);
    const plan = planRoom(room, 2);
    const spawned = spawnRoom(world, room);

    expect(spawned).toHaveLength(plan.length);
    expect(world.logs.spawnEnemy).toHaveLength(plan.length);
    expect(world.logs.floorPoints).toHaveLength(plan.length);
    world.logs.spawnEnemy.forEach((c, i) => {
      expect(c.defId).toBe(plan[i].defId);
      expect(c.opts?.elite ?? false).toBe(plan[i].elite);
      expect(c.room).toBe(room);
      expect(c.x).toBeGreaterThanOrEqual(room.x * 16);
      expect(c.x).toBeLessThan((room.x + room.w) * 16);
      expect(c.y).toBeGreaterThanOrEqual(room.y * 16);
      expect(c.y).toBeLessThan((room.y + room.h) * 16);
    });
    for (const f of world.logs.floorPoints) expect(f.minDoorDist).toBe(4);
  });

  it('精英房间通过 opts.elite 恰好生成 1 个精英', () => {
    const world = makeWorld({ floor: 1 });
    const room = makeRoom(123, RoomType.Elite);
    const plan = planRoom(room, 1);
    const spawned = spawnRoom(world, room);
    expect(spawned).toHaveLength(plan.length);
    expect(world.logs.spawnEnemy.filter((c) => c.opts?.elite === true)).toHaveLength(1);
  });

  it('找不到地板点时回退到房间中心', () => {
    const world = makeWorld({ floor: 1 });
    world.dungeon = { ...world.dungeon, randomFloorPoint: () => null };
    const room = makeRoom(9, RoomType.Normal);
    const plan = planRoom(room, 1);
    const spawned = spawnRoom(world, room);
    expect(spawned).toHaveLength(plan.length);
    for (const c of world.logs.spawnEnemy) {
      expect(c.x).toBe(room.centerX);
      expect(c.y).toBe(room.centerY);
    }
  });
});
