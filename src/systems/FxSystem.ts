/**
 * 特效系统：粒子、飘字、扩散圆环、近战刀光、技能预警。
 * 全部用定长数组做对象池，更新循环里不创建临时对象。纯视觉，随机数用 Math.random。
 */
import type { FxKind, IFxSystem, IWorld } from '../core/contracts';
import { capsFor, effectiveQuality } from '../core/quality';
import { Palette } from '../renderer/Palette';
import { PixelFont } from '../renderer/PixelFont';
import { PixelRenderer } from '../renderer/PixelRenderer';

const MAX_PARTICLES = 256;
const MAX_TEXTS = 48;
const MAX_RINGS = 16;
const MAX_SLASHES = 8;
const MAX_TELEGRAPHS = 24;
const MAX_BOLTS = 10;
const BOLT_LIFE = 0.16;

const TEXT_LIFE = 0.7;
const TEXT_RISE = 14;
const SLASH_LIFE = 0.12;
const TELEGRAPH_FIRE = 0;
const TELEGRAPH_LINE = 1;

interface BurstPreset {
  /** 粒子数 */
  n: number;
  colors: string[];
  /** 速度范围（像素/秒） */
  speedMin: number;
  speedMax: number;
  /** 寿命范围（秒） */
  lifeMin: number;
  lifeMax: number;
  /** 向下加速度（像素/秒²） */
  gravity: number;
  /** 竖直初速度偏置（负数向上） */
  rise: number;
  /** true = 均匀分布在圆周上；false = 随机方向 */
  ring: boolean;
}

const PRESETS: Record<FxKind, BurstPreset> = {
  hit: { n: 6, colors: [Palette.white, Palette.yellow3], speedMin: 30, speedMax: 70, lifeMin: 0.15, lifeMax: 0.3, gravity: 0, rise: 0, ring: false },
  crit: { n: 12, colors: [Palette.gold3, Palette.gold4, Palette.white], speedMin: 50, speedMax: 120, lifeMin: 0.2, lifeMax: 0.4, gravity: 0, rise: 0, ring: false },
  blood: { n: 6, colors: [Palette.red2, Palette.red3], speedMin: 20, speedMax: 60, lifeMin: 0.2, lifeMax: 0.4, gravity: 120, rise: 0, ring: false },
  dust: { n: 5, colors: [Palette.stone4, Palette.stone5], speedMin: 8, speedMax: 25, lifeMin: 0.25, lifeMax: 0.5, gravity: 0, rise: -8, ring: false },
  fire: { n: 10, colors: [Palette.orange2, Palette.orange3, Palette.yellow2], speedMin: 10, speedMax: 40, lifeMin: 0.25, lifeMax: 0.5, gravity: 0, rise: -40, ring: false },
  explosion: { n: 26, colors: [Palette.orange2, Palette.orange3, Palette.yellow2, Palette.red3, Palette.stone3], speedMin: 40, speedMax: 130, lifeMin: 0.25, lifeMax: 0.6, gravity: 60, rise: 0, ring: false },
  magic: { n: 8, colors: [Palette.teal3, Palette.teal4, Palette.purple4], speedMin: 20, speedMax: 60, lifeMin: 0.2, lifeMax: 0.45, gravity: 0, rise: 0, ring: false },
  heal: { n: 8, colors: [Palette.green4, Palette.green5], speedMin: 5, speedMax: 20, lifeMin: 0.4, lifeMax: 0.7, gravity: 0, rise: -35, ring: false },
  levelup: { n: 24, colors: [Palette.gold3, Palette.gold4], speedMin: 50, speedMax: 70, lifeMin: 0.4, lifeMax: 0.7, gravity: 0, rise: 0, ring: true },
  death: { n: 14, colors: [Palette.white, Palette.purple4], speedMin: 20, speedMax: 80, lifeMin: 0.25, lifeMax: 0.55, gravity: 40, rise: 0, ring: false },
  spark: { n: 4, colors: [Palette.yellow2, Palette.yellow3], speedMin: 30, speedMax: 80, lifeMin: 0.1, lifeMax: 0.2, gravity: 0, rise: 0, ring: false },
  smoke: { n: 6, colors: [Palette.gray2, Palette.gray3], speedMin: 5, speedMax: 20, lifeMin: 0.4, lifeMax: 0.8, gravity: 0, rise: -15, ring: false },
  frost: { n: 8, colors: [Palette.teal4, Palette.blue5, Palette.white], speedMin: 15, speedMax: 50, lifeMin: 0.25, lifeMax: 0.5, gravity: 0, rise: 0, ring: false },
  zap: { n: 6, colors: [Palette.yellow2, Palette.white], speedMin: 80, speedMax: 160, lifeMin: 0.08, lifeMax: 0.18, gravity: 0, rise: 0, ring: false },
  coin: { n: 5, colors: [Palette.gold2, Palette.gold3], speedMin: 20, speedMax: 50, lifeMin: 0.3, lifeMax: 0.5, gravity: 150, rise: -30, ring: false },
  poison: { n: 6, colors: [Palette.green3, Palette.purple3], speedMin: 10, speedMax: 35, lifeMin: 0.3, lifeMax: 0.6, gravity: 0, rise: -15, ring: false },
  shield: { n: 10, colors: [Palette.blue4, Palette.blue5], speedMin: 30, speedMax: 45, lifeMin: 0.25, lifeMax: 0.4, gravity: 0, rise: 0, ring: true },
  portal: { n: 8, colors: [Palette.purple3, Palette.purple4, Palette.teal3], speedMin: 10, speedMax: 40, lifeMin: 0.3, lifeMax: 0.6, gravity: 0, rise: 0, ring: false },
  muzzle: { n: 6, colors: [Palette.yellow3, Palette.white, Palette.yellow2], speedMin: 60, speedMax: 120, lifeMin: 0.06, lifeMax: 0.14, gravity: 0, rise: 0, ring: false },
  ember: { n: 3, colors: [Palette.orange2, Palette.orange3, Palette.yellow2], speedMin: 4, speedMax: 18, lifeMin: 0.25, lifeMax: 0.45, gravity: 0, rise: -28, ring: false },
  // 按敌人类型的命中粒子（第 8 批 V6）：黏液怪溅出绿色黏液、骷髅掉骨屑、幽灵散出幽蓝鬼火、人形怪溅血
  goo: { n: 6, colors: [Palette.green3, Palette.green4, Palette.green2], speedMin: 25, speedMax: 65, lifeMin: 0.2, lifeMax: 0.4, gravity: 110, rise: 0, ring: false },
  bone: { n: 5, colors: [Palette.gray4, Palette.white, Palette.gray3], speedMin: 30, speedMax: 80, lifeMin: 0.15, lifeMax: 0.3, gravity: 140, rise: -10, ring: false },
  wisp: { n: 6, colors: [Palette.purple4, Palette.blue5, Palette.gray3], speedMin: 15, speedMax: 45, lifeMin: 0.3, lifeMax: 0.5, gravity: 0, rise: -25, ring: false },
};

