/**
 * 地牢随机生成（规范 6.1 / 6.2）。
 *
 * generate(seed, floor) 是纯函数：同一 (seed, floor) 永远得到同一张地图。
 * 只使用 new RNG(hashInt(...))，绝不使用 Math.random / Date。
 * 任何异常、重试耗尽都会回退到固定的 8 房间直线兜底布局，绝不抛异常或死循环。
 */
import type { IDungeon, IRng, IRoom, RoomType, TileType, Vec2 } from '../core/contracts';
import { RNG } from '../core/RNG';
import { hash2D, hashInt } from '../core/math';
import { TileMap, TILE_SIZE, T } from './TileMap';
import { Room, Door, ROOM_TYPE } from './Room';
import { Corridor } from './Corridor';
import { applyLayout } from './RoomLayouts';

// 房间尺寸整体放大到原来的 3 倍（线性），槽位与地图同步放大
const MAP_W = 384;
const MAP_H = 300;
const SLOT_W = 54;
const SLOT_H = 42;
const SLOT_COLS = 7;
const SLOT_ROWS = 7;
const SLOT_MARGIN = 3;
const SLOT_CENTER = 3;
/** 房间放大倍数（相对原始 9~15 × 7~11 格的设计） */
const ROOM_SCALE = 3;
const DEFAULT_MAX_ATTEMPTS = 50;
const TORCH_DECOR = 20;
const DIRS: readonly (readonly [number, number])[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

interface GrowthNode {
  id: number;
  slotX: number;
  slotY: number;
  parent: number;
  depth: number;
  neighbors: number[];
  type: number;
  w: number;
  h: number;
  x: number;
  y: number;
  seed: number;
}

interface EdgeResult {
  tiles: number[];
  aDoorTiles: number[];
  bDoorTiles: number[];
}

function effectiveFloor(floor: number): number {
  const f = Math.floor(floor);
  if (!(f >= 1)) return 1;
  return f > 3 ? 3 : f;
}

function roomRange(floor: number): [number, number] {
  if (floor <= 1) return [8, 10];
  if (floor === 2) return [10, 12];
  return [12, 15];
}

// ------------------------------------------------------------
// 步骤 1：在 7×7 槽位上生长房间树
// ------------------------------------------------------------

function growTree(rng: IRng, target: number): GrowthNode[] {
  const nodes: GrowthNode[] = [];
  const occ = new Int16Array(SLOT_COLS * SLOT_ROWS).fill(-1);
  nodes.push({
    id: 0,
    slotX: SLOT_CENTER,
    slotY: SLOT_CENTER,
    parent: -1,
    depth: 0,
    neighbors: [],
    type: ROOM_TYPE.Normal,
    w: 0,
    h: 0,
    x: 0,
    y: 0,
    seed: 0,
  });
  occ[SLOT_CENTER * SLOT_COLS + SLOT_CENTER] = 0;

  while (nodes.length < target) {
    const cand = new Map<number, { sx: number; sy: number; parent: number; adj: number }>();
    for (const p of nodes) {
      for (const [dx, dy] of DIRS) {
        const sx = p.slotX + dx;
        const sy = p.slotY + dy;
        if (sx < 0 || sy < 0 || sx >= SLOT_COLS || sy >= SLOT_ROWS) continue;
        if (occ[sy * SLOT_COLS + sx] >= 0) continue;
        let adj = 0;
        for (const [ax, ay] of DIRS) {
          const nx = sx + ax;
          const ny = sy + ay;
          if (nx < 0 || ny < 0 || nx >= SLOT_COLS || ny >= SLOT_ROWS) continue;
          if (occ[ny * SLOT_COLS + nx] >= 0) adj++;
        }
        // 与 3 个以上（4 个）房间相邻的槽位跳过
        if (adj >= 4) continue;
        const key = sy * SLOT_COLS + sx;
        const ex = cand.get(key);
        if (!ex) {
          cand.set(key, { sx, sy, parent: p.id, adj });
        } else if (p.id > ex.parent) {
          // 同一空槽位可由多个房间相邻产生：父节点取最近放置的那个
          ex.parent = p.id;
        }
      }
    }
    if (cand.size === 0) break;

    const list: { sx: number; sy: number; parent: number; adj: number }[] = [];
    cand.forEach((c) => list.push(c));
    const recentFrom = nodes.length - 3;
    const chosen = rng.weighted(list, (c) => {
      const base = c.adj === 1 ? 3 : c.adj === 2 ? 1.2 : 0.4;
      const recent = c.parent >= recentFrom ? 1.6 : 1;
      return base * recent;
    });

    const id = nodes.length;
    const parentNode = nodes[chosen.parent];
    nodes.push({
      id,
      slotX: chosen.sx,
      slotY: chosen.sy,
      parent: chosen.parent,
      depth: parentNode.depth + 1,
      neighbors: [],
      type: ROOM_TYPE.Normal,
      w: 0,
      h: 0,
      x: 0,
      y: 0,
      seed: 0,
    });
    occ[chosen.sy * SLOT_COLS + chosen.sx] = id;
  }

  // 树的邻接表（父子边）
  for (let i = 1; i < nodes.length; i++) {
    const p = nodes[i].parent;
    nodes[p].neighbors.push(i);
    nodes[i].neighbors.push(p);
  }
  return nodes;
}

// ------------------------------------------------------------
// 步骤 2～3：叶子检查与类型分配
// ------------------------------------------------------------

function assignTypes(nodes: GrowthNode[], floor: number, rng: IRng): void {
  const degree = (id: number): number => nodes[id].neighbors.length;
  const leaves = nodes.filter((nd) => degree(nd.id) === 1);
  if (leaves.length < 4) throw new Error('leaves < 4');

  for (const nd of nodes) nd.type = ROOM_TYPE.Normal;
  nodes[0].type = ROOM_TYPE.Start;

  const nonRootLeaves = leaves.filter((nd) => nd.id !== 0);
  if (nonRootLeaves.length < 2) throw new Error('no boss leaf');

  // Boss = 深度最大的叶子（并列时随机取一个）
  let maxDepth = -1;
  for (const nd of nonRootLeaves) if (nd.depth > maxDepth) maxDepth = nd.depth;
  const deepest = nonRootLeaves.filter((nd) => nd.depth === maxDepth);
  const boss = rng.pick(deepest);
  boss.type = ROOM_TYPE.Boss;

  const used = new Set<number>([0, boss.id]);

  // 其余叶子按深度从大到小：Treasure、Shop，第 2 层起再一个 Treasure
  const wants: number[] =
    floor >= 2
      ? [ROOM_TYPE.Treasure, ROOM_TYPE.Shop, ROOM_TYPE.Treasure]
      : [ROOM_TYPE.Treasure, ROOM_TYPE.Shop];
  const leafSorted = nonRootLeaves
    .filter((nd) => nd.id !== boss.id)
    .sort((a, b) => b.depth - a.depth || a.id - b.id);
  const spare = nodes
    .filter((nd) => nd.id !== 0 && nd.id !== boss.id && nd.depth >= 2)
    .sort((a, b) => b.depth - a.depth || a.id - b.id);

  let li = 0;
  for (const want of wants) {
    let picked: GrowthNode | undefined;
    while (li < leafSorted.length) {
      const c = leafSorted[li++];
      if (!used.has(c.id)) {
        picked = c;
        break;
      }
    }
    if (!picked) picked = spare.find((nd) => !used.has(nd.id));
    if (!picked) throw new Error('not enough special rooms');
    picked.type = want;
    used.add(picked.id);
  }

  // Elite：第 1 层 1 个，第 2 层起 2 个；优先邻居数 >= 2 的未分配房间
  const eliteCount = floor <= 1 ? 1 : 2;
  const preferred = nodes.filter((nd) => !used.has(nd.id) && nd.depth >= 2 && degree(nd.id) >= 2);
  const others = nodes.filter((nd) => !used.has(nd.id) && nd.depth >= 2 && degree(nd.id) < 2);
  const extras = nodes.filter(
    (nd) => !used.has(nd.id) && nd.depth < 2 && nd.id !== 0 && nd.id !== boss.id
  );
  let elitePlaced = 0;
  while (elitePlaced < eliteCount) {
    const pool = preferred.length > 0 ? preferred : others.length > 0 ? others : extras;
    if (pool.length === 0) break;
    const k = rng.int(0, pool.length - 1);
    const nd = pool.splice(k, 1)[0];
    nd.type = ROOM_TYPE.Elite;
    used.add(nd.id);
    elitePlaced++;
  }
  if (elitePlaced === 0) throw new Error('no elite');
}

// ------------------------------------------------------------
// 步骤 4：尺寸与位置
// ------------------------------------------------------------

function assignGeometry(nodes: GrowthNode[], rng: IRng, attemptSeed: number): void {
  for (const nd of nodes) {
    let w: number;
    let h: number;
    switch (nd.type) {
      case ROOM_TYPE.Start:
        w = 9 * ROOM_SCALE;
        h = 7 * ROOM_SCALE;
        break;
      case ROOM_TYPE.Boss:
        w = 15 * ROOM_SCALE;
        h = 11 * ROOM_SCALE;
        break;
      case ROOM_TYPE.Shop:
        w = 11 * ROOM_SCALE;
        h = 7 * ROOM_SCALE;
        break;
      case ROOM_TYPE.Treasure:
        w = 9 * ROOM_SCALE;
        h = 7 * ROOM_SCALE;
        break;
      default:
        w = rng.int(9, 15) * ROOM_SCALE;
        h = rng.int(7, 11) * ROOM_SCALE;
        break;
    }
    const slotLeft = SLOT_MARGIN + nd.slotX * SLOT_W;
    const slotTop = SLOT_MARGIN + nd.slotY * SLOT_H;
    const ox = slotLeft + rng.int(3, SLOT_W - 3 - (w + 2));
    const oy = slotTop + rng.int(3, SLOT_H - 3 - (h + 2));
    nd.w = w;
    nd.h = h;
    nd.x = ox + 1;
    nd.y = oy + 1;
    nd.seed = hashInt(attemptSeed, nd.id * 7919 + 17);
  }
}

// ------------------------------------------------------------
// 步骤 5：挖房间与走廊
// ------------------------------------------------------------

function digHorizontal(A: Room, B: Room, map: TileMap, rng: IRng): EdgeResult {
  const W = map.width;
  const low = Math.max(A.y, B.y);
  const high = Math.min(A.y + A.h - 2, B.y + B.h - 2);
  let straight = low <= high && rng.chance(0.5);
  let ydA: number;
  let ydB: number;

  if (straight) {
    ydA = ydB = rng.int(low, high);
  } else {
    const aLo = A.y;
    const aHi = A.y + A.h - 2;
    const bLo = B.y;
    const bHi = B.y + B.h - 2;
    let ok = false;
    ydA = aLo;
    ydB = bLo;
    for (let t = 0; t < 5; t++) {
      const ca = rng.int(aLo, aHi);
      const cb = rng.int(bLo, bHi);
      if (Math.abs(ca - cb) >= 2) {
        ydA = ca;
        ydB = cb;
        ok = true;
        break;
      }
    }
    if (!ok) {
      if (low <= high) {
        straight = true;
        ydA = ydB = rng.int(low, high);
      } else {
        let found = false;
        for (let ca = aHi; ca >= aLo && !found; ca--) {
          for (let cb = bHi; cb >= bLo; cb--) {
            if (Math.abs(ca - cb) >= 2) {
              ydA = ca;
              ydB = cb;
              found = true;
              break;
            }
          }
        }
      }
    }
  }

  const seen = new Set<number>();
  const tiles: number[] = [];
  const add = (tx: number, ty: number): void => {
    const i = ty * W + tx;
    if (!seen.has(i)) {
      seen.add(i);
      tiles.push(i);
    }
  };

  if (straight) {
    for (let x = A.x + A.w + 1; x <= B.x - 2; x++) {
      add(x, ydA);
      add(x, ydA + 1);
    }
  } else {
    const xm = Math.floor((A.x + A.w + B.x - 1) / 2);
    for (let x = A.x + A.w + 1; x <= xm; x++) {
      add(x, ydA);
      add(x, ydA + 1);
    }
    const yMin = Math.min(ydA, ydB);
    const yMax = Math.max(ydA, ydB);
    for (let y = yMin; y <= yMax + 1; y++) {
      add(xm, y);
      add(xm + 1, y);
    }
    for (let x = xm; x <= B.x - 2; x++) {
      add(x, ydB);
      add(x, ydB + 1);
    }
  }

  const aWallX = A.x + A.w;
  const bWallX = B.x - 1;
  return {
    tiles,
    aDoorTiles: [ydA * W + aWallX, (ydA + 1) * W + aWallX],
    bDoorTiles: [ydB * W + bWallX, (ydB + 1) * W + bWallX],
  };
}

function digVertical(A: Room, B: Room, map: TileMap, rng: IRng): EdgeResult {
  const W = map.width;
  const low = Math.max(A.x, B.x);
  const high = Math.min(A.x + A.w - 2, B.x + B.w - 2);
  let straight = low <= high && rng.chance(0.5);
  let xdA: number;
  let xdB: number;

  if (straight) {
    xdA = xdB = rng.int(low, high);
  } else {
    const aLo = A.x;
    const aHi = A.x + A.w - 2;
    const bLo = B.x;
    const bHi = B.x + B.w - 2;
    let ok = false;
    xdA = aLo;
    xdB = bLo;
    for (let t = 0; t < 5; t++) {
      const ca = rng.int(aLo, aHi);
      const cb = rng.int(bLo, bHi);
      if (Math.abs(ca - cb) >= 2) {
        xdA = ca;
        xdB = cb;
        ok = true;
        break;
      }
    }
    if (!ok) {
      if (low <= high) {
        straight = true;
        xdA = xdB = rng.int(low, high);
      } else {
        let found = false;
        for (let ca = aHi; ca >= aLo && !found; ca--) {
          for (let cb = bHi; cb >= bLo; cb--) {
            if (Math.abs(ca - cb) >= 2) {
              xdA = ca;
              xdB = cb;
              found = true;
              break;
            }
          }
        }
      }
    }
  }

  const seen = new Set<number>();
  const tiles: number[] = [];
  const add = (tx: number, ty: number): void => {
    const i = ty * W + tx;
    if (!seen.has(i)) {
      seen.add(i);
      tiles.push(i);
    }
  };

  const aWallY = A.y + A.h;
  const bWallY = B.y - 1;
  if (straight) {
    for (let y = aWallY + 1; y <= B.y - 2; y++) {
      add(xdA, y);
      add(xdA + 1, y);
    }
  } else {
    const ym = Math.floor((aWallY + bWallY) / 2);
    for (let y = aWallY + 1; y <= ym; y++) {
      add(xdA, y);
      add(xdA + 1, y);
    }
    const xMin = Math.min(xdA, xdB);
    const xMax = Math.max(xdA, xdB);
    for (let x = xMin; x <= xMax + 1; x++) {
      add(x, ym);
      add(x, ym + 1);
    }
    for (let y = ym; y <= B.y - 2; y++) {
      add(xdB, y);
      add(xdB + 1, y);
    }
  }

  return {
    tiles,
    aDoorTiles: [aWallY * W + xdA, aWallY * W + (xdA + 1)],
    bDoorTiles: [bWallY * W + xdB, bWallY * W + (xdB + 1)],
  };
}

function buildCorridors(nodes: GrowthNode[], rooms: Room[], map: TileMap, rng: IRng): Corridor[] {
  const corridors: Corridor[] = [];
  let doorId = 0;
  for (let i = 1; i < nodes.length; i++) {
    const nd = nodes[i];
    const pn = nodes[nd.parent];
    const pRoom = rooms[pn.id];
    const cRoom = rooms[nd.id];
    let res: EdgeResult;
    let a: Room;
    let b: Room;
    let vertical: boolean;

    if (pn.slotY === nd.slotY) {
      vertical = false;
      if (pn.slotX < nd.slotX) {
        a = pRoom;
        b = cRoom;
      } else {
        a = cRoom;
        b = pRoom;
      }
      res = digHorizontal(a, b, map, rng);
    } else {
      vertical = true;
      if (pn.slotY < nd.slotY) {
        a = pRoom;
        b = cRoom;
      } else {
        a = cRoom;
        b = pRoom;
      }
      res = digVertical(a, b, map, rng);
    }

    for (const idx of res.tiles) map.tiles[idx] = T.Floor;
    a.doors.push(new Door(doorId++, res.aDoorTiles, vertical, a.id, b.id));
    b.doors.push(new Door(doorId++, res.bDoorTiles, vertical, b.id, a.id));
    corridors.push(new Corridor(corridors.length, pRoom.id, cRoom.id, res.tiles));
  }
  return corridors;
}

// ------------------------------------------------------------
// 步骤 6：生成墙
// ------------------------------------------------------------

function generateWalls(map: TileMap): void {
  const w = map.width;
  const h = map.height;
  const tiles = map.tiles;
  const toWall: number[] = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (tiles[i] !== T.Void) continue;
      let adjacent = false;
      for (let dy = -1; dy <= 1 && !adjacent; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = x + dx;
          if (nx < 0 || nx >= w) continue;
          if (tiles[ny * w + nx] !== T.Void) {
            adjacent = true;
            break;
          }
        }
      }
      if (adjacent) toWall.push(i);
    }
  }
  for (const i of toWall) tiles[i] = T.Wall;
}

