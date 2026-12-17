/**
 * 游戏内 HUD（逻辑画布 640×360；UI 统一设计规范见 theme.ts / UIKit.ts）。
 *
 * 电脑模式（暗黑破坏神 2 式布局）：
 *   - 左下角：生命宝珠（红色液面）；右下角：经验宝珠（青绿液面，显示等级）
 *   - 底部中央：技能控制台——普通攻击（当前武器图标 + 冷却）、武器技能（右键 / Q 按住蓄力，
 *     图标随武器变化，格内显示蓄力进度与冷却）、切换武器（R）、4 格道具腰带、闪避（空格）
 *   - 左上角：放大的小地图（90×70）+ 可点击的「背包」按钮；右上角：纸娃娃装备栏 + 道具格（4 列，悬停看说明）
 *   - 右侧常驻属性面板已隐藏：人物属性（攻击 / 防御 / 攻速 / 移速 / 暴击 / 暴伤 / 吸血 / 幸运）在背包界面查看（按 M / I / B 或点「背包」按钮）
 *   - 顶部：层数 / 金币；Boss 房显示 Boss 血条与阶段刻度
 *
 * 触摸模式：顶部状态栏（心形生命 + 经验条 + 金币）、顶部居中武器条、右侧竖排装备栏、
 * 左下道具格（缩到放大的小地图下方）；操作按钮位于右半屏（见 touchLayout.ts）。
 */
import { COMBO_WINDOW, LOGICAL_W, MAX_FLOORS, RARITY_COLORS, RoomType, SWORD_WAVE_MAX_CHARGE } from '../core/contracts';
import type { EquipmentInstance, IEnemy, IInput, IScreen, IWorld } from '../core/contracts';
import { ITEM_BY_ID } from '../data/items';
import { WEAPON_DEFS } from '../data/weapons';
import { describeMods } from '../items/Equipment';
import { Palette } from '../renderer/Palette';
import { PixelFont } from '../renderer/PixelFont';
import { PixelRenderer } from '../renderer/PixelRenderer';
import { HUD_BAG_BUTTON } from '../core/touchLayout';
import { Minimap } from './Minimap';
import { drawTouchControls } from './TouchControls';
import type { JoystickView } from './TouchControls';
import { THEME, TAG_NAMES, SCHOOL_COLORS, rarityColor } from './theme';
import { countBadge, drawToasts, meter, panel, slotFrame, text, toast, tooltip, updateToasts, wrapPixels } from './UIKit';
import { eliteTint } from '../renderer/feedback';

/** 顶部状态栏高度 */
const TOP_H = 20;
const HEART_STEP = 10;
const SLOT = 16;
const SLOT_STEP = 18;

// ---- 暗黑 2 式底部控制台（电脑模式） ----
const CONSOLE_X = 212;
const CONSOLE_Y = 304;
const CONSOLE_W = 216;
const CONSOLE_H = 52;
const SKILL_SIZE = 24;
const SKILL_Y = 310;
const SKILL_L_X = 223;
const SKILL_Q_X = 253;
const SWAP_X = 283;
const BELT_X = 315;
const SKILL_R_X = 393;
const SKILL_LABEL_Y = 338;
const ORB_R = 22;
const ORB_Y = 333;
const LIFE_ORB_X = 36;
const XP_ORB_X = 604;
/** 小地图右侧的背包按钮（可点击，PC 与触摸端通用；PC 也可按 M / I / B） */
const BAG_BTN = HUD_BAG_BUTTON;
/** 常驻小地图的位置与尺寸（比旧版 60×48 放大到 90×70，格子 10×8 更容易辨认房间徽记） */
const MINIMAP_X = 4;
const MINIMAP_Y = 24;
const MINIMAP_W = 90;
const MINIMAP_H = 70;

// ---- 电脑模式右侧信息区 ----
/** 道具格：4 列 × 16px（最多 14 个），位于装备栏下方 */
const ITEMS_X = LOGICAL_W - 4 * 17 - 2;
const ITEMS_Y = 66;
const ITEMS_COLS = 4;
/** 触摸模式左下道具格的起始 y（放大的小地图底边 94 之下） */
const ITEMS_TOUCH_Y = 98;

/** 武器精灵的锚点 x（握柄位置），用于把 16×16 武器图标在 24×24 技能格里居中 */
const WEAPON_ANCHOR_X: Record<string, number> = { shortsword: 3, longsword: 2, greatsword: 2, bow: 8, staff: 2, fire: 2 };
const RARITY_NAMES = ['普通', '优秀', '稀有', '史诗', '传说'];

/** 本局用时格式 mm:ss（与结算界面一致） */
function formatClock(sec: number): string {
  const t = Math.max(0, Math.floor(sec));
  const m = Math.floor(t / 60);
  const ss = t % 60;
  return `${m}:${ss < 10 ? '0' : ''}${ss}`;
}

interface HudTip {
  x: number;
  y: number;
  title: string;
  titleColor: string;
  lines: { text: string; color?: string }[];
}

