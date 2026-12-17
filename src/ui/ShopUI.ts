/**
 * 商店界面（逻辑画布 640×360）：
 * 「购买 / 出售」双标签页。购买页列出当前楼层商店的 5 件货物（图标、名称、说明、价格、购买按钮）；
 * 出售页列出背包里的装备与已持有的道具（可按原价比例卖成金币）。
 * 鼠标 / 触摸点击、方向键选择 + 回车确认、←→ 切换标签、Esc 或「离开」关闭。
 */
import { LOGICAL_H, LOGICAL_W, RARITY_COLORS, RARITY_NAMES } from '../core/contracts';
import type { EquipmentInstance, IInput, IScreen, IShopStand, IWorld, ShopEntry } from '../core/contracts';
import { ITEM_BY_ID } from '../data/items';
import { WEAPON_DEFS } from '../data/weapons';
import { describeMods } from '../items/Equipment';
import { sellEquipment, sellItem, sellPriceOfEquipment, sellPriceOfItem } from '../items/ShopTrade';
import { buyResultText, entryName } from '../items/ShopStand';
import { Palette } from '../renderer/Palette';
import { PixelRenderer } from '../renderer/PixelRenderer';
import { wrapText } from './LevelUpUI';
import { THEME, rarityColor } from './theme';
import { button, dim, hit, panel, pointer, slotFrame, text, toastLife, tooltip, wrapPixels } from './UIKit';

const PANEL_W = 440;
const PANEL_H = 296;
const ROW_H = 42;
/** 列表可见行数（列表区高度 5 × 42 = 210） */
const VISIBLE_ROWS = 5;

interface StockRow {
  stand: IShopStand;
  icon: string;
  name: string;
  nameColor: string;
  rarity: number;
  desc: string;
}

interface SellRow {
  kind: 'equip' | 'item';
  icon: string;
  name: string;
  nameColor: string;
  rarity: number;
  sub: string;
  price: number;
  inst?: EquipmentInstance;
  itemId?: string;
}

export class ShopUI implements IScreen {
  private rows: StockRow[] = [];
  private sellRows: SellRow[] = [];
  private tab: 0 | 1 = 0;
  private cursor = 0;
  private sellCursor = 0;
  private sellScroll = 0;
  /** 界面底部的一行反馈文字与剩余显示时间 */
  private message = '';
  private messageColor: string = THEME.text;
  private messageTime = 0;
  /** 购买成功后的卡片闪光（第 8 批 U5）：行号与剩余时间 */
  private flashRow = -1;
  private flashTime = 0;
  /** 刷新商品的价格 */
  private static readonly REROLL_COST = 15;
  /** 本帧悬停在货物 / 出售条目上时显示的详情提示 */
  private tip: { x: number; y: number; title: string; titleColor: string; lines: { text: string; color?: string }[] } | null = null;

  constructor(private readonly world: IWorld, private readonly input: IInput) {}

  onShow(): void {
    this.tab = 0;
    this.cursor = 0;
    this.sellCursor = 0;
    this.sellScroll = 0;
    this.message = '';
    this.messageTime = 0;
    this.flashRow = -1;
    this.flashTime = 0;
    this.refresh();
  }

  update(dt: number): void {
    if (this.flashTime > 0) this.flashTime = Math.max(0, this.flashTime - dt);
  }