// ------------------------------------------------------------
// 步骤 8：装饰与火把
// ------------------------------------------------------------

function decorate(map: TileMap, rooms: Room[], corridors: Corridor[], seed: number): void {
  const w = map.width;
  const h = map.height;
  const tiles = map.tiles;
  const decor = map.decor;
  const rng = new RNG(hashInt(seed, 0xdec0));

  // 门周围一圈不放地面装饰
  const noDecor = new Set<number>();
  for (const room of rooms) {
    for (const door of room.doors) {
      for (const ti of door.tiles) {
        const tx = ti % w;
        const ty = Math.floor(ti / w);
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = tx + dx;
            const ny = ty + dy;
            if (nx >= 0 && ny >= 0 && nx < w && ny < h) noDecor.add(ny * w + nx);
          }
        }
      }
    }
  }

  // 房间地面：3.5% 概率，左右镜像（房间放大约 3 倍后相应降低密度，避免地面过于杂乱）
  for (const room of rooms) {
    const half = Math.ceil(room.w / 2);
    for (let lx = 0; lx < half; lx++) {
      const mx = room.w - 1 - lx;
      for (let ly = 0; ly < room.h; ly++) {
        const tx = room.x + lx;
        const ty = room.y + ly;
        const i1 = ty * w + tx;
        if (tiles[i1] !== T.Floor || noDecor.has(i1)) continue;
        if (!rng.chance(0.035)) continue;
        const d = rng.int(1, 10);
        decor[i1] = d;
        if (mx !== lx) {
          const i2 = ty * w + room.x + mx;
          if (tiles[i2] === T.Floor && !noDecor.has(i2)) decor[i2] = d;
        }
      }
    }
  }

  // 走廊地面：7% 概率
  for (const cor of corridors) {
    for (const idx of cor.tiles) {
      if (tiles[idx] !== T.Floor || noDecor.has(idx)) continue;
      if (rng.chance(0.07)) decor[idx] = rng.int(1, 10);
    }
  }

  // 墙面：下方是地板的墙，12% 概率放火把
  const torchSeed = (seed ^ 0x7051) | 0;
  for (let y = 0; y < h - 1; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (tiles[i] !== T.Wall) continue;
      if (tiles[i + w] !== T.Floor) continue;
      if (hash2D(x, y, torchSeed) < 0.12) decor[i] = TORCH_DECOR;
    }
  }
}

