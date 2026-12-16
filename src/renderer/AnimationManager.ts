/**
 * 动画状态机：按 AnimDef 的 fps 推进 AnimState。
 * 只处理纯逻辑，不依赖 DOM，可在 Node 中测试。
 */
import type { AnimDef, AnimState, IAnimationManager, ISpriteManager } from '../core/contracts';

interface AnimRecord {
  sheetKey: string;
  def: AnimDef;
}

export class AnimationManager implements IAnimationManager {
  private readonly sprites: Pick<ISpriteManager, 'animDef'>;
  /** AnimState → 它当前所属的精灵表与动画定义（不污染契约里的 AnimState）。 */
  private readonly records = new WeakMap<AnimState, AnimRecord>();

  constructor(sprites: Pick<ISpriteManager, 'animDef'>) {
    this.sprites = sprites;
  }

  play(anim: AnimState, sheetKey: string, name: string, restart?: boolean): void {
    const def = this.sprites.animDef(sheetKey, name);
    // 动画名不存在：保持当前动画不变
    if (!def) return;

    const current = this.records.get(anim);
    if (!restart && current && current.sheetKey === sheetKey && anim.name === name) return;

    anim.name = name;
    anim.frame = 0;
    anim.t = 0;
    anim.done = false;
    this.records.set(anim, { sheetKey, def });
  }

  update(anim: AnimState, dt: number): void {
    const rec = this.records.get(anim);
    if (!rec) return;
    const def = rec.def;
    const count = def.frames.length;
    if (count === 0) return;
    if (!def.loop && anim.done) return;
    if (!(dt > 0) || !(def.fps > 0)) return;

    const step = 1 / def.fps;
    anim.t += dt;

    if (def.loop) {
      const total = step * count;
      if (anim.t >= total) anim.t %= total;
      anim.frame = Math.floor(anim.t / step) % count;
    } else {
      const idx = Math.floor(anim.t / step);
      if (idx >= count) {
        anim.frame = count - 1;
        anim.done = true;
        anim.t = step * count;
      } else {
        anim.frame = idx;
      }
    }
  }
}
