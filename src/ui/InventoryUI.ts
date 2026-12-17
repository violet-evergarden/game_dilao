/**
 * 背包界面（逻辑画布 640×360）：
 * 左列：暗黑 2 式纸娃娃装备栏（角色预览 + 品质格）+ 背包格 + 道具格（6 列 × 4 行，品质框 + 层数角标）；
 * 中列：完整属性面板（2 列 14 项）+ 流派共鸣标签 + 当前武器面板（含武器技能）；
 * 右列：详情面板（悬停快速预览 / 点击选中；装备对比用绿 / 红显示增减；道具显示流派凑数进度）+ 已获强化。
 * 操作：点击选中，悬停预览；装备 / 卸下 / 丢弃按钮或回车快捷操作；M / I / B / Esc / 关闭按钮退出。
 */
import { RARITY_COLORS, RARITY_NAMES } from '../core/contracts';
import type { EquipmentInstance, EquipSlot, IInput, IScreen, IWorld, StatMods } from '../core/contracts';
import { ITEM_BY_ID } from '../data/items';
import { UPGRADE_BY_ID } from '../data/upgrades';
import { WEAPON_DEFS } from '../data/weapons';
import { fmt } from '../core/math';
import { describeMods } from '../items/Equipment';
import { EQUIPMENT_BY_ID, EQUIPMENT_SETS, countEquippedSet } from '../data/equipment';
import { RESONANCES, getActiveResonances, tagCount } from '../items/ItemSystem';
import { playerSheet } from '../renderer/playerView';
import { PixelFont } from '../renderer/PixelFont';
import { PixelRenderer } from '../renderer/PixelRenderer';
import { wrapText } from './LevelUpUI';
import { THEME, TAG_NAMES, SCHOOL_COLORS, rarityColor } from './theme';
import { Palette } from '../renderer/Palette';
import { button, countBadge, dim, hit, panel, pointer, slotFrame, tagChip, text } from './UIKit';

const X = 24;
const Y = 14;
const W = 592;
const H = 332;
const SLOT = 16;
const BAG_STEP = 20;
const ITEM_STEP = 19;
const ITEM_COLS = 6;
const ITEM_ROWS = 4;
/** 道具分类筛选：按流派标签粗分四类（第 8 批 U3） */
const FILTER_NAMES = ['全部', '输出', '生存', '功能'];
const FILTER_TAGS: readonly (readonly string[] | null)[] = [
  null,
  ['might', 'crit', 'haste', 'fire', 'frost', 'storm', 'poison'],
  ['vitality', 'guard'],
  ['swift', 'summon', 'gold', 'luck'],
];
const SORT_NAMES = ['默认', '稀有', '数量'];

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

/** 武器技能在面板里的强调色 */
function skillColor(kind: string): string {
  return kind === 'fire' ? SCHOOL_COLORS.fire : kind === 'staff' ? SCHOOL_COLORS.storm : kind === 'bow' ? SCHOOL_COLORS.swift : kind === 'longsword' || kind === 'greatsword' ? SCHOOL_COLORS.guard : SCHOOL_COLORS.haste;
}

export class InventoryUI implements IScreen {
  private sel: Selection | null = null;
  /** 本帧鼠标悬停的条目（用于快速预览详情） */
  private hoverSel: Selection | null = null;
  /** 道具格排序：0 默认 / 1 稀有度 / 2 数量（第 8 批 U3） */
  private itemSort = 0;
  /** 道具格筛选：0 全部 / 1 输出 / 2 生存 / 3 功能 */
  private itemFilter = 0;
  /** 丢弃背包物品需二次确认：记录待确认装备的 uid */
  private discardConfirm: string | null = null;

  constructor(private readonly world: IWorld, private readonly input: IInput) {}

  onShow(): void {
    this.sel = null;
    this.hoverSel = null;
    this.discardConfirm = null;
  }

  update(): void {}

