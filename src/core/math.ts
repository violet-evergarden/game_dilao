/**
 * 通用数学工具（叶子模块，无依赖）。
 * 所有模块直接 import 本文件；不要在这里引入任何游戏状态。
 */
import type { Vec2 } from './contracts';

export const TAU = Math.PI * 2;

/** 把 v 限制在 [min, max] */
export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/** 线性插值 */
export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** 让 v 以不超过 maxDelta 的步长逼近 target */
export function approach(v: number, target: number, maxDelta: number): number {
  if (v < target) return Math.min(v + maxDelta, target);
  return Math.max(v - maxDelta, target);
}

export function distSq(ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  return dx * dx + dy * dy;
}

export function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.sqrt(distSq(ax, ay, bx, by));
}

/** 从 (ax,ay) 指向 (bx,by) 的角度（弧度，atan2 约定，范围 -π..π） */
export function angleTo(ax: number, ay: number, bx: number, by: number): number {
  return Math.atan2(by - ay, bx - ax);
}

/** 把角度规范到 (-π, π] */
export function wrapAngle(a: number): number {
  a = a % TAU;
  if (a > Math.PI) a -= TAU;
  else if (a <= -Math.PI) a += TAU;
  return a;
}

/** 从 a 转到 b 的最短有符号角度差 */
export function angleDiff(a: number, b: number): number {
  return wrapAngle(b - a);
}

/** 把角度规范到 [0, 2π) */
export function wrapAnglePositive(a: number): number {
  a = a % TAU;
  return a < 0 ? a + TAU : a;
}

/** 返回单位向量（零向量返回 {x:1,y:0}） */
export function normalize(x: number, y: number): Vec2 {
  const l = Math.sqrt(x * x + y * y);
  if (l < 1e-6) return { x: 1, y: 0 };
  return { x: x / l, y: y / l };
}

/** 点是否在矩形内（矩形由左上角与宽高给出） */
export function pointInRect(px: number, py: number, rx: number, ry: number, rw: number, rh: number): boolean {
  return px >= rx && px < rx + rw && py >= ry && py < ry + rh;
}

/** 圆与轴对齐矩形是否相交 */
export function circleRectOverlap(cx: number, cy: number, r: number, rx: number, ry: number, rw: number, rh: number): boolean {
  const nx = clamp(cx, rx, rx + rw);
  const ny = clamp(cy, ry, ry + rh);
  return distSq(cx, cy, nx, ny) <= r * r;
}

/** 整数坐标哈希 → [0,1)。用于确定性的地板/装饰变体，不要用于玩法随机。 */
export function hash2D(x: number, y: number, seed = 0): number {
  let h = (x * 374761393 + y * 668265263 + seed * 2147483647) | 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967296;
}

/** 32 位整数哈希（用于由种子派生新种子） */
export function hashInt(a: number, b = 0): number {
  let h = (a ^ 0x9e3779b9) + Math.imul(b, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return (h ^ (h >>> 15)) >>> 0;
}

/** 数值格式化：保留 n 位小数但去掉多余的 0 */
export function fmt(n: number, digits = 1): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(digits).replace(/\.?0+$/, '');
}
