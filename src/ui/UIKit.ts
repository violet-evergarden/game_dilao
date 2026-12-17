/**
 * 即时绘制 UI 组件（统一设计规范，见 theme.ts）：面板、标题栏、按钮、滑块、开关、分隔线、
 * 品质物品格、标签、悬停提示、进度条、提示消息。
 * 所有坐标都是逻辑画布像素（640×360）；每个组件"画一次并返回本帧是否被操作"。
 */
import { LOGICAL_H, LOGICAL_W } from '../core/contracts';
import type { IInput, ISpriteManager } from '../core/contracts';
import { Palette, UI_COLORS } from '../renderer/Palette';
import { PixelFont } from '../renderer/PixelFont';
import type { TextOpts } from '../renderer/PixelFont';
import { PixelRenderer } from '../renderer/PixelRenderer';
import { THEME, rarityColor } from './theme';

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

// ------------------------------------------------------------
// 面板 / 标题 / 分隔线
// ------------------------------------------------------------

export function panel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  opts?: { fill?: string; border?: string; highlight?: string; innerLine?: boolean; shadow?: boolean; corners?: boolean }
): void {
  PixelRenderer.panel(ctx, x, y, w, h, opts);
}

/**
 * 带标题栏的面板：顶部凸起的石板标题区（上缘高光 + 底部暗金分隔线）+ 标题大字。
 * 返回内容区起始 y。
 */
export function panelTitle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  title: string,
  opts?: { height?: number; sub?: string; color?: string; scale?: number; align?: 'left' | 'center' }
): number {
  const scale = opts?.scale ?? 2;
  const hh = opts?.height ?? (scale >= 2 ? 30 : 22);
  // 标题栏底色
  PixelRenderer.fillRect(ctx, x + 1, y + 1, w - 2, hh, THEME.panelRaised);
  PixelRenderer.fillRect(ctx, x + 2, y + 2, w - 4, 1, '#463c5c');
  // 底部装饰分隔线（暗金 + 暗影）
  PixelRenderer.fillRect(ctx, x + 2, y + hh, w - 4, 1, THEME.border);
  PixelRenderer.fillRect(ctx, x + 2, y + hh + 1, w - 4, 1, '#0d0b14');
  const align = opts?.align ?? 'left';
  const tx = align === 'center' ? x + Math.floor(w / 2) : x + 12;
  const ty = y + Math.max(1, Math.floor((hh - PixelFont.height * scale) / 2));
  PixelFont.draw(ctx, title, tx + 2, ty + 2, { color: Palette.brown1, align, scale });
  PixelFont.draw(ctx, title, tx, ty, { color: opts?.color ?? THEME.accent, align, scale });
  // 标题两端的小菱形装饰（居中标题时省略）
  if (align === 'left') {
    const endX = tx + PixelFont.measure(title, scale) + 8;
    if (endX + 12 < x + w - 6) {
      PixelRenderer.fillRect(ctx, endX, y + Math.floor(hh / 2) - 1, 3, 3, THEME.border);
      PixelRenderer.fillRect(ctx, endX + 1, y + Math.floor(hh / 2), 1, 1, THEME.accent);
      PixelRenderer.fillRect(ctx, endX + 7, y + Math.floor(hh / 2), x + w - 10 - (endX + 7), 1, '#3a3348');
    }
  }
  if (opts?.sub) {
    PixelFont.draw(ctx, opts.sub, x + w - 12, y + Math.floor((hh - PixelFont.height) / 2), {
      color: THEME.textDim,
      align: 'right',
      shadow: Palette.black,
    });
  }
  return y + hh + 6;
}

/** 装饰分隔线：暗金细线 + 暗影 + 中央小菱形 */
export function divider(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, color: string = THEME.border): void {
  PixelRenderer.fillRect(ctx, x, y, w, 1, color);
  PixelRenderer.fillRect(ctx, x, y + 1, w, 1, '#0d0b14');
  const cx = x + Math.floor(w / 2);
  PixelRenderer.fillRect(ctx, cx - 1, y - 1, 3, 3, color);
  PixelRenderer.fillRect(ctx, cx, y, 1, 1, THEME.accent);
}

