/**
 * 即时绘制 UI 组件：面板、按钮、滑块、开关、提示消息。
 * 所有坐标都是逻辑画布像素（640×360）。每个组件"画一次并返回本帧是否被操作"。
 */
import { LOGICAL_H, LOGICAL_W } from '../core/contracts';
import type { IInput } from '../core/contracts';
import { Palette, UI_COLORS } from '../renderer/Palette';
import { PixelFont } from '../renderer/PixelFont';
import type { TextOpts } from '../renderer/PixelFont';
import { PixelRenderer } from '../renderer/PixelRenderer';

export interface UIPointer {
  x: number;
  y: number;
  down: boolean;
  pressed: boolean;
}

/** 从输入状态取出指针快照 */
export function pointer(input: IInput): UIPointer {
  const s = input.state;
  return { x: s.pointerX, y: s.pointerY, down: s.pointerDown, pressed: s.pointerPressed };
}

export function hit(p: UIPointer, x: number, y: number, w: number, h: number): boolean {
  return p.x >= x && p.x < x + w && p.y >= y && p.y < y + h;
}

export function panel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  opts?: { fill?: string; border?: string; highlight?: string; innerLine?: boolean }
): void {
  PixelRenderer.panel(ctx, x, y, w, h, opts);
}

/** 带黑色阴影的文字 */
export function text(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, opts?: TextOpts): void {
  PixelFont.draw(ctx, s, x, y, { shadow: Palette.black, ...opts });
}

export interface ButtonOpts {
  disabled?: boolean;
  selected?: boolean;
}

/** 按钮。返回 true 表示本帧被点击（指针在按钮内按下）。 */
export function button(
  ctx: CanvasRenderingContext2D,
  p: UIPointer,
  x: number,
  y: number,
  w: number,
  h: number,
  label: string,
  opts: ButtonOpts = {}
): boolean {
  const hovered = !opts.disabled && hit(p, x, y, w, h);
  const pressed = hovered && p.down;
  const fill = opts.disabled ? Palette.dark : pressed ? Palette.gray2 : hovered ? Palette.gray1 : Palette.dark;
  const border = opts.disabled ? Palette.gray1 : opts.selected ? UI_COLORS.accent : hovered ? UI_COLORS.borderLight : UI_COLORS.border;
  PixelRenderer.panel(ctx, x, y, w, h, { fill, border, highlight: pressed ? Palette.gray3 : undefined });
  const ty = y + Math.floor((h - PixelFont.height) / 2) + (pressed ? 1 : 0);
  const color = opts.disabled ? Palette.gray2 : opts.selected ? UI_COLORS.accent : UI_COLORS.text;
  PixelFont.draw(ctx, label, x + Math.floor(w / 2), ty, { color, align: 'center', shadow: Palette.black });
  return hovered && p.pressed;
}

/** 横向滑块。拖动时返回新值（0..1），没有变化返回 null。 */
export function slider(ctx: CanvasRenderingContext2D, p: UIPointer, x: number, y: number, w: number, value: number): number | null {
  PixelRenderer.fillRect(ctx, x, y + 5, w, 3, Palette.gray1);
  const knobX = Math.round(x + value * (w - 4));
  PixelRenderer.fillRect(ctx, x, y + 5, knobX - x, 3, UI_COLORS.accent);
  PixelRenderer.fillRect(ctx, knobX, y + 1, 4, 11, UI_COLORS.text);
  if (p.down && p.x >= x - 4 && p.x < x + w + 4 && p.y >= y - 5 && p.y < y + 16) {
    const v = Math.round(Math.max(0, Math.min(1, (p.x - x - 2) / (w - 4))) * 20) / 20;
    return v === value ? null : v;
  }
  return null;
}

/** 开关。点击时返回切换后的值，没有变化返回 null。 */
export function toggle(ctx: CanvasRenderingContext2D, p: UIPointer, x: number, y: number, w: number, h: number, label: string, value: boolean): boolean | null {
  const clicked = button(ctx, p, x, y, w, h, `${label}：${value ? '开' : '关'}`, { selected: value });
  return clicked ? !value : null;
}

/** 整屏压暗 */
export function dim(ctx: CanvasRenderingContext2D, alpha: number): void {
  ctx.globalAlpha = alpha;
  ctx.fillStyle = Palette.black;
  ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
  ctx.globalAlpha = 1;
}

// ------------------------------------------------------------
// 提示消息（屏幕中上方，最多 3 条）
// ------------------------------------------------------------

const MAX_TOASTS = 3;
const TOAST_LIFE = 2.0;

interface Toast {
  text: string;
  color: string;
  life: number;
}

const toasts: Toast[] = [];

export function toast(text: string, color: string = UI_COLORS.text): void {
  if (toasts.length >= MAX_TOASTS) toasts.shift();
  toasts.push({ text, color, life: TOAST_LIFE });
}

export function updateToasts(dt: number): void {
  for (let i = toasts.length - 1; i >= 0; i--) {
    toasts[i].life -= dt;
    if (toasts[i].life <= 0) toasts.splice(i, 1);
  }
}

export function drawToasts(ctx: CanvasRenderingContext2D): void {
  for (let i = 0; i < toasts.length; i++) {
    const t = toasts[i];
    // 最后 0.3 秒闪烁消失
    if (t.life < 0.3 && Math.floor(t.life * 20) % 2 === 0) continue;
    text(ctx, t.text, LOGICAL_W / 2, 86 + i * 16, { color: t.color, align: 'center' });
  }
}

export function clearToasts(): void {
  toasts.length = 0;
}