// ------------------------------------------------------------
// 步骤 9：校验
// ------------------------------------------------------------

function floodReach(map: TileMap, startIndex: number): Uint8Array {
  const w = map.width;
  const h = map.height;
  const visited = new Uint8Array(w * h);
  if (startIndex < 0 || startIndex >= w * h) return visited;
  const sx = startIndex % w;
  const sy = Math.floor(startIndex / w);
  if (map.isSolid(sx, sy)) return visited;
  const stack: number[] = [startIndex];
  visited[startIndex] = 1;
  while (stack.length > 0) {
    const cur = stack.pop() as number;
    const x = cur % w;
    const y = Math.floor(cur / w);
    if (x > 0) {
      const n = cur - 1;
      if (!visited[n] && !map.isSolid(x - 1, y)) {
        visited[n] = 1;
        stack.push(n);
      }
    }
    if (x < w - 1) {
      const n = cur + 1;
      if (!visited[n] && !map.isSolid(x + 1, y)) {
        visited[n] = 1;
        stack.push(n);
      }
    }
    if (y > 0) {
      const n = cur - w;
      if (!visited[n] && !map.isSolid(x, y - 1)) {
        visited[n] = 1;
        stack.push(n);
      }
    }
    if (y < h - 1) {
      const n = cur + w;
      if (!visited[n] && !map.isSolid(x, y + 1)) {
        visited[n] = 1;
        stack.push(n);
      }
    }
  }
  return visited;
}