/** 大标题文字（2 倍字号 + 深棕 / 暗红双层投影，像刻在石板上） */
export function titleText(
  ctx: CanvasRenderingContext2D,
  s: string,
  x: number,
  y: number,
  opts?: { color?: string; align?: 'left' | 'center' | 'right'; scale?: number }
): void {
  const scale = opts?.scale ?? 2;
  const align = opts?.align ?? 'left';
  PixelFont.draw(ctx, s, x + 2, y + 2, { color: Palette.red1, align, scale });
  PixelFont.draw(ctx, s, x + 1, y + 1, { color: Palette.black, align, scale });
  PixelFont.draw(ctx, s, x, y, { color: opts?.color ?? THEME.accent, align, scale });
}

/** 带黑色阴影的文字 */
export function text(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, opts?: TextOpts): void {
  PixelFont.draw(ctx, s, x, y, { shadow: Palette.black, ...opts });
}

// ------------------------------------------------------------
// 按钮
// ------------------------------------------------------------

export interface ButtonOpts {
  disabled?: boolean;
  selected?: boolean;
  /** 危险操作（暗红边框） */
  danger?: boolean;
  /** 主要操作（金色强调） */
  primary?: boolean;
  /** 紧凑按钮：不加投影 */
  compact?: boolean;
}

/** 石质按钮：投影 + 立体边框 + 悬停 / 选中（金色描边与两侧箭头）/ 按下下沉。返回 true 表示本帧被点击。 */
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
  const fill = opts.disabled
    ? THEME.panelDeep
    : pressed
      ? '#17131f'
      : hovered
        ? THEME.panelHover
        : opts.primary
          ? '#3a2c1c'
          : opts.selected
            ? '#312a40'
            : THEME.panelRaised;
  const border = opts.disabled
    ? Palette.gray1
    : opts.danger
      ? hovered
        ? Palette.red4
        : Palette.red3
      : opts.selected || hovered
        ? THEME.borderFocus
        : opts.primary
          ? THEME.borderBright
          : THEME.border;

  if (!opts.compact) PixelRenderer.fillRect(ctx, x + 2, y + 2, w, h, THEME.shadow);
  // 四角切 1px 的边框 + 底色
  PixelRenderer.fillRect(ctx, x + 1, y + 1, w - 2, h - 2, fill);
  PixelRenderer.fillRect(ctx, x + 1, y, w - 2, 1, border);
  PixelRenderer.fillRect(ctx, x + 1, y + h - 1, w - 2, 1, border);
  PixelRenderer.fillRect(ctx, x, y + 1, 1, h - 2, border);
  PixelRenderer.fillRect(ctx, x + w - 1, y + 1, 1, h - 2, border);
  // 内侧高光（上 / 左）与暗影（下 / 右）
  PixelRenderer.fillRect(ctx, x + 2, y + 1, w - 4, 1, pressed ? '#0d0b14' : hovered && !opts.disabled ? '#5b4f76' : '#3d3550');
  PixelRenderer.fillRect(ctx, x + 1, y + 2, 1, h - 4, pressed ? '#0d0b14' : '#3d3550');
  PixelRenderer.fillRect(ctx, x + 2, y + h - 2, w - 4, 1, '#0d0b16');
  PixelRenderer.fillRect(ctx, x + w - 2, y + 2, 1, h - 4, '#0d0b16');
  // 四角金饰
  if (w >= 30 && h >= 18) {
    const stud = opts.disabled ? Palette.gray1 : hovered || opts.selected ? THEME.borderFocus : THEME.borderBright;
    PixelRenderer.fillRect(ctx, x, y, 2, 2, stud);
    PixelRenderer.fillRect(ctx, x + w - 2, y, 2, 2, stud);
    PixelRenderer.fillRect(ctx, x, y + h - 2, 2, 2, stud);
    PixelRenderer.fillRect(ctx, x + w - 2, y + h - 2, 2, 2, stud);
  }
  // 选中 / 悬停：两侧小箭头
  if (!opts.disabled && (opts.selected || hovered) && w >= 56) {
    const ay = y + Math.floor(h / 2) - 2;
    PixelRenderer.fillRect(ctx, x + 5, ay, 2, 4, THEME.accent);
    PixelRenderer.fillRect(ctx, x + 7, ay + 1, 1, 2, THEME.accent);
    PixelRenderer.fillRect(ctx, x + w - 7, ay, 2, 4, THEME.accent);
    PixelRenderer.fillRect(ctx, x + w - 8, ay + 1, 1, 2, THEME.accent);
  }
  const ty = y + Math.floor((h - PixelFont.height) / 2) + (pressed ? 1 : 0);
  const color = opts.disabled
    ? Palette.gray2
    : opts.danger
      ? hovered
        ? Palette.red4
        : Palette.red3
      : opts.selected || hovered
        ? THEME.accent
        : THEME.text;
  PixelFont.draw(ctx, label, x + Math.floor(w / 2), ty, { color, align: 'center', shadow: Palette.black });
  return hovered && p.pressed;
}

