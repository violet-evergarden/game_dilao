/**
 * 音频系统的冒烟测试：用假的 AudioContext 验证所有音效配方与音乐排程不会抛错。
 */
import { describe, expect, it } from 'vitest';
import type { MusicTrack, SfxName } from '../src/core/contracts';
import { AudioSystem } from '../src/systems/AudioSystem';

/** 任意属性访问 / 调用都返回自身的代理，模拟 Web Audio 的链式节点 */
function fakeAudio(): { ctx: AudioContext; oscillators: () => number } {
  let oscillators = 0;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const node: any = new Proxy(function () {}, {
    get: (_t, key) => {
      if (key === 'currentTime') return 1;
      if (key === 'sampleRate') return 8000;
      if (key === 'state') return 'running';
      if (key === 'then') return undefined;
      if (key === 'createOscillator') {
        return () => {
          oscillators++;
          return node;
        };
      }
      if (key === 'createBuffer') {
        return (_channels: number, length: number) => ({ getChannelData: () => new Float32Array(length) });
      }
      return node;
    },
    apply: () => node,
    set: () => true,
  });
  return { ctx: node as AudioContext, oscillators: () => oscillators };
}

const SFX: SfxName[] = [
  'swing', 'swingHeavy', 'shoot', 'magic', 'fire', 'explosion', 'hit', 'crit', 'kill', 'hurt', 'dodge', 'coin', 'heart', 'chest',
  'levelup', 'pickup', 'door', 'lock', 'bossIntro', 'bossRoar', 'bossPhase', 'bossDie', 'uiMove', 'uiOk', 'uiBack', 'portal',
  'buy', 'deny', 'shield', 'burn', 'freeze', 'zap', 'heal', 'summon', 'slam', 'warn', 'wave',
];
const TRACKS: MusicTrack[] = ['menu', 'explore', 'combat', 'boss', 'victory', 'dead'];

describe('AudioSystem', () => {
  it('解锁前播放不抛错也不发声', () => {
    const fake = fakeAudio();
    const audio = new AudioSystem(() => fake.ctx);
    audio.play('hit');
    expect(fake.oscillators()).toBe(0);
  });

  it('所有音效配方都能播放', () => {
    const fake = fakeAudio();
    const audio = new AudioSystem(() => fake.ctx);
    audio.unlock();
    for (const name of SFX) audio.play(name, { volume: 0.5, pitch: 1.2 });
    expect(fake.oscillators()).toBeGreaterThan(SFX.length);
    audio.dispose();
  });

  it('同一音效在极短时间内不重复触发', () => {
    const fake = fakeAudio();
    const audio = new AudioSystem(() => fake.ctx);
    audio.unlock();
    audio.play('hit');
    const after = fake.oscillators();
    audio.play('hit');
    expect(fake.oscillators()).toBe(after);
    audio.play('crit');
    expect(fake.oscillators()).toBeGreaterThan(after);
    audio.dispose();
  });

  it('音量设置与音乐切换不抛错', () => {
    const fake = fakeAudio();
    const audio = new AudioSystem(() => fake.ctx);
    audio.music('combat'); // 未解锁时只记录曲目
    audio.unlock();
    audio.setVolumes(0.5, 0.5, 0.2);
    for (const t of TRACKS) audio.music(t);
    audio.music('none');
    audio.dispose();
  });

  it('创建 AudioContext 失败时保持静音', () => {
    const audio = new AudioSystem(() => {
      throw new Error('不支持');
    });
    expect(() => audio.unlock()).not.toThrow();
    expect(() => audio.play('hit')).not.toThrow();
  });
});