type FireFn = (() => void) | null;

/**
 * 特效绘制接收端（屏幕逻辑坐标，已减去相机左上角）。
 * Canvas2D 渲染直接用 FxSystem.render；Three.js 渲染层实现这个接口，
 * 把同一批特效数据画成像素点云 / 精灵 / 发光面片，保证两套渲染的视觉一致。
 */
export interface FxSink {
  /** 1 个逻辑像素（big = 2×2 像素）的实心方块 */
  dot(x: number, y: number, color: string, big?: boolean): void;
  /** 飘字（align = center，x 为文字中心，y 为顶边） */
  text(x: number, y: number, text: string, color: string, big: boolean): void;
  /** 1px 圆环轮廓（像素圆） */
  ring(x: number, y: number, r: number, color: string): void;
  /** 1px 折线（连锁闪电） */
  line(x0: number, y0: number, x1: number, y1: number, color: string): void;
  /** 半透明实心圆（技能预警填充） */
  circleFill(x: number, y: number, r: number, color: string, alpha: number): void;
  /** 技能预警直线：从 (x0,y0) 到 (x1,y1)、半宽 hw；fill 半透明底 + progress 进度边线 + edge 闪烁边线 */
  telegraphLine(x0: number, y0: number, x1: number, y1: number, hw: number, fill: string, alpha: number, progress: number, edge: string): void;
}