function validateGenerated(d: Dungeon, floor: number): boolean {
  const rooms = d.rooms;
  const [minR, maxR] = roomRange(floor);
  if (rooms.length < minR || rooms.length > maxR) return false;
  const map = d.tileMap;
  const w = map.width;

  // 房间顺序、类型齐全、起点 / Boss 唯一
  const counts = [0, 0, 0, 0, 0, 0];
  for (let i = 0; i < rooms.length; i++) {
    const r = rooms[i];
    if (r.id !== i) return false;
    const t = r.type as number;
    if (t < 0 || t >= counts.length) return false;
    counts[t]++;
    // 含墙外框在地图内
    if (r.x - 1 < 0 || r.y - 1 < 0 || r.x + r.w >= map.width || r.y + r.h >= map.height) return false;
    if (r.doors.length !== r.neighbors.length) return false;
    if (r.layout === 'open' && (t === ROOM_TYPE.Normal || t === ROOM_TYPE.Elite)) {
      // open 合法，不做限制
    }
  }
  for (let i = 0; i < counts.length; i++) if (counts[i] < 1) return false;
  if (counts[ROOM_TYPE.Start] !== 1 || counts[ROOM_TYPE.Boss] !== 1) return false;
  if (d.startRoom.id !== 0) return false;
  if (d.startRoom.layout !== 'open') return false;

  // 房间外框互不重叠
  for (let i = 0; i < rooms.length; i++) {
    const a = rooms[i];
    for (let j = i + 1; j < rooms.length; j++) {
      const b = rooms[j];
      const overlapX = a.x - 1 <= b.x + b.w && b.x - 1 <= a.x + a.w;
      const overlapY = a.y - 1 <= b.y + b.h && b.y - 1 <= a.y + a.h;
      if (overlapX && overlapY) return false;
    }
  }

  // Boss 是叶子且深度最大
  const boss = d.bossRoom;
  if (boss.neighbors.length !== 1) return false;
  for (const r of rooms) if (r.depth > boss.depth) return false;

  // 每个房间内部：门内侧是地板、可走格连通
  for (const r of rooms) {
    for (const door of r.doors) {
      for (const ti of door.tiles) {
        const tx = ti % w;
        const ty = Math.floor(ti / w);
        let found = false;
        for (const [dx, dy] of DIRS) {
          const nx = tx + dx;
          const ny = ty + dy;
          if (r.contains(nx, ny)) {
            if (map.get(nx, ny) !== T.Floor) return false;
            found = true;
          }
        }
        if (!found) return false;
      }
    }
    // 内部可走格连通
    let total = 0;
    let first = -1;
    for (let ly = 0; ly < r.h; ly++) {
      for (let lx = 0; lx < r.w; lx++) {
        const tx = r.x + lx;
        const ty = r.y + ly;
        if (map.get(tx, ty) === T.Floor) {
          total++;
          if (first < 0) first = ly * r.w + lx;
        }
      }
    }
    if (total === 0 || first < 0) return false;
    const seen = new Uint8Array(r.w * r.h);
    const stack = [first];
    seen[first] = 1;
    let reached = 0;
    while (stack.length > 0) {
      const cur = stack.pop() as number;
      reached++;
      const lx = cur % r.w;
      const ly = Math.floor(cur / r.w);
      if (lx > 0) {
        const n = cur - 1;
        if (!seen[n] && map.get(r.x + lx - 1, r.y + ly) === T.Floor) {
          seen[n] = 1;
          stack.push(n);
        }
      }
      if (lx < r.w - 1) {
        const n = cur + 1;
        if (!seen[n] && map.get(r.x + lx + 1, r.y + ly) === T.Floor) {
          seen[n] = 1;
          stack.push(n);
        }
      }
      if (ly > 0) {
        const n = cur - r.w;
        if (!seen[n] && map.get(r.x + lx, r.y + ly - 1) === T.Floor) {
          seen[n] = 1;
          stack.push(n);
        }
      }
      if (ly < r.h - 1) {
        const n = cur + r.w;
        if (!seen[n] && map.get(r.x + lx, r.y + ly + 1) === T.Floor) {
          seen[n] = 1;
          stack.push(n);
        }
      }
    }
    if (reached !== total) return false;
  }

  // 从起点房间中心洪泛，到达所有房间中心、门、走廊
  const stx = Math.floor(d.startRoom.centerX / TILE_SIZE);
  const sty = Math.floor(d.startRoom.centerY / TILE_SIZE);
  const startIdx = sty * w + stx;
  if (map.isSolid(stx, sty)) return false;
  const visited = floodReach(map, startIdx);
  for (const r of rooms) {
    const cx = Math.floor(r.centerX / TILE_SIZE);
    const cy = Math.floor(r.centerY / TILE_SIZE);
    if (map.isSolid(cx, cy)) return false;
    if (!visited[cy * w + cx]) return false;
    for (const door of r.doors) {
      for (const ti of door.tiles) if (!visited[ti]) return false;
    }
  }
  for (const cor of d.corridors) {
    for (const ti of cor.tiles) if (!visited[ti]) return false;
  }

  return true;
}