  render(ctx: CanvasRenderingContext2D): void {
    const w = this.world;
    const p = w.player;
    const sp = w.sprites;
    const ptr = pointer(this.input);
    const st = p.stats;
    this.hoverSel = null;

    dim(ctx, 0.62);
    panel(ctx, X, Y, W, H);
    // 标题栏
    PixelRenderer.fillRect(ctx, X + 1, Y + 1, W - 2, 28, THEME.panelRaised);
    PixelRenderer.fillRect(ctx, X + 2, Y + 2, W - 4, 1, '#463c5c');
    PixelRenderer.fillRect(ctx, X + 2, Y + 29, W - 4, 1, THEME.border);
    PixelRenderer.fillRect(ctx, X + 2, Y + 30, W - 4, 1, '#0d0b14');
    text(ctx, '背包', X + 14, Y + 4, { color: THEME.accent, scale: 2 });
    const bagCount = w.items.bag.length;
    text(ctx, `容量 ${bagCount}/${w.items.bagCapacity}`, X + 72, Y + 10, {
      color: bagCount >= w.items.bagCapacity ? THEME.danger : THEME.textDim,
    });
    text(ctx, '悬停预览 · 点击选中 · 回车快捷操作', X + 170, Y + 10, { color: THEME.textMuted });
    if (button(ctx, ptr, X + W - 62, Y + 4, 52, 20, '关闭', { compact: true }) || this.input.state.cancel || this.input.state.inventory) {
      w.events.emit('cmd:back');
      return;
    }

    // ---- 左列：暗黑 2 式纸娃娃装备栏 ----
    text(ctx, '装备', X + 12, Y + 34, { color: THEME.accent });
    // 角色预览：32×32 精灵 2 倍显示（64px 高），脚底落在 Y+127
    PixelRenderer.shadow(ctx, X + 82, Y + 127, 36);
    const view = playerSheet(p.viewDir ?? 'down');
    sp.drawAnim(ctx, view.sheet, p.anim, X + 82, Y + 127, { flipX: view.flipX, scale: 2 });

    const SLOT_POS: Record<EquipSlot, [number, number, string]> = {
      accessory0: [X + 16, Y + 44, 'ui_star'],
      accessory1: [X + 126, Y + 44, 'ui_star'],
      weapon0: [X + 4, Y + 80, 'ui_sword'],
      weapon1: [X + 138, Y + 80, 'ui_sword'],
      armor: [X + 28, Y + 114, 'ui_def'],
    };
    for (const slot of SLOTS) {
      const [sx, sy, hint] = SLOT_POS[slot];
      const inst = this.slotItem(slot);
      const selected = this.sel?.kind === 'slot' && this.sel.slot === slot;
      const hovered = !!inst && hit(ptr, sx, sy, SLOT, SLOT);
      const isActiveWeapon = (slot === 'weapon0' && p.activeWeapon === 0) || (slot === 'weapon1' && p.activeWeapon === 1);
      if (inst) {
        slotFrame(ctx, sp, sx, sy, { selected, hovered, rarity: inst.rarity });
        sp.draw(ctx, inst.sprite, sx + 8, sy + 8);
        if (isActiveWeapon) {
          PixelRenderer.fillRect(ctx, sx + 1, sy - 3, 14, 2, THEME.accent);
          PixelRenderer.fillRect(ctx, sx + 7, sy - 4, 2, 2, THEME.accent);
        }
      } else {
        sp.draw(ctx, selected ? 'ui_slot_sel' : 'ui_slot', sx, sy);
        ctx.globalAlpha = 0.28;
        sp.draw(ctx, hint, sx + 8, sy + 8);
        ctx.globalAlpha = 1;
      }
      if (hit(ptr, sx, sy, SLOT, SLOT)) {
        if (inst) this.hoverSel = { kind: 'slot', slot };
        if (ptr.pressed) this.select({ kind: 'slot', slot });
      }
    }
    // 槽位小标签（当前生效的武器槽用高亮色标出）
    text(ctx, '饰品', X + 22, Y + 61, { color: THEME.textMuted });
    text(ctx, '饰品', X + 132, Y + 61, { color: THEME.textMuted });
    text(ctx, '主武', X + 4, Y + 98, { color: p.activeWeapon === 0 ? THEME.accent : THEME.textMuted });
    text(ctx, '副武', X + 138, Y + 98, { color: p.activeWeapon === 1 ? THEME.accent : THEME.textMuted });
    text(ctx, '护甲', X + 22, Y + 131, { color: THEME.textMuted });

    // 背包格（4 × 2）
    text(ctx, `背包 ${bagCount}/${w.items.bagCapacity}`, X + 12, Y + 160, { color: THEME.accent });
    const bag = w.items.bag;
    for (let i = 0; i < w.items.bagCapacity; i++) {
      const bx = X + 12 + (i % 4) * BAG_STEP;
      const by = Y + 176 + Math.floor(i / 4) * BAG_STEP;
      const inst = bag[i] ?? null;
      const selected = inst !== null && this.sel?.kind === 'bag' && this.sel.inst === inst;
      const hovered = inst !== null && hit(ptr, bx, by, SLOT, SLOT);
      if (inst) {
        slotFrame(ctx, sp, bx, by, { selected, hovered, rarity: inst.rarity });
        sp.draw(ctx, inst.sprite, bx + 8, by + 8);
      } else {
        sp.draw(ctx, 'ui_slot', bx, by);
        ctx.globalAlpha = 0.2;
        sp.draw(ctx, 'ui_bag', bx + 8, by + 8);
        ctx.globalAlpha = 1;
      }
      if (hovered) this.hoverSel = { kind: 'bag', inst: inst as EquipmentInstance };
      if (inst && hit(ptr, bx, by, SLOT, SLOT) && ptr.pressed) this.select({ kind: 'bag', inst });
    }

    // 道具格（6 列 × 4 行 = 最多 24 种）：品质框 + 层数角标；支持分类筛选与排序（第 8 批 U3）
    const items = w.items.items;
    const shown = this.filteredItems(items);
    text(ctx, `道具${shown.length}`, X + 12, Y + 222, { color: THEME.accent });
    if (button(ctx, ptr, X + 48, Y + 219, 52, 15, `排序·${SORT_NAMES[this.itemSort]}`, { compact: true })) {
      this.itemSort = (this.itemSort + 1) % SORT_NAMES.length;
      w.audio.play('uiMove');
    }
    if (button(ctx, ptr, X + 103, Y + 219, 52, 15, `筛选·${FILTER_NAMES[this.itemFilter]}`, { compact: true })) {
      this.itemFilter = (this.itemFilter + 1) % FILTER_TAGS.length;
      w.audio.play('uiMove');
    }
    for (let i = 0; i < shown.length && i < ITEM_COLS * ITEM_ROWS; i++) {
      const ix = X + 12 + (i % ITEM_COLS) * ITEM_STEP;
      const iy = Y + 238 + Math.floor(i / ITEM_COLS) * ITEM_STEP;
      const def = ITEM_BY_ID[shown[i].id];
      const selected = this.sel?.kind === 'item' && this.sel.id === shown[i].id;
      const hovered = hit(ptr, ix, iy, SLOT, SLOT);
      slotFrame(ctx, sp, ix, iy, { selected, hovered, rarity: def ? def.rarity : undefined });
      sp.draw(ctx, `item_${shown[i].id}`, ix + 8, iy + 8);
      countBadge(ctx, ix, iy, shown[i].count);
      if (hovered) this.hoverSel = { kind: 'item', id: shown[i].id };
      if (hit(ptr, ix, iy, SLOT, SLOT) && ptr.pressed) this.select({ kind: 'item', id: shown[i].id });
    }

    // ---- 中列：属性面板 ----
    const ax = X + 164;
    text(ctx, '属性', ax, Y + 34, { color: THEME.accent });
    const reduce = Math.round((st.defense / (st.defense + 20)) * 100);
    const perSec = p.weapon && p.weapon.kind ? 1 / (WEAPON_DEFS[p.weapon.kind].cooldown / Math.max(0.1, st.attackSpeed)) : 0;
    const left: [string, string, string?][] = [
      ['生命', `${Math.max(0, Math.ceil(p.hp))}/${st.maxHp}`, THEME.hpLight],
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
      const ly = Y + 52 + i * ROW;
      if (i % 2 === 0) {
        ctx.globalAlpha = 0.35;
        PixelRenderer.fillRect(ctx, ax - 4, ly - 2, 218, 14, '#241f30');
        ctx.globalAlpha = 1;
      }
      text(ctx, left[i][0], ax, ly, { color: THEME.textDim });
      text(ctx, left[i][1], ax + 88, ly, { align: 'right', color: left[i][2] ?? THEME.text });
      text(ctx, right[i][0], ax + 98, ly, { color: THEME.textDim });
      text(ctx, right[i][1], ax + 214, ly, { align: 'right', color: THEME.text });
    }

    // 流派共鸣：已激活的用流派色标签显示
    text(ctx, '共鸣', ax, Y + 160, { color: THEME.textDim });
    const res = getActiveResonances(w.items.items);
    if (res.length > 0) {
      let rx = ax + 32;
      for (let i = 0; i < res.length && i < 3; i++) {
        const label = res[i].name.replace('共鸣', '');
        const col = SCHOOL_COLORS[res[i].tag];
        tagChip(ctx, rx, Y + 159, label, col, true);
        rx += PixelFont.measure(label) + 16;
      }
    } else {
      text(ctx, '未激活（凑齐同流派道具可触发）', ax + 32, Y + 160, { color: THEME.textMuted });
    }

    // 当前武器面板
    const wy = Y + 180;
    panel(ctx, ax - 4, wy, 234, 102, { fill: '#14101c', border: THEME.border, innerLine: false, shadow: false, corners: false });
    const inst = p.weapon;
    const def = inst && inst.kind ? WEAPON_DEFS[inst.kind] : null;
    if (inst && def) {
      sp.draw(ctx, def.sprite, ax + 14, wy + 20);
      text(ctx, inst.name, ax + 34, wy + 8, { color: rarityColor(inst.rarity) });
      text(ctx, RARITY_NAMES[inst.rarity], ax + 226, wy + 8, { align: 'right', color: rarityColor(inst.rarity) });
      const dmg = Math.max(1, Math.round(st.attack * def.damage));
      const critDmg = Math.max(1, Math.round(st.attack * def.damage * st.critDamage));
      const interval = def.cooldown / Math.max(0.1, st.attackSpeed);
      text(ctx, `每次伤害 ${dmg}（暴击 ${critDmg}）`, ax + 6, wy + 30, { color: THEME.text });
      text(ctx, `攻击间隔 ${interval.toFixed(2)} 秒 · 每秒 ${perSec.toFixed(1)} 次`, ax + 6, wy + 44, { color: THEME.textDim });
      const kindText = def.ranged ? `远程 · 射程 ${def.range}` : `近战 · 范围 ${def.range}`;
      text(ctx, `${kindText} · 击退 ${def.knockback}`, ax + 6, wy + 58, { color: THEME.textDim });
      const dps = perSec * dmg;
      text(ctx, `秒伤约 ${Math.round(dps)}`, ax + 6, wy + 72, { color: THEME.accent });
      text(ctx, `技能：${def.skillName}（右键 / Q 蓄力）`, ax + 6, wy + 86, { color: skillColor(def.kind) });
    } else {
      text(ctx, '当前武器：空手', ax + 6, wy + 12, { color: THEME.textDim });
      text(ctx, '去宝箱或商店找一把武器吧', ax + 6, wy + 30, { color: THEME.textMuted });
    }

    // ---- 右列：详情面板（悬停优先，其次选中）----
    const dx = X + 390;
    const dy = Y + 34;
    const dw = 190;
    const dh = 184;
    panel(ctx, dx, dy, dw, dh, { fill: '#14101c', border: THEME.border, innerLine: false, shadow: false, corners: false });
    this.renderDetail(ctx, ptr, dx, dy, dw, dh);

    // ---- 右下：已获强化一览 ----
    const ux = dx;
    const uy = Y + 224;
    panel(ctx, ux, uy, dw, 96, { fill: '#14101c', border: THEME.border, innerLine: false, shadow: false, corners: false });
    text(ctx, '已获强化', ux + 8, uy + 6, { color: THEME.accent });
    PixelRenderer.fillRect(ctx, ux + 6, uy + 19, dw - 12, 1, THEME.border);
    const ups: string[] = [];
    for (const [id, lv] of Object.entries(p.upgrades)) {
      if (lv <= 0) continue;
      const u = UPGRADE_BY_ID[id];
      if (u) ups.push(`${u.name}${lv > 1 ? ` ×${lv}` : ''}`);
    }
    if (ups.length === 0) {
      text(ctx, '升级后在这里查看', ux + 8, uy + 26, { color: THEME.textMuted });
    } else {
      const lines = wrapText(ups.join('  '), dw - 16);
      for (let i = 0; i < lines.length && i < 5; i++) {
        text(ctx, lines[i], ux + 8, uy + 26 + i * 14, { color: THEME.text });
      }
    }
  }

