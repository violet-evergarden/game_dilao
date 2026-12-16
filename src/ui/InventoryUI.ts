/**
 * 背包界面（逻辑画布 640×360）：
 * 暗黑 2 式纸娃娃装备栏、背包格（显示容量）、道具图标（含层数）、完整属性面板、当前武器面板、
 * 选中物品详情与操作（装备 / 卸下 / 丢弃，支持回车快捷操作）、背包装备与当前装备的对比、已获强化一览。
 */
import { RARITY_COLORS } from '../core/contracts';
import type { EquipmentInstance, EquipSlot, IInput, IScreen, IWorld, StatMods } from '../core/contracts';
import { ITEM_BY_ID } from '../data/items';
import { UPGRADE_BY_ID } from '../data/upgrades';
import { WEAPON_DEFS } from '../data/weapons';
import { fmt } from '../core/math';
import { describeMods } from '../items/Equipment';
import { getActiveResonances } from '../items/ItemSystem';
import { Palette, UI_COLORS } from '../renderer/Palette';
import { PixelFont } from '../renderer/PixelFont';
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

/** 对比面板里属性词条的显示顺序与单位 */
const MOD_DISPLAY: { key: keyof StatMods; label: string; pct?: boolean }[] = [
  { key: 'attackPct', label: '攻击力', pct: true },
  { key: 'attack', label: '攻击力' },
  { key: 'attackSpeedPct', label: '攻速', pct: true },
  { key: 'critRate', label: '暴击率', pct: true },
  { key: 'critDamage', label: '暴伤', pct: true },
  { key: 'maxHp', label: '生命' },
  { key: 'defense', label: '防御' },
  { key: 'moveSpeedPct', label: '移速', pct: true },
  { key: 'lifesteal', label: '吸血', pct: true },
  { key: 'regen', label: '回复' },
  { key: 'luck', label: '幸运' },
  { key: 'pickupRange', label: '拾取' },
  { key: 'goldBonus', label: '金币', pct: true },
];

/** 道具标签的中文名（展示"流派"用） */
const TAG_NAMES: Record<string, string> = {
  might: '力量',
  vitality: '生命',
  haste: '急速',
  swift: '迅捷',
  crit: '暴击',
  fire: '火焰',
  frost: '冰霜',
  storm: '雷电',
  summon: '召唤',
  guard: '守护',
  gold: '财富',
  luck: '幸运',
  poison: '毒素',
};

