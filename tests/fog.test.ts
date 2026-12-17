import { describe, expect, it } from 'vitest';
import { Fog, TILE } from '../src/core/contracts';
import { generate } from '../src/dungeon/DungeonGenerator';
import { FogOfWar } from '../src/dungeon/FogOfWar';

describe('FogOfWar', () => {
  it('初始全部未探索，越界查询返回 false', () => {
    const fog = new FogOfWar(188, 160);
    expect(fog.width).toBe(188);
    expect(fog.height).toBe(160);
    expect(fog.state.length).toBe(188 * 160);
    expect(Array.from(fog.state).every((v) => v === Fog.None)).toBe(true);
    expect(fog.isVisible(0, 0)).toBe(false);
    expect(fog.isExplored(0, 0)).toBe(false);
    expect(fog.isVisible(-1, 0)).toBe(false);
    expect(fog.isExplored(999, 999)).toBe(false);
    expect(fog.isVisibleAt(-5, -5)).toBe(false);
  });

  it('在起点更新后房间整体可见、远处不可见，version 增长', () => {
    const d = generate(1, 1);
    const fog = new FogOfWar(d.width, d.height);
    const start = d.startRoom;
    const v0 = fog.version;

    fog.update(d, start.centerX, start.centerY);
    expect(fog.version).toBeGreaterThan(v0);

    const stx = Math.floor(start.centerX / TILE);
    const sty = Math.floor(start.centerY / TILE);
    expect(fog.isVisible(stx, sty)).toBe(true);
    expect(fog.isVisibleAt(start.centerX, start.centerY)).toBe(true);
    expect(fog.isExplored(stx, sty)).toBe(true);

    // 房间内部与门瓦片全部可见
    for (let ty = start.y; ty < start.y + start.h; ty++) {
      for (let tx = start.x; tx < start.x + start.w; tx++) {
        expect(fog.isVisible(tx, ty)).toBe(true);
      }
    }
    for (const door of start.doors) {
      for (const ti of door.tiles) {
        expect(fog.isVisible(ti % d.width, Math.floor(ti / d.width))).toBe(true);
      }
    }

    // 远处的 Boss 房间中心不可见、未探索
    const btx = Math.floor(d.bossRoom.centerX / TILE);
    const bty = Math.floor(d.bossRoom.centerY / TILE);
    expect(fog.isVisibleAt(d.bossRoom.centerX, d.bossRoom.centerY)).toBe(false);
    expect(fog.isExplored(btx, bty)).toBe(false);
  });

  it('离开原房间后，原可见格降级为已探索，新位置可见', () => {
    const d = generate(1, 1);
    const fog = new FogOfWar(d.width, d.height);
    const start = d.startRoom;
    fog.update(d, start.centerX, start.centerY);
    const stx = Math.floor(start.centerX / TILE);
    const sty = Math.floor(start.centerY / TILE);
    expect(fog.isVisible(stx, sty)).toBe(true);
    const v1 = fog.version;

    fog.update(d, d.bossRoom.centerX, d.bossRoom.centerY);
    expect(fog.version).toBeGreaterThan(v1);
    expect(fog.isVisible(stx, sty)).toBe(false);
    expect(fog.isExplored(stx, sty)).toBe(true);
    expect(fog.isVisibleAt(d.bossRoom.centerX, d.bossRoom.centerY)).toBe(true);
  });

  it('revealRoom 揭示内部、外墙、门与门外 4 格', () => {
    const d = generate(1, 1);
    const fog = new FogOfWar(d.width, d.height);
    const room = d.bossRoom;
    const v0 = fog.version;
    fog.revealRoom(room);
    expect(fog.version).toBeGreaterThan(v0);

    // 内部 + 外扩 1 格的墙
    for (let ty = room.y - 1; ty <= room.y + room.h; ty++) {
      for (let tx = room.x - 1; tx <= room.x + room.w; tx++) {
        expect(fog.isVisible(tx, ty)).toBe(true);
      }
    }
    // 门及门外 4 格
    for (const door of room.doors) {
      for (const ti of door.tiles) {
        const tx = ti % d.width;
        const ty = Math.floor(ti / d.width);
        expect(fog.isVisible(tx, ty)).toBe(true);
        for (const [dx, dy] of [
          [4, 0],
          [-4, 0],
          [0, 4],
          [0, -4],
        ]) {
          const nx = tx + dx;
          const ny = ty + dy;
          if (nx >= 0 && ny >= 0 && nx < d.width && ny < d.height) {
            expect(fog.isVisible(nx, ny)).toBe(true);
          }
        }
      }
    }
  });

  it('reset 清空为未探索并增加 version', () => {
    const d = generate(2, 1);
    const fog = new FogOfWar(d.width, d.height);
    fog.update(d, d.startRoom.centerX, d.startRoom.centerY);
    const v1 = fog.version;
    expect(v1).toBeGreaterThan(0);

    fog.reset(120, 90);
    expect(fog.width).toBe(120);
    expect(fog.height).toBe(90);
    expect(fog.state.length).toBe(120 * 90);
    expect(fog.version).toBeGreaterThan(v1);
    expect(Array.from(fog.state).every((v) => v === Fog.None)).toBe(true);
    expect(fog.isVisible(10, 10)).toBe(false);
    expect(fog.isExplored(10, 10)).toBe(false);
  });

  it('更新后可见范围受墙阻挡（视线检测生效）', () => {
    const d = generate(1, 1);
    const fog = new FogOfWar(d.width, d.height);
    const start = d.startRoom;
    // 站在起点房间内，Boss 房间等远处不可见；同时检查房间外被墙挡住的位置不会因半径而全亮
    fog.update(d, start.centerX, start.centerY);
    let visibleCount = 0;
    for (let ty = 0; ty < d.height; ty++) {
      for (let tx = 0; tx < d.width; tx++) if (fog.isVisible(tx, ty)) visibleCount++;
    }
    // 起点房间放大约 3 倍后，整间房都可见，但房间外被墙遮挡的部分只露出有限范围
    expect(visibleCount).toBeGreaterThan(start.w * start.h);
    expect(visibleCount).toBeLessThan(start.w * start.h + 300);
  });
});
