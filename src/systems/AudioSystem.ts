/**
 * 音频系统：全部用 Web Audio API 实时合成，不依赖任何音频文件。
 *
 * - 音效：每个 SfxName 一个短小的"振荡器 + 噪声 + 包络"配方。
 * - 音乐：简单的步进音序器（低音 + 主旋律），提前 0.25 秒排程。
 * - 浏览器要求用户手势后才能发声：首次点击 / 按键时调用 unlock()。
 */
import type { IAudioSystem, MusicTrack, SfxName } from '../core/contracts';

type Wave = OscillatorType;
type AudioFactory = () => AudioContext;

/** 同一个音效在这段时间内不重复触发（秒），防止叠音爆音 */
const SFX_MIN_GAP = 0.03;
const MUSIC_LOOKAHEAD = 0.25;
const MUSIC_VOLUME = 0.35;
const MASTER_VOLUME = 0.9;

function defaultFactory(): AudioContext {
  const w = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
  const Ctor = w.AudioContext ?? w.webkitAudioContext;
  if (!Ctor) throw new Error('浏览器不支持 Web Audio API');
  return new Ctor();
}

/** MIDI 音高 → 频率 */
function midi(n: number): number {
  return 440 * Math.pow(2, (n - 69) / 12);
}

interface TrackDef {
  bpm: number;
  /** 16 步一循环的低音（0 = 休止） */
  bass: number[];
  /** 主旋律（MIDI 音高，0 = 休止） */
  lead: number[];
  bassWave: Wave;
  leadWave: Wave;
}

const TRACKS: Record<Exclude<MusicTrack, 'none'>, TrackDef> = {
  menu: {
    bpm: 84,
    bass: [45, 0, 0, 0, 41, 0, 0, 0, 48, 0, 0, 0, 43, 0, 0, 0],
    lead: [69, 0, 72, 0, 76, 0, 72, 0, 65, 0, 69, 0, 72, 0, 69, 0, 67, 0, 72, 0, 76, 0, 72, 0, 71, 0, 67, 0, 62, 0, 67, 0],
    bassWave: 'triangle',
    leadWave: 'triangle',
  },
  explore: {
    bpm: 72,
    bass: [38, 0, 0, 0, 0, 0, 45, 0, 41, 0, 0, 0, 0, 0, 48, 0],
    lead: [0, 0, 0, 0, 62, 0, 0, 0, 0, 0, 65, 0, 0, 0, 0, 0, 0, 0, 0, 0, 60, 0, 0, 0, 0, 0, 57, 0, 0, 0, 0, 0],
    bassWave: 'triangle',
    leadWave: 'sine',
  },
  combat: {
    bpm: 132,
    bass: [40, 0, 40, 40, 0, 40, 0, 40, 43, 0, 43, 43, 0, 43, 45, 0],
    lead: [64, 0, 0, 67, 0, 0, 64, 0, 0, 62, 0, 0, 64, 0, 0, 0, 67, 0, 0, 71, 0, 0, 67, 0, 0, 69, 0, 0, 67, 0, 0, 0],
    bassWave: 'sawtooth',
    leadWave: 'square',
  },
  elite: {
    bpm: 140,
    bass: [41, 0, 41, 0, 45, 0, 41, 0, 43, 0, 43, 0, 46, 0, 45, 0],
    lead: [65, 0, 68, 0, 72, 0, 68, 0, 65, 0, 68, 0, 73, 0, 72, 0, 70, 0, 74, 0, 77, 0, 74, 0, 70, 0, 74, 0, 77, 0, 79, 0],
    bassWave: 'sawtooth',
    leadWave: 'square',
  },
  shop: {
    bpm: 96,
    bass: [43, 0, 0, 0, 47, 0, 0, 0, 50, 0, 0, 0, 45, 0, 0, 0],
    lead: [71, 0, 74, 0, 67, 0, 0, 0, 71, 0, 76, 0, 72, 0, 0, 0, 69, 0, 72, 0, 76, 0, 0, 0, 74, 0, 71, 0, 69, 0, 0, 0],
    bassWave: 'triangle',
    leadWave: 'triangle',
  },
  boss: {
    bpm: 150,
    bass: [36, 36, 0, 36, 39, 0, 36, 0, 41, 41, 0, 41, 43, 0, 42, 0],
    lead: [60, 0, 63, 0, 66, 0, 63, 0, 60, 0, 63, 0, 67, 0, 66, 0, 65, 0, 68, 0, 72, 0, 68, 0, 65, 0, 68, 0, 71, 0, 66, 0],
    bassWave: 'sawtooth',
    leadWave: 'square',
  },
  victory: {
    bpm: 110,
    bass: [48, 0, 0, 0, 53, 0, 0, 0, 55, 0, 0, 0, 48, 0, 0, 0],
    lead: [72, 0, 76, 0, 79, 0, 84, 0, 77, 0, 81, 0, 84, 0, 0, 0, 79, 0, 83, 0, 86, 0, 0, 0, 84, 0, 0, 0, 0, 0, 0, 0],
    bassWave: 'triangle',
    leadWave: 'square',
  },
  dead: {
    bpm: 60,
    bass: [45, 0, 0, 0, 43, 0, 0, 0, 41, 0, 0, 0, 40, 0, 0, 0],
    lead: [69, 0, 0, 0, 67, 0, 0, 0, 65, 0, 0, 0, 64, 0, 0, 0],
    bassWave: 'triangle',
    leadWave: 'triangle',
  },
};