export class FxSystem implements IFxSystem {
  // ---- 粒子 ----
  private pCount = 0;
  private readonly pX = new Float32Array(MAX_PARTICLES);
  private readonly pY = new Float32Array(MAX_PARTICLES);
  private readonly pVx = new Float32Array(MAX_PARTICLES);
  private readonly pVy = new Float32Array(MAX_PARTICLES);
  private readonly pLife = new Float32Array(MAX_PARTICLES);
  private readonly pGravity = new Float32Array(MAX_PARTICLES);
  private readonly pColor: string[] = new Array<string>(MAX_PARTICLES).fill(Palette.white);
  /** 池满时覆盖的下一个下标 */
  private pOverwrite = 0;

  // ---- 飘字 ----
  private tCount = 0;
  private readonly tX = new Float32Array(MAX_TEXTS);
  private readonly tY = new Float32Array(MAX_TEXTS);
  private readonly tLife = new Float32Array(MAX_TEXTS);
  private readonly tBig = new Uint8Array(MAX_TEXTS);
  private readonly tText: string[] = new Array<string>(MAX_TEXTS).fill('');
  private readonly tColor: string[] = new Array<string>(MAX_TEXTS).fill(Palette.white);
  private tOverwrite = 0;

  // ---- 圆环 ----
  private rCount = 0;
  private readonly rX = new Float32Array(MAX_RINGS);
  private readonly rY = new Float32Array(MAX_RINGS);
  private readonly rRadius = new Float32Array(MAX_RINGS);
  private readonly rLife = new Float32Array(MAX_RINGS);
  private readonly rMax = new Float32Array(MAX_RINGS);
  private readonly rColor: string[] = new Array<string>(MAX_RINGS).fill(Palette.white);

  // ---- 刀光 ----
  private sCount = 0;
  private readonly sX = new Float32Array(MAX_SLASHES);
  private readonly sY = new Float32Array(MAX_SLASHES);
  private readonly sAngle = new Float32Array(MAX_SLASHES);
  private readonly sRange = new Float32Array(MAX_SLASHES);
  private readonly sArc = new Float32Array(MAX_SLASHES);
  private readonly sLife = new Float32Array(MAX_SLASHES);
  private readonly sColor: string[] = new Array<string>(MAX_SLASHES).fill(Palette.white);

  // ---- 技能预警 ----
  private gCount = 0;
  private readonly gKind = new Uint8Array(MAX_TELEGRAPHS);
  private readonly gX0 = new Float32Array(MAX_TELEGRAPHS);
  private readonly gY0 = new Float32Array(MAX_TELEGRAPHS);
  private readonly gX1 = new Float32Array(MAX_TELEGRAPHS);
  private readonly gY1 = new Float32Array(MAX_TELEGRAPHS);
  /** 圆形：半径；直线：半宽 */
  private readonly gSize = new Float32Array(MAX_TELEGRAPHS);
  private readonly gLife = new Float32Array(MAX_TELEGRAPHS);
  private readonly gMax = new Float32Array(MAX_TELEGRAPHS);
  private readonly gFire: FireFn[] = new Array<FireFn>(MAX_TELEGRAPHS).fill(null);
  private gOverwrite = 0;

  // ---- 连锁闪电 ----
  private bCount = 0;
  private readonly bX0 = new Float32Array(MAX_BOLTS);
  private readonly bY0 = new Float32Array(MAX_BOLTS);
  private readonly bX1 = new Float32Array(MAX_BOLTS);
  private readonly bY1 = new Float32Array(MAX_BOLTS);
  private readonly bLife = new Float32Array(MAX_BOLTS);
  private readonly bSeed = new Float32Array(MAX_BOLTS);
  private readonly bColor: string[] = new Array<string>(MAX_BOLTS).fill(Palette.yellow2);
  private bOverwrite = 0;

  constructor(private readonly world: IWorld) {}

  /** 当前粒子数（测试用） */
  get particleCount(): number {
    return this.pCount;
  }

  /** 当前预警数（测试用） */
  get telegraphCount(): number {
    return this.gCount;
  }

  /** 当前闪电数（测试用） */
  get boltCount(): number {
    return this.bCount;
  }

  // ------------------------------------------------------------
  // 生成
  // ------------------------------------------------------------

  /** 从粒子池取一个槽位（池满时覆盖最早的一个） */
  private allocParticle(): number {
    // 粒子上限随特效强度档位变化（第 8 批 F5：高 256 / 中 160 / 低 96）
    const cap = capsFor(effectiveQuality(this.world.settings)).particles;
    if (this.pCount < cap) return this.pCount++;
    const idx = this.pOverwrite % cap;
    this.pOverwrite = (this.pOverwrite + 1) % cap;
    return idx;
  }

