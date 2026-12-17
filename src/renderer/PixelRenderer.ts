/**
 * 像素绘制工具（全部静态方法）。
 * 所有坐标、尺寸都会取整；不使用抗锯齿、渐变与阴影 API，保持硬边像素风格。
 */
import { Palette, UI_COLORS } from './Palette';

export interface PanelOpts {
  fill?: string;
  border?: string;
  highlight?: string;
  /** 是否绘制内侧高光线（默认 true） */
  innerLine?: boolean;
  /** 是否在右下方绘制 2px 投影（默认 true） */
  shadow?: boolean;
  /** 是否在四角绘制金色铆钉（默认 true；小面板自动省略） */
  corners?: boolean;
}

export type DitherPattern = 'checker' | 'sparse' | 'dense' | 'horizontal' | 'vertical' | 'diag';

export class PixelRenderer {
  /** 实心矩形 */
  static fillRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string): void {
    x = Math.round(x);
    y = Math.round(y);
    w = Math.round(w);
    h = Math.round(h);
    if (w <= 0 || h <= 0) return;
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  }

  /** 1 像素边框 */
  static rect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string): void {
    x = Math.round(x);
    y = Math.round(y);
    w = Math.round(w);
    h = Math.round(h);
    if (w <= 0 || h <= 0) return;
    ctx.fillStyle = color;
    if (h === 1) {
      ctx.fillRect(x, y, w, 1);
      return;
    }
    if (w === 1) {
      ctx.fillRect(x, y, 1, h);
      return;
    }
    ctx.fillRect(x + 1, y, w - 2, 1);
    ctx.fillRect(x + 1, y + h - 1, w - 2, 1);
    ctx.fillRect(x, y + 1, 1, h - 2);
    ctx.fillRect(x + w - 1, y + 1, 1, h - 2);
  }

  /**
   * 统一的石质面板（暗黑奇幻 UI 规范）：
   * 右下方深色投影 → 四角切角的暗金边框 → 深石底色 → 内侧上/左高光与下/右阴影 → 四角金色铆钉。
   */
  static panel(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, opts?: PanelOpts): void {
    x = Math.round(x);
    y = Math.round(y);
    w = Math.round(w);
    h = Math.round(h);
    if (w <= 0 || h <= 0) return;
    const fill = opts?.fill ?? UI_COLORS.panel;
    if (w < 6 || h < 6) {
      PixelRenderer.fillRect(ctx, x, y, w, h, fill);
      return;
    }
    const border = opts?.border ?? UI_COLORS.border;
    const highlight = opts?.highlight ?? UI_COLORS.borderLight;

    // 1. 外层投影（右下方 2px）
    if (opts?.shadow !== false) {
      PixelRenderer.fillRect(ctx, x + 2, y + 2, w, h, '#06050a');
    }
    // 2. 面板底色（四角各切掉 1 像素）
    PixelRenderer.fillRect(ctx, x + 1, y + 1, w - 2, h - 2, fill);
    // 3. 暗金边框：上下左右各一条，四角留空
    PixelRenderer.fillRect(ctx, x + 1, y, w - 2, 1, border);
    PixelRenderer.fillRect(ctx, x + 1, y + h - 1, w - 2, 1, border);
    PixelRenderer.fillRect(ctx, x, y + 1, 1, h - 2, border);
    PixelRenderer.fillRect(ctx, x + w - 1, y + 1, 1, h - 2, border);
    // 4. 内侧高光（上、左）与内侧阴影（下、右）：石质浮雕感
    if (opts?.innerLine !== false) {
      PixelRenderer.fillRect(ctx, x + 2, y + 1, w - 4, 1, highlight);
      PixelRenderer.fillRect(ctx, x + 1, y + 2, 1, h - 4, highlight);
      PixelRenderer.fillRect(ctx, x + 2, y + h - 2, w - 4, 1, '#0d0b14');
      PixelRenderer.fillRect(ctx, x + w - 2, y + 2, 1, h - 4, '#0d0b14');
    }
    // 5. 四角金色铆钉（2×2），像镶在石板上的装饰角
    if (opts?.corners !== false && w >= 28 && h >= 20) {
      const stud = typeof opts?.border === 'string' ? opts.border : UI_COLORS.borderLight;
      PixelRenderer.fillRect(ctx, x, y, 2, 2, stud);
      PixelRenderer.fillRect(ctx, x + w - 2, y, 2, 2, stud);
      PixelRenderer.fillRect(ctx, x, y + h - 2, 2, 2, stud);
      PixelRenderer.fillRect(ctx, x + w - 2, y + h - 2, 2, 2, stud);
      PixelRenderer.fillRect(ctx, x, y, 1, 1, Palette.gold3);
      PixelRenderer.fillRect(ctx, x + w - 2, y, 1, 1, Palette.gold3);
    }
  }

  /** 带边框的进度条。ratio 会被夹到 0..1。 */
  static bar(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    ratio: number,
    fill: string,
    back: string,
  ): void {
    x = Math.round(x);
    y = Math.round(y);
    w = Math.round(w);
    h = Math.round(h);
    if (w <= 0 || h <= 0) return;
    const r = ratio <= 0 ? 0 : ratio >= 1 ? 1 : ratio;
    PixelRenderer.fillRect(ctx, x, y, w, h, back);
    if (w > 2 && h > 2) {
      const innerW = w - 2;
      const filled = Math.round(innerW * r);
      if (filled > 0) PixelRenderer.fillRect(ctx, x + 1, y + 1, filled, h - 2, fill);
    }
    PixelRenderer.rect(ctx, x, y, w, h, UI_COLORS.border);
  }

  /** Bresenham 像素直线 */
  static line(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, color: string): void {
    x0 = Math.round(x0);
    y0 = Math.round(y0);
    x1 = Math.round(x1);
    y1 = Math.round(y1);
    ctx.fillStyle = color;
    const dx = Math.abs(x1 - x0);
    const dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      ctx.fillRect(x0, y0, 1, 1);
      if (x0 === x1 && y0 === y1) break;
      const e2 = err * 2;
      if (e2 >= dy) {
        err += dy;
        x0 += sx;
      }
      if (e2 <= dx) {
        err += dx;
        y0 += sy;
      }
    }
  }

  /** 像素圆（中点圆/整数跨度），filled = false 时只画 1 像素轮廓。 */
  static circle(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string, filled = true): void {
    cx = Math.round(cx);
    cy = Math.round(cy);
    r = Math.round(r);
    if (r < 0) return;
    ctx.fillStyle = color;
    if (r === 0) {
      ctx.fillRect(cx, cy, 1, 1);
      return;
    }
    const rr = r * r;
    const r2 = (r + 0.5) * (r + 0.5);
    for (let dy = -r; dy <= r; dy++) {
      const half = Math.floor(Math.sqrt(Math.max(0, rr - dy * dy)));
      if (filled) {
        if (half >= 0) ctx.fillRect(cx - half, cy + dy, half * 2 + 1, 1);
      } else {
        ctx.fillRect(cx - half, cy + dy, 1, 1);
        if (half > 0) ctx.fillRect(cx + half, cy + dy, 1, 1);
      }
      // 让轮廓在四角附近更接近圆：用外接半径补上相邻像素
      if (!filled) {
        const half2 = Math.floor(Math.sqrt(Math.max(0, r2 - dy * dy)));
        if (half2 > half) {
          ctx.fillRect(cx - half2, cy + dy, 1, 1);
          ctx.fillRect(cx + half2, cy + dy, 1, 1);
        }
      }
    }
  }

  /** 像素圆弧（start/end 为弧度，顺时针）。thickness 为线宽（像素）。 */
  static arc(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    r: number,
    start: number,
    end: number,
    color: string,
    thickness = 1,
  ): void {
    cx = Math.round(cx);
    cy = Math.round(cy);
    r = Math.round(r);
    thickness = Math.max(1, Math.round(thickness));
    if (r <= 0) return;
    const step = 1 / Math.max(1, r);
    ctx.fillStyle = color;
    const n = Math.ceil(Math.abs(end - start) / step);
    for (let i = 0; i <= n; i++) {
      const a = start + (end - start) * (i / Math.max(1, n));
      const px = Math.round(cx + Math.cos(a) * r);
      const py = Math.round(cy + Math.sin(a) * r);
      if (thickness <= 1) {
        ctx.fillRect(px, py, 1, 1);
      } else {
        PixelRenderer.circle(ctx, px, py, thickness - 1, color, true);
      }
    }
  }

  /**
   * 抖动填充（用像素密度代替半透明）。
   * checker: 50% 棋盘；sparse: 25%；dense: 75%；horizontal/vertical: 隔行；diag: 斜线。
   */
  static dither(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    color: string,
    pattern: DitherPattern = 'checker',
  ): void {
    x = Math.round(x);
    y = Math.round(y);
    w = Math.round(w);
    h = Math.round(h);
    if (w <= 0 || h <= 0) return;
    ctx.fillStyle = color;
    for (let yy = 0; yy < h; yy++) {
      const ay = y + yy;
      for (let xx = 0; xx < w; xx++) {
        const ax = x + xx;
        let on = false;
        switch (pattern) {
          case 'checker':
            on = ((ax + ay) & 1) === 0;
            break;
          case 'sparse':
            on = (ax & 1) === 0 && (ay & 1) === 0;
            break;
          case 'dense':
            on = (ax & 1) !== 0 || (ay & 1) !== 0;
            break;
          case 'horizontal':
            on = (ay & 1) === 0;
            break;
          case 'vertical':
            on = (ax & 1) === 0;
            break;
          case 'diag':
            on = ((ax + ay) % 4) === 0;
            break;
        }
        if (on) ctx.fillRect(ax, ay, 1, 1);
      }
    }
  }

  /** 角色脚下的扁椭圆暗影，中心为 (x, y)，w 为宽度，alpha 为不透明度（默认 0.35）。 */
  static shadow(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, alpha = 0.35): void {
    x = Math.round(x);
    y = Math.round(y);
    w = Math.round(w);
    if (w <= 0) return;
    const rx = w / 2;
    const ry = Math.max(2, Math.round(w / 5));
    const prevAlpha = ctx.globalAlpha;
    ctx.globalAlpha = prevAlpha * alpha;
    ctx.fillStyle = '#000000';
    for (let dy = -ry; dy <= ry; dy++) {
      const t = dy / (ry + 0.5);
      const half = Math.floor(rx * Math.sqrt(Math.max(0, 1 - t * t)));
      if (half >= 0) ctx.fillRect(x - half, y + dy, half * 2 + 1, 1);
    }
    ctx.globalAlpha = prevAlpha;
  }
}
