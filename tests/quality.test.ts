/**
 * 第 8 批 F5 测试：特效强度档位与自动降级状态机、粒子上限随档位收缩。
 */
import { afterEach, describe, expect, it } from 'vitest';
import { AUTO_DEGRADE_FPS, QUALITY_CAPS, effectiveQuality, getAutoLevel, nextAutoLevel, setAutoLevel } from '../src/core/quality';
import { FxSystem } from '../src/systems/FxSystem';
import { makeWorld, wire } from './helpers/fakeWorld';

afterEach(() => setAutoLevel('high'));

describe('特效强度档位（F5）', () => {
  it('三档上限依次递减', () => {
    expect(QUALITY_CAPS.high.particles).toBe(256);
    expect(QUALITY_CAPS.medium.particles).toBeLessThan(QUALITY_CAPS.high.particles);
    expect(QUALITY_CAPS.low.particles).toBeLessThan(QUALITY_CAPS.medium.particles);
    expect(QUALITY_CAPS.low.glows).toBeLessThan(QUALITY_CAPS.medium.glows);
    expect(QUALITY_CAPS.low.dust).toBeLessThan(QUALITY_CAPS.medium.dust);
  });

  it('effectiveQuality：显式档位优先；auto / 缺省跟随自动降级等级', () => {
    expect(effectiveQuality({})).toBe('high');
    expect(effectiveQuality({ quality: 'auto' })).toBe('high');
    setAutoLevel('medium');
    expect(getAutoLevel()).toBe('medium');
    expect(effectiveQuality({ quality: 'auto' })).toBe('medium');
    expect(effectiveQuality({})).toBe('medium');
    expect(effectiveQuality({ quality: 'high' })).toBe('high'); // 显式档位不受自动降级影响
    expect(effectiveQuality({ quality: 'low' })).toBe('low');
  });

  it('nextAutoLevel：帧率达标不变，低于阈值逐级降到 low 为止', () => {
    expect(AUTO_DEGRADE_FPS).toBe(45);
    expect(nextAutoLevel('high', 60)).toBe('high');
    expect(nextAutoLevel('high', 45)).toBe('high');
    expect(nextAutoLevel('high', 30)).toBe('medium');
    expect(nextAutoLevel('medium', 30)).toBe('low');
    expect(nextAutoLevel('low', 20)).toBe('low');
  });

  it('低档位下 FxSystem 粒子上限收缩到 96', () => {
    const world = makeWorld();
    world.settings.quality = 'low';
    const fx = new FxSystem(world);
    wire(world, { fx });
    for (let i = 0; i < 12; i++) fx.burst('explosion', 0, 0);
    expect(fx.particleCount).toBe(QUALITY_CAPS.low.particles);
    world.settings.quality = 'high';
    for (let i = 0; i < 12; i++) fx.burst('explosion', 0, 0);
    expect(fx.particleCount).toBe(QUALITY_CAPS.high.particles);
  });
});