export class GameHUD implements IScreen {
  private readonly minimap: Minimap;
  private fullMap = false;
  /** 本帧悬停的道具格 / 装备格信息（用于提示框） */
  private tip: HudTip | null = null;

  constructor(private readonly world: IWorld, private readonly input: IInput, private readonly joystick: JoystickView) {
    this.minimap = new Minimap(world);
    world.events.on('ui:toast', (e) => toast(e.text, e.color));
  }

  update(dt: number): void {
    updateToasts(dt);
    this.minimap.update();
    const st = this.input.state;
    // 点击（或触摸）背包按钮：打开背包界面
    if (
      st.pointerPressed &&
      st.pointerX >= BAG_BTN.x &&
      st.pointerX < BAG_BTN.x + BAG_BTN.w &&
      st.pointerY >= BAG_BTN.y &&
      st.pointerY < BAG_BTN.y + BAG_BTN.h
    ) {
      this.world.events.emit('cmd:inventory');
      return;
    }
    if (st.map) this.fullMap = !this.fullMap;
    if (this.fullMap && st.cancel) this.fullMap = false;
  }

  render(ctx: CanvasRenderingContext2D): void {
    const touch = this.input.isTouch;
    this.tip = null;
    this.minimap.render(ctx, MINIMAP_X, MINIMAP_Y, MINIMAP_W, MINIMAP_H);
    if (touch) {
      this.drawTopBarTouch(ctx);
      this.drawItemsTouch(ctx);
      this.drawEquipmentTouch(ctx);
      this.drawWeaponBarTouch(ctx);
    } else {
      this.drawTopBarPC(ctx);
      this.drawItemsPC(ctx);
      this.drawEquipmentPC(ctx);
      this.drawConsole(ctx);
    }
    this.drawBagButton(ctx);
    this.drawPrompt(ctx, touch);
    this.drawBossBar(ctx, touch);
    this.drawEliteBar(ctx, touch);
    this.drawCombo(ctx);
    drawToasts(ctx);
    if (touch) {
      const wKind = this.world.player.weapon?.kind;
      const skillIcon = (wKind && WEAPON_DEFS[wKind]?.skillIcon) || 'skill_wave';
      drawTouchControls(ctx, this.world.sprites, this.joystick, this.input.state.attack, this.world.focus !== null, skillIcon);
    }
    if (this.fullMap) this.minimap.renderFull(ctx);
    // 悬停提示框画在最上层（通过方法读取，避免 TypeScript 对 this.tip 的收窄误判）
    this.drawTip(ctx);
  }

  private drawTip(ctx: CanvasRenderingContext2D): void {
    const tip = this.tip as HudTip | null;
    if (tip) tooltip(ctx, tip.x, tip.y, tip.title, tip.titleColor, tip.lines, 178);
  }

  // ============================================================
  // 电脑模式：顶部细栏（层数 + 金币）
  // ============================================================

  private drawTopBarPC(ctx: CanvasRenderingContext2D): void {
    const w = this.world;
    const p = w.player;

    ctx.globalAlpha = 0.72;
    ctx.fillStyle = THEME.bgDeep;
    ctx.fillRect(0, 0, LOGICAL_W, TOP_H);
    ctx.globalAlpha = 1;
    PixelRenderer.fillRect(ctx, 0, TOP_H, LOGICAL_W, 1, THEME.border);
    PixelRenderer.fillRect(ctx, 0, TOP_H + 1, LOGICAL_W, 1, '#06050a');

    // 层数：小旗标 + 文字
    PixelRenderer.fillRect(ctx, 6, 5, 3, 10, THEME.borderBright);
    PixelRenderer.fillRect(ctx, 7, 4, 3, 3, THEME.accent);
    text(ctx, `层${w.floor}/${MAX_FLOORS}`, 14, 4, { color: THEME.accent });
    // 当前房间状态（战斗中 / 已清 / 商店 / 宝箱）与本局用时（第 8 批 U2）
    const st = this.roomStatus();
    if (st) text(ctx, st.text, 56, 4, { color: st.color });
    text(ctx, formatClock(w.time.elapsed), LOGICAL_W / 2, 4, { align: 'center', color: THEME.textDim });

    // 金币
    const goldText = String(p.gold);
    const right = LOGICAL_W - 6;
    text(ctx, goldText, right, 4, { align: 'right', color: THEME.gold });
    w.sprites.draw(ctx, 'ui_coin', right - PixelFont.measure(goldText) - 9, TOP_H / 2);
  }

  // ============================================================
  // 暗黑 2 式底部控制台：生命宝珠 | 技能栏 + 腰带 | 经验宝珠
  // ============================================================

