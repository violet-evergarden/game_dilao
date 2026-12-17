/**
 * 主菜单（逻辑画布 640×360）：
 * 地牢主题背景（石墙、火把、地板、站场角色与飘升火星）+ 醒目的立体标题 +
 * 石质金边菜单按钮（继续冒险带存档状态标签）+ 底部最佳纪录 / 灵魂结晶铭牌。
 */
import { LOGICAL_H, LOGICAL_W, TILE } from '../core/contracts';
import type { AnimState, IInput, IScreen, IWorld } from '../core/contracts';
import { Palette } from '../renderer/Palette';
import { PixelFont } from '../renderer/PixelFont';
import { PixelRenderer } from '../renderer/PixelRenderer';
import { MenuList } from './MenuList';
import { THEME } from './theme';
import { button, divider, panel, pointer, text } from './UIKit';
import { ACHIEVEMENTS, CODEX_ENTRIES } from '../systems/CodexSystem';
import type { CodexEntry, CodexKind } from '../systems/CodexSystem';

/** 背景里站场的角色（主角用正面高清精灵） */
const ACTORS = ['player_front', 'slime', 'ghost', 'guard'];
/** 站位（逻辑 x）：左右各两个，避开中间的按钮 */
const ACTOR_X = [104, 176, 464, 536];
/** 地板区域顶部 y */
const FLOOR_Y = 280;
/** 菜单上方石墙的顶部 y */
const WALL_Y = 84;
/** 飘升火星数量 */
const EMBERS = 10;

export class MainMenu implements IScreen {
  private readonly list: MenuList;
  private readonly anims: AnimState[] = ACTORS.map((_, i) => ({
    name: i === 0 ? 'walk' : 'idle',
    frame: 0,
    t: 0,
    done: false,
  }));
  private bestText = '';
  private soulsText = '';
  private hasSave = false;
  private saveText = '';
  /** 入场动画计时（秒）：标题滑入 / 徽记淡入（第 8 批 U1） */
  private enterT = 0;
  /** 制作人员浮层是否打开 */
  private credits = false;
  /** 图鉴 / 成就浮层（第 8 批 F1）：null = 未打开 */
  private codexOpen: 'codex' | 'ach' | null = null;
  /** 图鉴当前页签与选中的条目下标 */
  private codexTab: CodexKind | 'ach' = 'monster';
  private codexSel = 0;

  constructor(private readonly world: IWorld, private readonly input: IInput) {
    this.list = new MenuList(world);
    // 按钮几何保持不变（自动化测试与既有手感依赖这些位置）
    this.list.layout(230, 138, 180, 24, 5);
  }

  onShow(): void {
    this.enterT = 0;
    this.credits = false;
    this.codexOpen = null;
    this.codexTab = 'monster';
    this.codexSel = 0;
    const save = this.world.save;
    this.hasSave = save.hasSave();
    this.saveText = '';
    if (this.hasSave) {
      const data = save.read();
      if (data) this.saveText = `第${data.floor}层 · Lv${data.player.level}`;
    }
    const best = save.readBest();
    this.bestText = best.floor > 0 ? `最佳纪录：第 ${best.floor} 层 · Lv${best.level} · 击杀 ${best.kills}${best.victory ? ' · 已通关' : ''}` : '尚无纪录';
    this.soulsText = `灵魂结晶：${this.world.meta.read().souls}`;
    this.list.setItems([
      { label: '继续冒险', disabled: !this.hasSave, action: () => this.world.events.emit('cmd:continue') },
      { label: '新的冒险', primary: true, action: () => this.world.events.emit('cmd:newGame') },
      { label: '灵魂祭坛', action: () => this.world.events.emit('cmd:meta') },
      { label: '游戏设置', action: () => this.world.events.emit('cmd:settings') },
      { label: '操作说明', action: () => this.world.events.emit('cmd:help') },
      { label: '制作人员', action: () => { this.credits = true; } },
    ]);
    // 说明：F1 图鉴 / 成就、F3 选择存档 的主菜单入口将在后续批次接入本列表下方预留的次级按钮区
  }

  update(dt: number): void {
    this.enterT = Math.min(2, this.enterT + dt);
    for (let i = 0; i < this.anims.length; i++) this.world.anim.update(this.anims[i], dt);
  }

