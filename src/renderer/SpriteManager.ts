/**
 * 精灵管理器：把字符矩阵编译成离屏画布，并按锚点绘制。
 *
 * - 单个 SpriteDef 以 key 缓存；SpriteSheetDef 的每一帧以 `${key}#${i}` 缓存。
 * - get('key') 等价于 get('key#0')。
 * - 任何找不到的 key 都返回 1×1 洋红方块，只警告一次，绝不抛错。
 */
import type {
  AnimDef,
  AnimSet,
  AnimState,
  DrawOpts,
  ISpriteManager,
  SpriteDef,
  SpriteFrame,
  SpriteSheetDef,
} from '../core/contracts';
import { CHAR_COLORS } from './Palette';

const MISSING_COLOR = '#e85aa8';

function isSheet(def: SpriteDef | SpriteSheetDef): def is SpriteSheetDef {
  return Array.isArray((def as SpriteSheetDef).frames);
}

export class SpriteManager implements ISpriteManager {
  private frames = new Map<string, SpriteFrame>();
  private anims = new Map<string, AnimSet>();
  private silhouettes = new Map<string, HTMLCanvasElement>();
  private missing: SpriteFrame | null = null;
  private warnedMissing = false;

  register(def: SpriteDef | SpriteSheetDef): void {
    if (isSheet(def)) {
      if (!def.frames.length) {
        console.warn(`[SpriteManager] 精灵表 "${def.key}" 没有帧`);
        return;
      }
      for (let i = 0; i < def.frames.length; i++) {
        this.registerFrame(`${def.key}#${i}`, def.frames[i]);
      }
      // 让 size('key') / has('key') 在动画尚未注册时也有一个稳定结果
      if (!this.frames.has(def.key)) {
        const first = this.frames.get(`${def.key}#0`);
        if (first) this.frames.set(def.key, first);
      }
    } else {
      this.registerFrame(def.key, def);
    }
  }

  registerAnims(sheetKey: string, anims: AnimSet): void {
    this.anims.set(sheetKey, anims);
  }

  animDef(sheetKey: string, name: string): AnimDef | undefined {
    return this.anims.get(sheetKey)?.[name];
  }

  has(key: string): boolean {
    return this.frames.has(key) || this.frames.has(`${key}#0`);
  }

  get(key: string): SpriteFrame {
    const frame = this.frames.get(key) ?? (key.indexOf('#') < 0 ? this.frames.get(`${key}#0`) : undefined);
    if (frame) return frame;
    if (!this.warnedMissing) {
      this.warnedMissing = true;
      console.warn(`[SpriteManager] 找不到精灵 "${key}"，使用洋红占位方块`);
    }
    return this.getMissing();
  }

  size(key: string): { w: number; h: number } {
    const f = this.get(key);
    return { w: f.w, h: f.h };
  }

  draw(ctx: CanvasRenderingContext2D, key: string, x: number, y: number, opts?: DrawOpts): void {
    const frame = this.get(key);
    const resolved = this.frames.has(key) ? key : `${key}#0`;
    this.drawFrame(ctx, frame, resolved, x, y, opts);
  }

  drawAnim(
    ctx: CanvasRenderingContext2D,
    sheetKey: string,
    anim: AnimState,
    x: number,
    y: number,
    opts?: DrawOpts,
  ): void {
    const def = this.animDef(sheetKey, anim.name);
    if (!def || def.frames.length === 0) {
      this.draw(ctx, sheetKey, x, y, opts);
      return;
    }
    const idx = anim.frame >= 0 && anim.frame < def.frames.length ? anim.frame : def.frames.length - 1;
    const frameIndex = def.frames[idx];
    const frameKey = `${sheetKey}#${frameIndex}`;
    this.drawFrame(ctx, this.get(frameKey), frameKey, x, y, opts);
  }