/** 音效配方：a = AudioSystem（提供 tone / noise 两个发声方法），t = 起始时间，k = 音高倍率，v = 音量倍率 */
type Recipe = (a: AudioSystem, t: number, k: number, v: number) => void;

const RECIPES: Record<SfxName, Recipe> = {
  swing: (a, t, k, v) => a.noise(t, 'bandpass', 1800 * k, 600 * k, 0.09, 0.25, v),
  swingHeavy: (a, t, k, v) => a.noise(t, 'bandpass', 1200 * k, 300 * k, 0.16, 0.35, v),
  shoot: (a, t, k, v) => {
    a.tone(t, 'triangle', 900 * k, 300 * k, 0.08, 0.25, v);
    a.noise(t, 'highpass', 3000, 1500, 0.05, 0.12, v);
  },
  magic: (a, t, k, v) => {
    a.tone(t, 'sine', 500 * k, 1100 * k, 0.14, 0.2, v);
    a.tone(t + 0.03, 'sine', 750 * k, 1500 * k, 0.12, 0.14, v);
  },
  fire: (a, t, k, v) => {
    a.noise(t, 'lowpass', 400, 1600, 0.2, 0.3, v);
    a.tone(t, 'sawtooth', 180 * k, 90 * k, 0.18, 0.18, v);
  },
  explosion: (a, t, k, v) => {
    a.noise(t, 'lowpass', 1200, 80, 0.4, 0.6, v);
    a.tone(t, 'sine', 120 * k, 40, 0.3, 0.5, v);
  },
  hit: (a, t, k, v) => {
    a.tone(t, 'square', 220 * k, 110 * k, 0.06, 0.22, v);
    a.noise(t, 'bandpass', 2000, 800, 0.04, 0.2, v);
  },
  crit: (a, t, k, v) => {
    a.tone(t, 'square', 660 * k, 990 * k, 0.08, 0.22, v);
    a.tone(t + 0.05, 'square', 990 * k, 1320 * k, 0.1, 0.2, v);
    a.noise(t, 'highpass', 2500, 1200, 0.06, 0.2, v);
  },
  kill: (a, t, k, v) => {
    a.tone(t, 'square', 300 * k, 60, 0.2, 0.25, v);
    a.noise(t, 'lowpass', 1500, 200, 0.15, 0.25, v);
  },
  hurt: (a, t, k, v) => {
    a.tone(t, 'sawtooth', 200 * k, 80, 0.2, 0.35, v);
    a.noise(t, 'bandpass', 900, 300, 0.12, 0.25, v);
  },
  dodge: (a, t, k, v) => a.noise(t, 'highpass', 800, 3000, 0.12, 0.15, v),
  coin: (a, t, k, v) => {
    a.tone(t, 'square', 988 * k, 988 * k, 0.05, 0.16, v);
    a.tone(t + 0.05, 'square', 1319 * k, 1319 * k, 0.12, 0.16, v);
  },
  heart: (a, t, k, v) => a.tone(t, 'sine', 523 * k, 784 * k, 0.15, 0.25, v),
  chest: (a, t, k, v) => {
    a.noise(t, 'lowpass', 600, 200, 0.08, 0.2, v);
    [523, 659, 784, 1047].forEach((f, i) => a.tone(t + 0.06 + i * 0.07, 'square', f * k, f * k, 0.1, 0.18, v));
  },
  levelup: (a, t, k, v) => {
    [392, 523, 659, 784, 1047, 1319].forEach((f, i) => a.tone(t + i * 0.08, 'square', f * k, f * k, 0.14, 0.18, v));
  },
  pickup: (a, t, k, v) => a.tone(t, 'triangle', 660 * k, 1320 * k, 0.12, 0.22, v),
  door: (a, t, k, v) => {
    a.noise(t, 'lowpass', 300, 150, 0.25, 0.35, v);
    a.tone(t, 'square', 90 * k, 60, 0.2, 0.2, v);
  },
  lock: (a, t, k, v) => {
    a.tone(t, 'square', 150 * k, 100 * k, 0.08, 0.25, v);
    a.noise(t, 'highpass', 2000, 1000, 0.04, 0.2, v);
  },
  bossIntro: (a, t, k, v) => {
    a.tone(t, 'sawtooth', 55 * k, 110 * k, 1.0, 0.5, v);
    a.noise(t, 'lowpass', 200, 600, 1.0, 0.4, v);
  },
  bossRoar: (a, t, k, v) => {
    a.tone(t, 'sawtooth', 140 * k, 50, 0.7, 0.45, v);
    a.noise(t, 'bandpass', 400, 150, 0.6, 0.4, v);
  },
  bossPhase: (a, t, k, v) => {
    a.tone(t, 'sawtooth', 220 * k, 440 * k, 0.3, 0.4, v);
    a.tone(t + 0.3, 'sawtooth', 440 * k, 110 * k, 0.4, 0.4, v);
  },
  bossDie: (a, t, k, v) => {
    a.noise(t, 'lowpass', 2000, 50, 1.2, 0.6, v);
    [660, 523, 392, 262, 196].forEach((f, i) => a.tone(t + i * 0.18, 'square', f * k, f * 0.5, 0.25, 0.25, v));
  },
  uiMove: (a, t, k, v) => a.tone(t, 'square', 660 * k, 660 * k, 0.03, 0.1, v),
  uiOk: (a, t, k, v) => a.tone(t, 'square', 660 * k, 880 * k, 0.07, 0.14, v),
  uiBack: (a, t, k, v) => a.tone(t, 'square', 440 * k, 330 * k, 0.07, 0.14, v),
  portal: (a, t, k, v) => {
    a.tone(t, 'sine', 200 * k, 800 * k, 0.6, 0.25, v);
    a.tone(t + 0.1, 'sine', 300 * k, 1200 * k, 0.5, 0.18, v);
  },
  buy: (a, t, k, v) => {
    a.tone(t, 'square', 988 * k, 988 * k, 0.05, 0.16, v);
    a.tone(t + 0.05, 'triangle', 880 * k, 1320 * k, 0.14, 0.22, v);
  },
  deny: (a, t, k, v) => {
    a.tone(t, 'square', 160 * k, 160 * k, 0.1, 0.22, v);
    a.tone(t + 0.14, 'square', 140 * k, 140 * k, 0.14, 0.22, v);
  },
  shield: (a, t, k, v) => {
    a.tone(t, 'sine', 440 * k, 660 * k, 0.2, 0.22, v);
    a.tone(t + 0.05, 'sine', 880 * k, 880 * k, 0.15, 0.12, v);
  },
  burn: (a, t, k, v) => a.noise(t, 'bandpass', 1000, 3000, 0.15, 0.12, v),
  freeze: (a, t, k, v) => {
    a.tone(t, 'triangle', 1800 * k, 900 * k, 0.15, 0.18, v);
    a.noise(t, 'highpass', 4000, 2500, 0.1, 0.1, v);
  },
  zap: (a, t, k, v) => {
    a.tone(t, 'sawtooth', 1200 * k, 200, 0.1, 0.2, v);
    a.noise(t, 'highpass', 3000, 1500, 0.05, 0.15, v);
  },
  heal: (a, t, k, v) => {
    [523, 659, 784].forEach((f, i) => a.tone(t + i * 0.08, 'sine', f * k, f * k, 0.16, 0.2, v));
  },
  summon: (a, t, k, v) => a.tone(t, 'triangle', 200 * k, 600 * k, 0.3, 0.2, v),
  slam: (a, t, k, v) => {
    a.noise(t, 'lowpass', 500, 60, 0.35, 0.6, v);
    a.tone(t, 'sine', 90 * k, 35, 0.3, 0.55, v);
  },
  warn: (a, t, k, v) => {
    a.tone(t, 'square', 880 * k, 880 * k, 0.06, 0.16, v);
    a.tone(t + 0.1, 'square', 880 * k, 880 * k, 0.06, 0.16, v);
  },
  // 剑气斩：呼啸的风声 + 上扬的剑鸣
  wave: (a, t, k, v) => {
    a.noise(t, 'bandpass', 800 * k, 2800 * k, 0.24, 0.32, v);
    a.tone(t, 'triangle', 420 * k, 900 * k, 0.22, 0.22, v);
    a.tone(t + 0.04, 'square', 660 * k, 1320 * k, 0.16, 0.1, v);
  },
};

