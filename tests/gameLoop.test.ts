import { describe, expect, it } from 'vitest';
import { FIXED_DT } from '../src/core/contracts';
import { GameLoop } from '../src/core/GameLoop';

function makeRaf() {
  const pending: ((t: number) => void)[] = [];
  let id = 0;
  const raf = (cb: (t: number) => void): number => {
    pending.push(cb);
    return ++id;
  };
  const runNext = (t: number): void => {
    const cb = pending.shift();
    if (!cb) throw new Error('no pending raf callback');
    cb(t);
  };
  return { raf, pending, runNext };
}

describe('GameLoop', () => {
  it('第一帧只记录时间，不推进逻辑也不渲染', () => {
    const updates: number[] = [];
    const renders: number[] = [];
    const loop = new GameLoop(
      (dt) => updates.push(dt),
      (a) => renders.push(a),
      () => 1,
    );
    loop.tick(1000);
    expect(updates.length).toBe(0);
    expect(renders.length).toBe(0);
  });

  it('不足一个固定步长时不 update，alpha 正确', () => {
    const updates: number[] = [];
    const renders: number[] = [];
    const loop = new GameLoop(
      (dt) => updates.push(dt),
      (a) => renders.push(a),
      () => 1,
    );
    loop.tick(0);
    loop.tick(10); // 0.01s
    expect(updates.length).toBe(0);
    expect(renders.length).toBe(1);
    expect(renders[0]).toBeCloseTo(0.01 / FIXED_DT, 6);
  });

  it('按固定步长累加并推进多步，alpha 为余数', () => {
    const updates: number[] = [];
    const renders: number[] = [];
    const loop = new GameLoop(
      (dt) => updates.push(dt),
      (a) => renders.push(a),
      () => 1,
    );
    loop.tick(0);
    loop.tick(20); // 0.02s → 1 步，余 0.02 - 1/60
    expect(updates.length).toBe(1);
    expect(updates[0]).toBe(FIXED_DT);
    expect(renders[0]).toBeCloseTo((0.02 - FIXED_DT) / FIXED_DT, 6);

    loop.tick(55); // 再 0.035s → 累计 0.055s = 3 步余 0.005s
    expect(updates.length).toBe(3);
    expect(updates.every((dt) => dt === FIXED_DT)).toBe(true);
    expect(renders[1]).toBeCloseTo((0.055 - 3 * FIXED_DT) / FIXED_DT, 6);
  });

  it('单帧超过 0.1 秒按 0.1 秒封顶', () => {
    const updates: number[] = [];
    const renders: number[] = [];
    const loop = new GameLoop(
      (dt) => updates.push(dt),
      (a) => renders.push(a),
      () => 1,
    );
    loop.tick(0);
    loop.tick(5000); // 5 秒 → 封顶 0.1 秒 → 最多 5 步
    expect(updates.length).toBe(5);
    expect(renders.length).toBe(1);
    expect(renders[0]).toBe(0);
  });

  it('步数达到上限 5 时丢弃剩余累加时间（alpha = 0）', () => {
    const updates: number[] = [];
    const renders: number[] = [];
    const loop = new GameLoop(
      (dt) => updates.push(dt),
      (a) => renders.push(a),
      () => 1,
    );
    loop.tick(0);
    loop.tick(90); // 0.09s = 5.4 步 → 只跑 5 步，acc 归零
    expect(updates.length).toBe(5);
    expect(renders[0]).toBe(0);
    // 下一帧重新累加
    loop.tick(90 + 1000 / 60 + 1);
    expect(updates.length).toBe(6);
  });

  it('start 后通过 raf 持续调度，stop 后停止', () => {
    const updates: number[] = [];
    const renders: number[] = [];
    const { raf, pending, runNext } = makeRaf();
    const loop = new GameLoop(
      (dt) => updates.push(dt),
      (a) => renders.push(a),
      raf,
    );
    loop.start();
    expect(pending.length).toBe(1);
    runNext(0); // 第一帧只记时间，并重新调度
    expect(pending.length).toBe(1);
    expect(updates.length).toBe(0);
    runNext(20); // 0.02s → 1 步
    expect(updates.length).toBe(1);
    expect(renders.length).toBe(1);
    expect(pending.length).toBe(1);

    loop.stop();
    runNext(50); // 已停止：直接返回，不再调度
    expect(updates.length).toBe(1);
    expect(pending.length).toBe(0);
  });
});