  private drawConsole(ctx: CanvasRenderingContext2D): void {
    const w = this.world;
    const p = w.player;
    const sp = w.sprites;
    const cx = LOGICAL_W / 2;

    // 控制台上方的小字：当前武器、伤害与技能名
    const inst = p.weapon;
    const def = inst && inst.kind ? WEAPON_DEFS[inst.kind] : null;
    if (def) {
      const dmg = Math.max(1, Math.round(p.stats.attack * def.damage));
      text(ctx, `${def.name} · 攻${dmg} · ${def.skillName}`, cx, 290, { align: 'center', color: THEME.textDim });
    } else {
      text(ctx, '空手', cx, 290, { align: 'center', color: THEME.textDim });
    }

    // 中央技能面板
    panel(ctx, CONSOLE_X, CONSOLE_Y, CONSOLE_W, CONSOLE_H, { fill: '#15111d', border: THEME.border });
    PixelRenderer.fillRect(ctx, CONSOLE_X + 5, CONSOLE_Y + 4, 2, 2, THEME.borderBright);
    PixelRenderer.fillRect(ctx, CONSOLE_X + CONSOLE_W - 7, CONSOLE_Y + 4, 2, 2, THEME.borderBright);

    // 左技能格：普通攻击（当前武器图标）
    this.drawSkillBox(ctx, SKILL_L_X, SKILL_Y, false);
    if (def && inst) {
      const ax = WEAPON_ANCHOR_X[inst.kind ?? ''] ?? 8;
      sp.draw(ctx, def.sprite, SKILL_L_X + 4 + ax, SKILL_Y + 12);
    } else {
      sp.draw(ctx, 'skill_attack', SKILL_L_X + SKILL_SIZE / 2, SKILL_Y + SKILL_SIZE / 2);
    }
    const cdRatio = w.weapons.cooldownRatio();
    if (cdRatio < 1) this.drawSkillCooldown(ctx, SKILL_L_X, SKILL_Y, 1 - cdRatio);
    text(ctx, '左键', SKILL_L_X + SKILL_SIZE / 2, SKILL_LABEL_Y, { align: 'center', color: THEME.textDim });

    // 第二格：武器技能（右键 / Q）——按住蓄力，松开释放；图标随当前武器变化
    this.drawSkillBox(ctx, SKILL_Q_X, SKILL_Y, p.charging);
    sp.draw(ctx, def?.skillIcon ?? 'skill_wave', SKILL_Q_X + SKILL_SIZE / 2, SKILL_Y + SKILL_SIZE / 2);
    if (p.charging) {
      const t = Math.min(1, p.chargeTime / SWORD_WAVE_MAX_CHARGE);
      const full = t >= 1;
      const h = Math.round((SKILL_SIZE - 4) * t);
      ctx.globalAlpha = 0.55;
      ctx.fillStyle = full ? '#ffd24a' : '#8ee8d0';
      ctx.fillRect(SKILL_Q_X + 2, SKILL_Y + 2 + (SKILL_SIZE - 4 - h), SKILL_SIZE - 4, h);
      ctx.globalAlpha = 1;
      if (full && Math.floor(w.time.elapsed * 12) % 2 === 0) {
        PixelRenderer.rect(ctx, SKILL_Q_X - 1, SKILL_Y - 1, SKILL_SIZE + 2, SKILL_SIZE + 2, '#ffd24a');
      }
    } else if (p.skillCooldown > 0) {
      this.drawSkillCooldown(ctx, SKILL_Q_X, SKILL_Y, Math.min(1, p.skillCooldown / p.skillCooldownMax));
    }
    text(ctx, '右键', SKILL_Q_X + SKILL_SIZE / 2, SKILL_LABEL_Y, { align: 'center', color: p.charging ? THEME.accent : THEME.textDim });

    // 中间：切换武器格（显示另一把武器，没有则显示切换图标）
    this.drawSkillBox(ctx, SWAP_X, SKILL_Y, false);
    const alt = p.weapons[1 - p.activeWeapon];
    const altDef = alt && alt.kind ? WEAPON_DEFS[alt.kind] : null;
    if (alt && altDef) {
      const ax = WEAPON_ANCHOR_X[alt.kind ?? ''] ?? 8;
      sp.draw(ctx, altDef.sprite, SWAP_X + 4 + ax, SKILL_Y + 12);
    } else {
      ctx.globalAlpha = 0.55;
      sp.draw(ctx, 'skill_swap', SWAP_X + SKILL_SIZE / 2, SKILL_Y + SKILL_SIZE / 2);
      ctx.globalAlpha = 1;
    }
    text(ctx, 'R', SWAP_X + SKILL_SIZE / 2, SKILL_LABEL_Y, { align: 'center', color: THEME.textDim });

    // 腰带：4 个道具格（显示前 4 个被动道具 + 层数角标）
    for (let i = 0; i < 4; i++) {
      const bx = BELT_X + i * SLOT_STEP;
      const by = SKILL_Y + 4;
      const item = w.items.items[i];
      if (item) {
        const idef = ITEM_BY_ID[item.id];
        slotFrame(ctx, sp, bx, by, { rarity: idef ? idef.rarity : undefined });
        sp.draw(ctx, `item_${item.id}`, bx + 8, by + 8);
        countBadge(ctx, bx, by, item.count);
      } else {
        sp.draw(ctx, 'ui_slot', bx, by);
      }
    }
    text(ctx, '道具', BELT_X + 2 * SLOT_STEP - 2, SKILL_LABEL_Y, { align: 'center', color: THEME.textDim });

    // 右技能格：闪避
    this.drawSkillBox(ctx, SKILL_R_X, SKILL_Y, false);
    sp.draw(ctx, 'skill_dodge', SKILL_R_X + SKILL_SIZE / 2, SKILL_Y + SKILL_SIZE / 2);
    if (p.dodgeCooldown > 0) {
      this.drawSkillCooldown(ctx, SKILL_R_X, SKILL_Y, Math.min(1, p.dodgeCooldown / p.dodgeCooldownMax));
    }
    text(ctx, '空格', SKILL_R_X + SKILL_SIZE / 2, SKILL_LABEL_Y, { align: 'center', color: THEME.textDim });

    // 左下：生命宝珠
    this.drawOrb(ctx, LIFE_ORB_X, ORB_Y, ORB_R, p.stats.maxHp > 0 ? p.hp / p.stats.maxHp : 0, THEME.hp, THEME.hpDark, THEME.hpLight);
    text(ctx, `${Math.max(0, Math.ceil(p.hp))}/${p.stats.maxHp}`, LIFE_ORB_X, ORB_Y - 12, { align: 'center', color: Palette.white });
    if (p.shield > 0) {
      sp.draw(ctx, 'ui_shield', LIFE_ORB_X + ORB_R + 14, ORB_Y - 10);
      text(ctx, `×${p.shield}`, LIFE_ORB_X + ORB_R + 22, ORB_Y - 16, { color: THEME.mana });
    }

    // 右下：经验宝珠（青绿色）
    const xpRatio = p.xpToNext > 0 ? Math.min(1, p.xp / p.xpToNext) : 0;
    this.drawOrb(ctx, XP_ORB_X, ORB_Y, ORB_R, xpRatio, THEME.xp, THEME.xpDeep, THEME.xpLight);
    text(ctx, `Lv${p.level}`, XP_ORB_X, ORB_Y - 12, { align: 'center', color: Palette.white });
  }

