/**
 * 升级三选一界面（逻辑画布 640×360）。
 * 两步确认，避免误触：先点击（或 ←→）选中一张强化卡，再点「确认选择」（或按回车）才会生效。
 * 视觉：每张卡片用流派代表色区分（力量红橙 / 生命绿 / 疾风青绿 / 守护金 / 锐眼紫），
 * 悬停高亮、选中金色描边 + 流光、顶部色带 + 圆形图标徽章。
 */
import { LOGICAL_W } from '../core/contracts';
import { upgradePreview } from '../data/upgrades';
import type { IInput, IScreen, IWorld, UpgradeDef } from '../core/contracts';
import { Palette } from '../renderer/Palette';
import { PixelFont } from '../renderer/PixelFont';
import { PixelRenderer } from '../renderer/PixelRenderer';
import { THEME, upgradeColor } from './theme';
import { button, dim, hit, panel, pointer, text, titleText } from './UIKit';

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
    const t = this.world.time.elapsed;
    dim(ctx, 0.68);
    titleText(ctx, `升到 ${this.world.player.level} 级！选择一项强化`, LOGICAL_W / 2, 36, { align: 'center' });
    text(ctx, '先点选卡片，再点「确认选择」（或按回车）', LOGICAL_W / 2, 68, { align: 'center', color: THEME.textDim });

    for (let i = 0; i < this.choices.length; i++) {
      const c = this.choices[i];
      const x = this.cardX(i);
      const selected = i === this.cursor;
      const hovered = i === this.hover && !selected;
      const col = upgradeColor(c.id);
      const cur = this.world.player.upgrades[c.id] ?? 0;
      // 稀有度（第 8 批 U4）：0 普通 / 1 稀有（蓝框）/ 2 史诗（金框 + 呼吸光晕）
      const rarity = c.rarity ?? 0;
      const rarColor = rarity === 2 ? Palette.gold3 : rarity === 1 ? Palette.blue4 : null;
      if (rarity === 2) {
        const glow = 0.22 + 0.14 * Math.sin(t * 5 + i * 1.7);
        ctx.globalAlpha = glow;
        PixelRenderer.rect(ctx, x - 2, CARD_Y - 2, CARD_W + 4, CARD_H + 4, Palette.gold3);
        ctx.globalAlpha = 1;
      } else if (rarity === 1) {
        PixelRenderer.rect(ctx, x - 2, CARD_Y - 2, CARD_W + 4, CARD_H + 4, Palette.blue4);
      }

      // 选中流光：外圈脉冲金边
      if (selected) {
        const pulse = Math.floor(t * 6) % 2 === 0;
        PixelRenderer.rect(ctx, x - 3, CARD_Y - 3, CARD_W + 6, CARD_H + 6, pulse ? THEME.borderFocus : THEME.borderBright);
        // 顶部指示菱形
        PixelRenderer.fillRect(ctx, x + CARD_W / 2 - 3, CARD_Y - 10, 6, 4, THEME.borderFocus);
        PixelRenderer.fillRect(ctx, x + CARD_W / 2 - 1, CARD_Y - 12, 2, 2, THEME.accent);
      }
      panel(ctx, x, CARD_Y, CARD_W, CARD_H, {
        fill: selected ? '#2b2438' : hovered ? '#262033' : '#191420',
        border: selected ? THEME.borderFocus : hovered ? col : rarColor ?? THEME.border,
      });
      // 顶部流派色带 + 下沿暗线
      PixelRenderer.fillRect(ctx, x + 2, CARD_Y + 2, CARD_W - 4, 5, col);
      PixelRenderer.fillRect(ctx, x + 2, CARD_Y + 7, CARD_W - 4, 1, '#0d0b14');
      // 稀有度标签 + 小星标
      if (rarColor) {
        text(ctx, rarity === 2 ? '史诗' : '稀有', x + CARD_W - 7, CARD_Y + 12, { align: 'right', color: rarColor });
        PixelRenderer.fillRect(ctx, x + 8, CARD_Y + 15, 2, 2, rarColor);
        if (rarity === 2) {
          // 史诗卡：四角闪烁星点
          const twk = Math.floor(t * 4 + i) % 3;
          if (twk !== 0) {
            PixelRenderer.fillRect(ctx, x + 4, CARD_Y + CARD_H - 8, 2, 2, Palette.gold4);
            PixelRenderer.fillRect(ctx, x + CARD_W - 6, CARD_Y + CARD_H - 12, 2, 2, Palette.gold4);
          }
        }
      }

      // 图标徽章：深色圆盘 + 流派色描边
      const icx = x + CARD_W / 2;
      const icy = CARD_Y + 34;
      PixelRenderer.circle(ctx, icx, icy + 1, 20, THEME.shadow, true);
      PixelRenderer.circle(ctx, icx, icy, 19, col, true);
      PixelRenderer.circle(ctx, icx, icy, 17, THEME.panelDeep, true);
      PixelRenderer.circle(ctx, icx, icy, 16, '#2a2238', false);
      this.world.sprites.draw(ctx, c.icon, icx, icy, { scale: 4 });

      // 名称
      text(ctx, c.name, icx, CARD_Y + 60, { align: 'center', color: selected || hovered ? col : THEME.text });
      PixelRenderer.fillRect(ctx, icx - 22, CARD_Y + 77, 44, 1, col);
      PixelRenderer.fillRect(ctx, icx - 2, CARD_Y + 76, 5, 3, col);

      // 描述
      const lines = wrapText(c.desc, CARD_W - 18);
      for (let j = 0; j < lines.length && j < 2; j++) {
        text(ctx, lines[j], icx, CARD_Y + 84 + j * 14, { align: 'center', color: selected ? THEME.text : THEME.textDim });
      }
      // 属性变化预览（第 8 批 U4）：当前值 → 新值
      const preview = upgradePreview(c.id, this.world);
      if (preview) {
        const pv = wrapText(`→ ${preview}`, CARD_W - 12);
        const py = CARD_Y + 84 + Math.min(2, Math.max(1, lines.length)) * 14 + 2;
        for (let j = 0; j < pv.length && j < 2; j++) {
          text(ctx, pv[j], icx, py + j * 12, { align: 'center', color: THEME.good });
        }
      }

      // 底部状态：已选中 / 当前等级
      const by = CARD_Y + CARD_H - 17;
      if (selected) {
        PixelRenderer.fillRect(ctx, icx - 26, by - 1, 52, 15, THEME.borderFocus);
        text(ctx, '已选中', icx, by, { align: 'center', color: Palette.black, shadow: false });
      } else if (c.maxLevel > 0) {
        text(ctx, `Lv ${cur}/${c.maxLevel}`, icx, by, { align: 'center', color: THEME.textMuted });
      }
    }

    // 确认按钮：没选卡片时置灰不可用
    const enabled = this.cursor >= 0;
    button(ctx, p, CONFIRM_X, CONFIRM_Y, CONFIRM_W, CONFIRM_H, '确认选择', { disabled: !enabled, selected: enabled, primary: enabled });
    text(ctx, '点击卡片选中后，再点「确认选择」（或按回车）', LOGICAL_W / 2, 288, { align: 'center', color: THEME.textMuted });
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