  private registerFrame(key: string, def: SpriteDef): void {
    const rows = def.rows ?? [];
    let w = 0;
    for (let i = 0; i < rows.length; i++) {
      if (rows[i].length > w) w = rows[i].length;
      if (rows[i].length !== rows[0].length) {
        console.warn(`[SpriteManager] 精灵 "${key}" 第 ${i} 行长度 ${rows[i].length} 与首行 ${rows[0].length} 不一致`);
      }
    }
    const h = rows.length;
    if (w === 0 || h === 0) {
      console.warn(`[SpriteManager] 精灵 "${key}" 没有像素`);
      w = 1;
    }

    const ax = def.anchorX ?? Math.floor(w / 2);
    const ay = def.anchorY ?? Math.floor(h / 2);

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = Math.max(1, h);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error(`SpriteManager: 无法创建 "${key}" 的离屏画布`);
    ctx.imageSmoothingEnabled = false;

    const overrides = def.colors;
    for (let y = 0; y < h; y++) {
      const row = rows[y];
      for (let x = 0; x < row.length; x++) {
        const ch = row[x];
        if (ch === '.' || ch === ' ') continue;
        const color = overrides?.[ch] ?? CHAR_COLORS[ch];
        if (!color) {
          ctx.fillStyle = MISSING_COLOR;
          ctx.fillRect(x, y, 1, 1);
          continue;
        }
        ctx.fillStyle = color;
        ctx.fillRect(x, y, 1, 1);
      }
    }

    this.frames.set(key, { canvas, w, h: Math.max(1, h), ax, ay });
  }

  private drawFrame(
    ctx: CanvasRenderingContext2D,
    frame: SpriteFrame,
    frameKey: string,
    x: number,
    y: number,
    opts?: DrawOpts,
  ): void {
    const alpha = opts?.alpha ?? 1;
    ctx.imageSmoothingEnabled = false;
    if (alpha <= 0) return;

    const scale = Math.max(1, Math.floor(opts?.scale ?? 1));
    const flipX = opts?.flipX === true;
    const flipY = opts?.flipY === true;
    const rotation = opts?.rotation ?? 0;
    const flash = opts?.flash;
    const source = flash ? this.silhouette(frame, frameKey, flash) : frame.canvas;

    const prevAlpha = ctx.globalAlpha;
    if (alpha !== 1) ctx.globalAlpha = prevAlpha * alpha;

    const dx = -frame.ax * scale;
    const dy = -frame.ay * scale;
    const dw = frame.w * scale;
    const dh = frame.h * scale;

    if (flipX || flipY || rotation !== 0) {
      ctx.save();
      ctx.translate(Math.round(x), Math.round(y));
      if (rotation !== 0) ctx.rotate(rotation);
      if (flipX || flipY) ctx.scale(flipX ? -1 : 1, flipY ? -1 : 1);
      ctx.drawImage(source, dx, dy, dw, dh);
      ctx.restore();
      ctx.globalAlpha = prevAlpha;
    } else {
      ctx.drawImage(source, Math.round(x) + dx, Math.round(y) + dy, dw, dh);
    }

    ctx.imageSmoothingEnabled = false;
  }

  /** 纯色剪影：把帧画到同尺寸画布，再用 source-in 整体染色；按 `key|颜色` 缓存。 */
  private silhouette(frame: SpriteFrame, frameKey: string, color: string): HTMLCanvasElement {
    const cacheKey = `${frameKey}|${color}`;
    const hit = this.silhouettes.get(cacheKey);
    if (hit) return hit;

    if (this.silhouettes.size >= 128) this.silhouettes.clear();

    const canvas = document.createElement('canvas');
    canvas.width = frame.canvas.width;
    canvas.height = frame.canvas.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return frame.canvas;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(frame.canvas, 0, 0);
    ctx.globalCompositeOperation = 'source-in';
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    this.silhouettes.set(cacheKey, canvas);
    return canvas;
  }

  private getMissing(): SpriteFrame {
    if (this.missing) return this.missing;
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = MISSING_COLOR;
      ctx.fillRect(0, 0, 1, 1);
    }
    this.missing = { canvas, w: 1, h: 1, ax: 0, ay: 0 };
    return this.missing;
  }
}
