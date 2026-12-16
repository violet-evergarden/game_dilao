import { describe, expect, it } from 'vitest';
import type { AnimDef, AnimState, ISpriteManager } from '../src/core/contracts';
import { AnimationManager } from '../src/renderer/AnimationManager';

const idle: AnimDef = { frames: [0, 1], fps: 10, loop: true };
const walk: AnimDef = { frames: [2, 3, 4, 5], fps: 10, loop: true };
const attack: AnimDef = { frames: [6, 7], fps: 10, loop: false };

const sets: Record<string, Record<string, AnimDef>> = {
  player: { idle, walk, attack },
  slime: { idle },
};

const fakeSprites = {
  animDef(sheetKey: string, name: string): AnimDef | undefined {
    return sets[sheetKey]?.[name];
  },
};

function makeManager(): AnimationManager {
  return new AnimationManager(fakeSprites as Pick<ISpriteManager, 'animDef'>);
}

function makeAnim(): AnimState {
  return { name: '', frame: 0, t: 0, done: false };
}

describe('AnimationManager.play', () => {
  it('切换到新动画时重置 frame / t / done', () => {
    const m = makeManager();
    const anim = makeAnim();
    m.play(anim, 'player', 'idle');
    anim.frame = 1;
    anim.t = 0.1;
    m.play(anim, 'player', 'attack');
    expect(anim).toEqual({ name: 'attack', frame: 0, t: 0, done: false });
  });

  it('同名动画默认不重新开始', () => {
    const m = makeManager();
    const anim = makeAnim();
    m.play(anim, 'player', 'idle');
    anim.frame = 1;
    anim.t = 0.1;
    m.play(anim, 'player', 'idle');
    expect(anim.frame).toBe(1);
    expect(anim.t).toBe(0.1);
  });

  it('restart = true 时同名动画从头播放', () => {
    const m = makeManager();
    const anim = makeAnim();
    m.play(anim, 'player', 'attack');
    m.update(anim, 0.5);
    expect(anim.done).toBe(true);
    m.play(anim, 'player', 'attack', true);
    expect(anim).toEqual({ name: 'attack', frame: 0, t: 0, done: false });
  });

  it('未知动画名保持当前动画不变', () => {
    const m = makeManager();
    const anim = makeAnim();
    m.play(anim, 'player', 'idle');
    anim.frame = 1;
    anim.t = 0.1;
    m.play(anim, 'player', 'nope');
    expect(anim).toEqual({ name: 'idle', frame: 1, t: 0.1, done: false });
  });

  it('未知动画名在尚无当前动画时也不写入', () => {
    const m = makeManager();
    const anim = makeAnim();
    m.play(anim, 'player', 'nope');
    expect(anim.name).toBe('');
  });
});

describe('AnimationManager.update', () => {
  it('循环动画按 fps 推进并回绕', () => {
    const m = makeManager();
    const anim = makeAnim();
    m.play(anim, 'player', 'idle');
    expect(anim.frame).toBe(0);
    m.update(anim, 0.1);
    expect(anim.frame).toBe(1);
    expect(anim.name).toBe('idle');
    m.update(anim, 0.1);
    expect(anim.frame).toBe(0);
    expect(anim.done).toBe(false);
  });

  it('一步跨多帧时正确取模', () => {
    const m = makeManager();
    const anim = makeAnim();
    m.play(anim, 'player', 'walk');
    // 0.35 秒 = 3.5 帧 → frame 3
    m.update(anim, 0.35);
    expect(anim.frame).toBe(3);
    // 再 0.1 秒 → 4.5 帧 → 0
    m.update(anim, 0.1);
    expect(anim.frame).toBe(0);
  });

  it('非循环动画停在最后一帧并置 done', () => {
    const m = makeManager();
    const anim = makeAnim();
    m.play(anim, 'player', 'attack');
    m.update(anim, 0.1);
    expect(anim.frame).toBe(1);
    expect(anim.done).toBe(false);
    m.update(anim, 0.1);
    expect(anim.frame).toBe(1);
    expect(anim.done).toBe(true);
  });

  it('done 之后继续 update 不再变化', () => {
    const m = makeManager();
    const anim = makeAnim();
    m.play(anim, 'player', 'attack');
    m.update(anim, 5);
    const snapshot = { ...anim };
    m.update(anim, 1);
    expect(anim).toEqual(snapshot);
  });

  it('未 play 过的 AnimState 不会被 update 改动', () => {
    const m = makeManager();
    const anim = makeAnim();
    m.update(anim, 1);
    expect(anim).toEqual({ name: '', frame: 0, t: 0, done: false });
  });

  it('同一管理器可独立推进多个 AnimState', () => {
    const m = makeManager();
    const a = makeAnim();
    const b = makeAnim();
    m.play(a, 'player', 'walk');
    m.play(b, 'slime', 'idle');
    m.update(a, 0.2);
    expect(a.frame).toBe(2);
    expect(b.frame).toBe(0);
  });
});
