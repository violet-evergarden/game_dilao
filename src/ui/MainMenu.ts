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
import { divider, panel, text } from './UIKit';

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

  constructor(private readonly world: IWorld, private readonly input: IInput) {
    this.list = new MenuList(world);
    // 按钮几何保持不变（自动化测试与既有手感依赖这些位置）
    this.list.layout(230, 138, 180, 24, 5);
  }

  onShow(): void {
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
    ]);
  }

  update(dt: number): void {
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

    // ---- 标题 ----
    ctx.globalAlpha = 0.55;
    PixelRenderer.fillRect(ctx, 0, 22, LOGICAL_W, 72, '#06050a');
    ctx.globalAlpha = 1;
    PixelFont.draw(ctx, '深渊地牢', LOGICAL_W / 2 + 4, 36, { color: Palette.red1, align: 'center', scale: 5 });
    PixelFont.draw(ctx, '深渊地牢', LOGICAL_W / 2 + 2, 34, { color: Palette.black, align: 'center', scale: 5 });
    PixelFont.draw(ctx, '深渊地牢', LOGICAL_W / 2, 31, { color: Palette.gold4, align: 'center', scale: 5 });
    PixelFont.draw(ctx, '深渊地牢', LOGICAL_W / 2, 32, { color: THEME.accent, align: 'center', scale: 5 });
    divider(ctx, 150, 100, 340);
    // 副标题（两侧骷髅装饰）
    sp.draw(ctx, 'ui_skull', LOGICAL_W / 2 - 92, 112);
    sp.draw(ctx, 'ui_skull', LOGICAL_W / 2 + 92, 112);
    text(ctx, '像 素 地 牢 冒 险', LOGICAL_W / 2, 106, { align: 'center', color: THEME.textDim });

    // ---- 菜单按钮 ----
    this.list.run(ctx, this.input);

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
}