  render(ctx: CanvasRenderingContext2D): void {
    const w = this.world;
    const sp = w.sprites;
    const cols = LOGICAL_W / TILE;
    const t = w.time.elapsed;

    // ---- 背景：深邃的地牢底层 ----
    ctx.fillStyle = THEME.bgDeep;
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

    // 上方石墙（压暗，只留纹理层次）
    const wallRows = Math.ceil((FLOOR_Y - WALL_Y) / TILE);
    ctx.globalAlpha = 0.5;
    for (let ty = 0; ty < wallRows; ty++) {
      for (let tx = 0; tx < cols; tx++) {
        sp.draw(ctx, (tx + ty) % 3 === 0 ? 'wall_1_face' : 'wall_1_top', tx * TILE + 8, WALL_Y + ty * TILE + 8);
      }
    }
    ctx.globalAlpha = 1;
    // 石墙上的暗色渐隐条（顶部融入黑暗）
    for (let i = 0; i < 6; i++) {
      ctx.globalAlpha = 0.16 - i * 0.025;
      ctx.fillStyle = '#06050a';
      ctx.fillRect(0, WALL_Y + i * 6, LOGICAL_W, 6);
    }
    ctx.globalAlpha = 1;

    // 地板
    const rows = Math.ceil((LOGICAL_H - FLOOR_Y) / TILE) + 1;
    for (let ty = 0; ty < rows; ty++) {
      for (let tx = 0; tx < cols; tx++) {
        const v = (tx * 7 + ty * 13) % 4;
        sp.draw(ctx, `floor_1_${v}`, tx * TILE + 8, FLOOR_Y + ty * TILE + 8);
      }
    }
    for (let tx = 0; tx < cols; tx++) {
      sp.draw(ctx, 'wall_1_face', tx * TILE + 8, FLOOR_Y - 8);
    }
    // 压暗地面场景，让标题和按钮更突出
    ctx.globalAlpha = 0.4;
    ctx.fillStyle = '#06050a';
    ctx.fillRect(0, FLOOR_Y, LOGICAL_W, LOGICAL_H - FLOOR_Y);
    ctx.globalAlpha = 1;

    // 左右两座壁挂火把 + 暖色光晕
    for (const fx of [150, 490]) {
      const g = ctx.createRadialGradient(fx, FLOOR_Y - 22, 2, fx, FLOOR_Y - 22, 78);
      g.addColorStop(0, 'rgba(247,168,59,0.30)');
      g.addColorStop(0.5, 'rgba(224,122,47,0.10)');
      g.addColorStop(1, 'rgba(224,122,47,0)');
      ctx.fillStyle = g;
      ctx.fillRect(fx - 80, FLOOR_Y - 104, 160, 160);
      sp.draw(ctx, `torch#${Math.floor(t * 6 + fx) % 3}`, fx, FLOOR_Y - 14, { scale: 2 });
    }

    // 站场角色
    for (let i = 0; i < ACTORS.length; i++) {
      const x = ACTOR_X[i];
      const bob = i === 0 ? 0 : Math.round(Math.sin(t * 2 + i) * 1);
      const ay = (i === 0 ? FLOOR_Y + 24 : FLOOR_Y + 20) + bob;
      PixelRenderer.shadow(ctx, x, ay, i === 0 ? 18 : 14);
      sp.drawAnim(ctx, ACTORS[i], this.anims[i], x, ay, { flipX: i >= 2 });
    }

    // 飘升的火星
    for (let i = 0; i < EMBERS; i++) {
      const life = ((t * (0.12 + (i % 3) * 0.04) + i * 0.37) % 1 + 1) % 1;
      const ex = 150 + ((i * 97) % 340) + Math.sin(t * 1.3 + i * 2.1) * 10;
      const ey = 250 - life * 130;
      ctx.globalAlpha = Math.max(0, 0.75 * (1 - life)) * (0.5 + 0.5 * Math.sin(t * 3 + i * 5.3));
      ctx.fillStyle = i % 3 === 0 ? Palette.yellow3 : Palette.orange2;
      ctx.fillRect(Math.round(ex), Math.round(ey), 1, 1);
    }
    ctx.globalAlpha = 1;

    // ---- 标题（入场滑入 + 两侧纹章徽记 + 流光星点，第 8 批 U1） ----
    const enter = Math.min(1, this.enterT / 0.55);
    const ease = 1 - (1 - enter) * (1 - enter);
    const ty = Math.round((1 - ease) * -28);
    ctx.globalAlpha = 0.55 * ease;
    PixelRenderer.fillRect(ctx, 0, 22, LOGICAL_W, 72, '#06050a');
    ctx.globalAlpha = ease;
    // 两侧金冠盾徽（轻微上下浮动）
    const crestBob = Math.round(Math.sin(t * 2.2) * 1.5);
    sp.draw(ctx, 'ui_crest', LOGICAL_W / 2 - 154, 54 + ty + crestBob, { scale: 2 });
    sp.draw(ctx, 'ui_crest', LOGICAL_W / 2 + 154, 54 + ty - crestBob, { scale: 2 });
    // 徽记旁的小星点
    const tw = Math.floor(t * 3) % 2 === 0 ? 1 : 0;
    ctx.fillStyle = Palette.gold4;
    ctx.fillRect(LOGICAL_W / 2 - 170, 44 + ty + tw, 2, 2);
    ctx.fillRect(LOGICAL_W / 2 + 168, 44 + ty + (1 - tw), 2, 2);
    PixelFont.draw(ctx, '深渊地牢', LOGICAL_W / 2 + 4, 36 + ty, { color: Palette.red1, align: 'center', scale: 5 });
    PixelFont.draw(ctx, '深渊地牢', LOGICAL_W / 2 + 2, 34 + ty, { color: Palette.black, align: 'center', scale: 5 });
    PixelFont.draw(ctx, '深渊地牢', LOGICAL_W / 2, 31 + ty, { color: Palette.gold4, align: 'center', scale: 5 });
    PixelFont.draw(ctx, '深渊地牢', LOGICAL_W / 2, 32 + ty, { color: THEME.accent, align: 'center', scale: 5 });
    // 标题流光：每 3.2 秒一颗十字星点沿标题上缘划过
    const sweep = (t % 3.2) / 3.2;
    if (sweep < 0.4 && enter >= 1) {
      const k = sweep / 0.4;
      const sx = Math.round(196 + k * 250);
      const syy = 40 + Math.round(Math.sin(k * Math.PI) * 10);
      ctx.fillStyle = Palette.gold4;
      ctx.fillRect(sx, syy, 2, 2);
      ctx.fillRect(sx - 2, syy + 1, 6, 1);
      ctx.fillRect(sx + 1, syy - 2, 1, 6);
    }
    ctx.globalAlpha = ease;
    divider(ctx, 150, 100, 340);
    // 副标题（两侧骷髅装饰）
    const sy = ty * 0.4;
    sp.draw(ctx, 'ui_skull', LOGICAL_W / 2 - 92, 112 + sy);
    sp.draw(ctx, 'ui_skull', LOGICAL_W / 2 + 92, 112 + sy);
    text(ctx, '像 素 地 牢 冒 险', LOGICAL_W / 2, 106 + sy, { align: 'center', color: THEME.textDim });
    ctx.globalAlpha = 1;

    // 浮层打开时接管输入与绘制
    if (this.credits) {
      this.drawCredits(ctx);
      return;
    }
    if (this.codexOpen) {
      this.drawCodex(ctx);
      return;
    }

    // ---- 菜单按钮 ----
    this.list.run(ctx, this.input);

    // 右下角图鉴 / 成就按钮（第 8 批 F1，位于底部铭牌右侧，不占用主菜单列表几何）
    const cp = pointer(this.input);
    if (button(ctx, cp, 476, 326, 48, 18, '图鉴', { compact: true })) {
      this.codexOpen = 'codex';
      this.codexTab = 'monster';
      this.codexSel = 0;
      this.world.audio.play('uiOk');
      this.input.consumeEdges();
      return;
    }
    if (button(ctx, cp, 528, 326, 48, 18, '成就', { compact: true })) {
      this.codexOpen = 'ach';
      this.codexTab = 'ach';
      this.world.audio.play('uiOk');
      this.input.consumeEdges();
      return;
    }

    // 存档状态标签（有存档时显示在「继续冒险」右侧）
    if (this.hasSave && this.saveText) {
      const tw = PixelFont.measure(this.saveText) + 14;
      panel(ctx, 416, 142, tw, 16, { fill: THEME.panelDeep, border: THEME.borderBright, corners: false, shadow: false });
      ctx.fillStyle = THEME.good;
      ctx.fillRect(420, 148, 3, 3);
      text(ctx, this.saveText, 426, 144, { color: THEME.good });
    }

    // ---- 底部铭牌：最佳纪录 + 灵魂结晶 ----
    panel(ctx, 170, 318, 300, 34, { fill: '#14101c', border: THEME.border, corners: false });
    text(ctx, this.bestText, LOGICAL_W / 2, 322, { align: 'center', color: THEME.textDim });
    sp.draw(ctx, 'ui_star', LOGICAL_W / 2 - PixelFont.measure(this.soulsText) / 2 - 10, 342);
    text(ctx, this.soulsText, LOGICAL_W / 2, 336, { align: 'center', color: THEME.mana });
    sp.draw(ctx, 'ui_star', LOGICAL_W / 2 + PixelFont.measure(this.soulsText) / 2 + 10, 342);

    // 操作提示
    if (this.input.isTouch) {
      text(ctx, '点击按钮开始冒险', LOGICAL_W / 2, 122, { align: 'center', color: THEME.textMuted });
    } else {
      text(ctx, '↑↓ 选择 · 回车确认', 8, 346, { color: THEME.textMuted });
      text(ctx, 'v0.3 · Three.js', LOGICAL_W - 8, 346, { align: 'right', color: '#5a5670' });
    }
  }
  /** 制作人员浮层（第 8 批 U1）：Esc / 回车 / 返回按钮关闭 */
  private drawCredits(ctx: CanvasRenderingContext2D): void {
    const p = pointer(this.input);
    const w = 384;
    const h = 236;
    const x = Math.floor((LOGICAL_W - w) / 2);
    const y = Math.floor((LOGICAL_H - h) / 2);
    ctx.globalAlpha = 0.66;
    ctx.fillStyle = '#06050a';
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
    ctx.globalAlpha = 1;
    panel(ctx, x, y, w, h);
    PixelRenderer.fillRect(ctx, x + 1, y + 1, w - 2, 28, THEME.panelRaised);
    PixelRenderer.fillRect(ctx, x + 2, y + 2, w - 4, 1, '#463c5c');
    PixelRenderer.fillRect(ctx, x + 2, y + 29, w - 4, 1, THEME.border);
    PixelRenderer.fillRect(ctx, x + 2, y + 30, w - 4, 1, '#0d0b14');
    PixelFont.draw(ctx, '制作人员', LOGICAL_W / 2 + 2, y + 6, { color: Palette.brown1, align: 'center', scale: 2 });
    PixelFont.draw(ctx, '制作人员', LOGICAL_W / 2, y + 4, { color: THEME.accent, align: 'center', scale: 2 });
    const lines: [string, string][] = [
      ['作品', '深渊地牢 · 像素地牢冒险'],
      ['制作', '设计 · 程序 · 美术 · 音频均由代码生成'],
      ['世界渲染', 'Canvas 2D + Three.js 正交像素层'],
      ['界面与文字', '自绘像素 UI + 系统字体二值化像素字'],
      ['灵感来源', '经典 2D 像素 Roguelike 地牢游戏'],
      ['致谢', '每一位踏入深渊的冒险者'],
    ];
    for (let i = 0; i < lines.length; i++) {
      const ly = y + 44 + i * 23;
      text(ctx, lines[i][0], x + 22, ly, { color: THEME.textMuted });
      text(ctx, lines[i][1], x + 152, ly, { color: THEME.text });
    }
    PixelRenderer.fillRect(ctx, x + 18, y + h - 48, w - 36, 1, '#2a2436');
    if (button(ctx, p, LOGICAL_W / 2 - 45, y + h - 38, 90, 22, '返回', { primary: true }) || this.input.state.cancel || this.input.state.confirm) {
      this.credits = false;
      this.input.consumeEdges();
    }
  }