  private renderDetail(ctx: CanvasRenderingContext2D, ptr: ReturnType<typeof pointer>, dx: number, dy: number, dw: number, dh: number): void {
    const w = this.world;
    const confirm = this.input.state.confirm;
    const sel = this.hoverSel ?? this.sel;
    if (!sel) {
      // 空状态：徽记 + 提示 + 品质颜色图例
      const sp = w.sprites;
      ctx.globalAlpha = 0.35;
      sp.draw(ctx, 'ui_bag', dx + dw / 2, dy + 40, { scale: 2 });
      ctx.globalAlpha = 1;
      text(ctx, '点击装备或道具查看详情', dx + 12, dy + 66, { color: THEME.textDim });
      text(ctx, '鼠标悬停可快速预览', dx + 12, dy + 82, { color: THEME.textMuted });
      text(ctx, '品质', dx + 12, dy + 112, { color: THEME.textMuted });
      for (let i = 0; i < 5; i++) {
        const lx = dx + 12 + i * 34;
        PixelRenderer.fillRect(ctx, lx, dy + 128, 12, 6, RARITY_COLORS[i]);
        PixelRenderer.rect(ctx, lx, dy + 128, 12, 6, THEME.shadow);
        text(ctx, RARITY_NAMES[i], lx, dy + 138, { color: THEME.textDim });
      }
      return;
    }
    if (sel.kind === 'item') {
      const def = ITEM_BY_ID[sel.id];
      if (!def) return;
      const count = w.items.count(sel.id);
      text(ctx, `${def.name}${count > 1 ? ` ×${count}` : ''}`, dx + 8, dy + 7, { color: rarityColor(def.rarity) });
      text(ctx, `道具 · ${RARITY_NAMES[def.rarity]}`, dx + 8, dy + 23, { color: THEME.textDim });
      PixelRenderer.fillRect(ctx, dx + 8, dy + 37, dw - 16, 1, '#2a2436');
      // 流派标签 + 共鸣凑数进度
      let cx = dx + 8;
      let cy = dy + 42;
      for (const tg of def.tags) {
        const res = RESONANCES.find((r) => r.tag === tg);
        const have = tagCount(w.items.items, tg);
        const label = res ? `${TAG_NAMES[tg]} ${have}/${res.need}` : TAG_NAMES[tg];
        const cw = PixelFont.measure(label) + 12;
        if (cx + cw > dx + dw - 8) {
          cx = dx + 8;
          cy += 16;
        }
        tagChip(ctx, cx, cy, label, SCHOOL_COLORS[tg], res ? have >= res.need : true);
        cx += cw + 4;
      }
      let ty = cy + 20;
      const lines = wrapText(def.desc, dw - 16);
      for (let i = 0; i < lines.length && i < 4; i++) {
        text(ctx, lines[i], dx + 8, ty, { color: THEME.text });
        ty += 14;
      }
      if (def.mods) {
        const m = wrapText(`${describeMods(def.mods)}（每层）`, dw - 16);
        ty += 2;
        for (let i = 0; i < m.length && i < 2; i++) {
          text(ctx, m[i], dx + 8, ty, { color: THEME.good });
          ty += 14;
        }
      }
      text(ctx, `持有层数 ${count}/${def.maxStacks}`, dx + 8, dy + dh - 20, { color: THEME.textDim });
      return;
    }

    const inst = sel.kind === 'slot' ? this.slotItem(sel.slot) : sel.inst;
    if (!inst) return;
    text(ctx, inst.name, dx + 8, dy + 6, { color: rarityColor(inst.rarity) });
    const slotName: Record<EquipSlot, string> = { weapon0: '主武器', weapon1: '副武器', armor: '护甲', accessory0: '饰品1', accessory1: '饰品2' };
    const typeName = inst.slot === 'weapon' ? '武器' : inst.slot === 'armor' ? '护甲' : '饰品';
    const typeLine = sel.kind === 'slot' ? `${RARITY_NAMES[inst.rarity]} · ${slotName[sel.slot]}` : `${RARITY_NAMES[inst.rarity]} · ${typeName}`;
    text(ctx, typeLine, dx + 8, dy + 22, { color: rarityColor(inst.rarity) });
    // 套装信息（第 8 批 G3）：显示所属套装与已装备件数 / 需求件数
    const eqDef = EQUIPMENT_BY_ID[inst.baseId];
    const setInfo = eqDef?.setId ? EQUIPMENT_SETS[eqDef.setId] : undefined;
    let dy0 = dy + 36;
    if (setInfo && eqDef?.setId) {
      const have = countEquippedSet(this.world.player, eqDef.setId);
      const full = have >= setInfo.pieces.length;
      text(ctx, `套装·${setInfo.name} ${have}/${setInfo.pieces.length}${full ? '（已激活）' : ''}`, dx + 8, dy + 33, {
        color: full ? THEME.accent : Palette.blue4,
      });
      dy0 = dy + 47;
    }
    PixelRenderer.fillRect(ctx, dx + 8, dy0, dw - 16, 1, '#2a2436');

    let ty = dy0 + 5;
    const mods = describeMods(inst.mods);
    const modLines = mods ? wrapTokens(mods, dw - 16) : [];
    for (let i = 0; i < modLines.length && i < 3; i++) {
      text(ctx, modLines[i], dx + 8, ty, { color: THEME.text });
      ty += 13;
    }
    if (inst.desc) {
      const descLines = wrapText(inst.desc, dw - 16);
      for (let i = 0; i < descLines.length && i < 2; i++) {
        text(ctx, descLines[i], dx + 8, ty, { color: THEME.textDim });
        ty += 13;
      }
    }
    if (sel.kind === 'slot' && inst.kind) {
      const d = WEAPON_DEFS[inst.kind];
      ty += 2;
      text(ctx, `技能：${d.skillName}`, dx + 8, ty, { color: skillColor(inst.kind) });
      ty += 13;
      const skillLines = wrapText(d.skillDesc, dw - 16);
      for (let i = 0; i < skillLines.length && i < 2; i++) {
        text(ctx, skillLines[i], dx + 8, ty, { color: THEME.textDim });
        ty += 13;
      }
    }

    const by = dy + dh - 28;
    if (sel.kind === 'bag') {
      // 背包装备：显示与将要替换的当前装备的对比
      this.renderCompare(ctx, inst, dx, dy + 108, dw);
      if (button(ctx, ptr, dx + 8, by, 64, 22, '装备', { primary: true, compact: true }) || (confirm && this.sel?.kind === 'bag')) {
        w.items.equip(inst);
        w.audio.play('uiOk');
        this.sel = null;
      }
      // 丢弃需二次确认（第 8 批 U3）：第一次点变为「确认丢弃」，再点才真的丢下
      const confirming = this.discardConfirm === inst.uid;
      if (button(ctx, ptr, dx + 78, by, 64, 22, confirming ? '确认丢弃' : '丢弃', { danger: true, compact: true })) {
        if (!confirming) {
          this.discardConfirm = inst.uid;
          w.audio.play('uiMove');
        } else {
          w.items.removeFromBag(inst);
          w.dropEquipment(inst, w.player.x, w.player.y + 14);
          w.audio.play('uiBack');
          this.discardConfirm = null;
          this.sel = null;
        }
      }
    } else if (sel.kind === 'slot') {
      if (button(ctx, ptr, dx + 62, by, 66, 22, '卸下', { primary: true, compact: true }) || (confirm && this.sel?.kind === 'slot')) {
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
    PixelRenderer.fillRect(ctx, dx + 6, cy - 3, dw - 12, 1, '#2a2436');
    text(ctx, wrapText(header, dw - 16)[0] ?? header, dx + 8, cy + 1, { color: THEME.textDim });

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
      text(ctx, '属性与当前相同', dx + 8, cy + 15, { color: THEME.textMuted });
      return;
    }
    const shown = Math.min(3, deltas.length);
    for (let i = 0; i < shown; i++) {
      let line = deltas[i].textStr;
      if (i === shown - 1 && deltas.length > shown) line += ` 等${deltas.length}项`;
      text(ctx, wrapText(line, dw - 16)[0] ?? line, dx + 8, cy + 15 + i * 13, { color: deltas[i].diff > 0 ? THEME.good : deltas[i].diff < 0 ? THEME.danger : THEME.text });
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

  /** 道具格筛选 + 排序（返回新数组，只在背包界面每帧调用一次） */
  private filteredItems(items: readonly { id: string; count: number }[]): { id: string; count: number }[] {
    const tags = FILTER_TAGS[this.itemFilter];
    const list = items.filter((it) => {
      if (!tags) return true;
      const def = ITEM_BY_ID[it.id];
      return !!def && def.tags.some((tg) => tags.indexOf(tg) >= 0);
    });
    if (this.itemSort === 1) {
      list.sort((a, b) => (ITEM_BY_ID[b.id]?.rarity ?? 0) - (ITEM_BY_ID[a.id]?.rarity ?? 0) || b.count - a.count);
    } else if (this.itemSort === 2) {
      list.sort((a, b) => b.count - a.count);
    }
    return list;
  }

  private select(sel: Selection): void {
    this.sel = sel;
    this.discardConfirm = null;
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