  /** 暗黑 2 风格的技能格：深色底 + 立体边框 + 四角金饰；冷却 / 蓄力由外层叠加 */
  private drawSkillBox(ctx: CanvasRenderingContext2D, x: number, y: number, active: boolean): void {
    PixelRenderer.fillRect(ctx, x, y, SKILL_SIZE, SKILL_SIZE, active ? THEME.borderFocus : THEME.border);
    PixelRenderer.fillRect(ctx, x + 1, y + 1, SKILL_SIZE - 2, SKILL_SIZE - 2, '#15111d');
    PixelRenderer.fillRect(ctx, x + 1, y + 1, SKILL_SIZE - 2, 1, '#06050a');
    PixelRenderer.fillRect(ctx, x + 1, y + 1, 1, SKILL_SIZE - 2, '#06050a');
    PixelRenderer.fillRect(ctx, x + 1, y + SKILL_SIZE - 2, SKILL_SIZE - 2, 1, Palette.gray1);
    PixelRenderer.fillRect(ctx, x + SKILL_SIZE - 2, y + 1, 1, SKILL_SIZE - 2, Palette.gray1);
    PixelRenderer.fillRect(ctx, x, y, 2, 2, active ? Palette.gold4 : THEME.borderBright);
    PixelRenderer.fillRect(ctx, x + SKILL_SIZE - 2, y, 2, 2, active ? Palette.gold4 : THEME.borderBright);
    PixelRenderer.fillRect(ctx, x, y + SKILL_SIZE - 2, 2, 2, active ? Palette.gold4 : THEME.borderBright);
    PixelRenderer.fillRect(ctx, x + SKILL_SIZE - 2, y + SKILL_SIZE - 2, 2, 2, active ? Palette.gold4 : THEME.borderBright);
  }

  /** 技能冷却：从顶部向下压暗，ratio 为剩余冷却比例（0..1） */
  private drawSkillCooldown(ctx: CanvasRenderingContext2D, x: number, y: number, ratio: number): void {
    const h = Math.round((SKILL_SIZE - 4) * Math.max(0, Math.min(1, ratio)));
    if (h <= 0) return;
    ctx.globalAlpha = 0.62;
    ctx.fillStyle = Palette.black;
    ctx.fillRect(x + 2, y + 2, SKILL_SIZE - 4, h);
    ctx.globalAlpha = 1;
  }