  /** 图鉴 / 成就浮层（第 8 批 F1）：六个页签，未解锁条目显示剪影与 ??? */
  private drawCodex(ctx: CanvasRenderingContext2D): void {
    const p = pointer(this.input);
    const codex = this.world.codex;
    const w = 470;
    const h = 286;
    const x = Math.floor((LOGICAL_W - w) / 2);
    const y = Math.floor((LOGICAL_H - h) / 2);
    ctx.globalAlpha = 0.66;
    ctx.fillStyle = '#06050a';
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
    ctx.globalAlpha = 1;
    panel(ctx, x, y, w, h);
    PixelRenderer.fillRect(ctx, x + 1, y + 1, w - 2, 28, THEME.panelRaised);
    PixelRenderer.fillRect(ctx, x + 2, y + 2, w - 4, 1, '#463c5c');
    PixelRenderer.fillRect(ctx, x + 2, y + 29, w - 4, 1, THEME.border);
    PixelRenderer.fillRect(ctx, x + 2, y + 30, w - 4, 1, '#0d0b14');
    const title = this.codexOpen === 'ach' ? '成就' : '图鉴';
    PixelFont.draw(ctx, title, LOGICAL_W / 2, y + 6, { color: THEME.accent, align: 'center', scale: 2 });

    // 页签
    const tabs: [CodexKind | 'ach', string][] = [
      ['monster', '怪物'],
      ['boss', '首领'],
      ['weapon', '武器'],
      ['item', '道具'],
      ['equipment', '装备'],
      ['ach', '成就'],
    ];
    for (let i = 0; i < tabs.length; i++) {
      if (button(ctx, p, x + 12 + i * 75, y + 34, 70, 18, tabs[i][1], { compact: true, selected: this.codexTab === tabs[i][0] })) {
        this.codexTab = tabs[i][0];
        this.codexSel = 0;
        this.world.audio.play('uiMove');
      }
    }
    const close = button(ctx, p, x + w - 58, y + 3, 52, 20, '关闭', { compact: true }) || this.input.state.cancel;
    if (close) {
      this.codexOpen = null;
      this.input.consumeEdges();
      return;
    }

    if (this.codexTab === 'ach') {
      // 成就列表：单列 12 行，左侧勾 / 叉，名称与说明
      for (let i = 0; i < ACHIEVEMENTS.length; i++) {
        const a = ACHIEVEMENTS[i];
        const got = codex.isAchievementUnlocked(a.id);
        const ly = y + 60 + i * 16;
        if (i % 2 === 0) {
          ctx.globalAlpha = 0.25;
          PixelRenderer.fillRect(ctx, x + 16, ly - 2, w - 32, 15, '#241f30');
          ctx.globalAlpha = 1;
        }
        this.world.sprites.draw(ctx, got ? 'ui_check' : 'ui_cross', x + 24, ly + 4);
        text(ctx, a.name, x + 38, ly, { color: got ? THEME.accent : THEME.textDim });
        text(ctx, a.desc, x + 152, ly, { color: got ? THEME.text : THEME.textMuted });
      }
      text(ctx, `已达成 ${codex.achievementsUnlocked()}/${codex.achievementsTotal()}`, x + w - 16, y + h - 18, { align: 'right', color: THEME.textDim });
      return;
    }

    // 图鉴条目：5 列网格，未解锁显示剪影 + ???
    const kind = this.codexTab;
    const list: CodexEntry[] = CODEX_ENTRIES.filter((e) => e.kind === kind);
    if (this.codexSel >= list.length) this.codexSel = Math.max(0, list.length - 1);
    const COLS = 5;
    const CW = 86;
    const CH = 28;
    for (let i = 0; i < list.length && i < COLS * 6; i++) {
      const e = list[i];
      const cx = x + 16 + (i % COLS) * CW;
      const cy = y + 58 + Math.floor(i / COLS) * CH;
      const got = codex.isUnlocked(e.key);
      const sel = i === this.codexSel;
      const hovered = p.x >= cx && p.x < cx + CW - 4 && p.y >= cy && p.y < cy + CH - 2;
      if (sel || hovered) {
        ctx.globalAlpha = sel ? 0.5 : 0.3;
        PixelRenderer.fillRect(ctx, cx, cy, CW - 4, CH - 2, '#2a2438');
        ctx.globalAlpha = 1;
      }
      ctx.globalAlpha = got ? 1 : 0.22;
      this.world.sprites.draw(ctx, e.sprite, cx + 10, cy + 12, { scale: 1 });
      ctx.globalAlpha = 1;
      text(ctx, got ? e.name : '???', cx + 22, cy + 8, { color: got ? (sel ? THEME.accent : THEME.text) : THEME.textMuted });
      if (hovered && p.pressed) this.codexSel = i;
    }
    // 底部详情条
    PixelRenderer.fillRect(ctx, x + 14, y + h - 46, w - 28, 1, '#2a2436');
    const cur = list[this.codexSel];
    if (cur) {
      const got = codex.isUnlocked(cur.key);
      text(ctx, got ? cur.name : '???', x + 18, y + h - 40, { color: got ? THEME.accent : THEME.textMuted });
      const desc = got ? cur.desc : '尚未发现——在冒险中遇见或获得它即可解锁这条图鉴。';
      const line1 = desc.length > 40 ? desc.slice(0, 40) : desc;
      text(ctx, line1, x + 18, y + h - 26, { color: got ? THEME.text : THEME.textMuted });
      if (desc.length > 40) text(ctx, desc.slice(40, 80), x + 18, y + h - 14, { color: got ? THEME.text : THEME.textMuted });
    }
    text(ctx, `已解锁 ${codex.unlockedCount()}/${codex.totalCount()}`, x + w - 66, y + 10, { align: 'right', color: THEME.textMuted });
  }

}