  render(ctx: CanvasRenderingContext2D): void {
    const w = this.world;
    const p = this.world.player;
    const ptr = pointer(this.input);
    const st = this.input.state;
    if (this.messageTime > 0) this.messageTime -= 1 / 60;

    const px = Math.floor((LOGICAL_W - PANEL_W) / 2);
    const py = Math.floor((LOGICAL_H - PANEL_H) / 2);
    this.tip = null;
    dim(ctx, 0.66);
    panel(ctx, px, py, PANEL_W, PANEL_H);

    // 标题栏：商店名 + 标签页 + 当前金币 + 店主问候
    text(ctx, '商店', px + 16, py + 10, { color: THEME.accent, scale: 2 });
    if (button(ctx, ptr, px + 72, py + 9, 46, 20, '购买', { selected: this.tab === 0, compact: true })) this.setTab(0);
    if (button(ctx, ptr, px + 122, py + 9, 46, 20, '出售', { selected: this.tab === 1, compact: true })) this.setTab(1);
    // 刷新商品（第 8 批 U5）：花 15 金把未售出的货架全部换成新的随机商品
    if (this.tab === 0 && button(ctx, ptr, px + 176, py + 9, 78, 20, `刷新·${ShopUI.REROLL_COST}金`, { compact: true })) {
      this.reroll();
    }
    const goldText = String(p.gold);
    text(ctx, goldText, px + PANEL_W - 16, py + 14, { align: 'right', color: THEME.gold });
    w.sprites.draw(ctx, 'ui_coin', px + PANEL_W - 22 - goldText.length * 7, py + 20);
    text(ctx, this.tab === 0 ? '店主：欢迎光临，看看有什么需要的' : '店主：背包里用不上的，我按四成价收', px + PANEL_W - 16, py + 34, {
      align: 'right',
      color: THEME.textDim,
    });

    let y = py + 50;
    if (this.tab === 0) {
      for (let i = 0; i < this.rows.length; i++) {
        this.renderBuyRow(ctx, ptr, px, y, i);
        y += ROW_H;
      }
    } else {
      this.renderSellList(ctx, ptr, px, py, y);
    }

    // 底部：反馈文字 + 离开按钮
    const my = py + PANEL_H - 32;
    if (this.messageTime > 0 && this.message) {
      text(ctx, this.message, px + 20, my + 6, { color: this.messageColor });
    } else {
      const hint = this.tab === 0 ? '↑↓ 选择 · 回车购买 · ←→ 切换标签 · Esc 离开' : '↑↓ 选择 · 回车出售 · ←→ 切换标签 · Esc 离开';
      text(ctx, hint, px + 20, my + 6, { color: THEME.textMuted });
    }
    const tip = this.tip as { x: number; y: number; title: string; titleColor: string; lines: { text: string; color?: string }[] } | null;
    if (tip) tooltip(ctx, tip.x, tip.y, tip.title, tip.titleColor, tip.lines, 190);
    if (button(ctx, ptr, px + PANEL_W - 100, my, 84, 24, '离开')) {
      w.events.emit('cmd:back');
      return;
    }

    // 键盘操作
    if (st.cancel) {
      w.events.emit('cmd:back');
      return;
    }
    if (st.left || st.right) this.setTab(this.tab === 0 ? 1 : 0);
    if (this.tab === 0) {
      if (st.up) this.moveCursor(-1);
      if (st.down) this.moveCursor(1);
      if (st.confirm) this.buy(this.cursor);
    } else {
      if (st.up) this.moveSellCursor(-1);
      if (st.down) this.moveSellCursor(1);
      if (st.confirm) this.sell(this.sellCursor);
    }
  }