  /** 宝珠：暗金金属框 + 暗色玻璃 + 按比例填充的液体 + 液面高光 + 左上玻璃反光 */
  private drawOrb(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    r: number,
    ratio: number,
    fill: string,
    back: string,
    light: string
  ): void {
    const clamped = Math.max(0, Math.min(1, ratio));
    PixelRenderer.circle(ctx, cx + 1, cy + 2, r + 3, THEME.shadow, true);
    PixelRenderer.circle(ctx, cx, cy, r + 3, '#06050a', true);
    PixelRenderer.circle(ctx, cx, cy, r + 2, THEME.border, true);
    PixelRenderer.circle(ctx, cx, cy, r + 1, THEME.borderBright, false);
    PixelRenderer.circle(ctx, cx - 1, cy - 1, r + 1, THEME.accent, false);
    PixelRenderer.circle(ctx, cx, cy, r, back, true);
    const level = Math.round(cy + r - 2 * r * clamped);
    for (let y = Math.max(cy - r, level); y <= cy + r; y++) {
      const dy = y - cy;
      const half = Math.floor(Math.sqrt(Math.max(0, r * r - dy * dy)));
      if (half <= 0) continue;
      PixelRenderer.fillRect(ctx, cx - half + 1, y, half * 2 - 1, 1, fill);
    }
    if (clamped > 0.04 && level > cy - r + 1) {
      const dy = level - cy;
      const half = Math.floor(Math.sqrt(Math.max(0, r * r - dy * dy)));
      if (half > 2) PixelRenderer.fillRect(ctx, cx - half + 2, level, half * 2 - 4, 1, light);
    }
    ctx.globalAlpha = 0.8;
    PixelRenderer.circle(ctx, cx - Math.round(r * 0.45), cy - Math.round(r * 0.48), 2, Palette.white, true);
    PixelRenderer.fillRect(ctx, cx - Math.round(r * 0.2), cy - Math.round(r * 0.72), 2, 1, Palette.white);
    ctx.globalAlpha = 1;
  }

  // ============================================================
  // 电脑模式：右上角暗黑 2 式小纸娃娃装备栏 + 道具格
  // ============================================================

  private drawEquipmentPC(ctx: CanvasRenderingContext2D): void {
    const p = this.world.player;
    const x0 = LOGICAL_W - 3 * SLOT_STEP - 2;
    const y0 = 24;
    this.drawSlot(ctx, p.accessories[0], x0 + SLOT_STEP, y0, false, 'ui_star', '饰品');
    this.drawSlot(ctx, p.accessories[1], x0 + SLOT_STEP * 2, y0, false, 'ui_star', '饰品');
    this.drawSlot(ctx, p.weapons[0], x0, y0 + SLOT_STEP, p.activeWeapon === 0, 'ui_sword', '主武器');
    this.drawSlot(ctx, p.armor, x0 + SLOT_STEP, y0 + SLOT_STEP, false, 'ui_def', '护甲');
    this.drawSlot(ctx, p.weapons[1], x0 + SLOT_STEP * 2, y0 + SLOT_STEP, p.activeWeapon === 1, 'ui_sword', '副武器');
  }

  /** 装备格：空槽显示淡色部位提示图标；已装备显示装备图标 + 品质框 + 稀有度宝石；悬停显示词条 */
  private drawSlot(
    ctx: CanvasRenderingContext2D,
    inst: EquipmentInstance | null,
    x: number,
    y: number,
    selected: boolean,
    hintKey: string,
    slotLabel: string
  ): void {
    const sp = this.world.sprites;
    const hovered = this.hoverAt(x, y, SLOT);
    if (inst) {
      slotFrame(ctx, sp, x, y, { selected, rarity: inst.rarity, hovered });
      sp.draw(ctx, inst.sprite, x + 8, y + 8);
      PixelRenderer.fillRect(ctx, x + 12, y + 12, 3, 3, Palette.black);
      PixelRenderer.fillRect(ctx, x + 13, y + 13, 2, 2, RARITY_COLORS[inst.rarity]);
    } else {
      sp.draw(ctx, selected ? 'ui_slot_sel' : 'ui_slot', x, y);
      ctx.globalAlpha = 0.28;
      sp.draw(ctx, hintKey, x + 8, y + 8);
      ctx.globalAlpha = 1;
    }
    if (hovered) {
      if (inst) {
        const mods = describeMods(inst.mods);
        const lines: { text: string; color?: string }[] = [{ text: `${RARITY_NAMES[inst.rarity]} · ${slotLabel}`, color: rarityColor(inst.rarity) }];
        if (mods) for (const l of wrapPixels(mods, 160)) lines.push({ text: l });
        if (inst.kind) {
          const d = WEAPON_DEFS[inst.kind];
          for (const l of wrapPixels(`技能：${d.skillName} — ${d.skillDesc}`, 160)) lines.push({ text: l, color: THEME.textDim });
        } else if (inst.desc) {
          for (const l of wrapPixels(inst.desc, 160)) lines.push({ text: l, color: THEME.textDim });
        }
        this.tip = { x: 560 - 184, y: y + 22, title: inst.name, titleColor: rarityColor(inst.rarity), lines };
      } else {
        this.tip = { x: 560 - 184, y: y + 22, title: `${slotLabel}（空）`, titleColor: THEME.textDim, lines: [{ text: '在背包中装备对应物品', color: THEME.textDim }] };
      }
    }
  }

