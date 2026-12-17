import { describe, expect, it } from 'vitest';
import { RoomType, TILE, TileType } from '../src/core/contracts';
import type { IDungeon, IRoom } from '../src/core/contracts';
import { RNG } from '../src/core/RNG';
import { generate } from '../src/dungeon/DungeonGenerator';
import { TileMap } from '../src/dungeon/TileMap';

const W = 384;
const H = 300;
const DIRS: [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

function floodFrom(d: IDungeon, sx: number, sy: number): Uint8Array {
  const map = d.tileMap;
  const vis = new Uint8Array(d.width * d.height);
  if (!map.inBounds(sx, sy) || map.isSolid(sx, sy)) return vis;
  const start = sy * d.width + sx;
  const stack: number[] = [start];
  vis[start] = 1;
  while (stack.length > 0) {
    const cur = stack.pop() as number;
    const x = cur % d.width;
    const y = Math.floor(cur / d.width);
    if (x > 0 && !vis[cur - 1] && !map.isSolid(x - 1, y)) {
      vis[cur - 1] = 1;
      stack.push(cur - 1);
    }
    if (x < d.width - 1 && !vis[cur + 1] && !map.isSolid(x + 1, y)) {
      vis[cur + 1] = 1;
      stack.push(cur + 1);
    }
    if (y > 0 && !vis[cur - d.width] && !map.isSolid(x, y - 1)) {
      vis[cur - d.width] = 1;
      stack.push(cur - d.width);
    }
    if (y < d.height - 1 && !vis[cur + d.width] && !map.isSolid(x, y + 1)) {
      vis[cur + d.width] = 1;
      stack.push(cur + d.width);
    }
  }
  return vis;
}

function innerDoorTiles(d: IDungeon, room: IRoom): [number, number][] {
  const out: [number, number][] = [];
  for (const door of room.doors) {
    for (const ti of door.tiles) {
      const tx = ti % d.width;
      const ty = Math.floor(ti / d.width);
      for (const [dx, dy] of DIRS) {
        const nx = tx + dx;
        const ny = ty + dy;
        if (room.contains(nx, ny)) out.push([nx, ny]);
      }
    }
  }
  return out;
}

function validateDungeon(d: IDungeon, floor: number, label: string, checkRoomCount = true): void {
  const map = d.tileMap;
  const range: [number, number] = floor <= 1 ? [8, 10] : floor === 2 ? [10, 12] : [12, 15];
  expect(d.width, label).toBe(W);
  expect(d.height, label).toBe(H);
  if (checkRoomCount) {
    expect(d.rooms.length, label).toBeGreaterThanOrEqual(range[0]);
    expect(d.rooms.length, label).toBeLessThanOrEqual(range[1]);
  }

  const counts = new Array<number>(6).fill(0);
  for (let i = 0; i < d.rooms.length; i++) {
    const r = d.rooms[i];
    expect(r.id, label).toBe(i);
    counts[r.type]++;
    // cleared 初始值：Start / Treasure / Shop 为 true，其余 false
    const nonCombat =
      r.type === RoomType.Start || r.type === RoomType.Treasure || r.type === RoomType.Shop;
    expect(r.cleared, label).toBe(nonCombat);
    expect(r.visited, label).toBe(false);
    expect(r.active, label).toBe(false);
    // 含墙外框在地图内
    expect(r.x - 1, label).toBeGreaterThanOrEqual(0);
    expect(r.y - 1, label).toBeGreaterThanOrEqual(0);
    expect(r.x + r.w, label).toBeLessThan(d.width);
    expect(r.y + r.h, label).toBeLessThan(d.height);
    // 门数 = 邻居数
    expect(r.doors.length, label).toBe(r.neighbors.length);
    for (const nb of r.neighbors) {
      expect(d.rooms[nb], label).toBeDefined();
      expect(d.rooms[nb].neighbors, label).toContain(r.id);
    }
    // roomAt 与 contains 一致
    const cx = Math.floor(r.centerX / TILE);
    const cy = Math.floor(r.centerY / TILE);
    expect(r.contains(cx, cy), label).toBe(true);
    expect(d.roomAt(cx, cy), label).toBe(r);
    expect(d.roomById(r.id), label).toBe(r);
  }

  // 五种类型齐全（六种枚举都出现），起点 / Boss 各 1 个
  for (let t = 0; t < 6; t++) expect(counts[t], label).toBeGreaterThan(0);
  expect(counts[RoomType.Start], label).toBe(1);
  expect(counts[RoomType.Boss], label).toBe(1);
  expect(d.startRoom.id, label).toBe(0);
  expect(d.startRoom.type, label).toBe(RoomType.Start);
  expect(d.bossRoom.type, label).toBe(RoomType.Boss);
  expect(d.startRoom.layout, label).toBe('open');

  // Boss 是叶子且深度最大
  expect(d.bossRoom.neighbors.length, label).toBe(1);
  const maxDepth = Math.max(...d.rooms.map((r) => r.depth));
  expect(d.bossRoom.depth, label).toBe(maxDepth);

  // 房间（含墙）互不重叠
  for (let i = 0; i < d.rooms.length; i++) {
    const a = d.rooms[i];
    for (let j = i + 1; j < d.rooms.length; j++) {
      const b = d.rooms[j];
      const overlapX = a.x - 1 <= b.x + b.w && b.x - 1 <= a.x + a.w;
      const overlapY = a.y - 1 <= b.y + b.h && b.y - 1 <= a.y + a.h;
      expect(overlapX && overlapY, label).toBe(false);
    }
  }

  // 门与房间内部
  const layoutNames = new Set(['open', 'pillars', 'blocks', 'cross', 'ring', 'pits', 'corners', 'lanes', 'platform']);
  for (const r of d.rooms) {
    expect(layoutNames.has(r.layout), label).toBe(true);
    // 门瓦片、门内侧地板
    for (const door of r.doors) {
      expect(door.locked, label).toBe(false);
      expect(door.roomId, label).toBe(r.id);
      expect(door.tiles.length, label).toBe(2);
      expect(d.rooms[door.targetRoomId], label).toBeDefined();
      expect(r.neighbors, label).toContain(door.targetRoomId);
      let inner = 0;
      for (const ti of door.tiles) {
        const tx = ti % d.width;
        const ty = Math.floor(ti / d.width);
        expect(map.get(tx, ty), label).toBe(TileType.Door);
        for (const [dx, dy] of DIRS) {
          const nx = tx + dx;
          const ny = ty + dy;
          if (r.contains(nx, ny)) {
            inner++;
            expect(map.get(nx, ny), label).toBe(TileType.Floor);
          }
        }
      }
      expect(inner, label).toBeGreaterThanOrEqual(2);
    }

    // 内部瓦片类型、障碍上限、可走格连通
    let walkable = 0;
    let obstacles = 0;
    let first = -1;
    for (let ly = 0; ly < r.h; ly++) {
      for (let lx = 0; lx < r.w; lx++) {
        const t = map.get(r.x + lx, r.y + ly);
        if (t === TileType.Floor) {
          walkable++;
          if (first < 0) first = ly * r.w + lx;
        } else if (t === TileType.Pillar || t === TileType.Pit) {
          obstacles++;
        } else {
          throw new Error(`${label}: 房间内部出现非法瓦片类型 ${t}`);
        }
      }
    }
    expect(obstacles, label).toBeLessThanOrEqual(Math.floor(r.w * r.h * 0.12));
    expect(walkable, label).toBeGreaterThan(0);
    const seen = new Uint8Array(r.w * r.h);
    const stack: number[] = [first];
    seen[first] = 1;
    let reached = 0;
    while (stack.length > 0) {
      const cur = stack.pop() as number;
      reached++;
      const lx = cur % r.w;
      const ly = Math.floor(cur / r.w);
      if (lx > 0 && !seen[cur - 1] && map.get(r.x + lx - 1, r.y + ly) === TileType.Floor) {
        seen[cur - 1] = 1;
        stack.push(cur - 1);
      }
      if (lx < r.w - 1 && !seen[cur + 1] && map.get(r.x + lx + 1, r.y + ly) === TileType.Floor) {
        seen[cur + 1] = 1;
        stack.push(cur + 1);
      }
      if (ly > 0 && !seen[cur - r.w] && map.get(r.x + lx, r.y + ly - 1) === TileType.Floor) {
        seen[cur - r.w] = 1;
        stack.push(cur - r.w);
      }
      if (ly < r.h - 1 && !seen[cur + r.w] && map.get(r.x + lx, r.y + ly + 1) === TileType.Floor) {
        seen[cur + r.w] = 1;
        stack.push(cur + r.w);
      }
    }
    expect(reached, label).toBe(walkable);
  }

  // 从起点房间中心对可走瓦片洪泛：到达每个房间中心、每扇门、每条走廊
  const stx = Math.floor(d.startRoom.centerX / TILE);
  const sty = Math.floor(d.startRoom.centerY / TILE);
  expect(d.startRoom.contains(stx, sty), label).toBe(true);
  expect(map.isSolid(stx, sty), label).toBe(false);
  const reach = floodFrom(d, stx, sty);
  for (const r of d.rooms) {
    const cx = Math.floor(r.centerX / TILE);
    const cy = Math.floor(r.centerY / TILE);
    expect(map.get(cx, cy), label).toBe(TileType.Floor);
    expect(reach[cy * d.width + cx], label).toBe(1);
    for (const door of r.doors) {
      for (const ti of door.tiles) expect(reach[ti], label).toBe(1);
    }
  }
  for (const cor of d.corridors) {
    for (const ti of cor.tiles) {
      expect(map.get(ti % d.width, Math.floor(ti / d.width)), label).toBe(TileType.Floor);
      expect(reach[ti], label).toBe(1);
    }
  }

  // 装饰：普通装饰只在 Floor 上；火把（20）只在下方是 Floor 的墙上
  const mapData = d.tileMap as TileMap;
  expect(mapData.decor.length).toBe(W * H);
  for (let ty = 0; ty < d.height; ty++) {
    for (let tx = 0; tx < d.width; tx++) {
      const dec = mapData.decor[ty * d.width + tx];
      if (dec === 0) continue;
      const t = map.get(tx, ty);
      if (dec === 20) {
        expect(t, label).toBe(TileType.Wall);
        expect(map.get(tx, ty + 1), label).toBe(TileType.Floor);
      } else {
        expect(dec, label).toBeGreaterThanOrEqual(1);
        expect(dec, label).toBeLessThanOrEqual(10);
        expect(t, label).toBe(TileType.Floor);
      }
    }
  }
}

describe('DungeonGenerator 结构约束', () => {
  it('种子 1～60 × 第 1～3 层满足全部布局、连通性与装饰约束', () => {
    for (let seed = 1; seed <= 60; seed++) {
      for (let floor = 1; floor <= 3; floor++) {
        const d = generate(seed, floor);
        validateDungeon(d, floor, `seed=${seed} floor=${floor}`);
      }
    }
  }, 120000);

  it('确定性：同一种子同层结果完全一致，不同层结果不同', () => {
    const a = generate(11, 2);
    const b = generate(11, 2);
    const ma = a.tileMap as TileMap;
    const mb = b.tileMap as TileMap;
    expect(Array.from(ma.tiles)).toEqual(Array.from(mb.tiles));
    expect(Array.from(ma.decor)).toEqual(Array.from(mb.decor));
    expect(Array.from(ma.variant)).toEqual(Array.from(mb.variant));
    expect(a.rooms.map((r) => [r.id, r.type, r.x, r.y, r.w, r.h, r.depth, r.layout])).toEqual(
      b.rooms.map((r) => [r.id, r.type, r.x, r.y, r.w, r.h, r.depth, r.layout])
    );
    expect(a.corridors.map((c) => [c.fromRoom, c.toRoom, c.tiles])).toEqual(
      b.corridors.map((c) => [c.fromRoom, c.toRoom, c.tiles])
    );
    expect(a.rooms.map((r) => r.doors.map((dr) => [dr.tiles, dr.vertical, dr.roomId, dr.targetRoomId]))).toEqual(
      b.rooms.map((r) => r.doors.map((dr) => [dr.tiles, dr.vertical, dr.roomId, dr.targetRoomId]))
    );

    const c = generate(11, 3);
    const mc = c.tileMap as TileMap;
    expect(Array.from(mc.tiles)).not.toEqual(Array.from(ma.tiles));
  });

  it('第 3 层以上按第 3 层处理', () => {
    const a = generate(5, 3);
    const b = generate(5, 4);
    expect(b.floor).toBe(3);
    expect(Array.from((a.tileMap as TileMap).tiles)).toEqual(Array.from((b.tileMap as TileMap).tiles));
  });
});

describe('Dungeon 方法', () => {
  it('setRoomLocked 切换门的 locked 与瓦片类型', () => {
    const d = generate(3, 1);
    const room = d.rooms.find((r) => r.doors.length > 0) as IRoom;
    expect(room).toBeDefined();
    d.setRoomLocked(room, true);
    for (const door of room.doors) {
      expect(door.locked).toBe(true);
      for (const ti of door.tiles) {
        const tx = ti % d.width;
        const ty = Math.floor(ti / d.width);
        expect(d.tileMap.get(tx, ty)).toBe(TileType.DoorLocked);
        expect(d.tileMap.isSolid(tx, ty)).toBe(true);
        expect(d.tileMap.blocksShot(tx, ty)).toBe(true);
      }
    }
    d.setRoomLocked(room, false);
    for (const door of room.doors) {
      expect(door.locked).toBe(false);
      for (const ti of door.tiles) {
        const tx = ti % d.width;
        const ty = Math.floor(ti / d.width);
        expect(d.tileMap.get(tx, ty)).toBe(TileType.Door);
        expect(d.tileMap.isSolid(tx, ty)).toBe(false);
        expect(d.tileMap.blocksShot(tx, ty)).toBe(false);
      }
    }
  });

  it('roomAt 仅在房间内部返回房间，门与走廊与外部返回 null', () => {
    const d = generate(8, 1);
    for (const r of d.rooms) {
      expect(d.roomAt(r.x, r.y)).toBe(r);
      expect(d.roomAt(r.x + r.w - 1, r.y + r.h - 1)).toBe(r);
      expect(d.roomAt(r.x - 1, r.y)).toBeNull(); // 左墙
      expect(d.roomAt(r.x + r.w, r.y)).toBeNull(); // 右墙
      expect(d.roomAt(r.x, r.y - 1)).toBeNull(); // 上墙
      expect(d.roomAt(r.x, r.y + r.h)).toBeNull(); // 下墙
      for (const door of r.doors) {
        for (const ti of door.tiles) {
          expect(d.roomAt(ti % d.width, Math.floor(ti / d.width))).toBeNull();
        }
      }
    }
    for (const cor of d.corridors) {
      const ti = cor.tiles[0];
      expect(d.roomAt(ti % d.width, Math.floor(ti / d.width))).toBeNull();
    }
    expect(d.roomAt(-1, -1)).toBeNull();
  });

  it('randomFloorPoint 返回房间地板中心坐标并满足离门最小切比雪夫距离', () => {
    const d = generate(13, 2);
    const rng = new RNG(987654321);
    for (const room of d.rooms) {
      const p = d.randomFloorPoint(room, rng, 0);
      expect(p).not.toBeNull();
      if (!p) continue;
      const tx = Math.floor(p.x / TILE);
      const ty = Math.floor(p.y / TILE);
      expect(p.x).toBe((tx + 0.5) * TILE);
      expect(p.y).toBe((ty + 0.5) * TILE);
      expect(room.contains(tx, ty)).toBe(true);
      expect(d.tileMap.get(tx, ty)).toBe(TileType.Floor);

      for (const minDoorDist of [1, 2, 4]) {
        const q = d.randomFloorPoint(room, rng, minDoorDist);
        if (!q) continue;
        const qx = Math.floor(q.x / TILE);
        const qy = Math.floor(q.y / TILE);
        expect(room.contains(qx, qy)).toBe(true);
        expect(d.tileMap.get(qx, qy)).toBe(TileType.Floor);
        for (const [ix, iy] of innerDoorTiles(d, room)) {
          const cheb = Math.max(Math.abs(qx - ix), Math.abs(qy - iy));
          expect(cheb).toBeGreaterThanOrEqual(minDoorDist);
        }
      }
    }
    // 距离要求极大时，40 次内找不到返回 null
    expect(d.randomFloorPoint(d.startRoom, rng, 100)).toBeNull();
  });

  it('generate(seed, floor, 0) 直接走兜底布局且合法', () => {
    const expected = [
      RoomType.Start,
      RoomType.Normal,
      RoomType.Normal,
      RoomType.Treasure,
      RoomType.Elite,
      RoomType.Normal,
      RoomType.Shop,
      RoomType.Boss,
    ];
    for (let floor = 1; floor <= 3; floor++) {
      const d = generate(7, floor, 0);
      expect(d.rooms.length).toBe(8);
      expect(d.rooms.map((r) => r.type)).toEqual(expected);
      expect(d.rooms.every((r) => r.layout === 'open')).toBe(true);
      validateDungeon(d, floor, `fallback seed=7 floor=${floor}`, false);
    }
    // 兜底布局确定性
    const a = generate(9, 2, 0);
    const b = generate(9, 2, 0);
    expect(Array.from((a.tileMap as TileMap).tiles)).toEqual(Array.from((b.tileMap as TileMap).tiles));
  });

  it('300 个种子 × 3 层全部不抛异常且基本合法', () => {
    for (let seed = 1000; seed < 1300; seed++) {
      for (let floor = 1; floor <= 3; floor++) {
        let d: IDungeon;
        try {
          d = generate(seed, floor);
        } catch (e) {
          throw new Error(`seed=${seed} floor=${floor} 抛出异常: ${String(e)}`);
        }
        expect(d.rooms.length).toBeGreaterThanOrEqual(8);
        expect(d.rooms.length).toBeLessThanOrEqual(15);
        expect(d.rooms.filter((r) => r.type === RoomType.Start).length).toBe(1);
        expect(d.rooms.filter((r) => r.type === RoomType.Boss).length).toBe(1);
        expect(d.rooms.some((r) => r.type === RoomType.Normal)).toBe(true);
        expect(d.rooms.some((r) => r.type === RoomType.Treasure)).toBe(true);
        expect(d.rooms.some((r) => r.type === RoomType.Elite)).toBe(true);
        expect(d.rooms.some((r) => r.type === RoomType.Shop)).toBe(true);
        expect(d.bossRoom.neighbors.length).toBe(1);
        expect(d.startRoom.id).toBe(0);
        expect(d.startRoom.layout).toBe('open');
      }
    }
  }, 120000);
});
