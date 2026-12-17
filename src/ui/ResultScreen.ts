/**
 * 失败 / 胜利界面：显示本局统计（到达层数、等级、用时、击杀、最高连击、Boss 击败、造成 / 承受伤害、金币、道具数、
 * 使用武器、获得道具、灵魂结晶），提供「再来一局」与「返回主菜单」。失败为暗红低沉风格，胜利为金色高光风格。
 */
import { LOGICAL_H, LOGICAL_W } from '../core/contracts';
import { ITEM_BY_ID } from '../data/items';
import { WEAPON_DEFS } from '../data/weapons';
import type { IInput, IScreen, IWorld } from '../core/contracts';
import { Palette } from '../renderer/Palette';
import { PixelRenderer } from '../renderer/PixelRenderer';
import { MenuList } from './MenuList';
import { THEME } from './theme';
import { dim, panel, text, titleText } from './UIKit';

const PANEL_W = 300;
/** 第 8 批 U7：面板加高以容纳扩展统计；按钮绝对位置保持不变（「再来一局」中心逻辑 320,239） */
const PANEL_H = 300;

export class ResultScreen implements IScreen {
  private readonly list: MenuList;
  private victory = false;
  /** 本局结算获得的灵魂结晶数量（由 Game 在进入结算前写入） */
  soulsGained = 0;
  /** 统计网格（2 列 × 5 行）：[标签, 数值] */
  private grid: [string, string][] = [];
  /** 底部两行：使用武器 / 获得道具 */
  private extra: [string, string][] = [];

  constructor(private readonly world: IWorld, private readonly input: IInput) {
    this.list = new MenuList(world);
    // 按钮几何保持不变：「再来一局」中心逻辑 (320,239) → 屏幕 (640,478)
    // PANEL_H 改为 300 后面板顶部上移 14px，列表偏移相应减 14 以保持按钮绝对位置不变
    this.list.layout((LOGICAL_W - 200) / 2, (LOGICAL_H - PANEL_H) / 2 + 196, 200, 26, 8);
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
    this.grid = [
      ['到达层数', `第 ${w.floor} 层`],
      ['等级', `Lv ${p.level}`],
      ['用时', `${mm}:${ss}`],
      ['击杀', String(w.stats.kills)],
      ['最高连击', `×${p.maxCombo}`],
      ['Boss 击败', String(w.stats.bossKills)],
      ['造成伤害', String(w.stats.damageDealt)],
      ['承受伤害', String(w.stats.damageTaken)],
      ['金币', String(p.gold)],
      ['道具', `${w.items.items.length} 种`],
    ];
    const weaponNames = p.weapons
      .filter((x): x is NonNullable<typeof x> => !!x && !!x.kind)
      .map((x) => (x.kind ? WEAPON_DEFS[x.kind]?.name ?? x.name : ''))
      .filter((s) => s.length > 0);
    const itemNames = w.items.items.map((s) => ITEM_BY_ID[s.id]?.name ?? s.id);
    const itemsText = itemNames.length === 0 ? '无' : itemNames.length <= 3 ? itemNames.join('、') : `${itemNames.slice(0, 3).join('、')} 等${itemNames.length}种`;
    this.extra = [
      ['使用武器', weaponNames.length > 0 ? weaponNames.join(' / ') : '空手'],
      ['获得道具', itemsText],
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

    // 统计网格：2 列 × 5 行（第 8 批 U7 结算扩展）
    const colL = x + 44;
    const colR = x + 158;
    const colW = 100;
    for (let i = 0; i < this.grid.length; i++) {
      const row = Math.floor(i / 2);
      const right = i % 2 === 1;
      const lx = right ? colR : colL;
      const ly = y + 64 + row * 14;
      if (row % 2 === 0) {
        ctx.globalAlpha = 0.28;
        PixelRenderer.fillRect(ctx, lx - 2, ly - 2, colW + 4, 13, '#241f30');
        ctx.globalAlpha = 1;
      }
      text(ctx, this.grid[i][0], lx + 2, ly, { color: THEME.textDim });
      text(ctx, this.grid[i][1], lx + colW - 2, ly, { align: 'right', color: THEME.text });
    }
    // 灵魂结晶高亮行
    const sy2 = y + 64 + 5 * 14 + 3;
    ctx.globalAlpha = 0.55;
    PixelRenderer.fillRect(ctx, x + 44, sy2 - 2, PANEL_W - 88, 14, '#2a1d3f');
    ctx.globalAlpha = 1;
    PixelRenderer.fillRect(ctx, x + 44, sy2 - 2, 2, 14, THEME.mana);
    text(ctx, '灵魂结晶', x + 58, sy2, { color: THEME.mana });
    text(ctx, `+${this.soulsGained}`, x + PANEL_W - 58, sy2, { align: 'right', color: THEME.soul });
    // 分隔线 + 使用武器 / 获得道具
    PixelRenderer.fillRect(ctx, x + 44, sy2 + 18, PANEL_W - 88, 1, '#2a2436');
    let ey = sy2 + 24;
    for (let i = 0; i < this.extra.length; i++) {
      text(ctx, this.extra[i][0], x + 48, ey, { color: THEME.textDim });
      text(ctx, this.extra[i][1], x + PANEL_W - 52, ey, { align: 'right', color: THEME.text });
      ey += 14;
    }

    this.list.run(ctx, this.input);
  }
}
