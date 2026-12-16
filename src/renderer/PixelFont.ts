/**
 * 中文像素文字。
 *
 * 不依赖外部字体文件：把文字用系统字体渲染到离屏小画布（12px，高 14），
 * 读取像素后按 alpha 阈值二值化，再整体染成目标颜色。结果按 `文字|颜色` 缓存，
 * 放大时使用整数倍 drawImage（imageSmoothingEnabled = false），保证放大后仍是
 * 边缘硬朗的 1 位像素字。
 */

export interface TextOpts {
  color?: string;
  scale?: number;
  align?: 'left' | 'center' | 'right';
  shadow?: string | false;
}

/** 字体栈：优先像素字体，其次各平台的中文系统字体。 */
const FONT_STACK =
  '"Zpix", "Fusion Pixel 12px", "Ark Pixel 12px", "SimSun", "NSimSun", "Songti SC", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", "WenQuanYi Micro Hei", sans-serif';

const FONT_SIZE = 12;
/** 字重：600 在 12px 下能让笔画在二值化后保留下来，同时不会糊成一片。 */
const FONT_WEIGHT = 600;
const FONT = `${FONT_WEIGHT} ${FONT_SIZE}px ${FONT_STACK}`;

/** 离屏画布高度（比字号多 2 像素，容纳上下伸出的小笔画）。 */
const BITMAP_H = 14;
/** alpha 二值化阈值（0..1）。 */
const ALPHA_THRESHOLD = 0.4;
/** 缓存条数上限，超出后整体清空。 */
const CACHE_LIMIT = 512;

const FONT_HEIGHT = 12;

let measureCtx: CanvasRenderingContext2D | null = null;
let colorProbe: CanvasRenderingContext2D | null = null;

/** 缓存 key 为 `文字|颜色`，与规格一致。 */
const cache = new Map<string, HTMLCanvasElement>();
const rgbCache = new Map<string, [number, number, number]>();

function ensureMeasure(): CanvasRenderingContext2D {
  if (!measureCtx) {
    const c = document.createElement('canvas');
    c.width = 1;
    c.height = 1;
    const ctx = c.getContext('2d');
    if (!ctx) throw new Error('PixelFont: 无法创建测量上下文');
    ctx.textBaseline = 'top';
    measureCtx = ctx;
  }
  measureCtx.font = FONT;
  return measureCtx;
}

/** 把任意 CSS 颜色解析成 RGB 分量（用于把二值化结果染色）。 */
function parseColor(color: string): [number, number, number] {
  const hit = rgbCache.get(color);
  if (hit) return hit;
  if (!colorProbe) {
    const c = document.createElement('canvas');
    c.width = 1;
    c.height = 1;
    colorProbe = c.getContext('2d', { willReadFrequently: true });
    if (!colorProbe) throw new Error('PixelFont: 无法创建颜色探针');
  }
  colorProbe.clearRect(0, 0, 1, 1);
  colorProbe.fillStyle = '#000000';
  colorProbe.fillStyle = color;
  colorProbe.fillRect(0, 0, 1, 1);
  const data = colorProbe.getImageData(0, 0, 1, 1).data;
  const rgb: [number, number, number] = [data[0], data[1], data[2]];
  rgbCache.set(color, rgb);
  return rgb;
}

/** 生成（或取缓存）一张指定颜色的二值化文字位图。 */
function renderBitmap(text: string, color: string): HTMLCanvasElement {
  const cacheKey = `${text}|${color}`;
  const cached = cache.get(cacheKey);
  if (cached) return cached;

  if (cache.size >= CACHE_LIMIT) cache.clear();

  const measure = ensureMeasure();
  const textWidth = Math.max(1, Math.ceil(measure.measureText(text).width));

  const canvas = document.createElement('canvas');
  canvas.width = textWidth + 2;
  canvas.height = BITMAP_H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('PixelFont: 无法创建文字画布');

  ctx.imageSmoothingEnabled = false;
  ctx.textBaseline = 'top';
  ctx.font = FONT;
  ctx.fillStyle = '#ffffff';
  ctx.fillText(text, 1, 1);

  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = img.data;
  const [r, g, b] = parseColor(color);
  const cut = Math.round(ALPHA_THRESHOLD * 255);

  // 二值化 + 染色：alpha 达标的像素变成目标色的不透明像素，其余透明。
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] >= cut) {
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
      data[i + 3] = 255;
    } else {
      data[i] = 0;
      data[i + 1] = 0;
      data[i + 2] = 0;
      data[i + 3] = 0;
    }
  }
  ctx.putImageData(img, 0, 0);

  cache.set(cacheKey, canvas);
  return canvas;
}

function drawScaled(
  ctx: CanvasRenderingContext2D,
  bitmap: HTMLCanvasElement,
  x: number,
  y: number,
  scale: number,
): void {
  ctx.drawImage(bitmap, x, y, bitmap.width * scale, bitmap.height * scale);
}

export interface PixelFontApi {
  readonly height: number;
  draw(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, opts?: TextOpts): void;
  measure(text: string, scale?: number): number;
  /** 取得（或缓存）二值化后的文字位图：左上角是 1px 内边距，尺寸 (文字宽 + 2) × 14。Three.js 文字精灵使用。 */
  getCanvas(text: string, color?: string): HTMLCanvasElement;
}

export const PixelFont: PixelFontApi = {
  height: FONT_HEIGHT,

  /** 以 (x, y) 为左上角（或按 align 对齐）绘制文字。 */
  draw(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, opts?: TextOpts): void {
    if (!text) return;
    const color = opts?.color ?? '#f2f0e6';
    const scale = Math.max(1, Math.floor(opts?.scale ?? 1));
    const align = opts?.align ?? 'left';
    const width = PixelFont.measure(text, scale);
    let dx = Math.round(x) - 1;
    if (align === 'center') dx = Math.round(x - width / 2) - 1;
    else if (align === 'right') dx = Math.round(x - width) - 1;
    const dy = Math.round(y);

    const prevSmoothing = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = false;

    if (opts?.shadow) drawScaled(ctx, renderBitmap(text, opts.shadow), dx + 1, dy + 1, scale);
    drawScaled(ctx, renderBitmap(text, color), dx, dy, scale);

    ctx.imageSmoothingEnabled = prevSmoothing;
  },

  /** 像素宽度（不含阴影），scale 为整数倍。 */
  measure(text: string, scale = 1): number {
    if (!text) return 0;
    const ctx = ensureMeasure();
    return Math.ceil(ctx.measureText(text).width) * Math.max(1, Math.floor(scale));
  },

  getCanvas(text: string, color = '#f2f0e6'): HTMLCanvasElement {
    return renderBitmap(text, color);
  },
};
