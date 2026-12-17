/**
 * 房间地面纹章（只画进静态瓦片块缓存，不影响任何逻辑）：
 *   - Boss 房：暗红 / 紫色的六芒召唤法阵
 *   - 商店房：暖色织纹地毯 + 金色流苏
 *   - 宝箱房：金色圆徽
 *   - 起点房：青绿传送阵纹
 *   - 精英房：暗红战纹
 * 纹章尺寸随房间像素尺寸缩放（房间放大 3 倍后仍与房间比例协调）。
 * 每个分块构建时，对与该分块相交的房间调用一次；坐标减去分块原点后直接绘制，
 * 超出 128×128 分块画布的部分自然被裁掉，相邻分块之间无缝衔接。
 */
import type { IWorld } from '../core/contracts';
import { RoomType, TILE } from '../core/contracts';

type G = CanvasRenderingContext2D;

function dot(g: G, x: number, y: number, c: string, s = 1): void {
  g.fillStyle = c;
  if (s <= 1) g.fillRect(Math.round(x), Math.round(y), 1, 1);
  else g.fillRect(Math.round(x) - (s >> 1), Math.round(y) - (s >> 1), s, s);
}

function ring(g: G, cx: number, cy: number, r: number, c: string, thickness = 1, dash = 0, gap = 0, phase = 0): void {
  if (r < 1) return;
  const steps = Math.max(12, Math.ceil(r * 6.5));
  const period = dash + gap;
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    if (dash > 0 && (a * r + phase) % period > dash) continue;
    dot(g, cx + Math.cos(a) * r, cy + Math.sin(a) * r, c, thickness);
  }
}

/** 像素直线（Bresenham） */
function pline(g: G, x0: number, y0: number, x1: number, y1: number, c: string): void {
  let ax = Math.round(x0);
  let ay = Math.round(y0);
  const bx = Math.round(x1);
  const by = Math.round(y1);
  const dx = Math.abs(bx - ax);
  const dy = -Math.abs(by - ay);
  const sx = ax < bx ? 1 : -1;
  const sy = ay < by ? 1 : -1;
  let err = dx + dy;
  g.fillStyle = c;
  for (;;) {
    g.fillRect(ax, ay, 1, 1);
    if (ax === bx && ay === by) break;
    const e2 = err * 2;
    if (e2 >= dy) {
      err += dy;
      ax += sx;
    }
    if (e2 <= dx) {
      err += dx;
      ay += sy;
    }
  }
}

function diamond(g: G, cx: number, cy: number, r: number, c: string): void {
  g.fillStyle = c;
  for (let k = -r; k <= r; k++) {
    const half = r - Math.abs(k);
    g.fillRect(Math.round(cx) - half, Math.round(cy) + k, half * 2 + 1, 1);
  }
}

function bossCircle(g: G, cx: number, cy: number, r: number, purple: boolean): void {
  if (r < 14) return;
  const c1 = purple ? '#3a1f63' : '#5c1630';
  const c2 = purple ? '#7b3fc4' : '#9c2433';
  const c3 = purple ? '#b07cf0' : '#d1403f';
  const thick = Math.max(2, Math.round(r / 44));
  g.globalAlpha = 0.2;
  g.fillStyle = c1;
  g.beginPath();
  g.arc(cx, cy, r, 0, Math.PI * 2);
  g.fill();
  // 外环 + 虚线环 + 内环
  g.globalAlpha = 0.85;
  ring(g, cx, cy, r, c2, thick);
  g.globalAlpha = 0.7;
  ring(g, cx, cy, r - thick * 2, c3, 1, 4, 3);
  g.globalAlpha = 0.55;
  ring(g, cx, cy, r * 0.62, c2, 1);
  // 12 个刻度
  g.globalAlpha = 0.8;
  const tickIn = Math.max(8, r * 0.14);
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2;
    pline(g, cx + Math.cos(a) * (r - thick * 2), cy + Math.sin(a) * (r - thick * 2), cx + Math.cos(a) * (r - thick * 2 - tickIn), cy + Math.sin(a) * (r - thick * 2 - tickIn), c3);
  }
  // 六芒星（两个交叠的三角形）
  g.globalAlpha = 0.5;
  const rr = r * 0.62;
  for (let tri = 0; tri < 2; tri++) {
    for (let k = 0; k < 3; k++) {
      const a0 = (k / 3) * Math.PI * 2 + (tri * Math.PI) / 3 - Math.PI / 2;
      const a1 = ((k + 1) / 3) * Math.PI * 2 + (tri * Math.PI) / 3 - Math.PI / 2;
      pline(g, cx + Math.cos(a0) * rr, cy + Math.sin(a0) * rr, cx + Math.cos(a1) * rr, cy + Math.sin(a1) * rr, c2);
    }
  }
  // 中心魔眼
  const eye = Math.max(5, Math.round(r * 0.1));
  g.globalAlpha = 0.9;
  ring(g, cx, cy, eye, c3, Math.max(2, Math.round(eye / 4)));
  dot(g, cx, cy, c3, Math.max(2, Math.round(eye / 2)));
  // 四角小菱形
  g.globalAlpha = 0.7;
  const dr = Math.max(2, Math.round(r * 0.03));
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
    diamond(g, cx + Math.cos(a) * r * 0.82, cy + Math.sin(a) * r * 0.82, dr, c3);
  }
}