  /** 电脑模式道具栏：装备栏下方 4 列道具格（品质框 + 层数角标 + 悬停说明） */
  private drawItemsPC(ctx: CanvasRenderingContext2D): void {
    const items = this.world.items.items;
    const sp = this.world.sprites;
    for (let i = 0; i < items.length && i < 14; i++) {
      const bx = ITEMS_X + (i % ITEMS_COLS) * 17;
      const by = ITEMS_Y + Math.floor(i / ITEMS_COLS) * 17;
      const def = ITEM_BY_ID[items[i].id];
      const hovered = this.hoverAt(bx, by, SLOT) && this.tip === null;
      slotFrame(ctx, sp, bx, by, { rarity: def ? def.rarity : undefined, hovered });
      sp.draw(ctx, `item_${items[i].id}`, bx + 8, by + 8);
      countBadge(ctx, bx, by, items[i].count);
      if (hovered && def) {
        const lines: { text: string; color?: string }[] = [];
        lines.push({ text: `${RARITY_NAMES[def.rarity]} · 持有 ${items[i].count}/${def.maxStacks}`, color: rarityColor(def.rarity) });
        for (const tg of def.tags) lines.push({ text: `流派：${TAG_NAMES[tg]}`, color: SCHOOL_COLORS[tg] });
        for (const l of wrapPixels(def.desc, 160)) lines.push({ text: l });
        if (def.mods) {
          const m = describeMods(def.mods);
          for (const l of wrapPixels(`${m}（每层）`, 160)) lines.push({ text: l, color: THEME.good });
        }
        this.tip = { x: ITEMS_X - 190, y: by - 30, title: def.name, titleColor: rarityColor(def.rarity), lines };
      }
    }
  }

  private hoverAt(x: number, y: number, size: number): boolean {
    if (this.input.isTouch) return false;
    const s = this.input.state;
    return s.pointerX >= x && s.pointerX < x + size && s.pointerY >= y && s.pointerY < y + size;
  }

  // ============================================================
  // 触摸模式：紧凑布局（顶部状态栏 + 顶部武器条 + 右侧竖排装备 + 左下道具格）
  // ============================================================

  private drawTopBarTouch(ctx: CanvasRenderingContext2D): void {
    const w = this.world;
    const p = w.player;
    const sp = w.sprites;

    ctx.globalAlpha = 0.72;
    ctx.fillStyle = THEME.bgDeep;
    ctx.fillRect(0, 0, LOGICAL_W, TOP_H);
    ctx.globalAlpha = 1;
    PixelRenderer.fillRect(ctx, 0, TOP_H, LOGICAL_W, 1, THEME.border);

    text(ctx, `层${w.floor}/${MAX_FLOORS}`, 6, 4, { color: THEME.accent });

    const hearts = Math.ceil(p.stats.maxHp / 2);
    const cy = TOP_H / 2;
    let x = 62;
    for (let i = 0; i < hearts && i < 16; i++) {
      const key = p.hp >= (i + 1) * 2 ? 'ui_heart_full' : p.hp >= i * 2 + 1 ? 'ui_heart_half' : 'ui_heart_empty';
      sp.draw(ctx, key, x + 4, cy);
      x += HEART_STEP;
    }
    if (p.shield > 0) {
      sp.draw(ctx, 'ui_shield', x + 5, cy);
      text(ctx, String(p.shield), x + 11, 4, { color: Palette.blue4 });
      x += 22;
    }

    const lx = Math.max(x + 8, 220);
    text(ctx, `Lv${p.level}`, lx, 4, { color: THEME.accent });
    const ratio = p.xpToNext > 0 ? Math.min(1, p.xp / p.xpToNext) : 0;
    meter(ctx, lx + 32, 5, 76, 9, ratio, THEME.xp, THEME.xpDeep, THEME.xpLight);

    // 当前房间状态 + 本局用时（第 8 批 U2）：放在经验条与金币之间的空档
    const st = this.roomStatus();
    let hx = 344;
    if (st) {
      text(ctx, st.text, hx, 4, { color: st.color });
      hx += PixelFont.measure(st.text) + 8;
    }
    text(ctx, formatClock(w.time.elapsed), hx, 4, { color: THEME.textDim });

    // 金币：让开右上角的暂停按钮
    const goldText = String(p.gold);
    const right = LOGICAL_W - 40;
    text(ctx, goldText, right, 4, { align: 'right', color: THEME.gold });
    sp.draw(ctx, 'ui_coin', right - PixelFont.measure(goldText) - 9, cy);
  }

  private drawItemsTouch(ctx: CanvasRenderingContext2D): void {
    const items = this.world.items.items;
    const sp = this.world.sprites;
    for (let i = 0; i < items.length && i < 14; i++) {
      const bx = 4 + (i % 3) * 17;
      const by = ITEMS_TOUCH_Y + Math.floor(i / 3) * 17;
      const def = ITEM_BY_ID[items[i].id];
      slotFrame(ctx, sp, bx, by, { rarity: def ? def.rarity : undefined });
      sp.draw(ctx, `item_${items[i].id}`, bx + 8, by + 8);
      countBadge(ctx, bx, by, items[i].count);
    }
  }

