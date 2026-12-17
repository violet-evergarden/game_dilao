/**
 * 输入管理器：统一处理键盘、鼠标与触摸（Pointer Events）。
 * 键盘/鼠标/触摸事件只负责锁存状态与边沿，poll() 在每帧开始时汇总到 InputState。
 */
import type { IInput, InputState } from './contracts';
import { LOGICAL_H, LOGICAL_W } from './contracts';
import { distSq } from './math';
import { HUD_BAG_BUTTON, JOYSTICK, TOUCH_BUTTONS } from './touchLayout';

type EdgeKey =
  | 'skillDown'
  | 'skillUp'
  | 'dodge'
  | 'interact'
  | 'swap'
  | 'map'
  | 'pause'
  | 'inventory'
  | 'up'
  | 'down'
  | 'left'
  | 'right'
  | 'confirm'
  | 'cancel'
  | 'pointerPressed'
  | 'pointerReleased';

const EDGE_KEYS: readonly EdgeKey[] = [
  'skillDown',
  'skillUp',
  'dodge',
  'interact',
  'swap',
  'map',
  'pause',
  'inventory',
  'up',
  'down',
  'left',
  'right',
  'confirm',
  'cancel',
  'pointerPressed',
  'pointerReleased',
];

type ButtonName = keyof typeof TOUCH_BUTTONS;

/** 触摸按键命中顺序（按 TOUCH_BUTTONS 声明顺序） */
const BUTTON_ORDER: readonly ButtonName[] = ['attack', 'dodge', 'interact', 'swap', 'skill', 'pause'];

