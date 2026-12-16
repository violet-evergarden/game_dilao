/**
 * 战争迷雾（规范 6.3）。
 *
 * 三态：未探索 / 已探索 / 当前可见。
 * - update 每次检查玩家所在房间并揭示整间房间（含门、门外 4 格）；
 * - 每 3 次调用或玩家瓦片相对上次视线更新移动超过 2 格时，做一次半径 8.5 格的视线更新：
 *   先把所有 Visible 降级为 Explored，再对半径内每个瓦片做瓦片步进视线检测。
 */
import type { IDungeon, IFogOfWar, IRoom, ITileMap } from '../core/contracts';
import { TILE_SIZE } from './TileMap';

/** 本地迷雾状态值，与 contracts.ts 的 Fog 一致。 */
const FOG = {
  None: 0,
  Explored: 1,
  Visible: 2,
} as const;

const VISION_RADIUS = 8.5;
const VISION_RADIUS_SQ = VISION_RADIUS * VISION_RADIUS;

/** 瓦片步进（Bresenham）视线检测：起点与终点本身不阻挡视线，终点可被看见。 */
function tileLineOfSight(map: ITileMap, x0: number, y0: number, x1: number, y1: number): boolean {
  let x = x0;
  let y = y0;
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;
  let guard = dx + dy + 4;
  while (guard-- > 0) {
    if (x === x1 && y === y1) return true;
    const e2 = 2 * err;
    let nx = x;
    let ny = y;
    if (e2 > -dy) {
      err -= dy;
      nx += sx;
    }
    if (e2 < dx) {
      err += dx;
      ny += sy;
    }
    // 斜穿墙角时，若两侧都被阻挡则视线被挡
    if (nx !== x && ny !== y) {
      if (map.blocksShot(nx, y) && map.blocksShot(x, ny)) return false;
    }
    x = nx;
    y = ny;
    if (x === x1 && y === y1) return true;
    if (map.blocksShot(x, y)) return false;
  }
  return false;
}

export class FogOfWar implements IFogOfWar {
  width: number;
  height: number;
  state: Uint8Array;
  version: number;

  private ticks: number;
  private lastVisionTx: number;
  private lastVisionTy: number;
  private lastRoomId: number;

  constructor(width = 188, height = 160) {
    this.width = width;
    this.height = height;
    this.state = new Uint8Array(width * height);
    this.version = 0;
    this.ticks = 0;
    this.lastVisionTx = -9999;
    this.lastVisionTy = -9999;
    this.lastRoomId = -1;
  }

  reset(width: number, height: number): void {
    this.width = width;
    this.height = height;
    this.state = new Uint8Array(width * height);
    this.version++;
    this.ticks = 0;
    this.lastVisionTx = -9999;
    this.lastVisionTy = -9999;
    this.lastRoomId = -1;
  }

  /** 揭示整个房间（内部 + 外扩 1 格墙）、所有门及门外 4 格范围。 */
  revealRoom(room: IRoom): void {
    if (this.revealRoomInternal(room)) this.version++;
  }

  update(dungeon: IDungeon, px: number, py: number): void {
    const map = dungeon.tileMap;
    const tx = Math.floor(px / TILE_SIZE);
    const ty = Math.floor(py / TILE_SIZE);

    this.ticks++;
    const movedFar = Math.abs(tx - this.lastVisionTx) > 2 || Math.abs(ty - this.lastVisionTy) > 2;
    let changed = false;
    let visionUpdated = false;
    if (this.ticks >= 3 || movedFar) {
      this.ticks = 0;
      this.lastVisionTx = tx;
      this.lastVisionTy = ty;
      visionUpdated = true;
      if (this.updateVision(map, tx, ty, px, py)) changed = true;
    }

    // 玩家所在房间整体可见（含门与门外 4 格）：进入新房间或刚做完视线更新时重新揭示
    const room = dungeon.roomAt(tx, ty);
    const rid = room ? room.id : -1;
    const roomChanged = rid !== this.lastRoomId;
    if (room && (roomChanged || visionUpdated)) {
      if (this.revealRoomInternal(room)) changed = true;
    }
    this.lastRoomId = rid;

    if (changed) this.version++;
  }

  isVisible(tx: number, ty: number): boolean {
    if (tx < 0 || ty < 0 || tx >= this.width || ty >= this.height) return false;
    return this.state[ty * this.width + tx] === FOG.Visible;
  }

  isExplored(tx: number, ty: number): boolean {
    if (tx < 0 || ty < 0 || tx >= this.width || ty >= this.height) return false;
    return this.state[ty * this.width + tx] !== FOG.None;
  }

  /** 世界坐标处是否可见（实体是否绘制）。 */
  isVisibleAt(wx: number, wy: number): boolean {
    return this.isVisible(Math.floor(wx / TILE_SIZE), Math.floor(wy / TILE_SIZE));
  }

  // ------------------------------------------------------------
  // 内部实现（不直接改 version，由公有方法统一 +1）
  // ------------------------------------------------------------

  private revealRoomInternal(room: IRoom): boolean {
    let changed = false;
    const w = this.width;
    const h = this.height;
    const state = this.state;
    const mark = (tx: number, ty: number): void => {
      if (tx < 0 || ty < 0 || tx >= w || ty >= h) return;
      const i = ty * w + tx;
      if (state[i] !== FOG.Visible) {
        state[i] = FOG.Visible;
        changed = true;
      }
    };

    // 内部矩形 + 外扩 1 格的墙
    for (let ty = room.y - 1; ty <= room.y + room.h; ty++) {
      for (let tx = room.x - 1; tx <= room.x + room.w; tx++) mark(tx, ty);
    }

    // 门的瓦片 + 与门瓦片切比雪夫距离 <= 4 的瓦片
    for (const door of room.doors) {
      for (const ti of door.tiles) {
        const tx = ti % w;
        const ty = Math.floor(ti / w);
        for (let dy = -4; dy <= 4; dy++) {
          for (let dx = -4; dx <= 4; dx++) {
            mark(tx + dx, ty + dy);
          }
        }
      }
    }
    return changed;
  }

  private updateVision(map: ITileMap, tx: number, ty: number, px: number, py: number): boolean {
    let changed = false;
    const w = this.width;
    const h = this.height;
    const state = this.state;

    // 上一帧可见的先降级为已探索
    for (let i = 0; i < state.length; i++) {
      if (state[i] === FOG.Visible) {
        state[i] = FOG.Explored;
        changed = true;
      }
    }

    const range = Math.ceil(VISION_RADIUS);
    const pcx = px / TILE_SIZE;
    const pcy = py / TILE_SIZE;
    const x0 = Math.max(0, tx - range);
    const x1 = Math.min(w - 1, tx + range);
    const y0 = Math.max(0, ty - range);
    const y1 = Math.min(h - 1, ty + range);

    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - pcx;
        const dy = y + 0.5 - pcy;
        if (dx * dx + dy * dy > VISION_RADIUS_SQ) continue;
        // 玩家脚下那一格始终可见
        const visible =
          (x === tx && y === ty) ? true : tileLineOfSight(map, tx, ty, x, y);
        if (!visible) continue;
        const i = y * w + x;
        if (state[i] !== FOG.Visible) {
          state[i] = FOG.Visible;
          changed = true;
        }
      }
    }
    return changed;
  }
}
