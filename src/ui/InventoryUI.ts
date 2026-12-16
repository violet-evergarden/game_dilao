/**
 * 背包界面（逻辑画布 640×360）：装备栏、背包格、道具图标、完整属性面板、当前武器面板、
 * 选中物品详情与操作（装备 / 卸下 / 丢弃）、已获强化一览。
 */
import { RARITY_COLORS } from '../core/contracts';
import type { EquipmentInstance, EquipSlot, IInput, IScreen, IWorld } from '../core/contracts';
import { ITEM_BY_ID } from '../data/items';
import { UPGRADE_BY_ID } from '../data/upgrades';
import { WEAPON_DEFS } from '../data/weapons';
import { describeMods } from '../items/Equipment';
import { Palette, UI_COLORS } from '../renderer/Palette';
import { PixelRenderer } from '../renderer/PixelRenderer';
import { wrapText } from './LevelUpUI';
import { button, dim, hit, panel, pointer, text } from './UIKit';

const X = 24;
const Y = 14;
const W = 592;
const H = 332;
const SLOT = 16;
const STEP = 20;

type Selection = { kind: 'slot'; slot: EquipSlot } | { kind: 'bag'; inst: EquipmentInstance } | { kind: 'item'; id: string };

const SLOTS: EquipSlot[] = ['weapon0', 'weapon1', 'armor', 'accessory0', 'accessory1'];

export class InventoryUI implements IScreen {
  private sel: Selection | null = null;

  constructor(private readonly world: IWorld, private readonly input: IInput) {}

  onShow(): void {
    this.sel = null;
  }

  update(): void {}