// ------------------------------------------------------------
// 单次尝试
// ------------------------------------------------------------

/**
 * 特殊房间修饰（第 8 批 G2）：从普通房（深度 ≥ 2）里按独立种子确定性选出 1 间诅咒房；
 * 普通房至少 5 间时再选 1 间挑战房。使用独立 RNG，不影响其它生成步骤的随机序列。
 */
function assignMotifs(rooms: Room[], seed: number, floor: number): void {
  const rng = new RNG(hashInt(hashInt(seed, floor), 0x3a7e));
  // 隐藏房：优先选深度 ≥ 1 的普通叶子房（只有一扇门，封门后不影响其它房间连通）
  const leaves = rooms.filter((r) => (r.type as number) === ROOM_TYPE.Normal && r.neighbors.length === 1 && r.depth >= 1);
  if (leaves.length >= 1) rng.pick(leaves).motif = 'hidden';
  const cands = rooms.filter((r) => (r.type as number) === ROOM_TYPE.Normal && r.depth >= 2 && !r.motif);
  if (cands.length >= 3) {
    const cursed = rng.pick(cands);
    cursed.motif = 'cursed';
    const rest = cands.filter((r) => r !== cursed);
    if (rest.length >= 3) rng.pick(rest).motif = 'challenge';
    // 休息房：再选一间剩余候选（无怪物，首次进入回复 30% 生命）
    const restCands = cands.filter((r) => !r.motif);
    if (restCands.length >= 1) rng.pick(restCands).motif = 'rest';
  } else if (cands.length >= 1) {
    rng.pick(cands).motif = 'rest';
  }
}