  burst(kind: FxKind, x: number, y: number): void {
    const preset = PRESETS[kind];
    const colors = preset.colors;
    const base = Math.random() * Math.PI * 2;
    for (let i = 0; i < preset.n; i++) {
      const idx = this.allocParticle();
      const a = preset.ring ? base + (i / preset.n) * Math.PI * 2 : Math.random() * Math.PI * 2;
      const speed = preset.speedMin + Math.random() * (preset.speedMax - preset.speedMin);
      this.pX[idx] = x;
      this.pY[idx] = y;
      this.pVx[idx] = Math.cos(a) * speed;
      this.pVy[idx] = Math.sin(a) * speed + preset.rise;
      this.pLife[idx] = preset.lifeMin + Math.random() * (preset.lifeMax - preset.lifeMin);
      this.pGravity[idx] = preset.gravity;
      this.pColor[idx] = colors[(Math.random() * colors.length) | 0];
    }
  }

  /** 投射物拖尾：留下一个几乎静止、很快消散的像素点 */
  trail(x: number, y: number, color: string): void {
    const idx = this.allocParticle();
    this.pX[idx] = x;
    this.pY[idx] = y;
    this.pVx[idx] = (Math.random() - 0.5) * 14;
    this.pVy[idx] = (Math.random() - 0.5) * 14;
    this.pLife[idx] = 0.14 + Math.random() * 0.1;
    this.pGravity[idx] = 0;
    this.pColor[idx] = color;
  }

  /** 连锁闪电：一条带随机折角的折线，很快消散 */
  bolt(x0: number, y0: number, x1: number, y1: number, color: string): void {
    let i: number;
    if (this.bCount < MAX_BOLTS) {
      i = this.bCount++;
    } else {
      i = this.bOverwrite;
      this.bOverwrite = (this.bOverwrite + 1) % MAX_BOLTS;
    }
    this.bX0[i] = x0;
    this.bY0[i] = y0;
    this.bX1[i] = x1;
    this.bY1[i] = y1;
    this.bLife[i] = BOLT_LIFE;
    this.bSeed[i] = Math.random() * 1000;
    this.bColor[i] = color;
  }

  text(x: number, y: number, text: string, color: string, big = false): void {
    let idx: number;
    if (this.tCount < MAX_TEXTS) {
      idx = this.tCount++;
    } else {
      idx = this.tOverwrite;
      this.tOverwrite = (this.tOverwrite + 1) % MAX_TEXTS;
    }
    this.tX[idx] = x;
    this.tY[idx] = y;
    this.tLife[idx] = TEXT_LIFE;
    this.tBig[idx] = big ? 1 : 0;
    this.tText[idx] = text;
    this.tColor[idx] = color;
  }

  /** 供光照层使用：扩散圆环（爆炸 / 技能闪光）按剩余寿命衰减成瞬时点光源 */
  forEachLight(cb: (x: number, y: number, radius: number, alpha: number, color: string) => void): void {
    for (let i = 0; i < this.rCount; i++) {
      if (this.rRadius[i] < 10) continue;
      const fade = this.rLife[i] / this.rMax[i]; // 1 → 0
      if (fade <= 0) continue;
      cb(this.rX[i], this.rY[i], this.rRadius[i] * (1.5 + (1 - fade) * 0.8), 0.55 * fade, this.rColor[i]);
    }
  }

  ring(x: number, y: number, radius: number, color: string, duration: number): void {
    if (this.rCount >= MAX_RINGS) return;
    const i = this.rCount++;
    this.rX[i] = x;
    this.rY[i] = y;
    this.rRadius[i] = radius;
    this.rLife[i] = duration;
    this.rMax[i] = duration;
    this.rColor[i] = color;
  }

  slash(x: number, y: number, angle: number, range: number, arc: number, color: string): void {
    if (this.sCount >= MAX_SLASHES) return;
    const i = this.sCount++;
    this.sX[i] = x;
    this.sY[i] = y;
    this.sAngle[i] = angle;
    this.sRange[i] = range;
    this.sArc[i] = arc;
    this.sLife[i] = SLASH_LIFE;
    this.sColor[i] = color;
  }

