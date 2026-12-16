/**
 * 升级三选一界面（逻辑画布 640×360）。
 * 两步确认，避免误触：先点击（或 ←→）选中一张强化卡，再点「确认选择」（或按回车）才会生效。
 */
import { LOGICAL_W } from '../core/contracts';
import type { IInput, IScreen, IWorld, UpgradeDef } from '../core/contracts';
import { Palette, UI_COLORS } from '../renderer/Palette';
import { PixelFont } from '../renderer/PixelFont';
import { button, dim, hit, panel, pointer, text } from './UIKit';

const CARD_W = 120;
const CARD_H = 150;
const GAP = 12;
const CARD_Y = 86;
/** 「确认选择」按钮 */
const CONFIRM_W = 140;
const CONFIRM_H = 26;
const CONFIRM_X = Math.floor((LOGICAL_W - CONFIRM_W) / 2);
const CONFIRM_Y = 252;

/** 按像素宽度折行（中文逐字） */
export function wrapText(s: string, maxWidth: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const ch of s) {
    if (PixelFont.measure(line + ch) > maxWidth && line) {
      lines.push(line);
      line = ch;
    } else {
      line += ch;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export class LevelUpUI implements IScreen {
  private choices: UpgradeDef[] = [];
  private hover = -1;
  /** 当前选中的卡片下标；-1 = 还没有选择（必须先选才能确认） */
  private cursor = -1;

  constructor(private readonly world: IWorld, private readonly input: IInput) {}

  onShow(): void {
    this.refresh();
    const p = this.world.player;
    this.world.audio.play('levelup');
    this.world.fx.burst('levelup', p.x, p.y);
  }

  update(): void {
    const p = pointer(this.input);
    const s = this.input.state;
    const n = this.choices.length;
    if (n === 0) return;
    this.hover = -1;

    // 点击卡片：只是选中，不会立即生效
    for (let i = 0; i < n; i++) {
      if (hit(p, this.cardX(i), CARD_Y, CARD_W, CARD_H)) {
        this.hover = i;
        if (p.pressed && this.cursor !== i) {
          this.cursor = i;
          this.world.audio.play('uiMove');
        }
      }
    }

    // 键盘左右切换选中项
    if (s.left) this.moveCursor(-1);
    if (s.right) this.moveCursor(1);

    // 确认：点「确认选择」按钮，或按回车
    if (p.pressed && hit(p, CONFIRM_X, CONFIRM_Y, CONFIRM_W, CONFIRM_H) && this.cursor >= 0) {
      this.choose(this.cursor);
      return;
    }
    if (s.confirm && this.cursor >= 0) this.choose(this.cursor);
  }

  render(ctx: CanvasRenderingContext2D): void {
    const p = pointer(this.input);
    dim(ctx, 0.6);
    text(ctx, `升到 ${this.world.player.level} 级！选择一项强化`, LOGICAL_W / 2, 38, { align: 'center', color: UI_COLORS.accent, scale: 2 });

    for (let i = 0; i < this.choices.length; i++) {
      const c = this.choices[i];
      const x = this.cardX(i);
      const selected = i === this.cursor;
      const hovered = i === this.hover;
      panel(ctx, x, CARD_Y, CARD_W, CARD_H, {
        fill: selected ? Palette.gray1 : hovered ? Palette.dark : UI_COLORS.panel,
        border: selected ? UI_COLORS.accent : hovered ? UI_COLORS.borderLight : UI_COLORS.border,
      });
      this.world.sprites.draw(ctx, c.icon, x + CARD_W / 2, CARD_Y + 28, { scale: 4 });
      text(ctx, c.name, x + CARD_W / 2, CARD_Y + 56, { align: 'center', color: selected ? UI_COLORS.accent : UI_COLORS.text });
      const lines = wrapText(c.desc, CARD_W - 16);
      for (let j = 0; j < lines.length && j < 4; j++) {
        text(ctx, lines[j], x + CARD_W / 2, CARD_Y + 78 + j * 14, { align: 'center', color: UI_COLORS.textDim });
      }
      // 已选中的卡片底部显示一枚选中标记
      if (selected) text(ctx, '已选中', x + CARD_W / 2, CARD_Y + CARD_H - 16, { align: 'center', color: UI_COLORS.accent });
    }

    // 确认按钮：没选卡片时置灰不可用
    const enabled = this.cursor >= 0;
    button(ctx, p, CONFIRM_X, CONFIRM_Y, CONFIRM_W, CONFIRM_H, '确认选择', { disabled: !enabled, selected: enabled });
    text(ctx, '点击卡片选中后，再点「确认选择」（或按回车）', LOGICAL_W / 2, 288, { align: 'center', color: Palette.gray3 });
  }

  private moveCursor(d: number): void {
    const n = this.choices.length;
    if (n === 0) return;
    this.cursor = (this.cursor + d + n) % n;
    this.world.audio.play('uiMove');
  }

  private cardX(i: number): number {
    const n = this.choices.length;
    const total = n * CARD_W + (n - 1) * GAP;
    return Math.floor((LOGICAL_W - total) / 2) + i * (CARD_W + GAP);
  }

  private refresh(): void {
    this.choices = this.world.level.generateChoices(3);
    this.cursor = -1;
    this.hover = -1;
  }

  private choose(i: number): void {
    const c = this.choices[i];
    if (!c) return;
    this.world.level.applyChoice(c.id);
    this.world.audio.play('uiOk');
    if (this.world.level.pending() > 0) {
      // 连升多级：继续选（重新回到未选状态）
      this.refresh();
    } else {
      this.world.state = 'playing';
    }
  }
}
