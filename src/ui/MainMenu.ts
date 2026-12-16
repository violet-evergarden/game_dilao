/**
 * 主菜单（逻辑画布 640×360）：标题、背景小场景、继续 / 新游戏 / 设置 / 操作说明、最佳纪录。
 */
import { LOGICAL_H, LOGICAL_W, TILE } from '../core/contracts';
import type { AnimState, IInput, IScreen, IWorld } from '../core/contracts';
import { Palette, UI_COLORS } from '../renderer/Palette';
import { PixelFont } from '../renderer/PixelFont';
import { MenuList } from './MenuList';
import { text } from './UIKit';

/** 背景里站场的角色 */
const ACTORS = ['player', 'slime', 'ghost', 'guard'];
/** 站位（逻辑 x）：左右各两个，避开中间的按钮 */
const ACTOR_X = [104, 176, 464, 536];
/** 地板区域顶部 y */
const FLOOR_Y = 280;

export class MainMenu implements IScreen {
  private readonly list: MenuList;
  private readonly anims: AnimState[] = ACTORS.map(() => ({ name: 'idle', frame: 0, t: 0, done: false }));
  private bestText = '';
  private soulsText = '';
  private hasSave = false;

  constructor(private readonly world: IWorld, private readonly input: IInput) {
    this.list = new MenuList(world);
    this.list.layout(230, 138, 180, 24, 5);
  }

  onShow(): void {
    const save = this.world.save;
    this.hasSave = save.hasSave();
    const best = save.readBest();
    this.bestText = best.floor > 0 ? `最佳纪录：第 ${best.floor} 层 · Lv${best.level} · 击杀 ${best.kills}${best.victory ? ' · 已通关' : ''}` : '尚无纪录';
    this.soulsText = `灵魂结晶：${this.world.meta.read().souls}`;
    this.list.setItems([
      { label: '继续冒险', disabled: !this.hasSave, action: () => this.world.events.emit('cmd:continue') },
      { label: '新的冒险', action: () => this.world.events.emit('cmd:newGame') },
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

    // 背景：纯黑 + 下半部分的地板与墙
    ctx.fillStyle = Palette.black;
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
    const rows = Math.ceil((LOGICAL_H - FLOOR_Y) / TILE) + 1;
    for (let ty = 0; ty < rows; ty++) {
      for (let tx = 0; tx < cols; tx++) {
        const v = (tx * 7 + ty * 13) % 4;
        sp.draw(ctx, `floor_1_${v}`, tx * TILE + 8, FLOOR_Y + ty * TILE + 8);
      }
    }
    for (let tx = 0; tx < cols; tx++) {
      sp.draw(ctx, 'wall_1_face', tx * TILE + 8, FLOOR_Y - 8);
      if (tx % 5 === 2) sp.draw(ctx, `torch#${Math.floor(w.time.elapsed * 6 + tx) % 3}`, tx * TILE + 8, FLOOR_Y - 9);
    }
    // 压暗背景，让标题和按钮更突出
    ctx.globalAlpha = 0.45;
    ctx.fillStyle = Palette.black;
    ctx.fillRect(0, FLOOR_Y - 16, LOGICAL_W, LOGICAL_H - FLOOR_Y + 16);
    ctx.globalAlpha = 1;

    // 角色站场
    const t = w.time.elapsed;
    for (let i = 0; i < ACTORS.length; i++) {
      const x = ACTOR_X[i];
      const bob = i === 0 ? 0 : Math.round(Math.sin(t * 2 + i) * 1);
      sp.drawAnim(ctx, ACTORS[i], this.anims[i], x, FLOOR_Y + 20 + bob, { flipX: i >= 2 });
    }

    // 标题
    PixelFont.draw(ctx, '深渊地牢', LOGICAL_W / 2 + 3, 34 + 3, { color: Palette.red1, align: 'center', scale: 5 });
    PixelFont.draw(ctx, '深渊地牢', LOGICAL_W / 2, 34, { color: UI_COLORS.accent, align: 'center', scale: 5, shadow: Palette.brown1 });
    text(ctx, '像素 Roguelike', LOGICAL_W / 2, 112, { align: 'center', color: UI_COLORS.textDim });

    this.list.run(ctx, this.input);

    text(ctx, this.bestText, LOGICAL_W / 2, 330, { align: 'center', color: UI_COLORS.textDim });
    text(ctx, this.soulsText, LOGICAL_W / 2, 344, { align: 'center', color: Palette.purple5 });
    if (this.input.isTouch) text(ctx, '点击按钮开始', LOGICAL_W / 2, 128, { align: 'center', color: Palette.gray2 });
  }
}