export class AudioSystem implements IAudioSystem {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private masterVol = 0.8;
  private sfxVol = 0.8;
  private musicVol = 0.5;
  private readonly lastPlay = new Map<SfxName, number>();

  /** 地牢环境音床（低频风声循环），跟随音乐音量 */
  private ambientSrc: AudioBufferSourceNode | null = null;
  private track: MusicTrack = 'none';
  private timer: ReturnType<typeof setInterval> | null = null;
  private nextStepTime = 0;
  private step = 0;

  /** factory 仅供测试注入假的 AudioContext */
  constructor(private readonly factory: AudioFactory = defaultFactory) {
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (!this.ctx) return;
        if (document.hidden) void this.ctx.suspend().catch(() => {});
        else void this.ctx.resume().catch(() => {});
      });
    }
  }

  /** 音频是否已解锁并可以发声 */
  get ready(): boolean {
    return this.ctx !== null && this.ctx.state === 'running';
  }

  /** 浏览器要求用户手势后才能发声：点击 / 按键时调用（没有用户手势时什么也不做） */
  unlock(): void {
    const ua = (typeof navigator !== 'undefined' ? navigator : null) as (Navigator & { userActivation?: { hasBeenActive: boolean } }) | null;
    if (ua?.userActivation && !ua.userActivation.hasBeenActive) return;
    if (!this.ctx) {
      try {
        const ctx = this.factory();
        this.master = ctx.createGain();
        this.sfxBus = ctx.createGain();
        this.musicBus = ctx.createGain();
        this.sfxBus.connect(this.master);
        this.musicBus.connect(this.master);
        this.master.connect(ctx.destination);
        this.ctx = ctx;
        this.noiseBuf = this.makeNoise(ctx);
        this.applyVolumes();
        this.startAmbient();
        if (this.track !== 'none') this.startSequencer();
      } catch {
        // 不支持 Web Audio：保持静音，游戏照常运行
        this.ctx = null;
        return;
      }
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => {});
  }

  play(name: SfxName, opts?: { volume?: number; pitch?: number }): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxBus || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const last = this.lastPlay.get(name);
    if (last !== undefined && now - last < SFX_MIN_GAP) return;
    this.lastPlay.set(name, now);
    RECIPES[name](this, now, opts?.pitch ?? 1, opts?.volume ?? 1);
  }

  setVolumes(master: number, sfx: number, music: number): void {
    this.masterVol = master;
    this.sfxVol = sfx;
    this.musicVol = music;
    this.applyVolumes();
  }

  /** 切换背景音乐（同一首重复调用不重启） */
  music(track: MusicTrack): void {
    if (track === this.track) return;
    this.track = track;
    this.step = 0;
    if (this.ctx) this.startSequencer();
  }

  /** 停止音乐排程（测试清理用） */
  dispose(): void {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  // ------------------------------------------------------------
  // 发声原语（供配方调用）
  // ------------------------------------------------------------

  /** 一个带包络的振荡器音：频率从 f0 滑到 f1 */
  tone(t: number, wave: Wave, f0: number, f1: number, dur: number, vol: number, volScale = 1): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(Math.max(20, f0), t);
    if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(Math.max(0.0002, vol * volScale), t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(this.sfxBus!);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  /** 一段带滤波与包络的噪声：滤波频率从 f0 滑到 f1 */
  noise(t: number, filter: BiquadFilterType, f0: number, f1: number, dur: number, vol: number, volScale = 1): void {
    const ctx = this.ctx;
    if (!ctx || !this.noiseBuf) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = filter;
    f.frequency.setValueAtTime(Math.max(20, f0), t);
    if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(Math.max(0.0002, vol * volScale), t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f);
    f.connect(g);
    g.connect(this.sfxBus!);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
  }

  // ------------------------------------------------------------
  // 内部
  // ------------------------------------------------------------

  /** 启动地牢环境音：低通滤波后的噪声循环，音量很低，营造空旷地牢的氛围 */
  private startAmbient(): void {
    const ctx = this.ctx;
    if (!ctx || !this.musicBus || this.ambientSrc) return;
    try {
      const src = ctx.createBufferSource();
      src.buffer = this.makeNoise(ctx);
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 170;
      filter.Q.value = 0.7;
      const gain = ctx.createGain();
      gain.gain.value = 0.22;
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.musicBus);
      src.start();
      this.ambientSrc = src;
    } catch {
      // 环境音失败不影响游戏
    }
  }

  private makeNoise(ctx: AudioContext): AudioBuffer {
    const len = ctx.sampleRate;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  private applyVolumes(): void {
    if (!this.master || !this.sfxBus || !this.musicBus || !this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setValueAtTime(this.masterVol * MASTER_VOLUME, t);
    this.sfxBus.gain.setValueAtTime(this.sfxVol, t);
    this.musicBus.gain.setValueAtTime(this.musicVol * MUSIC_VOLUME, t);
  }

  private startSequencer(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    this.nextStepTime = ctx.currentTime + 0.05;
    if (this.timer === null) this.timer = setInterval(() => this.schedule(), 100);
  }

  private schedule(): void {
    const ctx = this.ctx;
    if (!ctx || !this.musicBus || ctx.state !== 'running' || this.track === 'none') return;
    const tr = TRACKS[this.track];
    const stepDur = 60 / tr.bpm / 2;
    // 落后太多（标签页被挂起等）就重新对齐，不补播
    if (this.nextStepTime < ctx.currentTime) this.nextStepTime = ctx.currentTime + 0.05;
    while (this.nextStepTime < ctx.currentTime + MUSIC_LOOKAHEAD) {
      const s = this.step;
      const t = this.nextStepTime;
      const b = tr.bass[s % tr.bass.length];
      if (b) this.musicNote(t, tr.bassWave, midi(b), stepDur * 1.8, 0.5);
      const l = tr.lead[s % tr.lead.length];
      if (l) this.musicNote(t, tr.leadWave, midi(l), stepDur * 1.6, 0.22);
      this.step++;
      this.nextStepTime += stepDur;
    }
  }

  private musicNote(t: number, wave: Wave, freq: number, dur: number, vol: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.musicBus) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(this.musicBus);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }
}
