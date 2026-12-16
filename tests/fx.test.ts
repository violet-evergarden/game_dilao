/**
 * 特效系统的单元测试（纯逻辑；render 只用记录调用的假 ctx）。
 */
import { describe, expect, it } from 'vitest';
import { FxSystem } from '../src/systems/FxSystem';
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