function tryGenerate(seed: number, floor: number, attempt: number): Dungeon {
  const attemptSeed = hashInt(hashInt(seed, floor), attempt);
  const rng = new RNG(attemptSeed);
  const [minR, maxR] = roomRange(floor);
  const target = rng.int(minR, maxR);

  const nodes = growTree(rng, target);
  if (nodes.length < minR) throw new Error('too few rooms');

  assignTypes(nodes, floor, rng);
  assignGeometry(nodes, rng, attemptSeed);

  const map = new TileMap(MAP_W, MAP_H, attemptSeed);
  const rooms: Room[] = [];
  for (const nd of nodes) {
    const room = new Room(
      nd.id,
      nd.type as RoomType,
      nd.x,
      nd.y,
      nd.w,
      nd.h,
      nd.slotX,
      nd.slotY,
      nd.depth,
      nd.seed
    );
    for (const nb of nd.neighbors) room.neighbors.push(nb);
    rooms.push(room);
  }

  // 挖空房间内部
  for (const r of rooms) {
    for (let ty = r.y; ty < r.y + r.h; ty++) {
      for (let tx = r.x; tx < r.x + r.w; tx++) {
        map.tiles[ty * MAP_W + tx] = T.Floor;
      }
    }
  }

  const corridors = buildCorridors(nodes, rooms, map, rng);
  generateWalls(map);

  // 门放在墙上
  for (const r of rooms) {
    for (const door of r.doors) {
      for (const ti of door.tiles) map.tiles[ti] = T.Door;
    }
  }

  // 步骤 7：布局
  for (const r of rooms) {
    const t = r.type as number;
    if (t === ROOM_TYPE.Normal || t === ROOM_TYPE.Elite || t === ROOM_TYPE.Boss) {
      const layoutRng = new RNG(hashInt(r.seed, 0x6c8e9cf5));
      const name = applyLayout(r, map, layoutRng);
      r.setLayout(name);
    }
  }

  // 步骤 8：装饰与火把
  decorate(map, rooms, corridors, attemptSeed);
  // 第 8 批 G2：普通房修饰（诅咒房 1 间；普通房足够多时再选 1 间挑战房）
  assignMotifs(rooms, seed, floor);

  return new Dungeon(seed, floor, map, rooms, corridors);
}

