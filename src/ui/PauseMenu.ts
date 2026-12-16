/**
 * 暂停界面：继续、设置、操作说明、重新开始、返回主菜单。
 * 半透明遮罩下保留地牢场景氛围；石板面板 + 标题栏 + 石质金边按钮。
 */
import { LOGICAL_H, LOGICAL_W } from '../core/contracts';
import type { IInput, IScreen, IWorld } from '../core/contracts';
import { Palette } from '../renderer/Palette';
import { PixelFont } from '../renderer/PixelFont';
import { PixelRenderer } from '../renderer/PixelRenderer';
import { MenuList } from './MenuList';
import { THEME } from './theme';
import { dim, panel, text } from './UIKit';

const PANEL_W = 240;
const PANEL_H = 232;

export class PauseMenu implements IScreen {
  private readonly list: MenuList;

  constructor(private readonly world: IWorld, private readonly input: IInput) {
    this.list = new MenuList(world);
    // 列表几何保持不变（首项中心 y=119，第二项「游戏设置」中心 y=151 → 屏幕 (640,302)）
    this.list.layout((LOGICAL_W - 180) / 2, (LOGICAL_H - PANEL_H) / 2 + 42, 180, 26, 6);
    this.list.setItems([
      { label: '继续游戏', primary: true, action: () => this.world.events.emit('cmd:resume') },
      { label: '游戏设置', action: () => this.world.events.emit('cmd:settings') },
      { label: '操作说明', action: () => this.world.events.emit('cmd:help') },
      { label: '重新开始', danger: true, action: () => this.world.events.emit('cmd:restart') },
      { label: '返回主菜单', action: () => this.world.events.emit('cmd:toMenu') },
    ]);
  }

  onShow(): void {
    this.world.audio.music('none');
  }

  /** 输入与绘制都在 render() 里完成（即时模式） */
  update(): void {}

  render(ctx: CanvasRenderingContext2D): void {
    dim(ctx, 0.62);
    const x = Math.floor((LOGICAL_W - PANEL_W) / 2);
    const y = Math.floor((LOGICAL_H - PANEL_H) / 2);
    panel(ctx, x, y, PANEL_W, PANEL_H);
    // 标题栏
    PixelRenderer.fillRect(ctx, x + 1, y + 1, PANEL_W - 2, 34, THEME.panelRaised);
    PixelRenderer.fillRect(ctx, x + 2, y + 2, PANEL_W - 4, 1, '#463c5c');
    PixelRenderer.fillRect(ctx, x + 2, y + 35, PANEL_W - 4, 1, THEME.border);
    PixelRenderer.fillRect(ctx, x + 2, y + 36, PANEL_W - 4, 1, '#0d0b14');
    // 两侧小装饰
    this.world.sprites.draw(ctx, 'ui_gear', x + 22, y + 18);
    this.world.sprites.draw(ctx, 'ui_gear', x + PANEL_W - 22, y + 18);
    PixelFont.draw(ctx, '暂 停', LOGICAL_W / 2 + 2, y + 8, { color: Palette.brown1, align: 'center', scale: 2 });
    PixelFont.draw(ctx, '暂 停', LOGICAL_W / 2, y + 6, { color: THEME.accent, align: 'center', scale: 2 });
    this.list.run(ctx, this.input);
    // 底部提示
    text(ctx, 'Esc 继续游戏', LOGICAL_W / 2, y + PANEL_H - 20, { align: 'center', color: THEME.textMuted });
    if (this.input.state.cancel) this.world.events.emit('cmd:resume');
  }
}
