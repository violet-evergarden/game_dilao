/**
 * 地刺陷阱：循环「安全 → 预警（闪烁）→ 出刺 → 收回」。
 * 它作为不可交互的 IInteractable 挂在世界里，只借用 update / render 两个回调；
 * 出刺瞬间对站在上面的玩家造成伤害（走 DamageSystem，有无敌帧保护）。
 */
import type { IInteractable, IWorld } from '../core/contracts';
import { distSq } from '../core/math';
import { Palette } from '../renderer/Palette';
import { PixelRenderer } from '../renderer/PixelRenderer';

/** 一个完整周期：安全 2.0 秒 + 预警 0.45 秒 + 出刺 0.55 秒 */
const SAFE_TIME = 2.0;
const WARN_TIME = 0.45;
const ACTIVE_TIME = 0.55;
const CYCLE = SAFE_TIME + WARN_TIME + ACTIVE_TIME;
/** 出刺的伤害判定半径（像素） */
const HIT_RADIUS = 9;

let nextTrapId = 6_000_000;

export class SpikeTrap implements IInteractable {
  readonly id: number;
  x: number;
  y: number;
  radius = 0;
  prompt = '';
  /** 陷阱不参与交互焦点 */
  enabled = false;
  /** 各陷阱的节奏错开量（秒），由放置它的随机数决定 */
  private readonly offset: number;
  private time = 0;
  /** 0 安全 / 1 预警 / 2 出刺 */
  private phase: 0 | 1 | 2 = 0;

  constructor(_world: IWorld, x: number, y: number, offset: number) {
    this.id = nextTrapId++;
    this.x = x;
    this.y = y;
    this.offset = offset;
  }

  /** 当前相位（测试用） */
  get currentPhase(): 0 | 1 | 2 {
    return this.phase;
  }

  canInteract(): boolean {
    return false;
  }

  interact(): void {}

  update(dt: number, world: IWorld): void {
    this.time += dt;
    const t = (this.time + this.offset) % CYCLE;
    const next: 0 | 1 | 2 = t < SAFE_TIME ? 0 : t < SAFE_TIME + WARN_TIME ? 1 : 2;
    if (next === this.phase) return;
    this.phase = next;
    if (next === 1) {
      // 预警：轻微的金属声提示
      if (world.fog.isVisibleAt(this.x, this.y)) world.audio.play('warn', { volume: 0.35 });
    } else if (next === 2) {
      // 出刺：站在上面的玩家受伤
      const p = world.player;
      const r = HIT_RADIUS + p.hw;
      if (!p.dead && distSq(this.x, this.y, p.x, p.y) <= r * r) {
        world.damage.damagePlayer(2 + Math.floor(world.floor / 2), null, 'hazard');
      }
      if (world.fog.isVisibleAt(this.x, this.y)) world.fx.burst('dust', this.x, this.y);
    }
  }

  render(ctx: CanvasRenderingContext2D, world: IWorld): void {
    const cx = Math.round(this.x);
    const cy = Math.round(this.y);
    // 金属底板
    PixelRenderer.fillRect(ctx, cx - 7, cy - 5, 14, 10, Palette.gray1);
    PixelRenderer.rect(ctx, cx - 7, cy - 5, 14, 10, Palette.ink);
    PixelRenderer.fillRect(ctx, cx - 6, cy - 4, 12, 1, Palette.gray2);

    const blink = this.phase === 1 && Math.floor(world.time.elapsed * 16) % 2 === 0;
    const hole = this.phase === 2 ? Palette.ink : blink ? Palette.red3 : Palette.ink;
    const xs = [-4, 0, 4];
    const ys = [-2, 2];
    for (let i = 0; i < xs.length; i++) {
      for (let j = 0; j < ys.length; j++) {
        const hx = cx + xs[i] - 1;
        const hy = cy + ys[j] - 1;
        PixelRenderer.fillRect(ctx, hx, hy, 2, 2, hole);
        if (this.phase === 2) {
          // 伸出的尖刺：白尖 + 灰身
          PixelRenderer.fillRect(ctx, hx, hy - 1, 2, 1, Palette.white);
          PixelRenderer.fillRect(ctx, hx, hy, 2, 1, Palette.gray4);
          PixelRenderer.fillRect(ctx, hx, hy + 1, 2, 1, Palette.gray2);
        }
      }
    }
  }
}
