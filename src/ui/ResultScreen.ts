/**
 * 失败 / 胜利界面：显示本局统计，提供"再来一局"与"返回主菜单"。
 */
import { LOGICAL_H, LOGICAL_W } from '../core/contracts';
import type { IInput, IScreen, IWorld } from '../core/contracts';
import { Palette, UI_COLORS } from '../renderer/Palette';
import { MenuList } from './MenuList';
import { dim, panel, text } from './UIKit';

const PANEL_W = 300;
const PANEL_H = 272;

export class ResultScreen implements IScreen {
  private readonly list: MenuList;
  private victory = false;
  /** 本局结算获得的灵魂结晶数量（由 Game 在进入结算前写入） */
  soulsGained = 0;
  private lines: [string, string][] = [];

  constructor(private readonly world: IWorld, private readonly input: IInput) {
    this.list = new MenuList(world);
    this.list.layout((LOGICAL_W - 200) / 2, (LOGICAL_H - PANEL_H) / 2 + 182, 200, 26, 8);
    this.list.setItems([
      { label: '再来一局', action: () => this.world.events.emit('cmd:restart') },
      { label: '返回主菜单', action: () => this.world.events.emit('cmd:toMenu') },
    ]);
  }

  onShow(): void {
    const w = this.world;
    const p = w.player;
    this.victory = w.state === 'victory';
    const t = Math.floor(w.time.elapsed);
    const mm = String(Math.floor(t / 60)).padStart(2, '0');
    const ss = String(t % 60).padStart(2, '0');
    this.lines = [
      ['到达层数', `第 ${w.floor} 层`],
      ['等级', `Lv ${p.level}`],
      ['击杀', String(w.stats.kills)],
      ['金币', String(p.gold)],
      ['用时', `${mm}:${ss}`],
      ['灵魂结晶', `+${this.soulsGained}`],
    ];
  }

  update(): void {}

  render(ctx: CanvasRenderingContext2D): void {
    dim(ctx, 0.7);
    const x = Math.floor((LOGICAL_W - PANEL_W) / 2);
    const y = Math.floor((LOGICAL_H - PANEL_H) / 2);
    panel(ctx, x, y, PANEL_W, PANEL_H);

    const title = this.victory ? '深渊已被征服' : '你倒下了';
    text(ctx, title, LOGICAL_W / 2, y + 16, { align: 'center', color: this.victory ? UI_COLORS.accent : Palette.red3, scale: 2 });
    text(ctx, this.victory ? '你带着宝藏回到了地面' : '地牢吞没了又一位冒险者', LOGICAL_W / 2, y + 46, { align: 'center', color: UI_COLORS.textDim });

    for (let i = 0; i < this.lines.length; i++) {
      const ly = y + 70 + i * 17;
      text(ctx, this.lines[i][0], x + 60, ly, { color: UI_COLORS.textDim });
      text(ctx, this.lines[i][1], x + PANEL_W - 60, ly, { align: 'right', color: UI_COLORS.text });
    }

    this.list.run(ctx, this.input);
  }
}
