// Regression: ISSUE-002 — 触摸在 UI 状态（背包等）下点击左半屏被虚拟摇杆吞掉，界面元素无法点击
// Found by /qa on 2026-12-16
// Report: .gstack/qa-reports/run-20261216T172325Z/qa-report-game_dilao-2026-12-16.md
/**
 * 输入管理器：触摸指针在 UI 状态（菜单 / 背包 / 商店 / 升级三选一 / 暂停 / 结算）下
 * 必须作为 UI 指针（pointerPressed / pointerDown）交给界面，不能启动虚拟摇杆或触发虚拟按键。
 */
import { describe, expect, it } from 'vitest';
import { InputManager } from '../src/core/InputManager';

type Handler = (e: unknown) => void;

function makeManager(): { mgr: InputManager; fire: (type: string, e: Record<string, unknown>) => void } {
  const handlers: Record<string, Handler[]> = {};
  const canvas = {
    addEventListener(type: string, fn: Handler) {
      (handlers[type] ??= []).push(fn);
    },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 640, height: 360 }),
  };
  const mgr = new InputManager(canvas as unknown as HTMLCanvasElement);
  const fire = (type: string, e: Record<string, unknown>): void => {
    const ev = { pointerType: 'touch', pointerId: 7, button: 0, clientX: 0, clientY: 0, buttons: 1, preventDefault() {}, ...e };
    for (const fn of handlers[type] ?? []) fn(ev);
  };
  return { mgr, fire };
}

describe('InputManager UI 模式下的触摸路由', () => {
  it('（回归）UI 模式下触摸左半屏道具格（逻辑 44,260）应产生 pointerPressed 且不启动摇杆', () => {
    const { mgr, fire } = makeManager();
    mgr.setUiMode(true);
    fire('pointerdown', { clientX: 44, clientY: 260 });
    mgr.poll();
    expect(mgr.state.pointerPressed).toBe(true);
    expect(mgr.state.pointerDown).toBe(true);
    expect(mgr.state.pointerX).toBeCloseTo(44);
    expect(mgr.state.pointerY).toBeCloseTo(260);
    expect(mgr.joystick.active).toBe(false);
    expect(mgr.state.moveX).toBe(0);
    // 抬起：pointerReleased 边沿 + pointerDown 归 false
    fire('pointerup', { clientX: 44, clientY: 260, buttons: 0 });
    mgr.endFrame();
    mgr.poll();
    expect(mgr.state.pointerReleased).toBe(true);
    expect(mgr.state.pointerDown).toBe(false);
  });

  it('游戏状态下同样的触摸点启动虚拟摇杆（保持原有行为）', () => {
    const { mgr, fire } = makeManager();
    mgr.setUiMode(false);
    fire('pointerdown', { clientX: 44, clientY: 260, pointerId: 3 });
    mgr.poll();
    expect(mgr.joystick.active).toBe(true);
    expect(mgr.state.pointerPressed).toBe(false);
    // 拖动可驱动移动向量
    fire('pointermove', { clientX: 44 + 40, clientY: 260, pointerId: 3 });
    mgr.endFrame();
    mgr.poll();
    expect(mgr.state.moveX).toBeGreaterThan(0.5);
  });

  it('从游戏状态切入 UI 模式时释放残留的摇杆与虚拟按键，之后触摸全部走 UI 指针', () => {
    const { mgr, fire } = makeManager();
    fire('pointerdown', { clientX: 44, clientY: 260, pointerId: 3 });
    mgr.poll();
    expect(mgr.joystick.active).toBe(true);
    mgr.setUiMode(true);
    expect(mgr.joystick.active).toBe(false);
    mgr.reset();
    // 右半屏技能按钮区域在 UI 模式下也是 UI 指针（例如点击升级卡片的确认按钮）
    fire('pointerdown', { clientX: 320, clientY: 265, pointerId: 5 });
    mgr.poll();
    expect(mgr.state.pointerPressed).toBe(true);
    expect(mgr.state.skillDown).toBe(false);
    expect(mgr.state.skillHeld).toBe(false);
  });
});
