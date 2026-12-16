/**
 * 碰撞系统：AABB 对瓦片网格的轴分离移动、视线、射线与卡墙推出。
 * 全部基于瓦片查询，不依赖其他系统。
 */
import type { ICollisionSystem, ITileMap, Vec2 } from '../core/contracts';
import { TILE } from '../core/contracts';

/** 边界容差：贴着瓦片边界不算重叠 */
const EPS = 1e-4;
/** 单次移动拆分的最大步长（像素），防止高速穿墙 */
const MAX_STEP = 4;
/** 视线采样步长（像素） */
const LOS_STEP = 4;
/** 射线步进（像素） */
const RAY_STEP = 2;
/** resolve 最大搜索半径（像素） */
const RESOLVE_MAX = 32;
const RESOLVE_RING = 2;
/** 每圈采样方向数 */
const RESOLVE_SAMPLES = 16;

export class CollisionSystem implements ICollisionSystem {
  private map: ITileMap | null = null;

  setMap(tileMap: ITileMap): void {
    this.map = tileMap;
  }

  blockedAt(x: number, y: number, hw: number, hh: number): boolean {
    const m = this.map;
    if (!m) return false;

    // 贴墙（与瓦片边界恰好相接）不算重叠
    const left = hw > EPS ? x - hw + EPS : x;
    const right = hw > EPS ? x + hw - EPS : x;
    const top = hh > EPS ? y - hh + EPS : y;
    const bottom = hh > EPS ? y + hh - EPS : y;
    if (right < left || bottom < top) return false;

    const tx0 = Math.floor(left / TILE);
    const tx1 = Math.floor(right / TILE);
    const ty0 = Math.floor(top / TILE);
    const ty1 = Math.floor(bottom / TILE);

    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        if (m.isSolid(tx, ty)) return true;
      }
    }
    return false;
  }

  move(body: { x: number; y: number; hw: number; hh: number }, dx: number, dy: number): boolean {
    if (dx === 0 && dy === 0) return false;

    // 兜底：如果身体已经陷在实心瓦片里（门在身后关上等情况），先把自己推出到最近的空位，
    // 否则任何方向都会被判成"重叠"而永远动不了。
    if (this.blockedAt(body.x, body.y, body.hw, body.hh)) {
      const p = this.resolve(body.x, body.y, body.hw, body.hh);
      if (!this.blockedAt(p.x, p.y, body.hw, body.hh)) {
        body.x = p.x;
        body.y = p.y;
      }
    }

    let blocked = false;
    const maxD = Math.max(Math.abs(dx), Math.abs(dy));
    const steps = Math.max(1, Math.ceil(maxD / MAX_STEP));
    const sx = dx / steps;
    const sy = dy / steps;

    for (let i = 0; i < steps; i++) {
      // 先 X 后 Y，实现贴墙滑动
      if (sx !== 0) {
        const nx = body.x + sx;
        if (!this.blockedAt(nx, body.y, body.hw, body.hh)) {
          body.x = nx;
        } else {
          blocked = true;
        }
      }
      if (sy !== 0) {
        const ny = body.y + sy;
        if (!this.blockedAt(body.x, ny, body.hw, body.hh)) {
          body.y = ny;
        } else {
          blocked = true;
        }
      }
    }
    return blocked;
  }

  lineOfSight(x0: number, y0: number, x1: number, y1: number): boolean {
    const m = this.map;
    if (!m) return true;

    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.sqrt(dx * dx + dy * dy);
    if (len < 1e-6) return true;

    const startTx = Math.floor(x0 / TILE);
    const startTy = Math.floor(y0 / TILE);
    const steps = Math.max(1, Math.ceil(len / LOS_STEP));

    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const tx = Math.floor((x0 + dx * t) / TILE);
      const ty = Math.floor((y0 + dy * t) / TILE);
      // 起点所在瓦片不检查
      if (tx === startTx && ty === startTy) continue;
      if (m.blocksShot(tx, ty)) return false;
    }
    return true;
  }

  rayDistance(x: number, y: number, dirX: number, dirY: number, maxDist: number): number {
    const m = this.map;
    if (!m) return maxDist;
    if (!(maxDist > 0)) return maxDist > 0 ? maxDist : 0;

    const len = Math.sqrt(dirX * dirX + dirY * dirY);
    if (len < 1e-9) return maxDist;
    const nx = dirX / len;
    const ny = dirY / len;

    let d = 0;
    while (d <= maxDist) {
      const tx = Math.floor((x + nx * d) / TILE);
      const ty = Math.floor((y + ny * d) / TILE);
      if (m.blocksShot(tx, ty)) return d;
      d += RAY_STEP;
    }
    return maxDist;
  }

  resolve(x: number, y: number, hw: number, hh: number): Vec2 {
    if (!this.blockedAt(x, y, hw, hh)) return { x, y };

    for (let r = RESOLVE_RING; r <= RESOLVE_MAX; r += RESOLVE_RING) {
      for (let i = 0; i < RESOLVE_SAMPLES; i++) {
        const a = (i * Math.PI * 2) / RESOLVE_SAMPLES;
        const nx = x + Math.cos(a) * r;
        const ny = y + Math.sin(a) * r;
        if (!this.blockedAt(nx, ny, hw, hh)) return { x: nx, y: ny };
      }
    }
    return { x, y };
  }
}