  render(ctx: CanvasRenderingContext2D): void {
    const w = this.world;
    const p = w.player;
    const sp = w.sprites;
    const ptr = pointer(this.input);
    const st = p.stats;

    dim(ctx, 0.55);
    panel(ctx, X, Y, W, H);
    text(ctx, '背包', X + 12, Y + 9, { color: UI_COLORS.accent });
    if (button(ctx, ptr, X + W - 66, Y + 6, 56, 20, '关闭') || this.input.state.cancel || this.input.state.inventory) {
      w.events.emit('cmd:back');
      return;
    }

    // ---- 左列：暗黑 2 式纸娃娃装备栏（角色预览居中，装备格环绕四周） ----
    text(ctx, '装备', X + 14, Y + 38, { color: UI_COLORS.textDim });
    // 中央角色预览（3 倍像素）+ 脚下阴影
    PixelRenderer.shadow(ctx, X + 76, Y + 126, 36);
    sp.drawAnim(ctx, p.sprite, p.anim, X + 76, Y + 126, { flipX: Math.cos(p.facing) < 0, scale: 3 });

    // 槽位位置与空槽提示图标：饰品在上排两侧，武器在左右两侧，护甲在下方
    const SLOT_POS: Record<EquipSlot, [number, number, string]> = {
      accessory0: [X + 20, Y + 56, 'ui_star'],
      accessory1: [X + 112, Y + 56, 'ui_star'],
      weapon0: [X + 8, Y + 94, 'ui_sword'],
      weapon1: [X + 124, Y + 94, 'ui_sword'],
      armor: [X + 68, Y + 136, 'ui_def'],
    };
    for (const slot of SLOTS) {
      const [sx, sy, hint] = SLOT_POS[slot];
      const inst = this.slotItem(slot);
      const selected = this.sel?.kind === 'slot' && this.sel.slot === slot;
      sp.draw(ctx, selected ? 'ui_slot_sel' : 'ui_slot', sx, sy);
      if (inst) {
        sp.draw(ctx, inst.sprite, sx + 8, sy + 8);
        // 右下角稀有度宝石
        PixelRenderer.fillRect(ctx, sx + 12, sy + 12, 3, 3, Palette.black);
        PixelRenderer.fillRect(ctx, sx + 13, sy + 13, 2, 2, RARITY_COLORS[inst.rarity]);
      } else {
        ctx.globalAlpha = 0.28;
        sp.draw(ctx, hint, sx + 8, sy + 8);
        ctx.globalAlpha = 1;
      }
      if (hit(ptr, sx, sy, SLOT, SLOT) && ptr.pressed) this.select({ kind: 'slot', slot });
    }
    // 槽位小标签
    text(ctx, '饰品', X + 28, Y + 74, { color: Palette.gray2 });
    text(ctx, '饰品', X + 120, Y + 74, { color: Palette.gray2 });
    text(ctx, '主武', X + 8, Y + 112, { color: Palette.gray2 });
    text(ctx, '副武', X + 124, Y + 112, { color: Palette.gray2 });
    text(ctx, '护甲', X + 76, Y + 154, { color: Palette.gray2 });

    // 背包格
    text(ctx, '背包', X + 14, Y + 164, { color: UI_COLORS.textDim });
    const bag = w.items.bag;
    for (let i = 0; i < w.items.bagCapacity; i++) {
      const bx = X + 14 + (i % 4) * STEP;
      const by = Y + 182 + Math.floor(i / 4) * STEP;
      const inst = bag[i] ?? null;
      const selected = inst !== null && this.sel?.kind === 'bag' && this.sel.inst === inst;
      sp.draw(ctx, selected ? 'ui_slot_sel' : 'ui_slot', bx, by);
      if (inst) sp.draw(ctx, inst.sprite, bx + 8, by + 8);
      if (inst && hit(ptr, bx, by, SLOT, SLOT) && ptr.pressed) this.select({ kind: 'bag', inst });
    }

    // 道具（9 列 × 最多 4 行）
    text(ctx, '道具', X + 14, Y + 228, { color: UI_COLORS.textDim });
    const items = w.items.items;
    for (let i = 0; i < items.length && i < 36; i++) {
      const ix = X + 14 + (i % 9) * 14;
      const iy = Y + 246 + Math.floor(i / 9) * 14;
      const selected = this.sel?.kind === 'item' && this.sel.id === items[i].id;
      if (selected) sp.draw(ctx, 'ui_slot_sel', ix - 2, iy - 2);
      sp.draw(ctx, `item_${items[i].id}`, ix + 6, iy + 6);
      if (hit(ptr, ix, iy, 12, 12) && ptr.pressed) this.select({ kind: 'item', id: items[i].id });
    }

    // ---- 中列：属性面板 ----
    const ax = X + 156;
    text(ctx, '属性', ax, Y + 38, { color: UI_COLORS.textDim });
    const reduce = Math.round((st.defense / (st.defense + 20)) * 100);
    const perSec = p.weapon && p.weapon.kind ? 1 / (WEAPON_DEFS[p.weapon.kind].cooldown / Math.max(0.1, st.attackSpeed)) : 0;
    const left: [string, string][] = [
      ['生命', `${p.hp}/${st.maxHp}`],
      ['攻击力', `${Math.round(st.attack)}`],
      ['攻击速度', `${Math.round(st.attackSpeed * 100)}%`],
      ['移动速度', `${Math.round(st.moveSpeed)}`],
      ['暴击率', `${Math.round(st.critRate * 100)}%`],
      ['暴击伤害', `${Math.round(st.critDamage * 100)}%`],
      ['防御力', `${st.defense}`],
    ];
    const right: [string, string][] = [
      ['伤害减免', `${reduce}%`],
      ['吸血', `${Math.round(st.lifesteal * 100)}%`],
      ['生命回复', `${st.regen}/秒`],
      ['幸运', `${st.luck}`],
      ['拾取范围', `${Math.round(st.pickupRange)}`],
      ['金币加成', `${Math.round(st.goldBonus * 100)}%`],
      ['经验加成', `${Math.round(st.xpBonus * 100)}%`],
    ];
    const ROW = 15;
    for (let i = 0; i < left.length; i++) {
      const ly = Y + 58 + i * ROW;
      text(ctx, left[i][0], ax, ly, { color: UI_COLORS.textDim });
      text(ctx, left[i][1], ax + 94, ly, { align: 'right' });
      text(ctx, right[i][0], ax + 112, ly, { color: UI_COLORS.textDim });
      text(ctx, right[i][1], ax + 222, ly, { align: 'right' });
    }

    // 当前武器面板
    const wy = Y + 176;
    panel(ctx, ax - 4, wy, 230, 92, { fill: Palette.black, border: Palette.gray1, innerLine: false });
    const inst = p.weapon;
    const def = inst && inst.kind ? WEAPON_DEFS[inst.kind] : null;
    if (inst && def) {
      sp.draw(ctx, def.sprite, ax + 20, wy + 22);
      text(ctx, inst.name, ax + 40, wy + 12, { color: RARITY_COLORS[inst.rarity] });
      const dmg = Math.max(1, Math.round(st.attack * def.damage));
      const critDmg = Math.max(1, Math.round(st.attack * def.damage * st.critDamage));
      const interval = def.cooldown / Math.max(0.1, st.attackSpeed);
      text(ctx, `每次伤害 ${dmg}（暴击 ${critDmg}）`, ax + 8, wy + 34, { color: UI_COLORS.text });
      text(ctx, `攻击间隔 ${interval.toFixed(2)} 秒 · 每秒 ${perSec.toFixed(1)} 次`, ax + 8, wy + 48, { color: UI_COLORS.textDim });
      const kindText = def.ranged ? `远程 · 射程 ${def.range}` : `近战 · 范围 ${def.range}`;
      text(ctx, `${kindText} · 击退 ${def.knockback}`, ax + 8, wy + 62, { color: UI_COLORS.textDim });
      const dps = perSec * dmg;
      text(ctx, `秒伤约 ${Math.round(dps)}`, ax + 8, wy + 76, { color: UI_COLORS.accent });
    } else {
      text(ctx, '当前武器：空手', ax + 8, wy + 12, { color: UI_COLORS.textDim });
      text(ctx, '去宝箱或商店找一把武器吧', ax + 8, wy + 30, { color: Palette.gray2 });
    }

    // ---- 右列：详情面板 ----
    const dx = X + 390;
    const dy = Y + 38;
    const dw = 190;
    const dh = 172;
    panel(ctx, dx, dy, dw, dh, { fill: Palette.black, border: Palette.gray1, innerLine: false });
    this.renderDetail(ctx, ptr, dx, dy, dw, dh);

    // ---- 右下：已获强化一览 ----
    const ux = dx;
    const uy = Y + 220;
    panel(ctx, ux, uy, dw, 98, { fill: Palette.black, border: Palette.gray1, innerLine: false });
    text(ctx, '已获强化', ux + 8, uy + 6, { color: UI_COLORS.textDim });
    const ups: string[] = [];
    for (const [id, lv] of Object.entries(p.upgrades)) {
      if (lv <= 0) continue;
      const u = UPGRADE_BY_ID[id];
      if (u) ups.push(`${u.name}${lv > 1 ? ` ×${lv}` : ''}`);
    }
    if (ups.length === 0) {
      text(ctx, '升级后在这里查看', ux + 8, uy + 24, { color: Palette.gray2 });
    } else {
      const lines = wrapText(ups.join('  '), dw - 16);
      for (let i = 0; i < lines.length && i < 5; i++) {
        text(ctx, lines[i], ux + 8, uy + 24 + i * 14, { color: UI_COLORS.text });
      }
    }
  }