  private drawEquipmentTouch(ctx: CanvasRenderingContext2D): void {
    const p = this.world.player;
    const x = LOGICAL_W - SLOT - 4;
    let y = 34; // 避开右上角暂停按钮
    this.drawSlot(ctx, p.weapons[0], x, y, p.activeWeapon === 0, 'ui_sword', '主武器');
    y += SLOT_STEP;
    this.drawSlot(ctx, p.weapons[1], x, y, p.activeWeapon === 1, 'ui_sword', '副武器');
    y += SLOT_STEP;
    this.drawSlot(ctx, p.armor, x, y, false, 'ui_def', '护甲');
    y += SLOT_STEP;
    this.drawSlot(ctx, p.accessories[0], x, y, false, 'ui_star', '饰品');
    y += SLOT_STEP;
    this.drawSlot(ctx, p.accessories[1], x, y, false, 'ui_star', '饰品');
  }

  private drawWeaponBarTouch(ctx: CanvasRenderingContext2D): void {
    const w = this.world;
    const p = w.player;
    const sp = w.sprites;
    const x = Math.floor((LOGICAL_W - 200) / 2);
    const y = 24;
    panel(ctx, x, y, 200, 24, { fill: '#15111d', border: THEME.border, corners: false, shadow: false });

    const inst = p.weapon;
    const def = inst && inst.kind ? WEAPON_DEFS[inst.kind] : null;
    if (def && inst) {
      const ax = WEAPON_ANCHOR_X[inst.kind ?? ''] ?? 8;
      sp.draw(ctx, def.sprite, x + 4 + ax, y + 12);
      const dmg = Math.max(1, Math.round(p.stats.attack * def.damage));
      text(ctx, `${def.name} 攻${dmg}`, x + 28, y + 3, { color: THEME.text });
      PixelRenderer.fillRect(ctx, x + 28, y + 18, 120, 3, Palette.gray1);
      PixelRenderer.fillRect(ctx, x + 28, y + 18, Math.round(120 * w.weapons.cooldownRatio()), 3, THEME.accent);
    } else {
      text(ctx, '空手', x + 28, y + 4, { color: THEME.textDim });
    }

    const dx = x + 162;
    sp.draw(ctx, 'skill_dodge', dx, y + 12);
    if (p.dodgeCooldown > 0) {
      const k = Math.min(1, p.dodgeCooldown / p.dodgeCooldownMax);
      ctx.globalAlpha = 0.65;
      ctx.fillStyle = Palette.black;
      ctx.fillRect(dx - 8, y + 4, 16, Math.round(16 * k));
      ctx.globalAlpha = 1;
    }
    sp.draw(ctx, 'skill_swap', dx + 20, y + 12);
  }

  /** 小地图右侧的背包按钮（点击打开背包 / 人物属性面板） */
  private drawBagButton(ctx: CanvasRenderingContext2D): void {
    const p = this.input.state;
    const hovered =
      p.pointerX >= BAG_BTN.x && p.pointerX < BAG_BTN.x + BAG_BTN.w && p.pointerY >= BAG_BTN.y && p.pointerY < BAG_BTN.y + BAG_BTN.h;
    panel(ctx, BAG_BTN.x, BAG_BTN.y, BAG_BTN.w, BAG_BTN.h, {
      fill: hovered ? THEME.panelHover : '#15111d',
      border: hovered ? THEME.borderFocus : THEME.border,
      corners: false,
      shadow: false,
    });
    this.world.sprites.draw(ctx, 'ui_bag', BAG_BTN.x + 10, BAG_BTN.y + 8);
    text(ctx, '背包', BAG_BTN.x + 18, BAG_BTN.y + 2, { color: hovered ? THEME.accent : THEME.textDim });
  }

  // ============================================================
  // 交互提示 / Boss 血条
  // ============================================================

  private drawPrompt(ctx: CanvasRenderingContext2D, touch: boolean): void {
    const focus = this.world.focus;
    if (!focus) return;
    const label = touch ? focus.prompt : `[E] ${focus.prompt}`;
    const w = PixelFont.measure(label) + 14;
    const x = Math.floor((LOGICAL_W - w) / 2);
    const y = touch ? 316 : 262;
    panel(ctx, x, y, w, 18, { fill: THEME.panelDeep, border: THEME.accent, corners: false });
    text(ctx, label, x + 7, y + 3, { color: THEME.text });
  }

  /** 当前房间状态短标签（顶部栏用）：战斗中 / 已清 / 商店 / 宝箱；Boss 房交给 Boss 血条，走廊与起点不显示 */
  private roomStatus(): { text: string; color: string } | null {
    const w = this.world;
    const room = w.currentRoom;
    if (!room) return null;
    if (room.type === RoomType.Boss) return null;
    if (!room.cleared) return { text: '战斗中', color: Palette.red4 };
    if (room.type === RoomType.Shop) return { text: '商店', color: Palette.blue4 };
    if (room.type === RoomType.Treasure) return { text: '宝箱', color: THEME.accent };
    if (room.type === RoomType.Normal || room.type === RoomType.Elite) return { text: '已清', color: Palette.green4 };
    return null;
  }