  telegraphCircle(x: number, y: number, radius: number, duration: number, onFire?: () => void): void {
    const i = this.allocTelegraph();
    this.gKind[i] = TELEGRAPH_FIRE;
    this.gX0[i] = x;
    this.gY0[i] = y;
    this.gSize[i] = radius;
    this.gLife[i] = duration;
    this.gMax[i] = duration;
    this.gFire[i] = onFire ?? null;
  }

  telegraphLine(x0: number, y0: number, x1: number, y1: number, width: number, duration: number, onFire?: () => void): void {
    const i = this.allocTelegraph();
    this.gKind[i] = TELEGRAPH_LINE;
    this.gX0[i] = x0;
    this.gY0[i] = y0;
    this.gX1[i] = x1;
    this.gY1[i] = y1;
    this.gSize[i] = width / 2;
    this.gLife[i] = duration;
    this.gMax[i] = duration;
    this.gFire[i] = onFire ?? null;
  }

  private allocTelegraph(): number {
    if (this.gCount < MAX_TELEGRAPHS) return this.gCount++;
    const i = this.gOverwrite;
    this.gOverwrite = (this.gOverwrite + 1) % MAX_TELEGRAPHS;
    return i;
  }

  // ------------------------------------------------------------
  // 更新
  // ------------------------------------------------------------

  update(dt: number): void {
    // 粒子：寿命到期的用最后一个粒子填补
    for (let i = 0; i < this.pCount; i++) {
      this.pLife[i] -= dt;
      if (this.pLife[i] <= 0) {
        const last = --this.pCount;
        if (i !== last) {
          this.pX[i] = this.pX[last];
          this.pY[i] = this.pY[last];
          this.pVx[i] = this.pVx[last];
          this.pVy[i] = this.pVy[last];
          this.pLife[i] = this.pLife[last];
          this.pGravity[i] = this.pGravity[last];
          this.pColor[i] = this.pColor[last];
        }
        i--;
        continue;
      }
      this.pVy[i] += this.pGravity[i] * dt;
      this.pX[i] += this.pVx[i] * dt;
      this.pY[i] += this.pVy[i] * dt;
    }

    for (let i = this.tCount - 1; i >= 0; i--) {
      this.tLife[i] -= dt;
      if (this.tLife[i] <= 0) this.removeText(i);
    }

    for (let i = this.rCount - 1; i >= 0; i--) {
      this.rLife[i] -= dt;
      if (this.rLife[i] <= 0) this.removeRing(i);
    }

    for (let i = this.sCount - 1; i >= 0; i--) {
      this.sLife[i] -= dt;
      if (this.sLife[i] <= 0) this.removeSlash(i);
    }

    // 闪电：到期移除（交换删除）
    for (let i = this.bCount - 1; i >= 0; i--) {
      this.bLife[i] -= dt;
      if (this.bLife[i] > 0) continue;
      const last = --this.bCount;
      if (i !== last) {
        this.bX0[i] = this.bX0[last];
        this.bY0[i] = this.bY0[last];
        this.bX1[i] = this.bX1[last];
        this.bY1[i] = this.bY1[last];
        this.bLife[i] = this.bLife[last];
        this.bSeed[i] = this.bSeed[last];
        this.bColor[i] = this.bColor[last];
      }
    }

    // 预警：先移除再回调，回调里可以安全地生成新的预警
    for (let i = this.gCount - 1; i >= 0; i--) {
      this.gLife[i] -= dt;
      if (this.gLife[i] > 0) continue;
      const kind = this.gKind[i];
      const x0 = this.gX0[i];
      const y0 = this.gY0[i];
      const x1 = this.gX1[i];
      const y1 = this.gY1[i];
      const size = this.gSize[i];
      const fire = this.gFire[i];
      this.removeTelegraph(i);
      // 触发瞬间的爆闪（第 8 批 V6）：圆形在落点、直线在末端各闪出一圈白金色扩散环
      if (kind === TELEGRAPH_FIRE) this.ring(x0, y0, Math.max(6, Math.round(size * 0.9)), '#fff0a0', 0.18);
      else this.ring(x1, y1, Math.max(6, Math.round(size * 2.2)), '#fff0a0', 0.18);
      if (fire) fire();
    }
  }

