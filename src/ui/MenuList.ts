/**
 * 菜单列表：鼠标 / 触摸点击，或方向键 / WASD 移动 + 回车确认。
 * 即时模式：run() 一次完成输入处理与绘制（边沿标志在渲染之后才被清除）。
 */
import type { IInput, IWorld } from '../core/contracts';
import { Palette, UI_COLORS } from '../renderer/Palette';
import { PixelFont } from '../renderer/PixelFont';
import { PixelRenderer } from '../renderer/PixelRenderer';
import { hit, pointer } from './UIKit';

export interface MenuItem {
  label: string;
  action: () => void;
  disabled?: boolean;
}

export class MenuList {
  private items: MenuItem[] = [];
  private cursor = 0;
  private hover = -1;
  private x = 0;
  private y = 0;
  private w = 100;
  private h = 17;
  private gap = 4;

  constructor(private readonly world: IWorld) {}

  setItems(items: MenuItem[]): void {
    this.items = items;
    if (this.cursor >= items.length) this.cursor = 0;
  }

  /** 处理输入并绘制 */
  run(ctx: CanvasRenderingContext2D, input: IInput): void {
    const p = pointer(input);
    const s = input.state;
    const n = this.items.length;
    if (n > 0) {
      if (s.up) this.move(-1);
      if (s.down) this.move(1);
    }

    this.hover = -1;
    for (let i = 0; i < n; i++) {
      const it = this.items[i];
      const y = this.itemY(i);
      const inside = hit(p, this.x, y, this.w, this.h);
      if (inside) this.hover = i;
      const selected = i === this.cursor;
      const hovered = inside;
      const fill = it.disabled ? Palette.ink : hovered ? Palette.gray1 : Palette.dark;
      const border = it.disabled ? Palette.gray1 : selected ? UI_COLORS.accent : hovered ? UI_COLORS.borderLight : UI_COLORS.border;
      PixelRenderer.panel(ctx, this.x, y, this.w, this.h, { fill, border });
      const color = it.disabled ? Palette.gray2 : selected ? UI_COLORS.accent : UI_COLORS.text;
      const ty = y + Math.floor((this.h - PixelFont.height) / 2) + (hovered && p.down ? 1 : 0);
      PixelFont.draw(ctx, it.label, this.x + Math.floor(this.w / 2), ty, { color, align: 'center', shadow: Palette.black });

      if (inside && p.pressed && !it.disabled) {
        this.cursor = i;
        this.fire(it);
        return;
      }
    }
    if (n > 0 && s.confirm) {
      const it = this.items[this.cursor];
      if (!it.disabled) this.fire(it);
    }
  }

  /** 设置列表位置与按钮尺寸 */
  layout(x: number, y: number, w: number, h: number, gap: number): void {
    this.x = x;
    this.y = y;
    this.w = w;
    this.h = h;
    this.gap = gap;
  }

  private itemY(i: number): number {
    return this.y + i * (this.h + this.gap);
  }

  private move(d: number): void {
    const n = this.items.length;
    for (let k = 0; k < n; k++) {
      this.cursor = (this.cursor + d + n) % n;
      if (!this.items[this.cursor].disabled) break;
    }
    this.world.audio.play('uiMove');
  }

  private fire(it: MenuItem): void {
    this.world.audio.play('uiOk');
    it.action();
  }
}
