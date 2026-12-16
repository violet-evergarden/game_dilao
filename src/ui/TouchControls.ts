/**
 * 触摸操作控件的绘制：左半屏虚拟摇杆 + 右下角圆形按钮（逻辑画布 640×360）。
 * 按钮的位置与 core/touchLayout.ts 一致（输入管理器按同一份布局做命中测试）。
 */
import type { ISpriteManager } from '../core/contracts';
import { JOYSTICK, TOUCH_BUTTONS } from '../core/touchLayout';
import { Palette, UI_COLORS } from '../renderer/Palette';
import { PixelRenderer } from '../renderer/PixelRenderer';

export interface JoystickView {
  active: boolean;
  originX: number;
  originY: number;
  x: number;
  y: number;
}

/** 摇杆空闲时的提示位置（左下角） */
const IDLE_JOY_X = 84;
const IDLE_JOY_Y = 296;

const BUTTON_ICONS = {
  attack: 'ui_atk',
  dodge: 'ui_dodge',
  interact: 'ui_interact',
  swap: 'ui_swap',
  skill: 'skill_wave',
  pause: 'ui_pause',
} as const;

/** 每个按钮里图标的放大倍数（8×8 的图标放进更大的圆形按钮） */
const BUTTON_ICON_SCALE = {
  attack: 3,
  dodge: 2,
  interact: 2,
  swap: 2,
  skill: 1,
  pause: 2,
} as const;

const BUTTON_NAMES = Object.keys(BUTTON_ICONS) as (keyof typeof BUTTON_ICONS)[];

export function drawTouchControls(
  ctx: CanvasRenderingContext2D,
  sprites: ISpriteManager,
  joystick: JoystickView,
  attackHeld: boolean,
  hasFocus: boolean,
  skillIcon: string = 'skill_wave'
): void {
  // 摇杆：手指按下后出现在按下位置；空闲时在左下角画一个淡淡的提示圈
  if (joystick.active) {
    PixelRenderer.circle(ctx, joystick.originX, joystick.originY, JOYSTICK.maxRadius, Palette.gray3, false);
    PixelRenderer.circle(ctx, joystick.x, joystick.y, 11, Palette.gray4, true);
  } else {
    ctx.globalAlpha = 0.35;
    PixelRenderer.circle(ctx, IDLE_JOY_X, IDLE_JOY_Y, JOYSTICK.maxRadius, Palette.gray3, false);
    PixelRenderer.circle(ctx, IDLE_JOY_X, IDLE_JOY_Y, 11, Palette.gray2, true);
    ctx.globalAlpha = 1;
  }

  for (let i = 0; i < BUTTON_NAMES.length; i++) {
    const name = BUTTON_NAMES[i];
    const b = TOUCH_BUTTONS[name];
    const active = name === 'attack' && attackHeld;
    ctx.globalAlpha = active ? 0.9 : 0.55;
    PixelRenderer.circle(ctx, b.x, b.y, b.r, active ? Palette.gray2 : Palette.ink, true);
    ctx.globalAlpha = 1;
    // 身边有可交互物时，交互按钮高亮
    const highlight = name === 'interact' && hasFocus;
    PixelRenderer.circle(ctx, b.x, b.y, b.r, highlight ? UI_COLORS.accent : Palette.gray3, false);
    const icon = name === 'skill' ? skillIcon : BUTTON_ICONS[name];
    sprites.draw(ctx, icon, b.x, b.y, { scale: BUTTON_ICON_SCALE[name] });
  }
}