// ------------------------------------------------------------
// 滑块 / 开关 / 进度条
// ------------------------------------------------------------

/** 横向滑块。拖动时返回新值（0..1），没有变化返回 null。 */
export function slider(ctx: CanvasRenderingContext2D, p: UIPointer, x: number, y: number, w: number, value: number): number | null {
  // 凹槽
  PixelRenderer.fillRect(ctx, x - 1, y + 3, w + 2, 9, THEME.border);
  PixelRenderer.fillRect(ctx, x, y + 4, w, 7, THEME.panelDeep);
  PixelRenderer.fillRect(ctx, x, y + 4, w, 1, '#0d0b14');
  // 已填充部分
  const knobX = Math.round(x + value * (w - 6));
  const fillW = Math.max(0, knobX - x + 3);
  if (fillW > 0) {
    PixelRenderer.fillRect(ctx, x + 1, y + 5, fillW - 1, 5, THEME.borderBright);
    PixelRenderer.fillRect(ctx, x + 1, y + 5, fillW - 1, 1, THEME.accent);
  }
  // 金色旋钮
  PixelRenderer.fillRect(ctx, knobX + 1, y + 2, 6, 11, THEME.shadow);
  PixelRenderer.fillRect(ctx, knobX, y, 6, 11, THEME.borderBright);
  PixelRenderer.fillRect(ctx, knobX + 1, y + 1, 4, 9, THEME.accent);
  PixelRenderer.fillRect(ctx, knobX + 1, y + 1, 4, 2, Palette.gold4);
  PixelRenderer.fillRect(ctx, knobX + 3, y + 4, 1, 4, THEME.border);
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

/** 装饰进度条：凹槽 + 填充 + 顶部高光 + 边框 */
export function meter(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  ratio: number,
  fill: string,
  back: string,
  light?: string
): void {
  const r = ratio <= 0 ? 0 : ratio >= 1 ? 1 : ratio;
  PixelRenderer.fillRect(ctx, x - 1, y - 1, w + 2, h + 2, THEME.shadow);
  PixelRenderer.fillRect(ctx, x, y, w, h, back);
  PixelRenderer.fillRect(ctx, x, y, w, 1, '#0d0b14');
  const iw = w - 2;
  const filled = Math.round(iw * r);
  if (filled > 0) {
    PixelRenderer.fillRect(ctx, x + 1, y + 1, filled, h - 2, fill);
    if (h >= 5) PixelRenderer.fillRect(ctx, x + 1, y + 1, filled, 1, light ?? Palette.white);
    if (h >= 7) PixelRenderer.fillRect(ctx, x + 1, y + h - 2, filled, 1, THEME.shadow);
  }
  PixelRenderer.rect(ctx, x - 1, y - 1, w + 2, h + 2, THEME.border);
}

// ------------------------------------------------------------
// 品质物品格 / 数量角标 / 流派标签
// ------------------------------------------------------------

export interface SlotOpts {
  selected?: boolean;
  hovered?: boolean;
  /** 稀有度（0..4）：内嵌品质框与底部品质条 */
  rarity?: number;
  /** 格子边长（默认 16） */
  size?: number;
  /** 禁用 / 空置淡化 */
  dim?: boolean;
}

/** 物品 / 装备格子：ui_slot 底框 + 稀有度品质框 + 选中金色括角 + 悬停亮边 */
export function slotFrame(ctx: CanvasRenderingContext2D, sprites: ISpriteManager, x: number, y: number, opts: SlotOpts = {}): void {
  const size = opts.size ?? 16;
  sprites.draw(ctx, opts.selected ? 'ui_slot_sel' : 'ui_slot', x, y);
  if (opts.rarity !== undefined) {
    const col = rarityColor(opts.rarity);
    // 品质框：内缩 1px 的细线 + 底部 2px 品质条
    PixelRenderer.rect(ctx, x + 1, y + 1, size - 2, size - 2, col);
    PixelRenderer.fillRect(ctx, x + 2, y + size - 3, size - 4, 2, col);
    if (opts.rarity >= 4) PixelRenderer.fillRect(ctx, x + 3, y + size - 3, size - 6, 1, Palette.gold4);
  }
  if (opts.selected) {
    // 选中：四角金色括角（向外的 L 形）
    const c = THEME.borderFocus;
    PixelRenderer.fillRect(ctx, x - 2, y - 2, 5, 1, c);
    PixelRenderer.fillRect(ctx, x - 2, y - 2, 1, 5, c);
    PixelRenderer.fillRect(ctx, x + size - 3, y - 2, 5, 1, c);
    PixelRenderer.fillRect(ctx, x + size + 1, y - 2, 1, 5, c);
    PixelRenderer.fillRect(ctx, x - 2, y + size + 1, 5, 1, c);
    PixelRenderer.fillRect(ctx, x - 2, y + size - 3, 1, 5, c);
    PixelRenderer.fillRect(ctx, x + size - 3, y + size + 1, 5, 1, c);
    PixelRenderer.fillRect(ctx, x + size + 1, y + size - 3, 1, 5, c);
  } else if (opts.hovered) {
    PixelRenderer.rect(ctx, x - 1, y - 1, size + 2, size + 2, THEME.borderBright);
  }
}

/** 格子右下角的数量角标（例如 ×3） */
export function countBadge(ctx: CanvasRenderingContext2D, x: number, y: number, count: number, size = 16): void {
  if (count <= 1) return;
  const s = count > 9 ? '9+' : String(count);
  const right = x + size + 1;
  const ty = y + size - 9;
  PixelFont.draw(ctx, s, right + 1, ty + 1, { align: 'right', color: Palette.black });
  PixelFont.draw(ctx, s, right, ty, { align: 'right', color: THEME.accent });
}

/** 流派标签小徽章：彩色小方块 + 文字（激活时更亮并带金色底线） */
export function tagChip(ctx: CanvasRenderingContext2D, x: number, y: number, label: string, color: string, active = false): number {
  const w = PixelFont.measure(label) + 12;
  PixelRenderer.fillRect(ctx, x, y, w, 14, active ? '#2c2438' : THEME.panelDeep);
  PixelRenderer.rect(ctx, x, y, w, 14, active ? color : '#3a3348');
  PixelRenderer.fillRect(ctx, x + 3, y + 4, 5, 5, color);
  PixelRenderer.fillRect(ctx, x + 4, y + 5, 2, 2, 'rgba(255,255,255,0.55)');
  PixelFont.draw(ctx, label, x + 10, y + 1, { color: active ? color : THEME.textDim, shadow: Palette.black });
  return w;
}

// ------------------------------------------------------------
// 悬停提示框（Tooltip）
// ------------------------------------------------------------

export interface TooltipLine {
  text: string;
  color?: string;
}

/** 带边框的提示框，自动按内容宽度排版；返回高度。x/y 为左上角。 */
export function tooltip(ctx: CanvasRenderingContext2D, x: number, y: number, title: string, titleColor: string, lines: TooltipLine[], maxW = 180): number {
  const wrapped: TooltipLine[] = [];
  for (const ln of lines) {
    if (!ln.text) continue;
    for (const part of wrapPixels(ln.text, maxW - 16)) wrapped.push({ text: part, color: ln.color });
  }
  let w = PixelFont.measure(title) + 16;
  for (const ln of wrapped) w = Math.max(w, PixelFont.measure(ln.text) + 16);
  w = Math.min(w, maxW);
  const h = 22 + wrapped.length * 14 + 6;
  // 夹在屏幕内
  x = Math.max(4, Math.min(LOGICAL_W - w - 4, x));
  y = Math.max(4, Math.min(LOGICAL_H - h - 4, y));
  PixelRenderer.panel(ctx, x, y, w, h, { fill: THEME.panelDeep, border: THEME.borderBright });
  PixelRenderer.fillRect(ctx, x + 8, y + 19, w - 16, 1, THEME.border);
  PixelFont.draw(ctx, title, x + 8, y + 4, { color: titleColor, shadow: Palette.black });
  for (let i = 0; i < wrapped.length; i++) {
    PixelFont.draw(ctx, wrapped[i].text, x + 8, y + 23 + i * 14, { color: wrapped[i].color ?? THEME.text, shadow: Palette.black });
  }
  return h;
}

/** 逐字按像素宽度折行 */
export function wrapPixels(s: string, maxWidth: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const ch of s) {
    if (line && PixelFont.measure(line + ch) > maxWidth) {
      lines.push(line);
      line = ch;
    } else {
      line += ch;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** 按键帽（操作提示用）：深底金边小方块 + 键名 */
export function keyCap(ctx: CanvasRenderingContext2D, x: number, y: number, key: string, w?: number): number {
  const kw = w ?? Math.max(18, PixelFont.measure(key) + 10);
  PixelRenderer.fillRect(ctx, x, y + 1, kw, 16, THEME.shadow);
  PixelRenderer.fillRect(ctx, x, y, kw, 16, THEME.panelDeep);
  PixelRenderer.rect(ctx, x, y, kw, 16, THEME.borderBright);
  PixelRenderer.fillRect(ctx, x + 1, y + 1, kw - 2, 1, '#5b4f76');
  PixelFont.draw(ctx, key, x + Math.floor(kw / 2), y + 2, { align: 'center', color: THEME.accent, shadow: Palette.black });
  return kw;
}

/** 整屏压暗 */
export function dim(ctx: CanvasRenderingContext2D, alpha: number): void {
  ctx.globalAlpha = alpha;
  ctx.fillStyle = Palette.black;
  ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
  ctx.globalAlpha = 1;
}

// ------------------------------------------------------------
// 提示消息（屏幕中上方，最多 3 条；石质小横幅 + 金色边）
// ------------------------------------------------------------

const MAX_TOASTS = 3;
/** 短提示默认 4.2 秒起，长提示按字数延长（不设上限），保证瞬时反馈能被读完 */
const TOAST_MIN_LIFE = 4.2;

interface Toast {
  text: string;
  color: string;
  life: number;
}

const toasts: Toast[] = [];

/** 提示消息显示时长（秒）：满足可读性下限 max(4s, 字数 × 400ms + 2s) */
export function toastLife(text: string): number {
  return Math.max(TOAST_MIN_LIFE, 2 + text.length * 0.4);
}

export function toast(text: string, color: string = UI_COLORS.text): void {
  if (toasts.length >= MAX_TOASTS) toasts.shift();
  toasts.push({ text, color, life: toastLife(text) });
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
    const w = PixelFont.measure(t.text) + 20;
    const x = Math.floor((LOGICAL_W - w) / 2);
    const y = 84 + i * 20;
    ctx.globalAlpha = 0.88;
    PixelRenderer.panel(ctx, x, y, w, 18, { fill: THEME.panelDeep, border: THEME.border, corners: false });
    ctx.globalAlpha = 1;
    PixelFont.draw(ctx, t.text, LOGICAL_W / 2, y + 3, { color: t.color, align: 'center', shadow: Palette.black });
  }
}

export function clearToasts(): void {
  toasts.length = 0;
}