  /** 购买页的一行货物（布局与按钮坐标保持不变：购买按钮中心 = (481, 101 + 42 × 行号)） */
  private renderBuyRow(ctx: CanvasRenderingContext2D, ptr: ReturnType<typeof pointer>, px: number, y: number, i: number): void {
    const w = this.world;
    const p = this.world.player;
    const row = this.rows[i];
    const sold = row.stand.entry.sold;
    const affordable = p.gold >= row.stand.entry.price;
    const hovered = !sold && hit(ptr, px + 10, y, PANEL_W - 20, ROW_H - 4);
    const active = !sold && (hovered || i === this.cursor);
    panel(ctx, px + 10, y, PANEL_W - 20, ROW_H - 4, {
      fill: active ? THEME.panelRaised : THEME.panelDeep,
      border: active ? THEME.borderFocus : sold ? Palette.gray1 : THEME.border,
      innerLine: false,
      shadow: false,
      corners: false,
    });
    // 稀有度左侧色条（第 8 批 U5 卡片化）
    PixelRenderer.fillRect(ctx, px + 10, y, 3, ROW_H - 4, sold ? Palette.gray1 : rarityColor(row.rarity));
    // 购买成功闪光
    if (this.flashRow === i && this.flashTime > 0) {
      ctx.globalAlpha = Math.min(1, this.flashTime / 0.35) * 0.4;
      PixelRenderer.fillRect(ctx, px + 12, y + 1, PANEL_W - 24, ROW_H - 6, Palette.gold4);
      ctx.globalAlpha = 1;
    }
    if (hovered && ptr.pressed && i !== this.cursor) this.cursor = i;
    if (hovered) {
      const entry = row.stand.entry;
      const lines: { text: string; color?: string }[] = [];
      const kindName = entry.kind === 'equipment' ? (entry.equipment && entry.equipment.kind ? '武器' : '装备') : entry.kind === 'item' ? '道具' : '补给';
      lines.push({ text: `${RARITY_NAMES[row.rarity]} · ${kindName}`, color: rarityColor(row.rarity) });
      const eq = entry.kind === 'equipment' ? entry.equipment : null;
      if (eq && eq.kind) {
        const d = WEAPON_DEFS[eq.kind];
        lines.push({ text: `武器技能：${d.skillName}`, color: THEME.accent });
        for (const l of wrapPixels(d.skillDesc, 170)) lines.push({ text: l, color: THEME.textDim });
      }
      for (const l of wrapPixels(row.desc, 170)) lines.push({ text: l });
      this.tip = { x: px + PANEL_W - 196, y: y + ROW_H, title: row.name, titleColor: row.nameColor, lines };
    }

    // 品质物品格（16×16）+ 图标（12×12 居中）
    const sp = w.sprites;
    slotFrame(ctx, sp, px + 22, y + 3, { selected: active, rarity: row.rarity });
    const dimmed = sold || !affordable;
    ctx.globalAlpha = sold ? 0.3 : 1;
    sp.draw(ctx, row.icon, px + 30, y + 11);
    ctx.globalAlpha = 1;

    text(ctx, row.name, px + 46, y + 4, { color: sold ? Palette.gray2 : row.nameColor });
    const descLines = wrapText(row.desc, 190);
    if (!sold) {
      text(ctx, descLines[0] ?? '', px + 46, y + 20, { color: dimmed ? THEME.textMuted : THEME.textDim });
    } else {
      text(ctx, '已售出', px + 46, y + 20, { color: Palette.gray2 });
    }

    // 价格 + 按钮（金币不足 / 已售出时按钮禁用并显示原因）
    const price = row.stand.entry.price;
    text(ctx, `${price} 金`, px + PANEL_W - 102, y + 12, {
      align: 'right',
      color: sold ? Palette.gray2 : affordable ? THEME.gold : THEME.danger,
    });
    const label = sold ? '已售出' : !affordable ? '金币不足' : '购买';
    const bx = px + PANEL_W - 96;
    if (button(ctx, ptr, bx, y + 8, 74, 22, label, { disabled: sold || !affordable, primary: !sold && affordable, compact: true })) {
      this.buy(i);
    }
  }