function shopRug(g: G, cx: number, cy: number, w: number, h: number, purple: boolean): void {
  const rw = Math.min(w - 56, 208);
  const rh = Math.min(h - 90, 60);
  if (rw < 40 || rh < 16) return;
  const x0 = Math.round(cx - rw / 2);
  const y0 = Math.round(cy - rh / 2);
  g.globalAlpha = 0.82;
  g.fillStyle = purple ? '#2c1747' : '#3b1a22';
  g.fillRect(x0, y0, rw, rh);
  // 金边
  g.globalAlpha = 0.9;
  g.fillStyle = purple ? '#7b3fc4' : '#8a5a14';
  g.fillRect(x0, y0, rw, 2);
  g.fillRect(x0, y0 + rh - 2, rw, 2);
  g.fillRect(x0, y0, 2, rh);
  g.fillRect(x0 + rw - 2, y0, 2, rh);
  g.fillStyle = purple ? '#b07cf0' : '#d99a1e';
  g.fillRect(x0 + 4, y0 + 4, rw - 8, 1);
  g.fillRect(x0 + 4, y0 + rh - 5, rw - 8, 1);
  // 中间菱形花纹
  const my = y0 + (rh >> 1);
  for (let x = x0 + 16; x <= x0 + rw - 16; x += 14) diamond(g, x, my, 3, purple ? '#dcb8ff' : '#f2c94c');
  // 两端流苏
  g.fillStyle = purple ? '#dcb8ff' : '#ffd24a';
  for (let y = y0 + 3; y < y0 + rh - 3; y += 4) {
    g.fillRect(x0 - 2, y, 2, 2);
    g.fillRect(x0 + rw, y, 2, 2);
  }
}

function treasureSeal(g: G, cx: number, cy: number, r: number): void {
  g.globalAlpha = 0.6;
  ring(g, cx, cy, r, '#d99a1e', 2);
  ring(g, cx, cy, r * 0.65, '#ffd24a', 1, 3, 2);
  g.globalAlpha = 0.45;
  diamond(g, cx, cy, Math.round(r * 0.36), '#f2c94c');
  g.globalAlpha = 0.75;
  const dotR = Math.max(2, Math.round(r * 0.12));
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2;
    dot(g, cx + Math.cos(a) * r * 0.82, cy + Math.sin(a) * r * 0.82, '#fff0a0', dotR);
  }
}

function startSeal(g: G, cx: number, cy: number, purple: boolean, r: number): void {
  const c1 = purple ? '#73a9f2' : '#35b8a6';
  const c2 = purple ? '#dcb8ff' : '#8ee8d0';
  g.globalAlpha = 0.42;
  ring(g, cx, cy, r, c1, 1, 5, 3);
  g.globalAlpha = 0.34;
  ring(g, cx, cy, r * 0.66, c1, 1);
  g.globalAlpha = 0.5;
  const dr = Math.max(2, Math.round(r * 0.1));
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2;
    diamond(g, cx + Math.cos(a) * r * 0.8, cy + Math.sin(a) * r * 0.8, dr, c2);
    pline(g, cx + Math.cos(a) * r * 0.35, cy + Math.sin(a) * r * 0.35, cx + Math.cos(a) * r * 0.52, cy + Math.sin(a) * r * 0.52, c2);
  }
  g.globalAlpha = 0.42;
  diamond(g, cx, cy, Math.max(3, Math.round(r * 0.12)), c2);
}

function eliteMark(g: G, cx: number, cy: number, r: number): void {
  g.globalAlpha = 0.5;
  ring(g, cx, cy, r, '#8a1f3a', 2);
  g.globalAlpha = 0.55;
  ring(g, cx, cy, r * 0.6, '#d1403f', 1, 3, 2);
  g.globalAlpha = 0.45;
  const d = Math.round(r * 0.62);
  pline(g, cx - d, cy - d, cx + d, cy + d, '#d1403f');
  pline(g, cx + d, cy - d, cx - d, cy + d, '#d1403f');
}

/** 把与当前分块相交的房间地面纹章画进分块画布（originX/originY 为分块左上角的世界像素坐标） */
export function paintRoomMotifs(g: G, world: IWorld, originX: number, originY: number, chunkPx: number): void {
  const rooms = world.dungeon.rooms;
  const purple = world.floor === 3;
  for (let i = 0; i < rooms.length; i++) {
    const room = rooms[i];
    if (room.type === RoomType.Normal) continue;
    const rx = room.x * TILE - originX;
    const ry = room.y * TILE - originY;
    const w = room.w * TILE;
    const h = room.h * TILE;
    if (rx + w <= 0 || ry + h <= 0 || rx >= chunkPx || ry >= chunkPx) continue;
    const cx = room.centerX - originX;
    const cy = room.centerY - originY;
    const minSide = Math.min(w, h);
    g.save();
    if (room.type === RoomType.Boss) {
      const r = Math.max(10, Math.min(132, (minSide - 48) * 0.36));
      bossCircle(g, cx, cy, r, purple);
    } else if (room.type === RoomType.Shop) {
      shopRug(g, cx, ry + 46, w, h, purple);
    } else if (room.type === RoomType.Treasure) {
      treasureSeal(g, cx, cy, Math.max(12, Math.min(56, minSide * 0.15)));
    } else if (room.type === RoomType.Start) {
      startSeal(g, cx, cy, purple, Math.max(14, Math.min(60, minSide * 0.17)));
    } else if (room.type === RoomType.Elite) {
      eliteMark(g, cx, cy, Math.max(12, Math.min(56, minSide * 0.15)));
    }
    g.restore();
  }
}
