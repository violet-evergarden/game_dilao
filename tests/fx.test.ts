/**
 * 特效系统的单元测试（纯逻辑；render 只用记录调用的假 ctx）。
 */
import { describe, expect, it } from 'vitest';
import { FxSystem } from '../src/systems/FxSystem';
import type { FxSink } from '../src/systems/FxSystem';
import { makeWorld, wire } from './helpers/fakeWorld';

function fakeCtx(): CanvasRenderingContext2D {
  const target: Record<string | symbol, unknown> = {};
  return new Proxy(target, {
    get: (t, k) => (k in t ? t[k] : () => undefined),
    set: (t, k, v) => {
      t[k] = v;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
}

function setup() {
  const world = makeWorld();
  const fx = new FxSystem(world);
  wire(world, { fx });
  return { world, fx };
}

describe('FxSystem', () => {
  it('粒子爆发按预设数量生成', () => {
    const { fx } = setup();
    fx.burst('hit', 10, 10);
    expect(fx.particleCount).toBe(6);
    fx.burst('explosion', 10, 10);
    expect(fx.particleCount).toBe(32);
  });

  it('粒子总数不超过上限', () => {
    const { fx } = setup();
    for (let i = 0; i < 30; i++) fx.burst('explosion', 0, 0);
    expect(fx.particleCount).toBe(256);
  });

  it('粒子到期后被回收', () => {
    const { fx } = setup();
    fx.burst('spark', 0, 0);
    fx.update(0.1);
    expect(fx.particleCount).toBe(4);
    fx.update(0.2);
    expect(fx.particleCount).toBe(0);
  });

  it('技能预警到期触发回调后移除；没有回调也不会报错', () => {
    const { fx } = setup();
    let fired = 0;
    fx.telegraphCircle(0, 0, 10, 0.5, () => fired++);
    fx.telegraphLine(0, 0, 30, 0, 6, 0.3);
    expect(fx.telegraphCount).toBe(2);
    fx.update(0.2);
    expect(fired).toBe(0);
    fx.update(0.2);
    expect(fx.telegraphCount).toBe(1);
    fx.update(0.2);
    expect(fx.telegraphCount).toBe(0);
    expect(fired).toBe(1);
  });

  it('预警回调里可以生成新的预警', () => {
    const { fx } = setup();
    fx.telegraphCircle(0, 0, 10, 0.1, () => fx.telegraphCircle(5, 5, 10, 0.1));
    fx.update(0.2);
    expect(fx.telegraphCount).toBe(1);
  });

  it('预警数量有上限', () => {
    const { fx } = setup();
    for (let i = 0; i < 40; i++) fx.telegraphCircle(i, 0, 10, 1);
    expect(fx.telegraphCount).toBe(24);
  });

  it('clear 清空全部特效', () => {
    const { fx } = setup();
    fx.burst('fire', 0, 0);
    fx.text(0, 0, '12', '#ffffff', true);
    fx.ring(0, 0, 20, '#ffffff', 0.3);
    fx.slash(0, 0, 0, 24, 1, '#ffffff');
    fx.telegraphCircle(0, 0, 10, 1);
    fx.clear();
    expect(fx.particleCount).toBe(0);
    expect(fx.telegraphCount).toBe(0);
  });

  it('预警触发瞬间在落点 / 末端闪出一圈白金色扩散环（第 8 批 V6）', () => {
    const { fx } = setup();
    const rings: [number, number, number, string][] = [];
    const sink: FxSink = {
      dot() {},
      text() {},
      line() {},
      circleFill() {},
      telegraphLine() {},
      ring(x, y, r, color) {
        rings.push([x, y, r, color]);
      },
    };
    fx.telegraphCircle(10, 20, 12, 0.2);
    fx.telegraphLine(0, 0, 40, 8, 8, 0.2);
    fx.renderWith(sink, 0, 0);
    expect(rings.some(([, , , c]) => c === '#fff0a0')).toBe(false);
    rings.length = 0;
    fx.update(0.25); // 两个预警同时到期
    fx.renderWith(sink, 0, 0);
    const flashes = rings.filter(([, , , c]) => c === '#fff0a0');
    expect(flashes).toHaveLength(2);
    // 后台按倒序遍历到期预警，顺序不固定：按位置找
    const circleFlash = flashes.find(([x, y]) => x === 10 && y === 20);
    const lineFlash = flashes.find(([x, y]) => x === 40 && y === 8);
    expect(circleFlash).toBeDefined(); // 圆形：落点
    expect(lineFlash).toBeDefined(); // 直线：末端
    // 圆环扩散从 30% 半径起步（11 → 3、9 → 3），随后逐帧长大
    expect(circleFlash![2]).toBe(3); // round(max(6, round(12 × 0.9)) × 0.3)
    expect(lineFlash![2]).toBe(3); // round(max(6, round(半宽 4 × 2.2)) × 0.3)
    // 预警本体已移除，不再画红色轮廓
    expect(rings.some(([, , , c]) => c === '#d1403f' || c === '#f0705a')).toBe(false);
  });

  it('新预设：goo / bone / wisp 的粒子数分别为 6 / 5 / 6', () => {
    const { fx } = setup();
    fx.burst('goo', 0, 0);
    expect(fx.particleCount).toBe(6);
    fx.burst('bone', 0, 0);
    expect(fx.particleCount).toBe(11);
    fx.burst('wisp', 0, 0);
    expect(fx.particleCount).toBe(17);
  });

  it('render 绘制粒子、圆环、刀光与预警（不含飘字）不抛错', () => {
    const { fx } = setup();
    fx.burst('crit', 5, 5);
    fx.ring(0, 0, 20, '#ffffff', 0.3);
    fx.slash(0, 0, 0.5, 24, 2, '#ffffff');
    fx.telegraphCircle(10, 10, 12, 0.5);
    fx.telegraphLine(0, 0, 40, 10, 8, 0.5);
    fx.update(0.05);
    const ctx = fakeCtx();
    expect(() => fx.render(ctx, 3, 4)).not.toThrow();
    expect(ctx.globalAlpha).toBe(1);
  });
});