/** 需要阻止浏览器默认行为的按键（Tab 切焦点、空格/方向键滚动页面） */
const PREVENT_DEFAULT_CODES = new Set(['Tab', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

function createDefaultState(): InputState {
  return {
    moveX: 0,
    moveY: 0,
    aimX: LOGICAL_W / 2,
    aimY: LOGICAL_H / 2,
    aimMode: 'mouse',
    attack: false,
    skillHeld: false,
    skillDown: false,
    skillUp: false,
    dodge: false,
    interact: false,
    swap: false,
    map: false,
    pause: false,
    inventory: false,
    up: false,
    down: false,
    left: false,
    right: false,
    confirm: false,
    cancel: false,
    pointerX: LOGICAL_W / 2,
    pointerY: LOGICAL_H / 2,
    pointerDown: false,
    pointerPressed: false,
    pointerReleased: false,
  };
}

export class InputManager implements IInput {
  readonly state: InputState = createDefaultState();

  private isTouchFlag = false;
  private readonly heldKeys = new Set<string>();
  /** 锁存的边沿，poll() 时写入 state，由 endFrame()/consumeEdges() 清除 */
  private readonly pendingEdges: Record<EdgeKey, boolean> = {
    skillDown: false,
    skillUp: false,
    dodge: false,
    interact: false,
    swap: false,
    map: false,
    pause: false,
    inventory: false,
    up: false,
    down: false,
    left: false,
    right: false,
    confirm: false,
    cancel: false,
    pointerPressed: false,
    pointerReleased: false,
  };

  // 指针逻辑坐标（最近一次指针位置）
  private pointerX = LOGICAL_W / 2;
  private pointerY = LOGICAL_H / 2;

  // 鼠标左键
  private mouseDown = false;
  // 鼠标右键（剑气斩：按住蓄力，松开释放）
  private rightMouseDown = false;

  /** 虚拟摇杆当前状态（只读快照，供 UI 绘制） */
  readonly joystick = { active: false, originX: 0, originY: 0, x: 0, y: 0 };

  // 虚拟摇杆
  private joystickActive = false;
  private joystickId: number | null = null;
  private joyOriginX = 0;
  private joyOriginY = 0;
  private joyCurX = 0;
  private joyCurY = 0;

  // 触摸按键指针
  private readonly buttonPointers = new Map<number, ButtonName>();
  private attackPointerCount = 0;
  /** 按在触摸技能按钮上的手指数 */
  private skillPointerCount = 0;

  // UI 指针（既不在摇杆区也没命中虚拟按键）
  private uiPointerId: number | null = null;
  private uiPointerDown = false;
  /**
   * UI 模式：菜单 / 背包 / 商店 / 升级三选一 / 暂停 / 结算等界面状态下为 true。
   * 此时触摸一律作为 UI 指针（点击界面按钮、道具格、卡片），不启动虚拟摇杆或虚拟按键。
   */
  private uiMode = false;

  private readonly canvas: HTMLCanvasElement;

  constructor(displayCanvas: HTMLCanvasElement) {
    this.canvas = displayCanvas;
    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this.onKeyDown);
      window.addEventListener('keyup', this.onKeyUp);
      window.addEventListener('blur', this.onBlur);
    }
    if (displayCanvas && typeof displayCanvas.addEventListener === 'function') {
      displayCanvas.addEventListener('pointerdown', this.onPointerDown);
      displayCanvas.addEventListener('pointermove', this.onPointerMove);
      displayCanvas.addEventListener('pointerup', this.onPointerUp);
      displayCanvas.addEventListener('pointercancel', this.onPointerCancel);
      displayCanvas.addEventListener('contextmenu', this.onContextMenu);
    }
  }

  get isTouch(): boolean {
    return this.isTouchFlag;
  }

  /** 设置 UI 模式（由 Game 根据当前状态 / 浮层每帧同步） */
  setUiMode(on: boolean): void {
    if (this.uiMode === on) return;
    this.uiMode = on;
    if (on) {
      // 切入 UI 状态时释放残留的摇杆 / 虚拟按键指针，避免旧手指的移动/抬起事件干扰界面
      this.joystickActive = false;
      this.joystickId = null;
      this.joystick.active = false;
      this.buttonPointers.clear();
      this.attackPointerCount = 0;
      this.skillPointerCount = 0;
      this.uiPointerId = null;
      this.uiPointerDown = false;
    }
  }

  poll(): void {
    const s = this.state;

    // 移动向量：键盘优先，其次摇杆
    let mx = 0;
    let my = 0;
    if (this.heldKeys.has('KeyA') || this.heldKeys.has('ArrowLeft')) mx -= 1;
    if (this.heldKeys.has('KeyD') || this.heldKeys.has('ArrowRight')) mx += 1;
    if (this.heldKeys.has('KeyW') || this.heldKeys.has('ArrowUp')) my -= 1;
    if (this.heldKeys.has('KeyS') || this.heldKeys.has('ArrowDown')) my += 1;

    if (mx !== 0 || my !== 0) {
      // 斜向归一化
      const len = Math.sqrt(mx * mx + my * my);
      if (len > 1) {
        mx /= len;
        my /= len;
      }
    } else if (this.joystickActive) {
      const dx = this.joyCurX - this.joyOriginX;
      const dy = this.joyCurY - this.joyOriginY;
      const len = Math.sqrt(dx * dx + dy * dy);
      if (len > JOYSTICK.deadZone) {
        const range = JOYSTICK.maxRadius - JOYSTICK.deadZone;
        const mag = Math.min(1, (len - JOYSTICK.deadZone) / range);
        mx = (dx / len) * mag;
        my = (dy / len) * mag;
      }
    }
    s.moveX = mx;
    s.moveY = my;

    const joy = this.joystick;
    joy.active = this.joystickActive;
    joy.originX = this.joyOriginX;
    joy.originY = this.joyOriginY;
    joy.x = this.joyCurX;
    joy.y = this.joyCurY;

    s.attack = this.mouseDown || this.attackPointerCount > 0;
    s.skillHeld = this.heldKeys.has('KeyQ') || this.skillPointerCount > 0 || this.rightMouseDown;
    s.aimMode = this.isTouchFlag ? 'auto' : 'mouse';
    s.aimX = this.pointerX;
    s.aimY = this.pointerY;
    s.pointerX = this.pointerX;
    s.pointerY = this.pointerY;
    s.pointerDown = this.uiPointerDown || this.mouseDown;

    // 锁存的边沿转存到 state 后清掉锁存：同一次按键只会被一个渲染帧处理
    const p = this.pendingEdges;
    for (let i = 0; i < EDGE_KEYS.length; i++) {
      const k = EDGE_KEYS[i];
      if (p[k]) {
        s[k] = true;
        p[k] = false;
      }
    }
  }

  endFrame(): void {
    this.clearEdges();
  }

  consumeEdges(): void {
    this.clearEdges();
  }

  reset(): void {
    this.heldKeys.clear();
    this.buttonPointers.clear();
    this.attackPointerCount = 0;
    this.skillPointerCount = 0;
    this.mouseDown = false;
    this.rightMouseDown = false;
    this.joystickActive = false;
    this.joystickId = null;
    this.joyOriginX = 0;
    this.joyOriginY = 0;
    this.joyCurX = 0;
    this.joyCurY = 0;
    this.uiPointerId = null;
    this.uiPointerDown = false;
    this.isTouchFlag = false;

    for (let i = 0; i < EDGE_KEYS.length; i++) this.pendingEdges[EDGE_KEYS[i]] = false;

    this.pointerX = LOGICAL_W / 2;
    this.pointerY = LOGICAL_H / 2;

    const s = this.state;
    s.moveX = 0;
    s.moveY = 0;
    s.aimX = this.pointerX;
    s.aimY = this.pointerY;
    s.aimMode = 'mouse';
    s.attack = false;
    s.skillHeld = false;
    s.pointerX = this.pointerX;
    s.pointerY = this.pointerY;
    s.pointerDown = false;
    for (let i = 0; i < EDGE_KEYS.length; i++) s[EDGE_KEYS[i]] = false;
  }

  /**
   * 清除 state 里的边沿标志。**不能**清 pendingEdges：
   * 按键可能发生在 poll() 之后（尤其是没有逻辑步的渲染帧），必须留到下一次 poll() 再处理，
   * 否则高刷新率屏幕上会随机丢按键。
   */
  private clearEdges(): void {
    const s = this.state;
    for (let i = 0; i < EDGE_KEYS.length; i++) s[EDGE_KEYS[i]] = false;
  }

  private latch(key: EdgeKey): void {
    this.pendingEdges[key] = true;
  }

  private updatePointerPos(e: PointerEvent): void {
    const rect = this.canvas.getBoundingClientRect();
    const w = rect.width || 1;
    const h = rect.height || 1;
    this.pointerX = ((e.clientX - rect.left) / w) * LOGICAL_W;
    this.pointerY = ((e.clientY - rect.top) / h) * LOGICAL_H;
  }

  private hitButton(x: number, y: number): ButtonName | null {
    for (let i = 0; i < BUTTON_ORDER.length; i++) {
      const name = BUTTON_ORDER[i];
      const b = TOUCH_BUTTONS[name];
      if (distSq(x, y, b.x, b.y) <= b.r * b.r) return name;
    }
    return null;
  }

  private updateJoystick(x: number, y: number): void {
    let dx = x - this.joyOriginX;
    let dy = y - this.joyOriginY;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d > JOYSTICK.maxRadius) {
      // 超出最大半径时原点跟着手指走，保持相对位移等于 maxRadius
      this.joyOriginX = x - (dx / d) * JOYSTICK.maxRadius;
      this.joyOriginY = y - (dy / d) * JOYSTICK.maxRadius;
      dx = x - this.joyOriginX;
      dy = y - this.joyOriginY;
    }
    this.joyCurX = x;
    this.joyCurY = y;
  }

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;
    if (PREVENT_DEFAULT_CODES.has(code)) e.preventDefault();
    this.isTouchFlag = false;
    if (e.repeat) return;

    switch (code) {
      case 'KeyW':
      case 'ArrowUp':
        this.heldKeys.add(code);
        this.latch('up');
        return;
      case 'KeyS':
      case 'ArrowDown':
        this.heldKeys.add(code);
        this.latch('down');
        return;
      case 'KeyA':
      case 'ArrowLeft':
        this.heldKeys.add(code);
        this.latch('left');
        return;
      case 'KeyD':
      case 'ArrowRight':
        this.heldKeys.add(code);
        this.latch('right');
        return;
      case 'Space':
        this.latch('dodge');
        this.latch('confirm');
        return;
      case 'KeyE':
        this.latch('interact');
        return;
      case 'KeyQ':
        // Q：剑气斩（按住蓄力，松开释放）
        this.heldKeys.add(code);
        this.latch('skillDown');
        return;
      case 'KeyR':
        this.latch('swap');
        return;
      case 'Tab':
        this.latch('map');
        return;
      case 'Escape':
        this.latch('pause');
        this.latch('cancel');
        return;
      case 'KeyP':
        this.latch('pause');
        return;
      case 'KeyI':
      case 'KeyB':
      case 'KeyM':
        this.latch('inventory');
        return;
      case 'Enter':
        this.latch('confirm');
        return;
      default:
        return;
    }
  };

  private readonly onKeyUp = (e: KeyboardEvent): void => {
    const had = this.heldKeys.delete(e.code);
    if (e.code === 'KeyQ' && had) this.latch('skillUp');
  };

  private readonly onBlur = (): void => {
    this.reset();
  };

  private readonly onPointerDown = (e: PointerEvent): void => {
    const isMouse = e.pointerType !== 'touch' && e.pointerType !== 'pen';
    if (isMouse) {
      if (e.button === 2) {
        // 右键：剑气斩开始蓄力（同时更新瞄准点）
        this.isTouchFlag = false;
        this.updatePointerPos(e);
        if (!this.rightMouseDown) {
          this.rightMouseDown = true;
          this.latch('skillDown');
        }
        return;
      }
      if (e.button !== 0) return;
      this.isTouchFlag = false;
      this.updatePointerPos(e);
      this.mouseDown = true;
      this.latch('pointerPressed');
      return;
    }

    this.isTouchFlag = true;
    this.updatePointerPos(e);
    const x = this.pointerX;
    const y = this.pointerY;

    // UI 状态（菜单 / 背包 / 商店 / 升级 / 暂停 / 结算）：触摸直接作为 UI 指针，
    // 不进入摇杆或虚拟按键（否则左半屏的道具格、左侧升级卡片、商店标签页等无法点击）。
    if (this.uiMode) {
      this.uiPointerId = e.pointerId;
      this.uiPointerDown = true;
      this.latch('pointerPressed');
      return;
    }

    // 点在 HUD 背包按钮上：作为 UI 指针处理，不启动摇杆
    const onBagButton =
      x >= HUD_BAG_BUTTON.x && x < HUD_BAG_BUTTON.x + HUD_BAG_BUTTON.w && y >= HUD_BAG_BUTTON.y && y < HUD_BAG_BUTTON.y + HUD_BAG_BUTTON.h;

    // 左半屏且摇杆空闲：成为摇杆指针（落点即圆心）
    if (!onBagButton && x < LOGICAL_W / 2 && !this.joystickActive) {
      this.joystickActive = true;
      this.joystickId = e.pointerId;
      this.joyOriginX = x;
      this.joyOriginY = y;
      this.joyCurX = x;
      this.joyCurY = y;
      return;
    }

    // 虚拟按键
    const hit = this.hitButton(x, y);
    if (hit !== null) {
      this.buttonPointers.set(e.pointerId, hit);
      if (hit === 'attack') this.attackPointerCount++;
      else if (hit === 'skill') {
        // 触摸技能按钮：按住蓄力，抬起释放
        this.skillPointerCount++;
        this.latch('skillDown');
      } else this.latch(hit);
      return;
    }

    // 其余作为 UI 指针
    this.uiPointerId = e.pointerId;
    this.uiPointerDown = true;
    this.latch('pointerPressed');
  };

  private readonly onPointerMove = (e: PointerEvent): void => {
    const isMouse = e.pointerType !== 'touch' && e.pointerType !== 'pen';
    if (isMouse) {
      this.isTouchFlag = false;
      this.updatePointerPos(e);
      if ((e.buttons & 1) !== 0) {
        this.mouseDown = true;
      } else if (this.mouseDown) {
        // 鼠标在画布外抬起导致漏掉 pointerup 时兜底释放
        this.mouseDown = false;
        this.latch('pointerReleased');
      }
      if ((e.buttons & 2) === 0 && this.rightMouseDown) {
        // 右键在画布外松开时兜底释放剑气
        this.rightMouseDown = false;
        this.latch('skillUp');
      }
      return;
    }

    this.isTouchFlag = true;
    this.updatePointerPos(e);
    if (this.joystickActive && e.pointerId === this.joystickId) {
      this.updateJoystick(this.pointerX, this.pointerY);
    }
  };

  private readonly onPointerUp = (e: PointerEvent): void => {
    this.releasePointer(e, false);
  };

  private readonly onPointerCancel = (e: PointerEvent): void => {
    this.releasePointer(e, true);
  };

  private readonly onContextMenu = (e: Event): void => {
    e.preventDefault();
  };

  private releasePointer(e: PointerEvent, cancelled: boolean): void {
    const isMouse = e.pointerType !== 'touch' && e.pointerType !== 'pen';
    if (isMouse) {
      if (e.button === 2) {
        // 右键松开：释放剑气斩
        if (!cancelled && this.rightMouseDown) {
          this.rightMouseDown = false;
          this.latch('skillUp');
        }
        return;
      }
      if (!cancelled && e.button !== 0) return;
      this.updatePointerPos(e);
      if (this.mouseDown) {
        this.mouseDown = false;
        this.latch('pointerReleased');
      }
      return;
    }

    this.updatePointerPos(e);
    const id = e.pointerId;

    if (this.joystickActive && this.joystickId === id) {
      this.joystickActive = false;
      this.joystickId = null;
      return;
    }

    const role = this.buttonPointers.get(id);
    if (role !== undefined) {
      if (role === 'attack') this.attackPointerCount = Math.max(0, this.attackPointerCount - 1);
      else if (role === 'skill') {
        this.skillPointerCount = Math.max(0, this.skillPointerCount - 1);
        this.latch('skillUp');
      }
      this.buttonPointers.delete(id);
      return;
    }

    if (this.uiPointerId === id) {
      this.uiPointerId = null;
      if (this.uiPointerDown) {
        this.uiPointerDown = false;
        this.latch('pointerReleased');
      }
    }
  }
}
