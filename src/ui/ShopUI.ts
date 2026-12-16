/**
 * 商店界面（逻辑画布 640×360）：列出当前楼层商店的全部货物（图标、名称、说明、价格、购买按钮）。
 * 鼠标 / 触摸点击购买；方向键选择 + 回车购买；Esc 或"离开"按钮关闭。
 */
import { LOGICAL_H, LOGICAL_W, RARITY_COLORS } from '../core/contracts';
import type { IInput, IScreen, IShopStand, IWorld, ShopEntry } from '../core/contracts';
import { ITEM_BY_ID } from '../data/items';
import { describeMods } from '../items/Equipment';
import { buyResultText } from '../items/ShopStand';
import { Palette, UI_COLORS } from '../renderer/Palette';
import { wrapText } from './LevelUpUI';
import { button, dim, hit, panel, pointer, text } from './UIKit';

const PANEL_W = 440;
const PANEL_H = 296;
const ROW_H = 42;

interface StockRow {
  stand: IShopStand;
  icon: string;
  name: string;
  nameColor: string;
  desc: string;
}

export class ShopUI implements IScreen {
  private rows: StockRow[] = [];
  private cursor = 0;
  private hover = -1;
  /** 界面底部的一行反馈文字与剩余显示时间 */
  private message = '';
  private messageColor: string = UI_COLORS.text;
  private messageTime = 0;

  constructor(private readonly world: IWorld, private readonly input: IInput) {}

  onShow(): void {
    this.refresh();
    this.cursor = 0;
    this.hover = -1;
    this.message = '';
    this.messageTime = 0;
  }

  update(): void {}

  render(ctx: CanvasRenderingContext2D): void {
    const w = this.world;
    const p = this.world.player;
    const ptr = pointer(this.input);
    const st = this.input.state;
    if (this.messageTime > 0) this.messageTime -= 1 / 60;

    const px = Math.floor((LOGICAL_W - PANEL_W) / 2);
    const py = Math.floor((LOGICAL_H - PANEL_H) / 2);
    dim(ctx, 0.62);
    panel(ctx, px, py, PANEL_W, PANEL_H);

    // 标题栏：商店名 + 当前金币
    text(ctx, '商店', px + 16, py + 10, { color: UI_COLORS.accent, scale: 2 });
    const goldText = String(p.gold);
    text(ctx, goldText, px + PANEL_W - 16, py + 14, { align: 'right', color: UI_COLORS.gold });
    w.sprites.draw(ctx, 'ui_coin', px + PANEL_W - 22 - textWidthOf(goldText), py + 20);
    text(ctx, '店主：欢迎光临，看看有什么需要的', px + PANEL_W - 16, py + 34, { align: 'right', color: Palette.gray3 });

    // 货物列表
    let y = py + 50;
    for (let i = 0; i < this.rows.length; i++) {
      const row = this.rows[i];
      const sold = row.stand.entry.sold;
      const active = !sold && (i === this.hover || i === this.cursor);
      panel(ctx, px + 10, y, PANEL_W - 20, ROW_H - 4, {
        fill: active ? Palette.gray1 : Palette.dark,
        border: active ? UI_COLORS.accent : Palette.gray1,
        innerLine: false,
      });
      if (hit(ptr, px + 10, y, PANEL_W - 20, ROW_H - 4)) {
        this.hover = i;
        if (ptr.pressed && !sold && i !== this.cursor) this.cursor = i;
      }

      // 图标（12×12 图标 2 倍放大；红心是 8×8 也 2 倍）
      const dimmed = sold;
      ctx.globalAlpha = dimmed ? 0.35 : 1;
      w.sprites.draw(ctx, row.icon, px + 30, y + 19, { scale: 2 });
      ctx.globalAlpha = 1;

      text(ctx, row.name, px + 52, y + 5, { color: dimmed ? Palette.gray2 : row.nameColor });
      const descLines = wrapText(row.desc, 220);
      if (!dimmed) {
        text(ctx, descLines[0] ?? '', px + 52, y + 21, { color: Palette.gray3 });
      } else {
        text(ctx, '已售出', px + 52, y + 21, { color: Palette.gray2 });
      }

      // 价格 + 购买按钮
      const affordable = p.gold >= row.stand.entry.price;
      text(ctx, `${row.stand.entry.price} 金`, px + PANEL_W - 104, y + 12, {
        align: 'right',
        color: sold ? Palette.gray2 : affordable ? UI_COLORS.gold : Palette.red3,
      });
      if (button(ctx, ptr, px + PANEL_W - 96, y + 8, 74, 22, sold ? '已售出' : '购买', { disabled: sold })) {
        this.buy(i);
      }
      y += ROW_H;
    }

    // 底部：反馈文字 + 离开按钮
    const my = py + PANEL_H - 32;
    if (this.messageTime > 0 && this.message) {
      text(ctx, this.message, px + 20, my + 6, { color: this.messageColor });
    } else {
      text(ctx, '↑↓ 选择 · 回车购买 · Esc 离开', px + 20, my + 6, { color: Palette.gray2 });
    }
    if (button(ctx, ptr, px + PANEL_W - 100, my, 84, 24, '离开')) {
      w.events.emit('cmd:back');
      return;
    }

    // 键盘操作
    if (st.cancel) {
      w.events.emit('cmd:back');
      return;
    }
    if (st.up) this.moveCursor(-1);
    if (st.down) this.moveCursor(1);
    if (st.confirm) this.buy(this.cursor);
  }

  private refresh(): void {
    this.rows = [];
    const stands = this.world.interactables.filter((it): it is IShopStand => 'entry' in it && 'buy' in it);
    for (const stand of stands) {
      const meta = describeEntry(stand.entry);
      this.rows.push({ stand, ...meta });
    }
  }

  private moveCursor(d: number): void {
    const n = this.rows.length;
    if (n === 0) return;
    this.cursor = (this.cursor + d + n) % n;
    this.world.audio.play('uiMove');
  }

  private buy(index: number): void {
    const row = this.rows[index];
    if (!row) return;
    const result = row.stand.buy(this.world);
    this.message = buyResultText(result);
    this.messageColor = result === 'ok' ? UI_COLORS.good : UI_COLORS.danger;
    this.messageTime = 2.0;
    // 购买后刷新一次（货物名下的说明不需要变，但保持一致性）
    if (result === 'ok') this.refresh();
  }
}

function describeEntry(entry: ShopEntry): { icon: string; name: string; nameColor: string; desc: string } {
  if (entry.kind === 'equipment' && entry.equipment) {
    const eq = entry.equipment;
    const mods = describeMods(eq.mods);
    return {
      icon: eq.sprite,
      name: eq.name,
      nameColor: RARITY_COLORS[eq.rarity],
      desc: mods ? `${mods}　${eq.desc}` : eq.desc,
    };
  }
  if (entry.kind === 'item' && entry.itemId) {
    const def = ITEM_BY_ID[entry.itemId];
    return {
      icon: `item_${entry.itemId}`,
      name: def?.name ?? '道具',
      nameColor: def ? RARITY_COLORS[def.rarity] : UI_COLORS.text,
      desc: def?.desc ?? '',
    };
  }
  return { icon: 'pickup_heart', name: '红心', nameColor: Palette.red3, desc: `立即回复 ${entry.heal} 点生命` };
}

/** 用像素字体估算文字宽度（避免为一行小字引入额外依赖） */
function textWidthOf(s: string): number {
  return s.length * 7;
}