  private removeText(i: number): void {
    const last = --this.tCount;
    if (i === last) return;
    this.tX[i] = this.tX[last];
    this.tY[i] = this.tY[last];
    this.tLife[i] = this.tLife[last];
    this.tBig[i] = this.tBig[last];
    this.tText[i] = this.tText[last];
    this.tColor[i] = this.tColor[last];
  }

  private removeRing(i: number): void {
    const last = --this.rCount;
    if (i === last) return;
    this.rX[i] = this.rX[last];
    this.rY[i] = this.rY[last];
    this.rRadius[i] = this.rRadius[last];
    this.rLife[i] = this.rLife[last];
    this.rMax[i] = this.rMax[last];
    this.rColor[i] = this.rColor[last];
  }

  private removeSlash(i: number): void {
    const last = --this.sCount;
    if (i === last) return;
    this.sX[i] = this.sX[last];
    this.sY[i] = this.sY[last];
    this.sAngle[i] = this.sAngle[last];
    this.sRange[i] = this.sRange[last];
    this.sArc[i] = this.sArc[last];
    this.sLife[i] = this.sLife[last];
    this.sColor[i] = this.sColor[last];
  }

  private removeTelegraph(i: number): void {
    const last = --this.gCount;
    if (i === last) return;
    this.gKind[i] = this.gKind[last];
    this.gX0[i] = this.gX0[last];
    this.gY0[i] = this.gY0[last];
    this.gX1[i] = this.gX1[last];
    this.gY1[i] = this.gY1[last];
    this.gSize[i] = this.gSize[last];
    this.gLife[i] = this.gLife[last];
    this.gMax[i] = this.gMax[last];
    this.gFire[i] = this.gFire[last];
  }

  clear(): void {
    this.pCount = 0;
    this.tCount = 0;
    this.rCount = 0;
    this.sCount = 0;
    this.gCount = 0;
    this.bCount = 0;
    this.pOverwrite = 0;
    this.tOverwrite = 0;
    this.gOverwrite = 0;
    this.bOverwrite = 0;
  }

  // ------------------------------------------------------------
  // 绘制
  // ------------------------------------------------------------

  render(ctx: CanvasRenderingContext2D, camX: number, camY: number): void {
    this.renderTelegraphs(ctx, camX, camY);

    for (let i = 0; i < this.rCount; i++) {
      const p = 1 - this.rLife[i] / this.rMax[i];
      const r = Math.max(1, Math.round(this.rRadius[i] * (0.3 + 0.7 * p)));
      PixelRenderer.circle(ctx, this.rX[i] - camX, this.rY[i] - camY, r, this.rColor[i], false);
    }

    for (let i = 0; i < this.sCount; i++) {
      // 刀光随时间从一侧扫到另一侧：外层主弧 + 内侧细弧 + 刀尖亮点
      const p = 1 - this.sLife[i] / SLASH_LIFE;
      const start = this.sAngle[i] - this.sArc[i] / 2;
      const sweep = this.sArc[i] * Math.min(1, p * 1.6);
      const end = start + sweep;
      const x = this.sX[i] - camX;
      const y = this.sY[i] - camY;
      const r = this.sRange[i];
      PixelRenderer.arc(ctx, x, y, r, start, end, this.sColor[i], 2);
      if (r > 6) {
        PixelRenderer.arc(ctx, x, y, r - 4, start + sweep * 0.25, end, this.sColor[i], 1);
        PixelRenderer.arc(ctx, x, y, r - 8, start + sweep * 0.55, end, this.sColor[i], 1);
      }
      // 刀尖亮点（沿扫动方向最前端）
      const tx = Math.round(x + Math.cos(end) * r);
      const ty = Math.round(y + Math.sin(end) * r);
      ctx.fillStyle = Palette.white;
      ctx.fillRect(tx, ty, 2, 2);
    }

    // 连锁闪电：折线 + 白色亮芯
    for (let i = 0; i < this.bCount; i++) {
      const x0 = this.bX0[i] - camX;
      const y0 = this.bY0[i] - camY;
      const x1 = this.bX1[i] - camX;
      const y1 = this.bY1[i] - camY;
      const dx = x1 - x0;
      const dy = y1 - y0;
      const len = Math.sqrt(dx * dx + dy * dy);
      if (len < 1) continue;
      const segs = Math.max(3, Math.min(14, Math.round(len / 9)));
      const nx = -dy / len;
      const ny = dx / len;
      let px = x0;
      let py = y0;
      const seed = this.bSeed[i];
      for (let k = 1; k <= segs; k++) {
        const t = k / segs;
        const jitter = k === segs ? 0 : Math.sin(seed + k * 12.9898) * 3.2;
        const qx = x0 + dx * t + nx * jitter;
        const qy = y0 + dy * t + ny * jitter;
        PixelRenderer.line(ctx, px, py, qx, qy, this.bColor[i]);
        PixelRenderer.line(ctx, px + 1, py, qx + 1, qy, Palette.white);
        px = qx;
        py = qy;
      }
    }

    for (let i = 0; i < this.pCount; i++) {
      ctx.fillStyle = this.pColor[i];
      ctx.fillRect(Math.round(this.pX[i] - camX), Math.round(this.pY[i] - camY), 1, 1);
    }

    for (let i = 0; i < this.tCount; i++) {
      const t = 1 - this.tLife[i] / TEXT_LIFE;
      const x = Math.round(this.tX[i] - camX);
      const y = Math.round(this.tY[i] - camY - t * TEXT_RISE);
      PixelFont.draw(ctx, this.tText[i], x, y, { color: this.tColor[i], align: 'center', shadow: Palette.black });
      // 暴击：再叠一个字加粗
      if (this.tBig[i]) PixelFont.draw(ctx, this.tText[i], x + 1, y, { color: this.tColor[i], align: 'center' });
    }
  }

