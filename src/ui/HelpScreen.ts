/**
 * 操作说明浮层：电脑（按键帽）与手机两套操作，以及几条基本规则。
 * 内容随版本更新：右键/Q 为武器技能（随武器变化），R 切换武器，商店可购买与出售。
 */
import { LOGICAL_H, LOGICAL_W } from '../core/contracts';
import type { IInput, IScreen, IWorld } from '../core/contracts';
import { Palette } from '../renderer/Palette';
import { PixelFont } from '../renderer/PixelFont';
import { PixelRenderer } from '../renderer/PixelRenderer';
import { THEME } from './theme';
import { button, dim, divider, panel, pointer, text } from './UIKit';

const PANEL_W = 424;
const PANEL_H = 292;
const ROW_H = 16;

const PC: [string, string][] = [
  ['WASD', '移动'],
  ['鼠标', '瞄准'],
  ['左键', '攻击'],
  ['右键/Q', '武器技能·蓄力'],
  ['空格', '跳跃闪避'],
  ['R', '切换武器'],
  ['E', '交互 / 开箱'],
  ['Tab', '全屏地图'],
  ['I/B/M', '背包·人物属性'],
  ['Esc', '暂停'],
];

const MOBILE: [string, string][] = [
  ['左半屏', '虚拟摇杆移动'],
  ['大圆钮', '普通攻击'],
  ['靴子', '跳跃闪避'],
  ['月牙', '武器技能·蓄力'],
  ['双箭头', '切换武器'],
  ['手', '交互 / 开箱'],
  ['右上角', '暂停'],
];

const TIPS = [
  '清空房间怪物才会开门；红色区域是技能预警，及时躲开',
  '每把武器有独立蓄力技能：剑气斩/旋风斩/箭雨/追踪魔弹/烈焰新星',
  '商店可购买补给，也能把背包装备与多余道具卖成金币',
  '地图上已探索的房间按类型显示徽记，全屏地图底部有图例；空格可跳跃闪避',
];

export class HelpScreen implements IScreen {
  constructor(private readonly world: IWorld, private readonly input: IInput) {}

  update(): void {}

  render(ctx: CanvasRenderingContext2D): void {
    const p = pointer(this.input);
    const x = Math.floor((LOGICAL_W - PANEL_W) / 2);
    const y = Math.floor((LOGICAL_H - PANEL_H) / 2);

    dim(ctx, 0.64);
    panel(ctx, x, y, PANEL_W, PANEL_H);
    // 标题栏
    PixelRenderer.fillRect(ctx, x + 1, y + 1, PANEL_W - 2, 28, THEME.panelRaised);
    PixelRenderer.fillRect(ctx, x + 2, y + 2, PANEL_W - 4, 1, '#463c5c');
    PixelRenderer.fillRect(ctx, x + 2, y + 29, PANEL_W - 4, 1, THEME.border);
    PixelRenderer.fillRect(ctx, x + 2, y + 30, PANEL_W - 4, 1, '#0d0b14');
    PixelFont.draw(ctx, '操作说明', LOGICAL_W / 2 + 2, y + 4, { color: Palette.brown1, align: 'center', scale: 2 });
    PixelFont.draw(ctx, '操作说明', LOGICAL_W / 2, y + 2, { color: THEME.accent, align: 'center', scale: 2 });
    if (button(ctx, p, x + PANEL_W - 62, y + 4, 52, 20, '返回', { compact: true }) || this.input.state.cancel) {
      this.world.events.emit('cmd:back');
      return;
    }

    // 左列：电脑（按键帽 + 说明）
    const lx = x + 18;
    const cy = y + 38;
    PixelRenderer.fillRect(ctx, lx, cy + 3, 4, 8, THEME.accent);
    text(ctx, '电脑', lx + 9, cy, { color: THEME.accent });
    text(ctx, '按键', lx + 62, cy, { color: THEME.textMuted });
    text(ctx, '作用', lx + 106, cy, { color: THEME.textMuted });
    PixelRenderer.fillRect(ctx, lx, cy + 15, 186, 1, THEME.border);
    for (let i = 0; i < PC.length; i++) {
      const ry = y + 58 + i * ROW_H;
      const kw = Math.max(34, PixelFont.measure(PC[i][0]) + 8);
      PixelRenderer.fillRect(ctx, lx, ry, kw, 14, THEME.panelDeep);
      PixelRenderer.rect(ctx, lx, ry, kw, 14, THEME.borderBright);
      PixelRenderer.fillRect(ctx, lx + 1, ry + 1, kw - 2, 1, '#5b4f76');
      PixelFont.draw(ctx, PC[i][0], lx + Math.floor(kw / 2), ry + 1, { align: 'center', color: THEME.accent, shadow: Palette.black });
      text(ctx, PC[i][1], lx + 72, ry + 1, { color: THEME.text });
    }

    // 右列：手机
    const rx = x + 222;
    PixelRenderer.fillRect(ctx, rx, cy + 3, 4, 8, Palette.teal3);
    text(ctx, '手机', rx + 9, cy, { color: Palette.teal4 });
    text(ctx, '控件', rx + 50, cy, { color: THEME.textMuted });
    text(ctx, '作用', rx + 112, cy, { color: THEME.textMuted });
    PixelRenderer.fillRect(ctx, rx, cy + 15, 186, 1, THEME.border);
    for (let i = 0; i < MOBILE.length; i++) {
      const ry = y + 58 + i * ROW_H;
      text(ctx, MOBILE[i][0], rx, ry + 1, { color: THEME.accent });
      text(ctx, MOBILE[i][1], rx + 52, ry + 1, { color: THEME.text });
    }
    // 右列下方的流派色图例
    const lgY = y + 58 + MOBILE.length * ROW_H + 10;
    text(ctx, '流派色', rx, lgY, { color: THEME.textMuted });
    const schools: [string, string][] = [
      ['烈焰', Palette.orange3],
      ['寒冰', Palette.blue4],
      ['疾风', Palette.teal4],
      ['守护', Palette.gold3],
      ['锐眼', Palette.purple4],
    ];
    for (let i = 0; i < schools.length; i++) {
      const sx = rx + 44 + (i % 3) * 48;
      const sy = lgY + Math.floor(i / 3) * 14;
      PixelRenderer.fillRect(ctx, sx, sy + 3, 5, 5, schools[i][1]);
      text(ctx, schools[i][0], sx + 8, sy, { color: THEME.textDim });
    }

    // 底部提示
    divider(ctx, x + 18, y + 222, PANEL_W - 36, '#3a3348');
    for (let i = 0; i < TIPS.length; i++) {
      const ty = y + 230 + i * 17;
      PixelRenderer.fillRect(ctx, x + 20, ty + 5, 3, 3, THEME.borderBright);
      text(ctx, TIPS[i], x + 28, ty, { color: THEME.textDim });
    }
  }
}