  /** 精英怪血条（第 8 批 U2）：当前房间有存活精英时在顶部居中显示小号血条，颜色随词条（狂战赤红 / 铁甲钢蓝 / 普通精英文金） */
  private drawEliteBar(ctx: CanvasRenderingContext2D, touch: boolean): void {
    const w = this.world;
    const room = w.currentRoom;
    if (!room || room.type === RoomType.Boss) return;
    let elite: IEnemy | null = null;
    for (let i = 0; i < w.enemies.length; i++) {
      const e = w.enemies[i];
      if (e.elite && !e.boss && e.alive && e.state !== 'dead' && e.roomId === room.id) {
        elite = e;
        break;
      }
    }
    if (!elite) return;
    const tint = eliteTint(elite);
    const y = touch ? 54 : 28;
    const bw = 132;
    const x = Math.floor((LOGICAL_W - bw) / 2);
    ctx.globalAlpha = 0.55;
    PixelRenderer.fillRect(ctx, x - 10, y - 2, bw + 20, 24, '#06050a');
    ctx.globalAlpha = 1;
    text(ctx, `精英 · ${elite.def.name}`, LOGICAL_W / 2, y, { align: 'center', color: tint });
    meter(ctx, x, y + 12, bw, 6, Math.max(0, elite.hp / elite.maxHp), tint, '#1b1826', Palette.white);
  }

  /** 连击提示：小地图下方（左上区域，避开 Boss 血条与提示横幅）；连击 ≥ 2 时显示，末尾 0.5 秒闪烁。
   *  触摸模式下道具格在小地图正下方（4..55），连击牌右移到 x=60 避免重叠。 */
  private drawCombo(ctx: CanvasRenderingContext2D): void {
    const p = this.world.player;
    if (p.combo < 2 || p.dead) return;
    if (p.comboTimer < 0.5 && Math.floor(p.comboTimer * 16) % 2 === 0) return;
    const tier = p.combo >= 25 ? 2 : p.combo >= 10 ? 1 : 0;
    const color = tier === 2 ? '#ff8a3c' : tier === 1 ? THEME.accent : THEME.text;
    const label = `连击 ×${p.combo}`;
    const w = PixelFont.measure(label) + 16;
    const x = this.input.isTouch ? 60 : 8;
    const y = ITEMS_TOUCH_Y;
    ctx.globalAlpha = 0.82;
    PixelRenderer.panel(ctx, x, y, w, 17, { fill: THEME.panelDeep, border: tier === 0 ? THEME.border : color, corners: false });
    ctx.globalAlpha = 1;
    text(ctx, label, x + 8, y + 4, { color });
    // 连击剩余时间条（随 COMBO_WINDOW 缩短）
    const ratio = Math.max(0, Math.min(1, p.comboTimer / COMBO_WINDOW));
    PixelRenderer.fillRect(ctx, x + 2, y + 15, Math.round((w - 4) * ratio), 1, color);
  }

  private drawBossBar(ctx: CanvasRenderingContext2D, touch: boolean): void {
    // 只在玩家身处 Boss 房时显示（Boss 从进层起就存在于房间里，不能全层都挂在屏幕上）
    const room = this.world.currentRoom;
    if (!room || room.type !== RoomType.Boss) return;
    let boss: IEnemy | null = null;
    for (let i = 0; i < this.world.enemies.length; i++) {
      const e = this.world.enemies[i];
      if (e.boss && e.alive && e.state !== 'dead' && e.roomId === room.id) {
        boss = e;
        break;
      }
    }
    if (!boss) return;
    const bdef = (boss as unknown as { bossDef?: { name: string; title?: string; phases?: { hpThreshold: number }[] } }).bossDef;
    const name = bdef ? bdef.name : boss.def.name;
    // 触摸模式下武器栏在顶部居中（24..48），Boss 血条要让到它下面
    const y = touch ? 54 : 28;
    ctx.globalAlpha = 0.55;
    PixelRenderer.fillRect(ctx, 214, y - 2, 212, 28, '#06050a');
    ctx.globalAlpha = 1;
    text(ctx, bdef?.title ? `${name} · ${bdef.title}` : name, LOGICAL_W / 2, y, { align: 'center', color: THEME.mana });
    meter(ctx, 220, y + 15, 200, 8, Math.max(0, boss.hp / boss.maxHp), THEME.hp, THEME.hpDark, THEME.hpLight);
    // 阶段刻度：在 Boss 血条上标出阶段切换的血量阈值
    if (bdef && bdef.phases) {
      for (let i = 1; i < bdef.phases.length; i++) {
        const tx = 220 + Math.round(200 * Math.min(1, bdef.phases[i].hpThreshold));
        PixelRenderer.fillRect(ctx, tx, y + 15, 2, 8, Palette.black);
        PixelRenderer.fillRect(ctx, tx, y + 14, 2, 2, THEME.accent);
      }
    }
    // 阶段转换无敌期间（第 8 批 B3）：血条金色脉冲框 + 右侧「蓄势」提示
    const invuln = !!(boss as unknown as { invulnerable?: boolean }).invulnerable;
    if (invuln) {
      const pulse = Math.floor(this.world.time.elapsed * 8) % 2 === 0;
      PixelRenderer.rect(ctx, 216, y - 1, 208, 26, pulse ? THEME.borderFocus : THEME.borderBright);
      text(ctx, '蓄势', 428, y + 2, { color: pulse ? THEME.accent : Palette.gold4 });
    }
  }
}