// ------------------------------------------------------------
// 步骤 10：兜底布局（8 个房间一条直线）
// ------------------------------------------------------------

function createFallback(seed: number, floor: number): Dungeon {
  const fallbackSeed = hashInt(hashInt(seed, floor), 0xfa11);
  const map = new TileMap(MAP_W, MAP_H, fallbackSeed);
  const types: number[] = [
    ROOM_TYPE.Start,
    ROOM_TYPE.Normal,
    ROOM_TYPE.Normal,
    ROOM_TYPE.Treasure,
    ROOM_TYPE.Elite,
    ROOM_TYPE.Normal,
    ROOM_TYPE.Shop,
    ROOM_TYPE.Boss,
  ];
  const widths = [27, 27, 27, 27, 27, 27, 33, 45];
  const heights = [21, 21, 21, 21, 21, 21, 21, 33];
  const y = 140;
  const gap = 12;
  let x = 4;
  const rooms: Room[] = [];
  for (let i = 0; i < types.length; i++) {
    const roomSeed = hashInt(fallbackSeed, i * 7919 + 17);
    const room = new Room(
      i,
      types[i] as RoomType,
      x,
      y,
      widths[i],
      heights[i],
      Math.min(i, 6),
      3,
      i,
      roomSeed
    );
    rooms.push(room);
    x += widths[i] + 2 + gap;
  }
  for (let i = 1; i < rooms.length; i++) {
    rooms[i].neighbors.push(i - 1);
    rooms[i - 1].neighbors.push(i);
  }

  // 挖空房间
  for (const r of rooms) {
    for (let ty = r.y; ty < r.y + r.h; ty++) {
      for (let tx = r.x; tx < r.x + r.w; tx++) {
        map.tiles[ty * MAP_W + tx] = T.Floor;
      }
    }
  }

  const corridors: Corridor[] = [];
  let doorId = 0;
  const yd = y + 10;
  for (let i = 1; i < rooms.length; i++) {
    const A = rooms[i - 1];
    const B = rooms[i];
    const tiles: number[] = [];
    for (let tx = A.x + A.w + 1; tx <= B.x - 2; tx++) {
      const i1 = yd * MAP_W + tx;
      const i2 = (yd + 1) * MAP_W + tx;
      tiles.push(i1, i2);
      map.tiles[i1] = T.Floor;
      map.tiles[i2] = T.Floor;
    }
    const aWallX = A.x + A.w;
    const bWallX = B.x - 1;
    const aDoorTiles = [yd * MAP_W + aWallX, (yd + 1) * MAP_W + aWallX];
    const bDoorTiles = [yd * MAP_W + bWallX, (yd + 1) * MAP_W + bWallX];
    A.doors.push(new Door(doorId++, aDoorTiles, false, A.id, B.id));
    B.doors.push(new Door(doorId++, bDoorTiles, false, B.id, A.id));
    corridors.push(new Corridor(corridors.length, A.id, B.id, tiles));
  }

  generateWalls(map);
  for (const r of rooms) {
    for (const door of r.doors) {
      for (const ti of door.tiles) map.tiles[ti] = T.Door;
    }
  }
  decorate(map, rooms, corridors, fallbackSeed);

  assignMotifs(rooms, seed, floor);
  return new Dungeon(seed, floor, map, rooms, corridors);
}

