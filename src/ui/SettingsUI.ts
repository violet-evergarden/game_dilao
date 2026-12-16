/**
 * 游戏设置：音量滑块、屏幕震动、伤害数字、全屏。修改立即生效并写入存档。
 */
import { LOGICAL_H, LOGICAL_W } from '../core/contracts';
import type { IInput, IScreen, IWorld } from '../core/contracts';
import { UI_COLORS } from '../renderer/Palette';
import { button, dim, panel, pointer, slider, text, toggle } from './UIKit';

const PANEL_W = 360;
const PANEL_H = 252;
const ROW_H = 26;

export class SettingsUI implements IScreen {
  constructor(private readonly world: IWorld, private readonly input: IInput) {}

  /** 输入与绘制都在 render() 里完成（即时模式） */
  update(): void {}

  render(ctx: CanvasRenderingContext2D): void {
    const s = this.world.settings;
    const p = pointer(this.input);
    const px = this.panelX();
    const py = this.panelY();
    const x = px + 24;
    let y = py + 48;
    let changed = false;

    dim(ctx, 0.6);
    panel(ctx, px, py, PANEL_W, PANEL_H);
    text(ctx, '游戏设置', LOGICAL_W / 2, py + 12, { align: 'center', color: UI_COLORS.accent, scale: 2 });

    const rows: [string, number][] = [
      ['主音量', s.master],
      ['音效', s.sfx],
      ['音乐', s.music],
    ];
    for (let i = 0; i < rows.length; i++) {
      text(ctx, rows[i][0], x, y, { color: UI_COLORS.text });
      const v = slider(ctx, p, x + 84, y, 140, rows[i][1]);
      if (v !== null) {
        if (i === 0) s.master = v;
        else if (i === 1) s.sfx = v;
        else s.music = v;
        changed = true;
      }
      text(ctx, `${Math.round(rows[i][1] * 100)}`, x + 300, y, { align: 'right', color: UI_COLORS.textDim });
      y += ROW_H;
    }
    y += 6;

    const shake = toggle(ctx, p, x, y, 140, 22, '屏幕震动', s.shake);
    if (shake !== null) {
      s.shake = shake;
      changed = true;
    }
    const numbers = toggle(ctx, p, x + 160, y, 140, 22, '伤害数字', s.damageNumbers);
    if (numbers !== null) {
      s.damageNumbers = numbers;
      changed = true;
    }
    y += ROW_H + 2;

    const full = toggle(ctx, p, x, y, 140, 22, '全屏', s.fullscreen);
    if (full !== null) {
      s.fullscreen = full;
      this.setFullscreen(full);
      changed = true;
    }
    y += ROW_H + 10;

    if (button(ctx, p, x + 110, y, 104, 24, '返回') || this.input.state.cancel) this.world.events.emit('cmd:back');
    if (changed) this.apply();
  }

  /** 把设置应用到各系统并保存 */
  apply(): void {
    const s = this.world.settings;
    this.world.audio.setVolumes(s.master, s.sfx, s.music);
    this.world.camera.shakeEnabled = s.shake;
    this.world.save.writeSettings(s);
  }

  private panelX(): number {
    return Math.floor((LOGICAL_W - PANEL_W) / 2);
  }

  private panelY(): number {
    return Math.floor((LOGICAL_H - PANEL_H) / 2);
  }

  private setFullscreen(on: boolean): void {
    try {
      if (on) void document.documentElement.requestFullscreen?.().catch(() => {});
      else if (document.fullscreenElement) void document.exitFullscreen?.().catch(() => {});
    } catch {
      // 浏览器不允许时忽略
    }
  }
}
