/**
 * 操作说明浮层：电脑与手机两套操作，以及几条基本规则。
 */
import { LOGICAL_H, LOGICAL_W } from '../core/contracts';
import type { IInput, IScreen, IWorld } from '../core/contracts';
import { Palette, UI_COLORS } from '../renderer/Palette';
import { button, dim, panel, pointer, text } from './UIKit';

const PANEL_W = 420;
const PANEL_H = 288;
const ROW_H = 18;

const PC: [string, string][] = [
  ['WASD', '移动'],
  ['鼠标', '瞄准'],
  ['左键', '攻击'],
  ['空格', '闪避'],
  ['右键', '剑气斩（按住蓄力）'],
  ['R', '切换武器'],
  ['E', '交互'],
  ['Tab', '地图'],
  ['I', '背包'],
  ['Esc', '暂停'],
];

const MOBILE: [string, string][] = [
  ['左半屏', '虚拟摇杆'],
  ['大圆钮', '攻击'],
  ['靴子', '闪避'],
  ['手', '交互'],
  ['双箭头', '切换武器'],
  ['月牙', '剑气斩（按住蓄力）'],
  ['右上角', '暂停'],
];

const TIPS = ['清空房间里的怪物，门才会打开', '红色区域是技能预警，及时躲开', '按住右键（或 Q）蓄力，松开释放剑气斩'];

export class HelpScreen implements IScreen {
  constructor(private readonly world: IWorld, private readonly input: IInput) {}

  update(): void {}

  render(ctx: CanvasRenderingContext2D): void {
    const p = pointer(this.input);
    const x = Math.floor((LOGICAL_W - PANEL_W) / 2);
    const y = Math.floor((LOGICAL_H - PANEL_H) / 2);

    dim(ctx, 0.6);
    panel(ctx, x, y, PANEL_W, PANEL_H);
    text(ctx, '操作说明', LOGICAL_W / 2, y + 12, { align: 'center', color: UI_COLORS.accent, scale: 2 });

    text(ctx, '电脑', x + 24, y + 50, { color: UI_COLORS.text });
    for (let i = 0; i < PC.length; i++) {
      text(ctx, PC[i][0], x + 24, y + 68 + i * ROW_H, { color: UI_COLORS.accent });
      text(ctx, PC[i][1], x + 84, y + 68 + i * ROW_H, { color: UI_COLORS.textDim });
    }

    text(ctx, '手机', x + 240, y + 50, { color: UI_COLORS.text });
    for (let i = 0; i < MOBILE.length; i++) {
      text(ctx, MOBILE[i][0], x + 240, y + 68 + i * ROW_H, { color: UI_COLORS.accent });
      text(ctx, MOBILE[i][1], x + 290, y + 68 + i * ROW_H, { color: UI_COLORS.textDim });
    }

    for (let i = 0; i < TIPS.length; i++) {
      text(ctx, TIPS[i], x + 216, y + 214 + i * ROW_H, { color: Palette.gray3 });
    }

    if (button(ctx, p, x + PANEL_W - 78, y + 10, 64, 20, '返回') || this.input.state.cancel) this.world.events.emit('cmd:back');
  }
}
