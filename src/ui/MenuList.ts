/**
 * 菜单列表：鼠标 / 触摸点击，或方向键 / WASD 移动 + 回车确认。
 * 即时模式：run() 一次完成输入处理与绘制（边沿标志在渲染之后才被清除）。
 * 按钮外观统一使用石质金边按钮（见 UIKit.button）。
 */
import type { IInput, IWorld } from '../core/contracts';
import { hit, button, pointer } from './UIKit';

export interface MenuItem {
  label: string;
  action: () => void;
  disabled?: boolean;
  /** 主要操作（金色强调，例如「新的冒险」「确认选择」） */
  primary?: boolean;
  /** 危险操作（暗红边框，例如「重新开始」） */
  danger?: boolean;
}

export class MenuList {
  private items: MenuItem[] = [];
  private cursor = 0;
  private x = 0;
  private y = 0;
  private w = 100;
  private h = 17;
  private gap = 4;

  constructor(private readonly world: IWorld) {}

  setItems(items: MenuItem[]): void {
    this.items = items;
    if (this.cursor >= items.length) this.cursor = 0;
    // 光标默认落在第一个可用项上（例如没有存档时跳过「继续冒险」）
    if (this.items.length > 0 && this.items[this.cursor]?.disabled) {
      for (let k = 0; k < this.items.length; k++) {
        if (!this.items[this.cursor].disabled) break;
        this.cursor = (this.cursor + 1) % this.items.length;
      }
    }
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

    for (let i = 0; i < n; i++) {
      const it = this.items[i];
      const y = this.itemY(i);
      const inside = hit(p, this.x, y, this.w, this.h);
      const selected = i === this.cursor;
      const clicked = button(ctx, p, this.x, y, this.w, this.h, it.label, {
        disabled: it.disabled,
        selected,
        primary: it.primary && !selected,
        danger: it.danger,
      });
      if (inside && p.pressed && !it.disabled) {
        this.cursor = i;
        this.fire(it);
        return;
      }
      if (clicked) return;
    }
    if (n > 0 && s.confirm) {
      const it = this.items[this.cursor];
      if (it && !it.disabled) this.fire(it);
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
