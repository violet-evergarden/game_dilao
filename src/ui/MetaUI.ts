/**
 * 灵魂祭坛（永久成长界面）：用冒险获得的灵魂结晶购买跨局保留的永久强化。
 * 主菜单点「灵魂祭坛」打开；点击「升级」按钮或按回车购买选中项，Esc / 返回关闭。
 * 视觉：石质面板 + 标题栏 + 紫色灵魂结晶计数 + 5 行金边强化条目（等级以金色菱形表示）。
 */
import { LOGICAL_H, LOGICAL_W } from '../core/contracts';
import type { IInput, IScreen, IWorld } from '../core/contracts';
import { META_UPGRADES } from '../systems/MetaProgress';
import { Palette } from '../renderer/Palette';
import { PixelFont } from '../renderer/PixelFont';
import { PixelRenderer } from '../renderer/PixelRenderer';
import { THEME } from './theme';
import { button, dim, hit, panel, pointer, slotFrame, text } from './UIKit';

const PANEL_W = 420;
const PANEL_H = 288;
const ROW_H = 34;
const LIST_X = 24;
const LIST_Y = 58;
const BTN_W = 92;
const BTN_H = 22;

export class MetaUI implements IScreen {
  private hover = -1;
  private cursor = 0;

  constructor(private readonly world: IWorld, private readonly input: IInput) {}

  update(): void {}

  render(ctx: CanvasRenderingContext2D): void {
    const meta = this.world.meta;
    const data = meta.read();
    const ptr = pointer(this.input);
    const st = this.input.state;
    const px = Math.floor((LOGICAL_W - PANEL_W) / 2);
    const py = Math.floor((LOGICAL_H - PANEL_H) / 2);
    const sp = this.world.sprites;

    dim(ctx, 0.66);
    panel(ctx, px, py, PANEL_W, PANEL_H);
    // 标题栏
    PixelRenderer.fillRect(ctx, px + 1, py + 1, PANEL_W - 2, 47, '#241b33');
    PixelRenderer.fillRect(ctx, px + 2, py + 2, PANEL_W - 4, 1, Palette.purple3);
    PixelRenderer.fillRect(ctx, px + 2, py + 48, PANEL_W - 4, 1, THEME.border);
    PixelRenderer.fillRect(ctx, px + 2, py + 49, PANEL_W - 4, 1, '#0d0b14');
    PixelFont.draw(ctx, '灵魂祭坛', px + 16 + 2, py + 6, { color: Palette.brown1, scale: 2 });
    PixelFont.draw(ctx, '灵魂祭坛', px + 16, py + 4, { color: THEME.mana, scale: 2 });
    text(ctx, '永久强化：新开一局时自动生效，冒险结束获得灵魂结晶', px + 16, py + 30, { color: THEME.textDim });
    // 拥有的灵魂结晶
    const soulText = String(data.souls);
    text(ctx, soulText, px + PANEL_W - 16, py + 10, { align: 'right', color: THEME.soul, scale: 2 });
    sp.draw(ctx, 'ui_star', px + PANEL_W - 22 - PixelFont.measure(soulText, 2), py + 18);

    this.hover = -1;
    for (let i = 0; i < META_UPGRADES.length; i++) {
      const u = META_UPGRADES[i];
      const lv = data.levels[u.id] ?? 0;
      const rowY = py + LIST_Y + i * ROW_H;
      const inside = hit(ptr, px + LIST_X, rowY, PANEL_W - LIST_X * 2, ROW_H - 4);
      if (inside) this.hover = i;
      const active = i === this.hover || i === this.cursor;
      panel(ctx, px + LIST_X, rowY, PANEL_W - LIST_X * 2, ROW_H - 4, {
        fill: active ? THEME.panelRaised : THEME.panelDeep,
        border: active ? THEME.borderFocus : THEME.border,
        innerLine: false,
        shadow: false,
        corners: false,
      });
      // 图标格 + 图标
      slotFrame(ctx, sp, px + LIST_X + 6, rowY + 5, { selected: active, rarity: 3 });
      sp.draw(ctx, u.icon, px + LIST_X + 14, rowY + 13);
      text(ctx, u.name, px + LIST_X + 30, rowY + 4, { color: active ? THEME.accent : THEME.text });
      // 等级菱形
      for (let k = 0; k < u.maxLevel; k++) {
        const dotX = px + LIST_X + 70 + k * 8;
        if (k < lv) {
          PixelRenderer.fillRect(ctx, dotX + 1, rowY + 8, 4, 4, Palette.purple2);
          PixelRenderer.fillRect(ctx, dotX + 2, rowY + 9, 2, 2, Palette.gold3);
        } else {
          PixelRenderer.fillRect(ctx, dotX + 1, rowY + 8, 4, 4, '#201a2c');
          PixelRenderer.rect(ctx, dotX + 1, rowY + 8, 4, 4, Palette.gray1);
        }
      }
      text(ctx, u.desc, px + LIST_X + 30, rowY + 18, { color: THEME.textDim });

      // 右侧：价格与升级按钮
      const cost = meta.nextCost(u.id);
      const bx = px + PANEL_W - LIST_X - BTN_W - 4;
      if (cost === null) {
        text(ctx, '已满级', bx + BTN_W / 2, rowY + 9, { align: 'center', color: THEME.textMuted });
      } else {
        const can = data.souls >= cost;
        text(ctx, `${cost}`, bx - 10, rowY + 9, { align: 'right', color: can ? THEME.soul : THEME.danger });
        sp.draw(ctx, 'ui_star', bx - 22, rowY + 15);
        if (button(ctx, ptr, bx, rowY + 4, BTN_W, BTN_H, '升级', { disabled: !can, primary: can, compact: true })) {
          this.buy(u.id);
        }
      }
    }

    // 底部提示与返回
    text(ctx, '↑↓ 选择 · 回车升级 · Esc 返回', px + 24, py + PANEL_H - 28, { color: THEME.textMuted });
    if (button(ctx, ptr, px + PANEL_W - 104, py + PANEL_H - 32, 84, 24, '返回') || st.cancel) {
      this.world.events.emit('cmd:back');
      return;
    }
    if (st.up) this.cursor = (this.cursor + META_UPGRADES.length - 1) % META_UPGRADES.length;
    if (st.down) this.cursor = (this.cursor + 1) % META_UPGRADES.length;
    if (st.confirm) {
      const u = META_UPGRADES[this.cursor];
      if (u) this.buy(u.id);
    }
  }

  private buy(id: string): void {
    const meta = this.world.meta;
    if (meta.buy(id)) this.world.audio.play('levelup');
    else this.world.audio.play('deny');
  }
}
