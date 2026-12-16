/**
 * 游戏内 HUD（逻辑画布 640×360）。
 *
 * 电脑模式参考暗黑破坏神 2 的布局：
 *   - 左下角：生命宝珠（红色，按生命比例液面高度）
 *   - 右下角：经验宝珠（蓝色，按经验比例液面高度，显示等级）
 *   - 底部中央：技能控制台——「攻击」技能格（当前武器图标 + 冷却，左键）、「剑气斩」技能格
 *     （鼠标右键 / Q 按住蓄力、松开释放，格内显示蓄力进度与冷却）、切换武器格（副武器图标，R）、
 *     4 格道具腰带、右侧「闪避」技能格（空格）
 *   - 小地图右侧：可点击的「背包」按钮（PC 与触摸端通用，打开背包 / 人物属性面板）
 *   - 右上角：暗黑 2 式小纸娃娃装备栏——上排饰品 ×2，下排 武器 / 护甲 / 武器，下方为道具栏
 *   - 左上角：小地图 + 层数；顶部还有 Boss 血条与提示消息
 *
 * 触摸模式：右半屏与左下角要留给虚拟摇杆和按钮，因此沿用紧凑布局
 * （顶部状态栏带心形生命与经验条，武器栏移到顶部居中，装备栏在右侧竖排）。
 */
import { LOGICAL_W, MAX_FLOORS, RARITY_COLORS, RoomType, SWORD_WAVE_MAX_CHARGE } from '../core/contracts';
import type { EquipmentInstance, IEnemy, IInput, IScreen, IWorld } from '../core/contracts';
import { WEAPON_DEFS } from '../data/weapons';
import { Palette, UI_COLORS } from '../renderer/Palette';
import { PixelFont } from '../renderer/PixelFont';
import { PixelRenderer } from '../renderer/PixelRenderer';
import { HUD_BAG_BUTTON } from '../core/touchLayout';
import { Minimap } from './Minimap';
import { drawTouchControls } from './TouchControls';
import type { JoystickView } from './TouchControls';
import { drawToasts, panel, text, toast, updateToasts } from './UIKit';

/** 顶部状态栏高度 */
const TOP_H = 20;
const HEART_STEP = 10;
const SLOT = 16;
const SLOT_STEP = 18;
/** 道具栏最多显示的图标数 */
const MAX_ITEM_ICONS = 14;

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
/** 技能格下方标签的 y */
const SKILL_LABEL_Y = 338;
const ORB_R = 22;
const ORB_Y = 333;
const LIFE_ORB_X = 36;
const XP_ORB_X = 604;
/** 小地图右侧的背包按钮（可点击，PC 与触摸端通用；PC 也可按 I / B） */
const BAG_BTN = HUD_BAG_BUTTON;

/** 武器精灵的锚点 x（握柄位置），用于把 16×16 武器图标在 24×24 技能格里居中 */
const WEAPON_ANCHOR_X: Record<string, number> = { shortsword: 3, longsword: 2, bow: 8, staff: 2, fire: 2 };

