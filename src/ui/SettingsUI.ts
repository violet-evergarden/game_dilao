/**
 * 游戏设置：音量滑块（主音量 / 音效 / 音乐）、屏幕震动、伤害数字、全屏。修改立即生效并写入存档。
 * 布局几何与既有版本保持一致（三行滑块 + 两组开关 + 底部「返回」按钮）。
 */
import { LOGICAL_H, LOGICAL_W } from '../core/contracts';
import type { IInput, IScreen, IWorld } from '../core/contracts';
import { Palette } from '../renderer/Palette';
import { PixelFont } from '../renderer/PixelFont';
import { PixelRenderer } from '../renderer/PixelRenderer';
import { THEME } from './theme';
import { button, dim, divider, panel, pointer, slider, text, toggle } from './UIKit';

const PANEL_W = 360;
const PANEL_H = 252;
const ROW_H = 26;
/** 特效强度档位的显示名与切换顺序（第 8 批 U6） */
const QUALITY_ORDER: readonly ('auto' | 'high' | 'medium' | 'low')[] = ['auto', 'high', 'medium', 'low'];
const QUALITY_LABELS: Record<string, string> = { auto: '自动', high: '高', medium: '中', low: '低' };

export class SettingsUI implements IScreen {
  constructor(private readonly world: IWorld, private readonly input: IInput) {}

  /** 输入与绘制都在 render() 里完成（即时模式） */
  update(): void {}

  render(ctx: CanvasRenderingContext2D): void {
    const s = this.world.settings;
    const p = pointer(this.input);
    const px = Math.floor((LOGICAL_W - PANEL_W) / 2);
    const py = Math.floor((LOGICAL_H - PANEL_H) / 2);
    const x = px + 24;
    let y = py + 48;
    let changed = false;

    dim(ctx, 0.64);
    panel(ctx, px, py, PANEL_W, PANEL_H);
    // 标题栏
    PixelRenderer.fillRect(ctx, px + 1, py + 1, PANEL_W - 2, 34, THEME.panelRaised);
    PixelRenderer.fillRect(ctx, px + 2, py + 2, PANEL_W - 4, 1, '#463c5c');
    PixelRenderer.fillRect(ctx, px + 2, py + 35, PANEL_W - 4, 1, THEME.border);
    PixelRenderer.fillRect(ctx, px + 2, py + 36, PANEL_W - 4, 1, '#0d0b14');
    PixelFont.draw(ctx, '游戏设置', LOGICAL_W / 2 + 2, py + 8, { color: Palette.brown1, align: 'center', scale: 2 });
    PixelFont.draw(ctx, '游戏设置', LOGICAL_W / 2, py + 6, { color: THEME.accent, align: 'center', scale: 2 });
    this.world.sprites.draw(ctx, 'ui_sound', px + 30, py + 17);
    this.world.sprites.draw(ctx, 'ui_gear', px + PANEL_W - 30, py + 17);

    // 音频三行滑块
    const rows: [string, number][] = [
      ['主音量', s.master],
      ['音效', s.sfx],
      ['音乐', s.music],
    ];
    for (let i = 0; i < rows.length; i++) {
      text(ctx, rows[i][0], x, y, { color: THEME.text });
      const v = slider(ctx, p, x + 84, y, 140, rows[i][1]);
      if (v !== null) {
        if (i === 0) s.master = v;
        else if (i === 1) s.sfx = v;
        else s.music = v;
        changed = true;
      }
      text(ctx, `${Math.round(rows[i][1] * 100)}`, x + 300, y, { align: 'right', color: THEME.accent });
      y += ROW_H;
    }
    divider(ctx, x, y - 1, 312, '#3a3348');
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
    // 特效强度（第 8 批 U6）：自动 → 高 → 中 → 低 循环切换
    const q = s.quality ?? 'auto';
    if (button(ctx, p, x + 160, y, 140, 22, `特效强度：${QUALITY_LABELS[q]}`, { compact: true })) {
      s.quality = QUALITY_ORDER[(QUALITY_ORDER.indexOf(q) + 1) % QUALITY_ORDER.length];
      changed = true;
    }
    y += ROW_H + 10;
    text(ctx, '修改后立即生效并自动保存', LOGICAL_W / 2, y + 30, { align: 'center', color: THEME.textMuted });

    if (button(ctx, p, x + 110, y, 104, 24, '返回', { primary: true }) || this.input.state.cancel) this.world.events.emit('cmd:back');
    if (changed) this.apply();
  }

  /** 把设置应用到各系统并保存 */
  apply(): void {
    const s = this.world.settings;
    this.world.audio.setVolumes(s.master, s.sfx, s.music);
    this.world.camera.shakeEnabled = s.shake;
    this.world.save.writeSettings(s);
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
