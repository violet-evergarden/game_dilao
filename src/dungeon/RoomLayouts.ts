/**
 * 房间障碍布局（规范 6.2 第 7 步）。
 *
 * 只对 Normal / Elite / Boss 房间调用（由生成器控制）。
 * 规则：
 * - 门内 2 格范围（与门内侧瓦片切比雪夫距离 ≤ 2）禁止放障碍；
 * - 房间中心保持可走（保证刷怪点 / 校验洪泛能到达房间中心）；
 * - 障碍数量不超过内部格数的 12%；
 * - 模板保持左右 / 中心对称，放完后做连通性洪泛，不通则换模板；
 * - 最多尝试 8 次，全部失败返回 'open'。
 */
import type { IRng, IRoom, ITileMap, TileType } from '../core/contracts';
import { T } from './TileMap';
import { ROOM_TYPE } from './Room';

type TemplateName = 'pillars' | 'blocks' | 'cross' | 'ring' | 'pits' | 'corners' | 'lanes' | 'platform';

const TEMPLATES: TemplateName[] = ['pillars', 'blocks', 'cross', 'ring', 'pits', 'corners', 'lanes', 'platform'];

/** 计算禁止放障碍的瓦片集合（全局索引）。 */
function buildProtected(room: IRoom, mapWidth: number): Set<number> {
  const set = new Set<number>();
  const inside = (tx: number, ty: number): boolean =>
    tx >= room.x && tx < room.x + room.w && ty >= room.y && ty < room.y + room.h;
  const addAround = (cx: number, cy: number, r: number): void => {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const tx = cx + dx;
        const ty = cy + dy;
        if (inside(tx, ty)) set.add(ty * mapWidth + tx);
      }
    }
  };

  // 门内 2 格保护
  for (const door of room.doors) {
    for (const ti of door.tiles) {
      const tx = ti % mapWidth;
      const ty = Math.floor(ti / mapWidth);
      // 门瓦片位于墙上，找到位于房间内部的那个正交相邻瓦片
      const dirs = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ];
      for (const [dx, dy] of dirs) {
        const nx = tx + dx;
        const ny = ty + dy;
        if (inside(nx, ny)) addAround(nx, ny, 2);
      }
    }
  }

  // 中心区域保护（奇数 / 偶数尺寸都保护到中心点所在格）
  const cxs = [room.x + Math.floor(room.w / 2), room.x + Math.floor((room.w - 1) / 2)];
  const cys = [room.y + Math.floor(room.h / 2), room.y + Math.floor((room.h - 1) / 2)];
  for (const cx of cxs) for (const cy of cys) addAround(cx, cy, 0);

  return set;
}