export class GameHUD implements IScreen {
  private readonly minimap: Minimap;
  private fullMap = false;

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
    if (touch) {
      this.drawTopBarTouch(ctx);
      this.minimap.render(ctx, 4, 24, 60, 48);
      this.drawItemsTouch(ctx);
      this.drawEquipmentTouch(ctx);
      this.drawWeaponBarTouch(ctx);
    } else {
      this.drawTopBarPC(ctx);
      this.minimap.render(ctx, 4, 24, 60, 48);
      this.drawItemsPC(ctx);
      this.drawEquipmentPC(ctx);
      this.drawConsole(ctx);
    }
    this.drawBagButton(ctx);
    this.drawPrompt(ctx, touch);
    this.drawBossBar(ctx, touch);
    drawToasts(ctx);
    if (touch) drawTouchControls(ctx, this.world.sprites, this.joystick, this.input.state.attack, this.world.focus !== null);
    if (this.fullMap) this.minimap.renderFull(ctx);
  }

  // ============================================================
  // 电脑模式：顶部细栏（层数 + 金币；生命与经验在底部宝珠里）
  // ============================================================

  private drawTopBarPC(ctx: CanvasRenderingContext2D): void {
    const w = this.world;
    const p = w.player;

    ctx.globalAlpha = 0.6;
    ctx.fillStyle = Palette.black;
    ctx.fillRect(0, 0, LOGICAL_W, TOP_H);
    ctx.globalAlpha = 1;
    PixelRenderer.fillRect(ctx, 0, TOP_H, LOGICAL_W, 1, Palette.ink);

    text(ctx, `层${w.floor}/${MAX_FLOORS}`, 6, 4, { color: UI_COLORS.accent });

    const goldText = String(p.gold);
    const right = LOGICAL_W - 6;
    text(ctx, goldText, right, 4, { align: 'right', color: UI_COLORS.gold });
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

    // 控制台上方的小字：当前武器与伤害
    const inst = p.weapon;
    const def = inst && inst.kind ? WEAPON_DEFS[inst.kind] : null;
    if (def) {
      const dmg = Math.max(1, Math.round(p.stats.attack * def.damage));
      text(ctx, `${def.name} · 攻${dmg}`, cx, 290, { align: 'center', color: Palette.gray3 });
    } else {
      text(ctx, '空手', cx, 290, { align: 'center', color: Palette.gray3 });
    }

    // 中央技能面板
    panel(ctx, CONSOLE_X, CONSOLE_Y, CONSOLE_W, CONSOLE_H, { fill: Palette.ink, border: Palette.gray1 });
    // 面板两侧的小铆钉，增加暗黑式金属面板的感觉
    PixelRenderer.fillRect(ctx, CONSOLE_X + 4, CONSOLE_Y + 4, 2, 2, Palette.gray3);
    PixelRenderer.fillRect(ctx, CONSOLE_X + CONSOLE_W - 6, CONSOLE_Y + 4, 2, 2, Palette.gray3);

    // 左技能格：普通攻击（当前武器图标）
    this.drawSkillBox(ctx, SKILL_L_X, SKILL_Y);
    if (def && inst) {
      const ax = WEAPON_ANCHOR_X[inst.kind ?? ''] ?? 8;
      sp.draw(ctx, def.sprite, SKILL_L_X + 4 + ax, SKILL_Y + 12);
    } else {
      sp.draw(ctx, 'skill_attack', SKILL_L_X + SKILL_SIZE / 2, SKILL_Y + SKILL_SIZE / 2);
    }
    const cdRatio = w.weapons.cooldownRatio();
    if (cdRatio < 1) this.drawSkillCooldown(ctx, SKILL_L_X, SKILL_Y, 1 - cdRatio);
    text(ctx, '左键', SKILL_L_X + SKILL_SIZE / 2, SKILL_LABEL_Y, { align: 'center', color: UI_COLORS.textDim });

    // 第二格：剑气斩（Q）——按住蓄力，松开释放；蓄力越久越远越痛，最多 3 秒
    this.drawSkillBox(ctx, SKILL_Q_X, SKILL_Y);
    sp.draw(ctx, 'skill_wave', SKILL_Q_X + SKILL_SIZE / 2, SKILL_Y + SKILL_SIZE / 2);
    if (p.charging) {
      const t = Math.min(1, p.chargeTime / SWORD_WAVE_MAX_CHARGE);
      const full = t >= 1;
      const h = Math.round((SKILL_SIZE - 4) * t);
      // 蓄力从底部向上填充（青 → 蓄满金色），蓄满时金色描边闪烁
      ctx.globalAlpha = 0.55;
      ctx.fillStyle = full ? '#ffd24a' : '#8ee8d0';
      ctx.fillRect(SKILL_Q_X + 2, SKILL_Y + 2 + (SKILL_SIZE - 4 - h), SKILL_SIZE - 4, h);
      ctx.globalAlpha = 1;
      if (full && Math.floor(w.time.elapsed * 12) % 2 === 0) {
        PixelRenderer.rect(ctx, SKILL_Q_X, SKILL_Y, SKILL_SIZE, SKILL_SIZE, '#ffd24a');
      }
    } else if (p.skillCooldown > 0) {
      this.drawSkillCooldown(ctx, SKILL_Q_X, SKILL_Y, Math.min(1, p.skillCooldown / p.skillCooldownMax));
    }
    text(ctx, '右键', SKILL_Q_X + SKILL_SIZE / 2, SKILL_LABEL_Y, { align: 'center', color: p.charging ? UI_COLORS.accent : UI_COLORS.textDim });

    // 中间：切换武器格（显示另一把武器，没有则显示切换图标）
    this.drawSkillBox(ctx, SWAP_X, SKILL_Y);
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
    text(ctx, 'R', SWAP_X + SKILL_SIZE / 2, SKILL_LABEL_Y, { align: 'center', color: UI_COLORS.textDim });

    // 腰带：4 个道具格（显示前 4 个被动道具）
    for (let i = 0; i < 4; i++) {
      const bx = BELT_X + i * SLOT_STEP;
      const by = SKILL_Y + 4;
      sp.draw(ctx, 'ui_slot', bx, by);
      const item = w.items.items[i];
      if (item) sp.draw(ctx, `item_${item.id}`, bx + 8, by + 8);
    }
    text(ctx, '道具', BELT_X + 2 * SLOT_STEP - 2, SKILL_LABEL_Y, { align: 'center', color: UI_COLORS.textDim });

    // 右技能格：闪避
    this.drawSkillBox(ctx, SKILL_R_X, SKILL_Y);
    sp.draw(ctx, 'skill_dodge', SKILL_R_X + SKILL_SIZE / 2, SKILL_Y + SKILL_SIZE / 2);
    if (p.dodgeCooldown > 0) {
      this.drawSkillCooldown(ctx, SKILL_R_X, SKILL_Y, Math.min(1, p.dodgeCooldown / p.dodgeCooldownMax));
    }
    text(ctx, '空格', SKILL_R_X + SKILL_SIZE / 2, SKILL_LABEL_Y, { align: 'center', color: UI_COLORS.textDim });

    // 左下：生命宝珠
    this.drawOrb(ctx, LIFE_ORB_X, ORB_Y, ORB_R, p.stats.maxHp > 0 ? p.hp / p.stats.maxHp : 0, Palette.red3, Palette.red1, Palette.red4);
    text(ctx, `${Math.max(0, Math.ceil(p.hp))}/${p.stats.maxHp}`, LIFE_ORB_X, ORB_Y - 12, { align: 'center', color: Palette.white });
    if (p.shield > 0) {
      sp.draw(ctx, 'ui_shield', LIFE_ORB_X + ORB_R + 14, ORB_Y - 10);
      text(ctx, `×${p.shield}`, LIFE_ORB_X + ORB_R + 22, ORB_Y - 16, { color: UI_COLORS.shield });
    }

    // 右下：经验宝珠
    const xpRatio = p.xpToNext > 0 ? Math.min(1, p.xp / p.xpToNext) : 0;
    this.drawOrb(ctx, XP_ORB_X, ORB_Y, ORB_R, xpRatio, UI_COLORS.xp, UI_COLORS.xpBack, Palette.blue5);
    text(ctx, `Lv${p.level}`, XP_ORB_X, ORB_Y - 12, { align: 'center', color: Palette.white });
  }

  /** 暗黑 2 风格的技能格：深色底 + 立体边框 + 四角高光；冷却由外层叠加 */
  private drawSkillBox(ctx: CanvasRenderingContext2D, x: number, y: number): void {
    PixelRenderer.fillRect(ctx, x, y, SKILL_SIZE, SKILL_SIZE, Palette.gray2);
    PixelRenderer.fillRect(ctx, x + 1, y + 1, SKILL_SIZE - 2, SKILL_SIZE - 2, Palette.dark);
    // 内凹阴影：上、左暗；下、右亮
    PixelRenderer.fillRect(ctx, x + 1, y + 1, SKILL_SIZE - 2, 1, Palette.ink);
    PixelRenderer.fillRect(ctx, x + 1, y + 1, 1, SKILL_SIZE - 2, Palette.ink);
    PixelRenderer.fillRect(ctx, x + 1, y + SKILL_SIZE - 2, SKILL_SIZE - 2, 1, Palette.gray1);
    PixelRenderer.fillRect(ctx, x + SKILL_SIZE - 2, y + 1, 1, SKILL_SIZE - 2, Palette.gray1);
    PixelRenderer.fillRect(ctx, x, y, 2, 2, Palette.gray3);
    PixelRenderer.fillRect(ctx, x + SKILL_SIZE - 2, y, 2, 2, Palette.gray3);
    PixelRenderer.fillRect(ctx, x, y + SKILL_SIZE - 2, 2, 2, Palette.gray3);
    PixelRenderer.fillRect(ctx, x + SKILL_SIZE - 2, y + SKILL_SIZE - 2, 2, 2, Palette.gray3);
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

  /** 宝珠：金属外框 + 暗色玻璃 + 按比例填充的液体 + 液面高光 + 左上玻璃反光 */
  private drawOrb(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, ratio: number, fill: string, back: string, light: string): void {
    const clamped = Math.max(0, Math.min(1, ratio));
    // 外框（金属环）
    PixelRenderer.circle(ctx, cx, cy, r + 3, Palette.black, true);
    PixelRenderer.circle(ctx, cx, cy, r + 2, Palette.gray1, true);
    PixelRenderer.circle(ctx, cx, cy, r + 1, Palette.stone4, false);
    // 空玻璃底色
    PixelRenderer.circle(ctx, cx, cy, r, back, true);
    // 液体：从底部按比例向上填充
    const level = Math.round(cy + r - 2 * r * clamped);
    for (let y = Math.max(cy - r, level); y <= cy + r; y++) {
      const dy = y - cy;
      const half = Math.floor(Math.sqrt(Math.max(0, r * r - dy * dy)));
      if (half <= 0) continue;
      PixelRenderer.fillRect(ctx, cx - half + 1, y, half * 2 - 1, 1, fill);
    }
    // 液面亮线
    if (clamped > 0.04 && level > cy - r + 1) {
      const dy = level - cy;
      const half = Math.floor(Math.sqrt(Math.max(0, r * r - dy * dy)));
      if (half > 2) PixelRenderer.fillRect(ctx, cx - half + 2, level, half * 2 - 4, 1, light);
    }
    // 玻璃反光（左上角一小块弧形高光）
    ctx.globalAlpha = 0.8;
    PixelRenderer.circle(ctx, cx - Math.round(r * 0.45), cy - Math.round(r * 0.48), 2, Palette.white, true);
    PixelRenderer.fillRect(ctx, cx - Math.round(r * 0.2), cy - Math.round(r * 0.72), 2, 1, Palette.white);
    ctx.globalAlpha = 1;
  }

  // ============================================================
  // 电脑模式：右上角暗黑 2 式小纸娃娃装备栏
  //     [饰1][饰2]
  // [武1][护甲][武2]
  // ============================================================

  private drawEquipmentPC(ctx: CanvasRenderingContext2D): void {
    const p = this.world.player;
    const x0 = LOGICAL_W - 3 * SLOT_STEP - 2;
    const y0 = 24;
    this.drawSlot(ctx, p.accessories[0], x0 + SLOT_STEP, y0, false, 'ui_star');
    this.drawSlot(ctx, p.accessories[1], x0 + SLOT_STEP * 2, y0, false, 'ui_star');
    this.drawSlot(ctx, p.weapons[0], x0, y0 + SLOT_STEP, p.activeWeapon === 0, 'ui_sword');
    this.drawSlot(ctx, p.armor, x0 + SLOT_STEP, y0 + SLOT_STEP, false, 'ui_def');
    this.drawSlot(ctx, p.weapons[1], x0 + SLOT_STEP * 2, y0 + SLOT_STEP, p.activeWeapon === 1, 'ui_sword');
  }

  /** 装备格：空槽显示淡色部位提示图标；已装备显示装备图标 + 右下角稀有度宝石 */
  private drawSlot(ctx: CanvasRenderingContext2D, inst: EquipmentInstance | null, x: number, y: number, selected: boolean, hintKey: string): void {
    const sp = this.world.sprites;
    sp.draw(ctx, selected ? 'ui_slot_sel' : 'ui_slot', x, y);
    if (inst) {
      sp.draw(ctx, inst.sprite, x + 8, y + 8);
      PixelRenderer.fillRect(ctx, x + 12, y + 12, 3, 3, Palette.black);
      PixelRenderer.fillRect(ctx, x + 13, y + 13, 2, 2, RARITY_COLORS[inst.rarity]);
    } else {
      ctx.globalAlpha = 0.28;
      sp.draw(ctx, hintKey, x + 8, y + 8);
      ctx.globalAlpha = 1;
    }
  }

  /** 电脑模式道具栏：右侧装备栏下方，3 列 */
  private drawItemsPC(ctx: CanvasRenderingContext2D): void {
    const items = this.world.items.items;
    const sp = this.world.sprites;
    const x0 = LOGICAL_W - 3 * 14 - 4;
    const y0 = 64;
    for (let i = 0; i < items.length && i < MAX_ITEM_ICONS; i++) {
      sp.draw(ctx, `item_${items[i].id}`, x0 + (i % 3) * 14 + 6, y0 + Math.floor(i / 3) * 14 + 6);
    }
  }

  // ============================================================
  // 触摸模式：紧凑布局（顶部状态栏 + 顶部武器条 + 右侧竖排装备）
  // ============================================================

  private drawTopBarTouch(ctx: CanvasRenderingContext2D): void {
    const w = this.world;
    const p = w.player;
    const sp = w.sprites;

    ctx.globalAlpha = 0.6;
    ctx.fillStyle = Palette.black;
    ctx.fillRect(0, 0, LOGICAL_W, TOP_H);
    ctx.globalAlpha = 1;
    PixelRenderer.fillRect(ctx, 0, TOP_H, LOGICAL_W, 1, Palette.ink);

    text(ctx, `层${w.floor}/${MAX_FLOORS}`, 6, 4, { color: UI_COLORS.accent });

    const hearts = Math.ceil(p.stats.maxHp / 2);
    const cy = TOP_H / 2;
    let x = 62;
    for (let i = 0; i < hearts; i++) {
      const key = p.hp >= (i + 1) * 2 ? 'ui_heart_full' : p.hp >= i * 2 + 1 ? 'ui_heart_half' : 'ui_heart_empty';
      sp.draw(ctx, key, x + 4, cy);
      x += HEART_STEP;
    }
    if (p.shield > 0) {
      sp.draw(ctx, 'ui_shield', x + 5, cy);
      text(ctx, String(p.shield), x + 11, 4, { color: UI_COLORS.shield });
      x += 22;
    }

    const lx = Math.max(x + 8, 220);
    text(ctx, `Lv${p.level}`, lx, 4);
    const ratio = p.xpToNext > 0 ? Math.min(1, p.xp / p.xpToNext) : 0;
    PixelRenderer.bar(ctx, lx + 32, 6, 76, 8, ratio, UI_COLORS.xp, UI_COLORS.xpBack);

    // 金币：让开右上角的暂停按钮
    const goldText = String(p.gold);
    const right = LOGICAL_W - 40;
    text(ctx, goldText, right, 4, { align: 'right', color: UI_COLORS.gold });
    sp.draw(ctx, 'ui_coin', right - PixelFont.measure(goldText) - 9, cy);
  }

  private drawItemsTouch(ctx: CanvasRenderingContext2D): void {
    const items = this.world.items.items;
    const sp = this.world.sprites;
    for (let i = 0; i < items.length && i < MAX_ITEM_ICONS; i++) {
      sp.draw(ctx, `item_${items[i].id}`, 4 + (i % 3) * 14 + 6, 80 + Math.floor(i / 3) * 14 + 6);
    }
  }

  private drawEquipmentTouch(ctx: CanvasRenderingContext2D): void {
    const p = this.world.player;
    const x = LOGICAL_W - SLOT - 4;
    let y = 34; // 避开右上角暂停按钮
    this.drawSlot(ctx, p.weapons[0], x, y, p.activeWeapon === 0, 'ui_sword');
    y += SLOT_STEP;
    this.drawSlot(ctx, p.weapons[1], x, y, p.activeWeapon === 1, 'ui_sword');
    y += SLOT_STEP;
    this.drawSlot(ctx, p.armor, x, y, false, 'ui_def');
    y += SLOT_STEP;
    this.drawSlot(ctx, p.accessories[0], x, y, false, 'ui_star');
    y += SLOT_STEP;
    this.drawSlot(ctx, p.accessories[1], x, y, false, 'ui_star');
  }

  private drawWeaponBarTouch(ctx: CanvasRenderingContext2D): void {
    const w = this.world;
    const p = w.player;
    const sp = w.sprites;
    const x = Math.floor((LOGICAL_W - 200) / 2);
    const y = 24;
    panel(ctx, x, y, 200, 24, { fill: Palette.ink, border: Palette.gray1 });

    const inst = p.weapon;
    const def = inst && inst.kind ? WEAPON_DEFS[inst.kind] : null;
    if (def && inst) {
      const ax = WEAPON_ANCHOR_X[inst.kind ?? ''] ?? 8;
      sp.draw(ctx, def.sprite, x + 4 + ax, y + 12);
      const dmg = Math.max(1, Math.round(p.stats.attack * def.damage));
      text(ctx, `${def.name} 攻${dmg}`, x + 28, y + 3);
      PixelRenderer.fillRect(ctx, x + 28, y + 18, 120, 3, Palette.gray1);
      PixelRenderer.fillRect(ctx, x + 28, y + 18, Math.round(120 * w.weapons.cooldownRatio()), 3, UI_COLORS.accent);
    } else {
      text(ctx, '空手', x + 28, y + 4, { color: UI_COLORS.textDim });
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
      fill: hovered ? Palette.gray1 : Palette.ink,
      border: hovered ? UI_COLORS.accent : Palette.gray1,
    });
    this.world.sprites.draw(ctx, 'ui_bag', BAG_BTN.x + 10, BAG_BTN.y + 8);
    text(ctx, '背包', BAG_BTN.x + 18, BAG_BTN.y + 2, { color: hovered ? UI_COLORS.accent : UI_COLORS.textDim });
  }

  // ============================================================
  // 交互提示 / Boss 血条
  // ============================================================

  private drawPrompt(ctx: CanvasRenderingContext2D, touch: boolean): void {
    const focus = this.world.focus;
    if (!focus) return;
    const label = touch ? focus.prompt : `[E] ${focus.prompt}`;
    const w = PixelFont.measure(label) + 12;
    const x = Math.floor((LOGICAL_W - w) / 2);
    const y = touch ? 316 : 262;
    panel(ctx, x, y, w, 18, { fill: Palette.ink, border: UI_COLORS.accent });
    text(ctx, label, x + 6, y + 3);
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
    const name = 'bossDef' in boss ? (boss as unknown as { bossDef: { name: string } }).bossDef.name : boss.def.name;
    // 触摸模式下武器栏在顶部居中（24..48），Boss 血条要让到它下面
    const y = touch ? 54 : 28;
    text(ctx, name, LOGICAL_W / 2, y, { align: 'center', color: Palette.purple5 });
    PixelRenderer.bar(ctx, 220, y + 14, 200, 7, Math.max(0, boss.hp / boss.maxHp), UI_COLORS.hp, UI_COLORS.hpBack);
    // 阶段刻度：在 Boss 血条上标出阶段切换的血量阈值
    const def = (boss as unknown as { bossDef?: { phases?: { hpThreshold: number }[] } }).bossDef;
    if (def && def.phases) {
      for (let i = 1; i < def.phases.length; i++) {
        const tx = 220 + Math.round(200 * Math.min(1, def.phases[i].hpThreshold));
        PixelRenderer.fillRect(ctx, tx, y + 14, 1, 7, Palette.black);
        PixelRenderer.fillRect(ctx, tx, y + 13, 1, 1, UI_COLORS.accent);
      }
    }
  }
}
