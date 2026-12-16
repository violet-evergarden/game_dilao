/**
 * 失败 / 胜利界面：显示本局统计（到达层数、等级、击杀、金币、用时、灵魂结晶），
 * 提供「再来一局」与「返回主菜单」。失败为暗红低沉风格，胜利为金色高光风格。
 */
import { LOGICAL_H, LOGICAL_W } from '../core/contracts';
import type { IInput, IScreen, IWorld } from '../core/contracts';
import { Palette } from '../renderer/Palette';
import { PixelRenderer } from '../renderer/PixelRenderer';
import { MenuList } from './MenuList';
import { THEME } from './theme';
import { dim, panel, text, titleText } from './UIKit';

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
    // 按钮几何保持不变：「再来一局」中心逻辑 (320,239) → 屏幕 (640,478)
    this.list.layout((LOGICAL_W - 200) / 2, (LOGICAL_H - PANEL_H) / 2 + 182, 200, 26, 8);
    this.list.setItems([
      { label: '再来一局', primary: true, action: () => this.world.events.emit('cmd:restart') },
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
    const w = this.world;
    const t = w.time.elapsed;
    dim(ctx, 0.74);
    const x = Math.floor((LOGICAL_W - PANEL_W) / 2);
    const y = Math.floor((LOGICAL_H - PANEL_H) / 2);

    // 背景装饰：胜利时面板两侧闪烁金星，失败时上方飘落灰烬
    if (this.victory) {
      for (let i = 0; i < 10; i++) {
        const a = t * 0.6 + i * 0.63;
        const rx = LOGICAL_W / 2 + Math.cos(a) * (190 + (i % 3) * 16);
        const ry = 150 + Math.sin(a * 1.3 + i) * (110 + (i % 2) * 12);
        const blink = (Math.floor(t * 5 + i * 3) % 3) === 0;
        if (!blink) continue;
        ctx.fillStyle = i % 2 === 0 ? Palette.gold3 : Palette.gold4;
        ctx.fillRect(Math.round(rx), Math.round(ry), 2, 2);
      }
      w.sprites.draw(ctx, 'ui_star', x - 6, y + 10, { scale: 2 });
      w.sprites.draw(ctx, 'ui_star', x + PANEL_W + 6, y + 10, { scale: 2 });
    } else {
      for (let i = 0; i < 8; i++) {
        const life = ((t * 0.1 + i * 0.37) % 1 + 1) % 1;
        const ex = x - 20 + ((i * 41) % (PANEL_W + 40)) + Math.sin(t + i) * 6;
        const ey = y - 10 + life * (PANEL_H + 20);
        ctx.globalAlpha = 0.35 * (1 - life);
        ctx.fillStyle = Palette.gray2;
        ctx.fillRect(Math.round(ex), Math.round(ey), 1, 1);
      }
      ctx.globalAlpha = 1;
      w.sprites.draw(ctx, 'ui_skull', x - 2, y + 14, { scale: 2 });
      w.sprites.draw(ctx, 'ui_skull', x + PANEL_W + 2, y + 14, { scale: 2 });
    }

    panel(ctx, x, y, PANEL_W, PANEL_H);
    // 标题栏
    PixelRenderer.fillRect(ctx, x + 1, y + 1, PANEL_W - 2, 54, this.victory ? '#2c2418' : '#2a161c');
    PixelRenderer.fillRect(ctx, x + 2, y + 2, PANEL_W - 4, 1, this.victory ? Palette.gold2 : Palette.red2);
    PixelRenderer.fillRect(ctx, x + 2, y + 55, PANEL_W - 4, 1, THEME.border);
    PixelRenderer.fillRect(ctx, x + 2, y + 56, PANEL_W - 4, 1, '#0d0b14');

    const title = this.victory ? '深渊已被征服' : '你倒下了';
    titleText(ctx, title, LOGICAL_W / 2, y + 12, { align: 'center', color: this.victory ? THEME.accent : Palette.red3 });
    text(ctx, this.victory ? '你带着宝藏回到了地面' : '地牢吞没了又一位冒险者', LOGICAL_W / 2, y + 40, {
      align: 'center',
      color: this.victory ? Palette.gold4 : THEME.textDim,
    });

    // 统计行（最后一行「灵魂结晶」紫色高亮）
    for (let i = 0; i < this.lines.length; i++) {
      const ly = y + 70 + i * 17;
      const last = i === this.lines.length - 1;
      if (last) {
        ctx.globalAlpha = 0.55;
        PixelRenderer.fillRect(ctx, x + 44, ly - 2, PANEL_W - 88, 15, '#2a1d3f');
        ctx.globalAlpha = 1;
        PixelRenderer.fillRect(ctx, x + 44, ly - 2, 2, 15, THEME.mana);
      }
      text(ctx, this.lines[i][0], x + 58, ly, { color: last ? THEME.mana : THEME.textDim });
      text(ctx, this.lines[i][1], x + PANEL_W - 58, ly, { align: 'right', color: last ? THEME.soul : THEME.text });
    }
    PixelRenderer.fillRect(ctx, x + 44, y + 172, PANEL_W - 88, 1, '#2a2436');

    this.list.run(ctx, this.input);
  }
}