  /** 出售页：背包装备 + 道具列表（最多 5 行可见，超出滚动） */
  private renderSellList(ctx: CanvasRenderingContext2D, ptr: ReturnType<typeof pointer>, px: number, py: number, top: number): void {
    const sp = this.world.sprites;
    if (this.sellRows.length === 0) {
      panel(ctx, px + 10, top, PANEL_W - 20, 110, { fill: THEME.panelDeep, border: THEME.border, corners: false, shadow: false });
      text(ctx, '背包和道具栏里没有可以出售的东西', px + PANEL_W / 2, top + 34, { align: 'center', color: THEME.textDim });
      text(ctx, '多余的装备会放进背包，被动道具也可以按层出售', px + PANEL_W / 2, top + 54, { align: 'center', color: THEME.textMuted });
      return;
    }
    // 滚动窗口：保证光标行始终可见
    if (this.sellCursor < this.sellScroll) this.sellScroll = this.sellCursor;
    if (this.sellCursor >= this.sellScroll + VISIBLE_ROWS) this.sellScroll = this.sellCursor - VISIBLE_ROWS + 1;
    this.sellScroll = Math.max(0, Math.min(Math.max(0, this.sellRows.length - VISIBLE_ROWS), this.sellScroll));

    for (let r = 0; r < VISIBLE_ROWS; r++) {
      const idx = this.sellScroll + r;
      if (idx >= this.sellRows.length) break;
      const row = this.sellRows[idx];
      const y = top + r * ROW_H;
      const hovered = hit(ptr, px + 10, y, PANEL_W - 20, ROW_H - 4);
      const active = hovered || idx === this.sellCursor;
      panel(ctx, px + 10, y, PANEL_W - 20, ROW_H - 4, {
        fill: active ? THEME.panelRaised : THEME.panelDeep,
        border: active ? THEME.borderFocus : THEME.border,
        innerLine: false,
        shadow: false,
        corners: false,
      });
      if (hovered && ptr.pressed && idx !== this.sellCursor) this.sellCursor = idx;
      if (hovered) {
        const lines: { text: string; color?: string }[] = [{ text: RARITY_NAMES[row.rarity], color: rarityColor(row.rarity) }];
        if (row.kind === 'equip' && row.inst) {
          const mods = describeMods(row.inst.mods);
          if (mods) for (const l of wrapPixels(mods, 170)) lines.push({ text: l });
          if (row.inst.desc) for (const l of wrapPixels(row.inst.desc, 170)) lines.push({ text: l, color: THEME.textDim });
        } else if (row.kind === 'item' && row.itemId) {
          const def = ITEM_BY_ID[row.itemId];
          if (def) for (const l of wrapPixels(def.desc, 170)) lines.push({ text: l, color: THEME.textDim });
        }
        this.tip = { x: px + PANEL_W - 196, y: y + ROW_H, title: row.name, titleColor: row.nameColor, lines };
      }

      slotFrame(ctx, sp, px + 22, y + 3, { selected: active, rarity: row.rarity });
      // 道具图标 12×12 → 在 16px 格中居中绘制；装备图标 12×12 同样居中
      sp.draw(ctx, row.icon, px + 30, y + 11);
      text(ctx, row.name, px + 46, y + 4, { color: row.nameColor });
      text(ctx, row.sub, px + 46, y + 20, { color: THEME.textDim });

      text(ctx, `${row.price} 金`, px + PANEL_W - 102, y + 12, { align: 'right', color: THEME.gold });
      if (button(ctx, ptr, px + PANEL_W - 96, y + 8, 74, 22, '出售', { primary: active, compact: true })) {
        this.sell(idx);
      }
    }
    // 条目计数 / 滚动提示
    if (this.sellRows.length > VISIBLE_ROWS) {
      text(ctx, `${this.sellCursor + 1}/${this.sellRows.length}`, px + PANEL_W - 16, top - 14, { align: 'right', color: THEME.textMuted });
    }
    void py;
  }

  private setTab(tab: 0 | 1): void {
    if (this.tab === tab) return;
    this.tab = tab;
    this.world.audio.play('uiMove');
    if (tab === 1) this.refreshSell();
  }

  private refresh(): void {
    this.rows = [];
    const stands = this.world.interactables.filter((it): it is IShopStand => 'entry' in it && 'buy' in it);
    for (const stand of stands) {
      const meta = describeEntry(stand.entry);
      this.rows.push({ stand, ...meta });
    }
    this.refreshSell();
  }

  /** 重新生成出售列表（背包里的装备在前，被动道具按持有顺序在后） */
  private refreshSell(): void {
    const w = this.world;
    const out: SellRow[] = [];
    for (const inst of w.items.bag) {
      const slotName = inst.slot === 'weapon' ? '武器' : inst.slot === 'armor' ? '护甲' : '饰品';
      out.push({
        kind: 'equip',
        icon: inst.sprite,
        name: inst.name,
        nameColor: rarityColor(inst.rarity),
        rarity: inst.rarity,
        sub: `${RARITY_NAMES[inst.rarity]} · ${slotName}${inst.mods && Object.keys(inst.mods).length ? ' · ' + describeMods(inst.mods) : ''}`,
        price: sellPriceOfEquipment(inst),
        inst,
      });
    }
    for (const stack of w.items.items) {
      const def = ITEM_BY_ID[stack.id];
      if (!def) continue;
      out.push({
        kind: 'item',
        icon: def.sprite,
        name: def.name,
        nameColor: rarityColor(def.rarity),
        rarity: def.rarity,
        sub: `${RARITY_NAMES[def.rarity]} · 道具 · 持有 ${stack.count} 层`,
        price: sellPriceOfItem(stack.id),
        itemId: stack.id,
      });
    }
    this.sellRows = out;
    if (this.sellCursor >= out.length) this.sellCursor = Math.max(0, out.length - 1);
  }

