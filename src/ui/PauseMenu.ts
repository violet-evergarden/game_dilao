/**
 * 暂停界面：继续、设置、操作说明、重新开始、返回主菜单。
 */
import { LOGICAL_H, LOGICAL_W } from '../core/contracts';
import type { IInput, IScreen, IWorld } from '../core/contracts';
import { UI_COLORS } from '../renderer/Palette';
import { MenuList } from './MenuList';
import { dim, panel, text } from './UIKit';

const PANEL_W = 240;
const PANEL_H = 232;

export class PauseMenu implements IScreen {
  private readonly list: MenuList;

  constructor(private readonly world: IWorld, private readonly input: IInput) {
    this.list = new MenuList(world);
    this.list.layout((LOGICAL_W - 180) / 2, (LOGICAL_H - PANEL_H) / 2 + 42, 180, 26, 6);
    this.list.setItems([
      { label: '继续游戏', action: () => this.world.events.emit('cmd:resume') },
      { label: '游戏设置', action: () => this.world.events.emit('cmd:settings') },
      { label: '操作说明', action: () => this.world.events.emit('cmd:help') },
      { label: '重新开始', action: () => this.world.events.emit('cmd:restart') },
      { label: '返回主菜单', action: () => this.world.events.emit('cmd:toMenu') },
    ]);
  }

  onShow(): void {
    this.world.audio.music('none');
  }

  /** 输入与绘制都在 render() 里完成（即时模式） */
  update(): void {}

  render(ctx: CanvasRenderingContext2D): void {
    dim(ctx, 0.6);
    const x = Math.floor((LOGICAL_W - PANEL_W) / 2);
    const y = Math.floor((LOGICAL_H - PANEL_H) / 2);
    panel(ctx, x, y, PANEL_W, PANEL_H);
    text(ctx, '暂停', LOGICAL_W / 2, y + 12, { align: 'center', color: UI_COLORS.accent, scale: 2 });
    this.list.run(ctx, this.input);
    if (this.input.state.cancel) this.world.events.emit('cmd:resume');
  }
}