  /** 把全部特效数据交给 Three.js 渲染层（与 render() 的绘制顺序 / 颜色一致） */
  renderWith(sink: FxSink, camX: number, camY: number): void {
    // 1. 技能预警
    for (let i = 0; i < this.gCount; i++) {
      const p = 1 - this.gLife[i] / this.gMax[i];
      const blink = this.gLife[i] < this.gMax[i] * 0.3 && Math.floor(this.gLife[i] * 20) % 2 === 0;
      const edge = blink ? Palette.white : Palette.red3;
      if (this.gKind[i] === TELEGRAPH_FIRE) {
        const cx = Math.round(this.gX0[i] - camX);
        const cy = Math.round(this.gY0[i] - camY);
        const r = Math.round(this.gSize[i]);
        sink.circleFill(cx, cy, r, Palette.red3, 0.28);
        sink.ring(cx, cy, Math.round(r * p), blink ? '#fff0a0' : Palette.red4);
        sink.ring(cx, cy, r, edge);
      } else {
        sink.telegraphLine(
          this.gX0[i] - camX,
          this.gY0[i] - camY,
          this.gX1[i] - camX,
          this.gY1[i] - camY,
          this.gSize[i],
          Palette.red3,
          0.28,
          p,
          edge,
        );
      }
    }
    // 2. 扩散圆环
    for (let i = 0; i < this.rCount; i++) {
      const p = 1 - this.rLife[i] / this.rMax[i];
      const r = Math.max(1, Math.round(this.rRadius[i] * (0.3 + 0.7 * p)));
      sink.ring(this.rX[i] - camX, this.rY[i] - camY, r, this.rColor[i]);
    }
    // 3. 刀光（与 Canvas2D 版相同的扫动弧线，展开成 2×2 像素点）
    for (let i = 0; i < this.sCount; i++) {
      const p = 1 - this.sLife[i] / SLASH_LIFE;
      const start = this.sAngle[i] - this.sArc[i] / 2;
      const sweep = this.sArc[i] * Math.min(1, p * 1.6);
      const end = start + sweep;
      const x = this.sX[i] - camX;
      const y = this.sY[i] - camY;
      const r = this.sRange[i];
      const col = this.sColor[i];
      this.emitArc(sink, x, y, r, start, start + sweep, col, 2);
      if (r > 6) {
        this.emitArc(sink, x, y, r - 4, start + sweep * 0.25, end, col, 1);
        this.emitArc(sink, x, y, r - 8, start + sweep * 0.55, end, col, 1);
      }
      const tx = Math.round(x + Math.cos(end) * r);
      const ty = Math.round(y + Math.sin(end) * r);
      sink.dot(tx, ty, Palette.white, true);
      sink.dot(tx + 1, ty + 1, Palette.white, true);
    }
    // 4. 连锁闪电
    for (let i = 0; i < this.bCount; i++) {
      const x0 = this.bX0[i] - camX;
      const y0 = this.bY0[i] - camY;
      const x1 = this.bX1[i] - camX;
      const y1 = this.bY1[i] - camY;
      const dx = x1 - x0;
      const dy = y1 - y0;
      const len = Math.sqrt(dx * dx + dy * dy);
      if (len < 1) continue;
      const segs = Math.max(3, Math.min(14, Math.round(len / 9)));
      const nx = -dy / len;
      const ny = dx / len;
      let px = x0;
      let py = y0;
      const seed = this.bSeed[i];
      for (let k = 1; k <= segs; k++) {
        const t = k / segs;
        const jitter = k === segs ? 0 : Math.sin(seed + k * 12.9898) * 3.2;
        const qx = x0 + dx * t + nx * jitter;
        const qy = y0 + dy * t + ny * jitter;
        sink.line(px, py, qx, qy, this.bColor[i]);
        sink.line(px + 1, py, qx + 1, qy, Palette.white);
        px = qx;
        py = qy;
      }
    }
    // 5. 粒子
    for (let i = 0; i < this.pCount; i++) {
      sink.dot(this.pX[i] - camX, this.pY[i] - camY, this.pColor[i], false);
    }
    // 6. 飘字
    for (let i = 0; i < this.tCount; i++) {
      const t = 1 - this.tLife[i] / TEXT_LIFE;
      const x = Math.round(this.tX[i] - camX);
      const y = Math.round(this.tY[i] - camY - t * TEXT_RISE);
      sink.text(x, y, this.tText[i], this.tColor[i], this.tBig[i] === 1);
    }
  }