  private renderDetail(ctx: CanvasRenderingContext2D, ptr: ReturnType<typeof pointer>, dx: number, dy: number, dw: number, dh: number): void {
    const w = this.world;
    const p = w.player;
    if (!this.sel) {
      text(ctx, '点击装备或道具', dx + 12, dy + 70, { color: Palette.gray2 });
      text(ctx, '查看详情', dx + 12, dy + 86, { color: Palette.gray2 });
      return;
    }
    const sel = this.sel;
    if (sel.kind === 'item') {
      const def = ITEM_BY_ID[sel.id];
      const count = w.items.count(sel.id);
      text(ctx, `${def.name}${count > 1 ? ` ×${count}` : ''}`, dx + 8, dy + 8, { color: RARITY_COLORS[def.rarity] });
      const lines = wrapText(def.desc, dw - 16);
      for (let i = 0; i < lines.length && i < 4; i++) text(ctx, lines[i], dx + 8, dy + 28 + i * 14, { color: UI_COLORS.textDim });
      return;
    }
    const inst = sel.kind === 'slot' ? this.slotItem(sel.slot) : sel.inst;
    if (!inst) {
      this.sel = null;
      return;
    }
    text(ctx, inst.name, dx + 8, dy + 8, { color: RARITY_COLORS[inst.rarity] });
    const mods = describeMods(inst.mods);
    const lines = wrapText(mods || inst.desc, dw - 16);
    for (let i = 0; i < lines.length && i < 4; i++) text(ctx, lines[i], dx + 8, dy + 28 + i * 14, { color: UI_COLORS.text });
    if (mods && inst.desc) {
      const descLines = wrapText(inst.desc, dw - 16);
      const dy2 = dy + 28 + Math.min(lines.length, 4) * 14 + 6;
      for (let i = 0; i < descLines.length && i < 2; i++) text(ctx, descLines[i], dx + 8, dy2 + i * 14, { color: Palette.gray3 });
    }

    const by = dy + dh - 28;
    if (sel.kind === 'bag') {
      if (button(ctx, ptr, dx + 8, by, 64, 20, '装备')) {
        w.items.equip(inst);
        w.audio.play('uiOk');
        this.sel = null;
      }
      if (button(ctx, ptr, dx + 80, by, 64, 20, '丢弃')) {
        w.items.removeFromBag(inst);
        w.dropEquipment(inst, p.x, p.y + 14);
        w.audio.play('uiBack');
        this.sel = null;
      }
    } else if (button(ctx, ptr, dx + 80, by, 64, 20, '卸下')) {
      if (w.items.unequip(sel.slot)) w.audio.play('uiOk');
      else w.events.emit('ui:toast', { text: '背包已满' });
    }
  }

  private select(sel: Selection): void {
    this.sel = sel;
    this.world.audio.play('uiMove');
  }

  private slotItem(slot: EquipSlot): EquipmentInstance | null {
    const p = this.world.player;
    switch (slot) {
      case 'weapon0':
        return p.weapons[0];
      case 'weapon1':
        return p.weapons[1];
      case 'armor':
        return p.armor;
      case 'accessory0':
        return p.accessories[0];
      case 'accessory1':
        return p.accessories[1];
    }
  }
}
