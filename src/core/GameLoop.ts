/**
 * 固定步长主循环：逻辑按 FIXED_DT 步进，渲染带插值系数 alpha。
 * 单帧最多补 5 步，超出时丢弃剩余累加时间，避免卡顿后的"死亡螺旋"。
 */
import { FIXED_DT } from './contracts';

type Raf = (cb: (t: number) => void) => number;

const MAX_FRAME_DT = 0.1;
const MAX_STEPS = 5;

export class GameLoop {
  private readonly updateFn: (dt: number) => void;
  private readonly renderFn: (alpha: number) => void;
  private readonly raf: Raf;

  private acc = 0;
  /** 上一帧时间戳；null = 下一帧只记录时间（刚启动或从后台恢复） */
  private last: number | null = null;
  private rafId: number | null = null;
  private isRunning = false;

  constructor(update: (dt: number) => void, render: (alpha: number) => void, raf: Raf = (cb) => requestAnimationFrame(cb)) {
    this.updateFn = update;
    this.renderFn = render;
    this.raf = raf;

    // 页面隐藏后恢复时不补帧：document.hidden 为 true 时清空时间戳即可
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onVisibilityChange);
    }
  }

  get running(): boolean {
    return this.isRunning;
  }

  start(): void {
    if (this.isRunning) return;
    this.isRunning = true;
    this.acc = 0;
    this.last = null;
    this.schedule();
  }

  stop(): void {
    if (!this.isRunning) return;
    this.isRunning = false;
    // 已经排队的 RAF 回调会在下一帧执行，但 frame() 会因 running = false 直接返回
    this.last = null;
    this.acc = 0;
  }

  /** 推进一帧（start 内部调用；测试里直接调用它） */
  tick(nowMs: number): void {
    if (this.last === null) {
      // 第一帧只记录时间，不推进逻辑
      this.last = nowMs;
      return;
    }

    let frameDt = (nowMs - this.last) / 1000;
    this.last = nowMs;
    if (frameDt < 0) frameDt = 0; // 系统时钟回拨等异常情况
    if (frameDt > MAX_FRAME_DT) frameDt = MAX_FRAME_DT;

    this.acc += frameDt;

    let steps = 0;
    while (this.acc >= FIXED_DT && steps < MAX_STEPS) {
      this.updateFn(FIXED_DT);
      this.acc -= FIXED_DT;
      steps++;
    }
    if (steps === MAX_STEPS) this.acc = 0;

    this.renderFn(this.acc / FIXED_DT);
  }

  private schedule(): void {
    this.rafId = this.raf(this.frame);
  }

  private errorCount = 0;

  private readonly frame = (now: number): void => {
    if (!this.isRunning) return;
    try {
      this.tick(now);
    } catch (err) {
      // 某一帧出错不应该让整个游戏冻结：记录后继续下一帧（只记录前几次，避免刷屏）
      if (this.errorCount++ < 5) console.error('[GameLoop] 逻辑或渲染出错：', err);
    }
    if (this.isRunning) this.schedule();
  };

  private readonly onVisibilityChange = (): void => {
    // 无论是隐藏还是恢复都清空时间戳：恢复后的第一帧只记录时间，不追帧
    this.last = null;
    if (typeof document !== 'undefined' && !document.hidden) this.acc = 0;
  };
}
