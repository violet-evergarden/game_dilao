/**
 * 按房间类型与层数规划并生成怪物（ARCHITECTURE 6.4）。
 * 同一房间的种子固定，因此 planRoom 的结果可复现。
 */
import type { IEnemy, IRoom, IWorld } from '../core/contracts';
import { RNG } from '../core/RNG';
import { FLOOR_SPAWN } from '../data/enemies';

// 与 contracts.ts 的 RoomType 一致（contracts 只允许 type 导入）
const ROOM_NORMAL = 1;
const ROOM_ELITE = 3;

/** 同种怪物在单个房间内的最大数量（房间放大 3 倍后从 4 提到 6） */
const MAX_SAME_KIND = 6;
/** 抽取失败（费用超预算或达到同种上限）时最多连续重抽次数 */
const MAX_RETRIES = 20;

/**
 * 按预算与权重抽怪填充到结果里。
 * remaining 为可用预算，counts 记录各怪物已抽数量。
 */
function fillByBudget(
  rng: RNG,
  pool: { id: string; cost: number; weight: number }[],
  remaining: number,
  counts: Record<string, number>,
  out: { defId: string; elite: boolean }[],
): void {
  const startLen = out.length;
  let fails = 0;
  while (remaining > 0 && fails < MAX_RETRIES) {
    const item = rng.weighted(pool, (p) => p.weight);
    const used = counts[item.id] ?? 0;
    if (item.cost > remaining || used >= MAX_SAME_KIND) {
      fails++;
      continue;
    }
    fails = 0;
    counts[item.id] = used + 1;
    remaining -= item.cost;
    out.push({ defId: item.id, elite: false });
  }
  // 至少 1 个：极端情况下从能负担的池子里按权重补一个（都负担不起则取最便宜的）
  if (out.length === startLen && pool.length > 0) {
    let affordable = pool.filter((p) => p.cost <= remaining);
    if (affordable.length === 0) {
      let cheapest = pool[0];
      for (let i = 1; i < pool.length; i++) if (pool[i].cost < cheapest.cost) cheapest = pool[i];
      affordable = [cheapest];
    }
    const pick = rng.weighted(affordable, (p) => p.weight);
    counts[pick.id] = (counts[pick.id] ?? 0) + 1;
    out.push({ defId: pick.id, elite: false });
  }
}

/** 规划房间的刷怪配置。非战斗房间返回空数组。 */
export function planRoom(room: IRoom, floor: number): { defId: string; elite: boolean }[] {
  const result: { defId: string; elite: boolean }[] = [];
  if (room.type !== ROOM_NORMAL && room.type !== ROOM_ELITE) return result;

  const tableIdx = Math.max(0, Math.min(floor, FLOOR_SPAWN.length) - 1);
  const table = FLOOR_SPAWN[tableIdx];
  const rng = new RNG(room.seed);
  const budget = rng.int(table.budgetMin, table.budgetMax);
  const counts: Record<string, number> = {};

  if (room.type === ROOM_ELITE) {
    // 精英：从怪物池按权重抽 1 个精英，再加上预算一半的随从
    const leader = rng.weighted(table.pool, (p) => p.weight);
    result.push({ defId: leader.id, elite: true });
    fillByBudget(rng, table.pool, Math.floor(budget / 2), counts, result);
  } else {
    fillByBudget(rng, table.pool, budget, counts, result);
  }
  return result;
}

/** 在房间内生成规划好的怪物，返回生成的敌人列表。 */
export function spawnRoom(world: IWorld, room: IRoom): IEnemy[] {
  const plan = planRoom(room, world.floor);
  const spawned: IEnemy[] = [];
  for (let i = 0; i < plan.length; i++) {
    const item = plan[i];
    const pt = world.dungeon.randomFloorPoint(room, new RNG(room.seed + i), 4);
    const x = pt ? pt.x : room.centerX;
    const y = pt ? pt.y : room.centerY;
    spawned.push(world.spawnEnemy(item.defId, x, y, room, { elite: item.elite }));
  }
  return spawned;
}