  /** 沿圆弧撒 2×2（或 1×1）像素点：步长按半径取整，保证每条弧线连续 */
  private emitArc(sink: FxSink, cx: number, cy: number, r: number, a0: number, a1: number, color: string, thickness: number): void {
    if (r <= 0 || a1 <= a0) return;
    const steps = Math.max(2, Math.ceil((a1 - a0) * Math.max(1, r)));
    const big = thickness >= 2;
    for (let s = 0; s <= steps; s++) {
      const a = a0 + ((a1 - a0) * s) / steps;
      sink.dot(cx + Math.cos(a) * r, cy + Math.sin(a) * r, color, big);
    }
  }

  private renderTelegraphs(ctx: CanvasRenderingContext2D, camX: number, camY: number): void {
    for (let i = 0; i < this.gCount; i++) {
      const p = 1 - this.gLife[i] / this.gMax[i];
      // 快触发时轮廓闪烁
      const blink = this.gLife[i] < this.gMax[i] * 0.3 && Math.floor(this.gLife[i] * 20) % 2 === 0;
      const edge = blink ? Palette.white : Palette.red3;

      if (this.gKind[i] === TELEGRAPH_FIRE) {
        const cx = Math.round(this.gX0[i] - camX);
        const cy = Math.round(this.gY0[i] - camY);
        const r = Math.round(this.gSize[i]);
        ctx.globalAlpha = 0.28;
        PixelRenderer.circle(ctx, cx, cy, r, Palette.red3, true);
        ctx.globalAlpha = 1;
        PixelRenderer.circle(ctx, cx, cy, Math.round(r * p), blink ? Palette.white : Palette.red4, false);
        PixelRenderer.circle(ctx, cx, cy, r, edge, false);
      } else {
        const dx = this.gX1[i] - this.gX0[i];
        const dy = this.gY1[i] - this.gY0[i];
        const len = Math.sqrt(dx * dx + dy * dy);
        const hw = this.gSize[i];
        ctx.save();
        ctx.translate(Math.round(this.gX0[i] - camX), Math.round(this.gY0[i] - camY));
        ctx.rotate(Math.atan2(dy, dx));
        ctx.globalAlpha = 0.28;
        ctx.fillStyle = Palette.red3;
        ctx.fillRect(0, -hw, len, hw * 2);
        ctx.globalAlpha = 1;
        // 进度：两条边线从起点长到终点
        ctx.fillStyle = Palette.red4;
        ctx.fillRect(0, -hw, len * p, 1);
        ctx.fillRect(0, hw - 1, len * p, 1);
        ctx.fillStyle = edge;
        ctx.fillRect(0, -hw, len, 1);
        ctx.fillRect(0, hw - 1, len, 1);
        ctx.fillRect(len - 1, -hw, 1, hw * 2);
        ctx.restore();
      }
    }
  }
}
