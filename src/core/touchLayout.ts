/**
 * 触摸虚拟按键布局（逻辑画布坐标 640×360）。
 * 渲染层按同一份数据绘制按钮，输入层按同一份数据做圆形命中测试，
 * 保证"看到的按钮"和"点得到的区域"完全一致。
 */
export const TOUCH_BUTTONS = {
  attack: { x: 594, y: 300, r: 32 },
  dodge: { x: 528, y: 332, r: 20 },
  interact: { x: 530, y: 262, r: 20 },
  swap: { x: 478, y: 328, r: 18 },
  skill: { x: 480, y: 284, r: 19 },
  pause: { x: 618, y: 16, r: 13 },
};

/** 虚拟摇杆参数（半径与死区单位均为逻辑像素）。 */
export const JOYSTICK = { maxRadius: 44, deadZone: 6 };

/** 小地图右侧的「背包」按钮（HUD 绘制与输入命中共用同一矩形；触摸时点它不会启动摇杆）。 */
export const HUD_BAG_BUTTON = { x: 66, y: 26, w: 46, h: 16 };
