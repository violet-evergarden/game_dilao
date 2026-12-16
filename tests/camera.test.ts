import { afterEach, describe, expect, it, vi } from 'vitest';
import { Camera } from '../src/core/Camera';
import { LOGICAL_H, LOGICAL_W } from '../src/core/contracts';

/** 视口中心点（无边界时 snapTo 到它，相机左上角正好是 (0, 0)） */
const CX = LOGICAL_W / 2;
const CY = LOGICAL_H / 2;

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Camera', () => {
  it('无边界时 update 一步到位跟随目标（视口居中）', () => {
    const cam = new Camera();
    cam.snapTo(0, 0);
    cam.update(1, 100, 80);
    expect(cam.x).toBe(100 - LOGICAL_W / 2);
    expect(cam.y).toBe(80 - LOGICAL_H / 2);
  });

  it('update 按 k = min(1, 12×dt) 平滑逼近', () => {
    const cam = new Camera();
    cam.snapTo(0, 0); // cx = -LOGICAL_W / 2, cy = -LOGICAL_H / 2
    const cx0 = -LOGICAL_W / 2;
    const cy0 = -LOGICAL_H / 2;
    // k = 0.5：目标在视口中心右侧 50、正下方（desiredX = 50, desiredY = 0）
    cam.update(1 / 24, CX + 50, CY);
    expect(cam.x).toBe(Math.round(cx0 + (50 - cx0) * 0.5));
    expect(cam.y).toBe(Math.round(cy0 + (0 - cy0) * 0.5));
  });

  it('snapTo 立即对准目标', () => {
    const cam = new Camera();
    cam.update(1, 300, 200);
    cam.snapTo(40, 60);
    expect(cam.x).toBe(40 - LOGICAL_W / 2);
    expect(cam.y).toBe(60 - LOGICAL_H / 2);
  });

  it('setBounds 夹紧在世界范围内', () => {
    const cam = new Camera();
    cam.setBounds(1280, 720);
    cam.snapTo(2000, 2000);
    expect(cam.x).toBe(1280 - LOGICAL_W);
    expect(cam.y).toBe(720 - LOGICAL_H);
    cam.snapTo(-100, -100);
    expect(cam.x).toBe(0);
    expect(cam.y).toBe(0);
    cam.update(1, 640, 360);
    expect(cam.x).toBe(640 - LOGICAL_W / 2);
    expect(cam.y).toBe(360 - LOGICAL_H / 2);
  });

  it('地图比视口小时居中', () => {
    const cam = new Camera();
    cam.setBounds(200, 100);
    cam.update(1, 100, 50);
    expect(cam.x).toBe(Math.round((200 - LOGICAL_W) / 2));
    expect(cam.y).toBe(Math.round((100 - LOGICAL_H) / 2));
  });

  it('震动按剩余时间线性衰减', () => {
    vi.spyOn(Math, 'random').mockReturnValue(1); // 固定取正向最大偏移
    const cam = new Camera();
    cam.snapTo(CX, CY); // 无边界：cx = 0, cy = 0
    cam.shake(4, 1);
    cam.update(0.5, CX, CY);
    // 剩余 0.5s：幅度 4 * 0.5 = 2
    expect(cam.x).toBe(2);
    expect(cam.y).toBe(2);
    cam.update(0.25, CX, CY);
    // 剩余 0.25s：幅度 4 * 0.25 = 1
    expect(cam.x).toBe(1);
    expect(cam.y).toBe(1);
    cam.update(0.3, CX, CY);
    // 震动结束
    expect(cam.x).toBe(0);
    expect(cam.y).toBe(0);
  });

  it('shakeEnabled = false 时不产生震动偏移', () => {
    vi.spyOn(Math, 'random').mockReturnValue(1);
    const cam = new Camera();
    cam.snapTo(CX, CY);
    cam.shakeEnabled = false;
    cam.shake(6, 1);
    cam.update(0.5, CX, CY);
    expect(cam.x).toBe(0);
    expect(cam.y).toBe(0);
  });

  it('snapTo 清除震动', () => {
    vi.spyOn(Math, 'random').mockReturnValue(1);
    const cam = new Camera();
    cam.snapTo(CX, CY);
    cam.shake(4, 1);
    cam.update(0.5, CX, CY);
    expect(cam.x).toBe(2);
    cam.snapTo(CX, CY);
    expect(cam.x).toBe(0);
    expect(cam.y).toBe(0);
    cam.update(0.1, CX, CY);
    expect(cam.x).toBe(0);
  });

  it('screenToWorld / worldToScreen 坐标换算互逆', () => {
    const cam = new Camera();
    cam.snapTo(0, 0); // cx = -LOGICAL_W / 2, cy = -LOGICAL_H / 2
    const w = cam.screenToWorld(10, 20);
    expect(w).toEqual({ x: 10 - CX, y: 20 - CY });
    const s = cam.worldToScreen(w.x, w.y);
    expect(s).toEqual({ x: 10, y: 20 });
    const w2 = cam.screenToWorld(0, 0);
    expect(w2).toEqual({ x: -CX, y: -CY });
  });
});