const GREEN = '#8fd65a';
const RED = '#f0705a';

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
    // 容量与操作提示
    const bagCount = w.items.bag.length;
    text(ctx, `容量 ${bagCount}/${w.items.bagCapacity}`, X + 50, Y + 9, {
      color: bagCount >= w.items.bagCapacity ? RED : UI_COLORS.textDim,
    });
    text(ctx, '选中后按回车或点按钮操作', X + 124, Y + 9, { color: Palette.gray2 });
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
    // 槽位小标签（当前生效的武器槽用高亮色标出）
    text(ctx, '饰品', X + 28, Y + 74, { color: Palette.gray2 });
    text(ctx, '饰品', X + 120, Y + 74, { color: Palette.gray2 });
    text(ctx, '主武', X + 8, Y + 112, { color: p.activeWeapon === 0 ? UI_COLORS.accent : Palette.gray2 });
    text(ctx, '副武', X + 124, Y + 112, { color: p.activeWeapon === 1 ? UI_COLORS.accent : Palette.gray2 });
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
      if (inst) {
        sp.draw(ctx, inst.sprite, bx + 8, by + 8);
        PixelRenderer.fillRect(ctx, bx + 12, by + 12, 3, 3, Palette.black);
        PixelRenderer.fillRect(ctx, bx + 13, by + 13, 2, 2, RARITY_COLORS[inst.rarity]);
      }
      if (inst && hit(ptr, bx, by, SLOT, SLOT) && ptr.pressed) this.select({ kind: 'bag', inst });
    }

    // 道具（9 列 × 最多 4 行），每种右下角标层数
    const items = w.items.items;
    text(ctx, `道具 ${items.length}`, X + 14, Y + 228, { color: UI_COLORS.textDim });
    for (let i = 0; i < items.length && i < 36; i++) {
      const ix = X + 14 + (i % 9) * 14;
      const iy = Y + 246 + Math.floor(i / 9) * 14;
      const selected = this.sel?.kind === 'item' && this.sel.id === items[i].id;
      if (selected) sp.draw(ctx, 'ui_slot_sel', ix - 2, iy - 2);
      sp.draw(ctx, `item_${items[i].id}`, ix + 6, iy + 6);
      if (items[i].count > 1) {
        // 层数角标（用极小的 1 像素数字太挤，直接叠一个小方块 + 数字放在格子右上角）
        text(ctx, String(items[i].count), ix + 12, iy - 2, { align: 'right', color: UI_COLORS.accent });
      }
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
    // 流派共鸣：某个标签的道具凑够件数时激活额外加成
    const res = getActiveResonances(w.items.items);
    if (res.length > 0) {
      text(ctx, '共鸣', ax, Y + 160, { color: UI_COLORS.textDim });
      let rx = ax + 30;
      for (let i = 0; i < res.length && i < 4; i++) {
        text(ctx, res[i].name.replace('共鸣', ''), rx, Y + 160, { color: UI_COLORS.accent });
        rx += res[i].name.length * 12 - 4;
      }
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
    const confirm = this.input.state.confirm;
    if (!this.sel) {
      text(ctx, '点击装备或道具', dx + 12, dy + 60, { color: Palette.gray2 });
      text(ctx, '查看详情与对比', dx + 12, dy + 76, { color: Palette.gray2 });
      return;
    }
    const sel = this.sel;
    if (sel.kind === 'item') {
      const def = ITEM_BY_ID[sel.id];
      const count = w.items.count(sel.id);
      text(ctx, `${def.name}${count > 1 ? ` ×${count}` : ''}`, dx + 8, dy + 8, { color: RARITY_COLORS[def.rarity] });
      // 流派标签
      const tags = def.tags.map((t) => TAG_NAMES[t] ?? t).join(' · ');
      text(ctx, `流派：${tags}`, dx + 8, dy + 24, { color: UI_COLORS.accent });
      const lines = wrapText(def.desc, dw - 16);
      for (let i = 0; i < lines.length && i < 4; i++) text(ctx, lines[i], dx + 8, dy + 42 + i * 14, { color: UI_COLORS.text });
      text(ctx, `持有层数 ${count}/${def.maxStacks}`, dx + 8, dy + dh - 20, { color: UI_COLORS.textDim });
      return;
    }

    const inst = sel.kind === 'slot' ? this.slotItem(sel.slot) : sel.inst;
    if (!inst) {
      this.sel = null;
      return;
    }
    text(ctx, inst.name, dx + 8, dy + 6, { color: RARITY_COLORS[inst.rarity] });
    const mods = describeMods(inst.mods);
    const modLines = mods ? wrapTokens(mods, dw - 16) : [];
    for (let i = 0; i < modLines.length && i < 2; i++) text(ctx, modLines[i], dx + 8, dy + 22 + i * 13, { color: UI_COLORS.text });
    const descY = dy + 22 + Math.min(modLines.length, 2) * 13 + 1;
    if (inst.desc) {
      const descLines = wrapText(inst.desc, dw - 16);
      for (let i = 0; i < descLines.length && i < 2; i++) text(ctx, descLines[i], dx + 8, descY + i * 13, { color: Palette.gray3 });
    }

    const by = dy + dh - 28;
    if (sel.kind === 'bag') {
      // 背包装备：显示与将要替换的当前装备的对比
      this.renderCompare(ctx, inst, dx, dy + 86, dw);
      if (button(ctx, ptr, dx + 8, by, 64, 20, '装备') || confirm) {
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
    } else {
      if (button(ctx, ptr, dx + 80, by, 64, 20, '卸下') || confirm) {
        if (w.items.unequip(sel.slot)) w.audio.play('uiOk');
        else w.events.emit('ui:toast', { text: '背包已满' });
      }
    }
  }

  /** 对比：选中背包里的装备时，计算它替换目标栏位装备后的属性差值与武器秒伤差 */
  private renderCompare(ctx: CanvasRenderingContext2D, inst: EquipmentInstance, dx: number, cy: number, dw: number): void {
    const target = this.targetSlot(inst);
    const old = this.slotItem(target);
    const slotName: Record<EquipSlot, string> = { weapon0: '主武', weapon1: '副武', armor: '护甲', accessory0: '饰品1', accessory1: '饰品2' };
    const header = old ? `对比${slotName[target]}：${old.name}` : `将装备到空槽位（${slotName[target]}）`;
    text(ctx, wrapText(header, dw - 16)[0] ?? header, dx + 8, cy, { color: UI_COLORS.textDim });

    const deltas: { textStr: string; diff: number }[] = [];
    if (inst.slot === 'weapon' && inst.kind) {
      const newDps = this.estimateWeaponDps(inst, old);
      const oldDps = old && old.kind ? this.estimateWeaponDps(old, old) : 0;
      deltas.push({ textStr: `秒伤 ${Math.round(newDps)}（${oldDps > 0 ? this.signed(Math.round(newDps - oldDps)) : '新武器'}）`, diff: newDps - oldDps });
    }
    for (const m of MOD_DISPLAY) {
      const nv = (inst.mods[m.key] ?? 0) as number;
      const ov = old ? ((old.mods[m.key] ?? 0) as number) : 0;
      const d = nv - ov;
      if (Math.abs(d) < 1e-9) continue;
      const sign = d > 0 ? '+' : '';
      deltas.push({ textStr: `${m.label} ${sign}${fmt(d)}${m.pct ? '%' : ''}`, diff: d });
    }
    if (deltas.length === 0) {
      text(ctx, '属性与当前相同', dx + 8, cy + 14, { color: Palette.gray2 });
      return;
    }
    const shown = Math.min(3, deltas.length);
    for (let i = 0; i < shown; i++) {
      let line = deltas[i].textStr;
      if (i === shown - 1 && deltas.length > shown) line += ` 等${deltas.length}项`;
      text(ctx, wrapText(line, dw - 16)[0] ?? line, dx + 8, cy + 14 + i * 13, { color: deltas[i].diff > 0 ? GREEN : deltas[i].diff < 0 ? RED : UI_COLORS.text });
    }
  }

  private signed(n: number): string {
    return n > 0 ? `+${n}` : String(n);
  }

  /** 背包里的装备会被装到哪个栏位（与 ItemSystem.equip 的默认选择一致） */
  private targetSlot(inst: EquipmentInstance): EquipSlot {
    const p = this.world.player;
    if (inst.slot === 'weapon') {
      if (!p.weapons[0]) return 'weapon0';
      if (!p.weapons[1]) return 'weapon1';
      return p.activeWeapon === 1 ? 'weapon1' : 'weapon0';
    }
    if (inst.slot === 'armor') return 'armor';
    if (!p.accessories[0]) return 'accessory0';
    if (!p.accessories[1]) return 'accessory1';
    return 'accessory0';
  }

  /** 估算某把武器在"当前属性基础上把 old 换成 candidate"后的每秒伤害 */
  private estimateWeaponDps(candidate: EquipmentInstance, old: EquipmentInstance | null): number {
    if (!candidate.kind) return 0;
    const def = WEAPON_DEFS[candidate.kind];
    const st = this.world.player.stats;
    const d = (k: keyof StatMods): number => ((candidate.mods[k] ?? 0) as number) - ((old?.mods[k] ?? 0) as number);
    const attack = (st.attack + d('attack')) * (1 + d('attackPct') / 100);
    const attackSpeed = Math.min(3, Math.max(0.1, st.attackSpeed * (1 + d('attackSpeedPct') / 100)));
    const critRate = Math.min(0.75, Math.max(0, st.critRate + d('critRate') / 100));
    const critDamage = st.critDamage + d('critDamage') / 100;
    const hitsPerSec = attackSpeed / def.cooldown;
    return Math.max(0, attack * def.damage * hitsPerSec * (1 + critRate * (critDamage - 1)));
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

/** 按全角空格分隔的词条整条换行（"攻击力 +12%　暴击率 +3%" 不会从"暴击率"中间断开） */
function wrapTokens(s: string, maxWidth: number): string[] {
  const tokens = s.split('　').filter((t) => t.length > 0);
  const lines: string[] = [];
  let line = '';
  for (const tok of tokens) {
    const candidate = line ? `${line}　${tok}` : tok;
    if (line && PixelFont.measure(candidate) > maxWidth) {
      lines.push(line);
      line = tok;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines;
}