export function applyLayout(room: IRoom, tileMap: ITileMap, rng: IRng): string {
  const width = tileMap.width;
  const cap = Math.floor(room.w * room.h * 0.12);
  const protectedSet = buildProtected(room, width);
  const placed: number[] = [];

  const idx = (tx: number, ty: number): number => ty * width + tx;
  const inRoom = (tx: number, ty: number): boolean =>
    tx >= room.x && tx < room.x + room.w && ty >= room.y && ty < room.y + room.h;

  const reset = (): void => {
    for (const i of placed) {
      tileMap.set(i % width, Math.floor(i / width), T.Floor as TileType);
    }
    placed.length = 0;
  };

  const canPlace = (tx: number, ty: number): boolean =>
    inRoom(tx, ty) && tileMap.get(tx, ty) === T.Floor && !protectedSet.has(idx(tx, ty));

  const put = (tx: number, ty: number, type: number): boolean => {
    if (placed.length >= cap) return false;
    if (!canPlace(tx, ty)) return false;
    tileMap.set(tx, ty, type as TileType);
    placed.push(idx(tx, ty));
    return true;
  };

  /** 原子地放置一组对称障碍：任意一格不可放则整组放弃，保持对称。 */
  const putMany = (cells: [number, number][], type: number): boolean => {
    const seen = new Set<number>();
    const list: [number, number][] = [];
    for (const [tx, ty] of cells) {
      const i = idx(tx, ty);
      if (seen.has(i)) continue;
      seen.add(i);
      list.push([tx, ty]);
    }
    if (list.length === 0 || placed.length + list.length > cap) return false;
    for (const [tx, ty] of list) {
      if (!canPlace(tx, ty)) return false;
    }
    for (const [tx, ty] of list) {
      tileMap.set(tx, ty, type as TileType);
      placed.push(idx(tx, ty));
    }
    return true;
  };

  /** 房间内部可走格（坑 / 柱都算阻挡）是否全部连通。 */
  const isConnected = (): boolean => {
    const rw = room.w;
    const rh = room.h;
    const walkable = (lx: number, ly: number): boolean => {
      const t = tileMap.get(room.x + lx, room.y + ly);
      return t !== T.Pillar && t !== T.Pit;
    };
    let total = 0;
    let start = -1;
    for (let ly = 0; ly < rh; ly++) {
      for (let lx = 0; lx < rw; lx++) {
        if (!walkable(lx, ly)) continue;
        total++;
        if (start < 0) start = ly * rw + lx;
      }
    }
    if (start < 0) return false;
    const seen = new Uint8Array(rw * rh);
    const stack: number[] = [start];
    seen[start] = 1;
    let count = 0;
    while (stack.length > 0) {
      const cur = stack.pop() as number;
      count++;
      const lx = cur % rw;
      const ly = Math.floor(cur / rw);
      if (lx > 0) {
        const n = cur - 1;
        if (!seen[n] && walkable(lx - 1, ly)) {
          seen[n] = 1;
          stack.push(n);
        }
      }
      if (lx < rw - 1) {
        const n = cur + 1;
        if (!seen[n] && walkable(lx + 1, ly)) {
          seen[n] = 1;
          stack.push(n);
        }
      }
      if (ly > 0) {
        const n = cur - rw;
        if (!seen[n] && walkable(lx, ly - 1)) {
          seen[n] = 1;
          stack.push(n);
        }
      }
      if (ly < rh - 1) {
        const n = cur + rw;
        if (!seen[n] && walkable(lx, ly + 1)) {
          seen[n] = 1;
          stack.push(n);
        }
      }
    }
    return count === total;
  };

  // ------------------------------------------------------------
  // 模板实现
  // ------------------------------------------------------------

  /** 对称四柱（中心保持可走，因此不放中心柱）。 */
  const buildPillars = (): boolean => {
    const dx1 = Math.max(2, Math.floor(room.w * 0.25));
    const dx2 = room.w - 1 - dx1;
    const dy1 = Math.max(2, Math.floor(room.h * 0.3));
    const dy2 = room.h - 1 - dy1;
    if (dx1 >= dx2 || dy1 >= dy2) return false;
    return putMany(
      [
        [room.x + dx1, room.y + dy1],
        [room.x + dx2, room.y + dy1],
        [room.x + dx1, room.y + dy2],
        [room.x + dx2, room.y + dy2],
      ],
      T.Pillar
    );
  };

  /** 2×2 石块，水平镜像；50% 再垂直镜像。大房间按面积放更多组。 */
  const buildBlocks = (): boolean => {
    const maxPairs = Math.min(8, Math.max(1, Math.floor((room.w * room.h) / 180)));
    if (cap < 8) return false;
    const bxMin = room.x + 1;
    const bxMax = room.x + Math.floor((room.w - 5) / 2);
    if (bxMax < bxMin) return false;
    let placedPairs = 0;
    for (let k = 0; k < maxPairs; k++) {
      let done = false;
      for (let t = 0; t < 16 && !done; t++) {
        const bx = rng.int(bxMin, bxMax);
        const by = rng.int(room.y + 1, room.y + room.h - 3);
        // 左右镜像的 2×2 块左上角（相对房间原点对称）
        const mx = room.x + (room.w - 2 - (bx - room.x));
        const cells: [number, number][] = [
          [bx, by],
          [bx + 1, by],
          [bx, by + 1],
          [bx + 1, by + 1],
          [mx, by],
          [mx + 1, by],
          [mx, by + 1],
          [mx + 1, by + 1],
        ];
        if (rng.chance(0.5)) {
          // 上下镜像
          const my = room.y + (room.h - 2 - (by - room.y));
          for (let q = 0; q < 8; q++) {
            const [cx, cy] = cells[q];
            cells.push([cx, my + (cy - by)]);
          }
        }
        if (putMany(cells, T.Pillar)) done = true;
      }
      if (!done) break;
      placedPairs++;
    }
    return placedPairs > 0;
  };

  /** 中心十字：隔一格放一个，成对放置保持对称。 */
  const buildCross = (): boolean => {
    const cx = room.x + Math.floor(room.w / 2);
    const cy = room.y + Math.floor(room.h / 2);
    const maxD = Math.max(room.w, room.h);
    for (let d = 2; d < maxD; d += 2) {
      const groups: [number, number][][] = [
        [
          [cx - d, cy],
          [cx + d, cy],
        ],
        [
          [cx, cy - d],
          [cx, cy + d],
        ],
      ];
      for (const g of groups) {
        putMany(g, T.Pillar);
      }
    }
    return placed.length >= 2;
  };

  /** 围绕中心的矩形坑环，上下（或顶部）留缺口保证连通；半径随房间大小缩放。 */
  const buildRing = (): boolean => {
    if (cap < 7) return false;
    const a = Math.max(1, Math.min(5, Math.round(room.w * 0.1)));
    const b = Math.max(1, Math.min(4, Math.round(room.h * 0.1)));
    if (4 * a + 4 * b > cap) return false;
    const cx = room.x + Math.floor((room.w - 1) / 2);
    const cy = room.y + Math.floor((room.h - 1) / 2);
    if (cx - a < room.x || cx + a >= room.x + room.w || cy - b < room.y || cy + b >= room.y + room.h) {
      return false;
    }
    const cells: [number, number][] = [];
    for (let dy = -b; dy <= b; dy++) {
      for (let dx = -a; dx <= a; dx++) {
        const onRing = Math.abs(dx) === a || Math.abs(dy) === b;
        if (!onRing) continue;
        // 顶部（a >= 2 时还有底部）中点留缺口
        if (dx === 0 && (dy === -b || (a >= 2 && dy === b))) continue;
        cells.push([cx + dx, cy + dy]);
      }
    }
    return putMany(cells, T.Pit);
  };

  /** 2～5 对 2×2 坑池，左右镜像（一个源池 → 一对 = 2 个坑池）；大房间按面积放更多组。 */
  const buildPits = (): boolean => {
    const maxPairs = Math.min(5, Math.max(1, Math.floor((room.w * room.h) / 240)));
    if (cap < 8) return false;
    const bxMin = room.x + 1;
    const bxMax = room.x + Math.floor((room.w - 5) / 2);
    if (bxMax < bxMin) return false;
    const wanted = rng.int(1, maxPairs);
    let placedPairs = 0;
    for (let k = 0; k < wanted; k++) {
      let done = false;
      for (let t = 0; t < 16 && !done; t++) {
        const bx = rng.int(bxMin, bxMax);
        const by = rng.int(room.y + 1, room.y + room.h - 3);
        const mx = room.x + (room.w - 2 - (bx - room.x));
        const cells: [number, number][] = [
          [bx, by],
          [bx + 1, by],
          [bx, by + 1],
          [bx + 1, by + 1],
          [mx, by],
          [mx + 1, by],
          [mx, by + 1],
          [mx + 1, by + 1],
        ];
        if (putMany(cells, T.Pit)) done = true;
      }
      if (!done) break;
      placedPairs++;
    }
    return placedPairs > 0;
  };

  /** 四角 L 形石柱（小房间退化为四角单柱，大房间加长到 3 格）。 */
  const buildCorners = (): boolean => {
    const arm = room.w >= 24 && room.h >= 18 && cap >= 20 ? 3 : cap >= 12 && room.w >= 5 && room.h >= 5 ? 2 : 1;
    const cells: [number, number][] = [];
    const addL = (cx: number, cy: number, sx: number, sy: number): void => {
      for (let k = 0; k < arm; k++) {
        cells.push([cx + sx * k, cy]);
        cells.push([cx, cy + sy * k]);
      }
    };
    addL(room.x, room.y, 1, 1);
    addL(room.x + room.w - 1, room.y, -1, 1);
    addL(room.x, room.y + room.h - 1, 1, -1);
    addL(room.x + room.w - 1, room.y + room.h - 1, -1, -1);
    return putMany(cells, T.Pillar);
  };

  /** 交错的短墙段，左右镜像；长度与行距随房间大小缩放。 */
  const buildLanes = (): boolean => {
    if (cap < 4) return false;
    const rowOffsets =
      room.h >= 18
        ? [Math.max(2, Math.floor(room.h * 0.25)), Math.min(room.h - 3, Math.floor(room.h * 0.75))]
        : room.h >= 9
          ? [2, room.h - 3]
          : [2];
    const segLen = Math.max(2, Math.min(8, Math.floor(room.w * 0.2)));
    let any = false;
    for (let r = 0; r < rowOffsets.length; r++) {
      const y = room.y + rowOffsets[r];
      const off = 3 + (r % 2) * 2;
      const cells: [number, number][] = [];
      for (let k = 0; k < segLen; k++) {
        const lx = room.x + off + k;
        cells.push([lx, y]);
        cells.push([room.x + room.w - 1 - (lx - room.x), y]);
      }
      if (putMany(cells, T.Pillar)) any = true;
    }
    return any && placed.length >= 2;
  };

  /**
   * 中央平台房（第 8 批 V3 新布局）：房间中心留出一座可行走的平台，四周环绕一圈深坑，
   * 只在上下左右各留两格宽的桥通向平台；平台四角各立一根短石柱。坑环分段原子放置，
   * 某段被门区 / 中心保护区挡住时只跳过该段（多一个缺口，仍然连通）。
   */
  const buildPlatform = (): boolean => {
    const cx = room.x + Math.floor(room.w / 2);
    const cy = room.y + Math.floor(room.h / 2);
    const pw = Math.max(2, Math.min(5, Math.floor(room.w * 0.13)));
    const ph = Math.max(2, Math.min(4, Math.floor(room.h * 0.13)));
    const x0 = cx - pw - 1;
    const x1 = cx + pw + 1;
    const y0 = cy - ph - 1;
    const y1 = cy + ph + 1;
    const bridgeCols = new Set([cx, cx + 1]);
    const bridgeRows = new Set([cy, cy + 1]);
    let any = false;
    // 上下两条坑边：以桥洞为界分左右两段
    for (const y of [y0, y1]) {
      const left: [number, number][] = [];
      const right: [number, number][] = [];
      for (let x = x0; x <= x1; x++) {
        if (bridgeCols.has(x)) continue;
        (x < cx ? left : right).push([x, y]);
      }
      if (putMany(left, T.Pit)) any = true;
      if (putMany(right, T.Pit)) any = true;
    }
    // 左右两条坑边：去掉上下角（已含在上下条里），以桥洞为界分上下两段
    for (const x of [x0, x1]) {
      const top: [number, number][] = [];
      const bot: [number, number][] = [];
      for (let y = y0 + 1; y <= y1 - 1; y++) {
        if (bridgeRows.has(y)) continue;
        (y < cy ? top : bot).push([x, y]);
      }
      if (putMany(top, T.Pit)) any = true;
      if (putMany(bot, T.Pit)) any = true;
    }
    if (!any) return false;
    // 平台四角短柱（放不下就跳过，不影响平台成立）
    putMany(
      [
        [cx - pw + 1, cy - ph + 1],
        [cx + pw - 1, cy - ph + 1],
        [cx - pw + 1, cy + ph - 1],
        [cx + pw - 1, cy + ph - 1],
      ],
      T.Pillar,
    );
    return true;
  };

  const buildTemplate = (name: TemplateName): boolean => {
    switch (name) {
      case 'pillars':
        return buildPillars();
      case 'blocks':
        return buildBlocks();
      case 'cross':
        return buildCross();
      case 'ring':
        return buildRing();
      case 'pits':
        return buildPits();
      case 'corners':
        return buildCorners();
      case 'lanes':
        return buildLanes();
      case 'platform':
        return buildPlatform();
    }
  };

  // ------------------------------------------------------------
  // Boss：open 与四角石柱二选一；其余：8 次换模板重试
  // ------------------------------------------------------------

  if ((room.type as number) === ROOM_TYPE.Boss) {
    if (rng.chance(0.5)) return 'open';
    reset();
    if (buildCorners() && placed.length > 0 && placed.length <= cap && isConnected()) return 'corners';
    reset();
    return 'open';
  }

  const order = rng.shuffle(TEMPLATES.slice());
  for (let attempt = 0; attempt < 8; attempt++) {
    reset();
    const name = attempt < order.length ? order[attempt] : order[rng.int(0, order.length - 1)];
    const ok = buildTemplate(name);
    if (ok && placed.length > 0 && placed.length <= cap && isConnected()) {
      return name;
    }
  }
  reset();
  return 'open';
}