// ------------------------------------------------------------
// 对外的 Dungeon 类与 generate
// ------------------------------------------------------------

export class Dungeon implements IDungeon {
  readonly seed: number;
  readonly floor: number;
  readonly width: number;
  readonly height: number;
  readonly tileMap: TileMap;
  readonly rooms: Room[];
  readonly corridors: Corridor[];
  readonly startRoom: Room;
  readonly bossRoom: Room;
  private readonly byId: Map<number, Room>;

  constructor(seed: number, floor: number, tileMap: TileMap, rooms: Room[], corridors: Corridor[]) {
    if (rooms.length === 0) throw new Error('Dungeon: 没有房间');
    this.seed = seed;
    this.floor = floor;
    this.tileMap = tileMap;
    this.width = tileMap.width;
    this.height = tileMap.height;
    this.rooms = rooms;
    this.corridors = corridors;
    this.startRoom = rooms[0];
    const boss = rooms.find((r) => (r.type as number) === ROOM_TYPE.Boss);
    if (!boss) throw new Error('Dungeon: 缺少 Boss 房间');
    this.bossRoom = boss;
    this.byId = new Map<number, Room>();
    for (const r of rooms) this.byId.set(r.id, r);
  }

  roomById(id: number): IRoom | undefined {
    return this.byId.get(id);
  }

  /** 瓦片是否在某房间内部（不含墙、门、走廊）。 */
  roomAt(tx: number, ty: number): IRoom | null {
    for (const r of this.rooms) {
      if (r.contains(tx, ty)) return r;
    }
    return null;
  }

  /** 在房间内部随机取一个可站立的地面点（世界坐标）。最多尝试 40 次。 */
  randomFloorPoint(room: IRoom, rng: IRng, minDoorDist = 0): Vec2 | null {
    const innerDoorTiles: number[] = [];
    for (const door of room.doors) {
      for (const ti of door.tiles) {
        const tx = ti % this.width;
        const ty = Math.floor(ti / this.width);
        for (const [dx, dy] of DIRS) {
          const nx = tx + dx;
          const ny = ty + dy;
          if (room.contains(nx, ny)) innerDoorTiles.push(nx, ny);
        }
      }
    }

    for (let attempt = 0; attempt < 40; attempt++) {
      const tx = room.x + rng.int(0, room.w - 1);
      const ty = room.y + rng.int(0, room.h - 1);
      if (this.tileMap.get(tx, ty) !== T.Floor) continue;
      let ok = true;
      for (let i = 0; i < innerDoorTiles.length; i += 2) {
        const dx = Math.abs(tx - innerDoorTiles[i]);
        const dy = Math.abs(ty - innerDoorTiles[i + 1]);
        if (Math.max(dx, dy) < minDoorDist) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;
      return { x: (tx + 0.5) * TILE_SIZE, y: (ty + 0.5) * TILE_SIZE };
    }
    return null;
  }

  /** 设置某房间所有门的锁定状态，并切换门瓦片类型。 */
  setRoomLocked(room: IRoom, locked: boolean): void {
    const target = locked ? T.DoorLocked : T.Door;
    for (const door of room.doors) {
      door.locked = locked;
      for (const ti of door.tiles) {
        this.tileMap.set(ti % this.width, Math.floor(ti / this.width), target as TileType);
      }
    }
  }
}

export function generate(seed: number, floor: number, maxAttempts = DEFAULT_MAX_ATTEMPTS): IDungeon {
  const effFloor = effectiveFloor(floor);
  const attempts = Math.max(0, Math.floor(maxAttempts));
  try {
    for (let attempt = 0; attempt < attempts; attempt++) {
      try {
        const d = tryGenerate(seed, effFloor, attempt);
        if (validateGenerated(d, effFloor)) return d;
      } catch {
        // 本次尝试失败：换子种子重试
      }
    }
  } catch {
    // 最外层兜底
  }
  return createFallback(seed, effFloor);
}