  private moveCursor(d: number): void {
    const n = this.rows.length;
    if (n === 0) return;
    this.cursor = (this.cursor + d + n) % n;
    this.world.audio.play('uiMove');
  }

  private moveSellCursor(d: number): void {
    const n = this.sellRows.length;
    if (n === 0) return;
    this.sellCursor = (this.sellCursor + d + n) % n;
    this.world.audio.play('uiMove');
  }

  private buy(index: number): void {
    const row = this.rows[index];
    if (!row) return;
    const result = row.stand.buy(this.world);
    this.message = buyResultText(result);
    this.messageColor = result === 'ok' ? THEME.good : THEME.danger;
    this.messageTime = toastLife(this.message);
    if (result === 'ok') {
      // 购买成功：该行卡片闪一下金光（第 8 批 U5）
      this.flashRow = index;
      this.flashTime = 0.35;
      this.refresh();
    }
  }

  /** 刷新商品（第 8 批 U5）：花 15 金把未售出的货架换成新的随机商品（已售出的保持售罄） */
  private reroll(): void {
    const w = this.world;
    const p = w.player;
    const unsold = this.rows.filter((r) => !r.stand.entry.sold);
    if (unsold.length === 0) {
      this.message = '没有可刷新的商品';
      this.messageColor = THEME.danger;
      this.messageTime = toastLife(this.message);
      w.audio.play('deny');
      return;
    }
    if (p.gold < ShopUI.REROLL_COST) {
      this.message = '金币不足';
      this.messageColor = THEME.danger;
      this.messageTime = toastLife(this.message);
      w.audio.play('deny');
      return;
    }
    p.gold -= ShopUI.REROLL_COST;
    const stock = w.loot.rollShopStock(w.floor);
    let k = 0;
    for (const r of this.rows) {
      if (r.stand.entry.sold) continue;
      const entry = stock[k % stock.length];
      k++;
      r.stand.entry = entry;
      r.stand.prompt = `购买 ${entryName(entry)}（${entry.price}金）`;
    }
    this.message = '商品已刷新！';
    this.messageColor = THEME.good;
    this.messageTime = toastLife(this.message);
    w.audio.play('coin');
    this.refresh();
  }

  private sell(index: number): void {
    const row = this.sellRows[index];
    if (!row) return;
    const gained = row.kind === 'equip' && row.inst ? sellEquipment(this.world, row.inst) : row.itemId ? sellItem(this.world, row.itemId) : 0;
    if (gained > 0) {
      this.message = `出售 ${row.name}，获得 ${gained} 金币`;
      this.messageColor = THEME.good;
      this.messageTime = toastLife(this.message);
      this.world.audio.play('buy');
    } else {
      this.message = '没有可出售的物品';
      this.messageColor = THEME.danger;
      this.messageTime = toastLife(this.message);
      this.world.audio.play('deny');
    }
    this.refreshSell();
  }
}

function describeEntry(entry: ShopEntry): { icon: string; name: string; nameColor: string; rarity: number; desc: string } {
  if (entry.kind === 'equipment' && entry.equipment) {
    const eq = entry.equipment;
    const mods = describeMods(eq.mods);
    const extra = eq.kind ? `技能：${eq.desc}` : eq.desc;
    return {
      icon: eq.sprite,
      name: eq.name,
      nameColor: RARITY_COLORS[eq.rarity],
      rarity: eq.rarity,
      desc: mods ? `${mods}　${eq.desc}` : extra,
    };
  }
  if (entry.kind === 'item' && entry.itemId) {
    const def = ITEM_BY_ID[entry.itemId];
    return {
      icon: `item_${entry.itemId}`,
      name: def?.name ?? '道具',
      nameColor: def ? RARITY_COLORS[def.rarity] : THEME.text,
      rarity: def ? def.rarity : 0,
      desc: def?.desc ?? '',
    };
  }
  return { icon: 'pickup_heart', name: '红心', nameColor: Palette.red3, rarity: 0, desc: `立即回复 ${entry.heal} 点生命` };
}
