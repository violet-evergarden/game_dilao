import { describe, expect, it } from 'vitest';
import { TILE, TileType } from '../src/core/contracts';
import { TileMap } from '../src/dungeon/TileMap';
import { CollisionSystem } from '../src/systems/CollisionSystem';

/**
 * 10×8 小地图（160×128 像素）：
 * - 四周一圈墙
 * - 内部 x=5, y=2..5 一堵竖直墙
 * - (3,3) 石柱
 * - (7,4) 深坑（挡移动不挡子弹）
 */
function makeWorld() {
  const map = new TileMap(10, 8, 42);
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 10; x++) {
      const border = x === 0 || y === 0 || x === 9 || y === 7;
      map.set(x, y, border ? TileType.Wall : TileType.Floor);
    }
  }
  for (let y = 2; y <= 5; y++) map.set(5, y, TileType.Wall);
  map.set(3, 3, TileType.Pillar);
  map.set(7, 4, TileType.Pit);

  const cs = new CollisionSystem();
  cs.setMap(map);
  return { map, cs };
}

describe('CollisionSystem', () => {
  it('blockedAt：空地 / 墙内 / 贴墙边界容差', () => {
    const { cs } = makeWorld();
    // 空地 (2,2) 中心
    expect(cs.blockedAt(40, 40, 5, 5)).toBe(false);
    // 墙内 (5,2) 中心
    expect(cs.blockedAt(88, 40, 5, 5)).toBe(true);
    // 墙左侧边界 x=80：矩形右边恰好贴在 80，不算重叠
    expect(cs.blockedAt(75, 40, 5, 5)).toBe(false);
    // 越过边界一点就算重叠
    expect(cs.blockedAt(75.1, 40, 5, 5)).toBe(true);
    // 贴地图外边界（墙 tiles 仍会撞墙，但边界容差同样生效）
    expect(cs.blockedAt(16 + 5, 40, 5, 5)).toBe(false); // 左边贴 (0,2) 墙右边界 16
    // 深坑挡移动
    expect(cs.blockedAt(TILE * 7 + 8, TILE * 4 + 8, 5, 5)).toBe(true);
    // 石柱挡移动
    expect(cs.blockedAt(TILE * 3 + 8, TILE * 3 + 8, 5, 5)).toBe(true);
  });

  it('move：撞墙停下并返回 true', () => {
    const { cs } = makeWorld();
    const body = { x: 70, y: 40, hw: 5, hh: 5 };
    const blocked = cs.move(body, 20, 0);
    expect(blocked).toBe(true);
    // 墙从 x=80 开始，矩形右边不超过 80
    expect(body.x + body.hw).toBeLessThanOrEqual(80);
    expect(cs.blockedAt(body.x, body.y, 5, 5)).toBe(false);
    expect(body.y).toBe(40);
  });

  it('move：身体已压在实心瓦片里时先自解卡，不会永远动不了', () => {
    const { cs } = makeWorld();
    // 模拟"门在身后关上"：身体一半压在 x=5 的竖墙上（墙从 80 开始，中心在 77，右边缘 82）
    const body = { x: 77, y: 56, hw: 5, hh: 5 };
    expect(cs.blockedAt(body.x, body.y, 5, 5)).toBe(true);
    cs.move(body, 0.5, 0);
    // 被推出到最近的空位，并且不再与实心瓦片重叠
    expect(cs.blockedAt(body.x, body.y, 5, 5)).toBe(false);
    expect(body.x + body.hw).toBeLessThanOrEqual(80);
  });

  it('move：未被阻挡时移动并返回 false', () => {
    const { cs } = makeWorld();
    const body = { x: 40, y: 40, hw: 5, hh: 5 };
    const blocked = cs.move(body, 4, 2);
    expect(blocked).toBe(false);
    expect(body.x).toBeCloseTo(44, 6);
    expect(body.y).toBeCloseTo(42, 6);
  });

  it('move：贴墙滑动（X 被挡但 Y 方向继续移动）', () => {
    const { cs } = makeWorld();
    const body = { x: 70, y: 40, hw: 5, hh: 5 };
    const blocked = cs.move(body, 10, 8);
    expect(blocked).toBe(true);
    expect(body.x + body.hw).toBeLessThanOrEqual(80);
    expect(body.x).toBeGreaterThan(70);
    expect(body.y).toBeCloseTo(48, 6);
    expect(cs.blockedAt(body.x, body.y, 5, 5)).toBe(false);
  });

  it('move：大位移拆步，防止高速穿墙', () => {
    const { cs } = makeWorld();
    // 若一步到位，x=110 位于墙右侧空地 (6,2)，会穿墙
    const body = { x: 70, y: 40, hw: 5, hh: 5 };
    const blocked = cs.move(body, 40, 0);
    expect(blocked).toBe(true);
    expect(body.x + body.hw).toBeLessThanOrEqual(80);
    expect(body.x).toBeGreaterThan(70);
    expect(cs.blockedAt(body.x, body.y, 5, 5)).toBe(false);
  });

  it('lineOfSight：空地通视、被墙阻挡、深坑不挡', () => {
    const { cs } = makeWorld();
    // (2,2) → (4,2) 不穿墙
    expect(cs.lineOfSight(40, 40, 72, 40)).toBe(true);
    // (2,2) → (6,2) 穿过 x=5 的墙
    expect(cs.lineOfSight(40, 40, 100, 40)).toBe(false);
    // 同瓦片内
    expect(cs.lineOfSight(36, 36, 42, 42)).toBe(true);
    // 穿过深坑 (7,4)：不挡子弹
    expect(cs.lineOfSight(96, 72, 136, 72)).toBe(true);
    // 穿过石柱 (3,3)：挡子弹
    expect(cs.lineOfSight(TILE * 2 + 8, TILE * 3 + 8, TILE * 4 + 8, TILE * 3 + 8)).toBe(false);
  });

  it('lineOfSight：起点所在瓦片不检查', () => {
    const { cs } = makeWorld();
    // 起点在墙 (5,2) 内，朝左射向右边的空地 (3,2)
    expect(cs.lineOfSight(88, 40, 60, 40)).toBe(true);
    // 但中途再遇到别的墙仍会被挡（墙 (5,2) → 左穿到 x=5? 不涉及；用竖直方向验证）
    expect(cs.lineOfSight(88, 40, 88, 120)).toBe(false);
  });

  it('rayDistance：沿方向到最近挡子弹瓦片的距离', () => {
    const { cs } = makeWorld();
    // 从 (40,40) 向右：墙 (5,2) 左边界在 x=80 → 距离 40
    expect(cs.rayDistance(40, 40, 1, 0, 100)).toBeCloseTo(40, 6);
    // 从 (100,40) 向左：墙右边界 96，每 2 像素步进 → d=6 时 x=94 进入墙
    expect(cs.rayDistance(100, 40, -1, 0, 100)).toBeCloseTo(6, 6);
    // 无遮挡时返回 maxDist
    expect(cs.rayDistance(24, 24, 1, 0, 12)).toBeCloseTo(12, 6);
    // 方向向量自动归一化
    expect(cs.rayDistance(40, 40, 5, 0, 100)).toBeCloseTo(40, 6);
    // 深坑不挡子弹：穿过 (7,4)
    expect(cs.rayDistance(96, 72, 1, 0, 32)).toBeCloseTo(32, 6);
    // 石柱挡子弹：(3,3) 区域 x=48..64，从 (32,56) 向右 → 距离 16
    expect(cs.rayDistance(32, TILE * 3 + 8, 1, 0, 100)).toBeCloseTo(16, 6);
  });

  it('resolve：未重叠时原样返回', () => {
    const { cs } = makeWorld();
    const p = cs.resolve(40, 40, 5, 5);
    expect(p).toEqual({ x: 40, y: 40 });
  });

  it('resolve：卡进墙里时推到最近合法位置', () => {
    const { cs } = makeWorld();
    // 墙 (5,2) 中心 (88,40)，最近出口是左侧 x<=75（距离约 13）
    const p = cs.resolve(88, 40, 5, 5);
    expect(cs.blockedAt(p.x, p.y, 5, 5)).toBe(false);
    const d = Math.hypot(p.x - 88, p.y - 40);
    expect(d).toBeGreaterThan(0);
    expect(d).toBeLessThanOrEqual(32);
    // 找到的应是较近的合法位置（不应绕到墙另一侧 > 20 像素）
    expect(d).toBeLessThan(18);
  });

  it('resolve：32 像素内找不到合法位置时返回原位置', () => {
    const map = new TileMap(10, 8, 1);
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 10; x++) map.set(x, y, TileType.Wall);
    }
    const cs = new CollisionSystem();
    cs.setMap(map);
    const p = cs.resolve(80, 64, 5, 5);
    expect(p).toEqual({ x: 80, y: 64 });
  });
});
