/**
 * 2D 平滑跟随相机。
 * 内部保存浮点左上角坐标，对外 getter 返回含震动的整数坐标。
 */
import type { ICamera, Vec2 } from './contracts';
import { LOGICAL_H, LOGICAL_W } from './contracts';
import { clamp } from './math';

/** 每帧向目标逼近的比例系数 */
const FOLLOW_SPEED = 12;

export class Camera implements ICamera {
  /** 浮点左上角坐标（不含震动） */
  private cx = 0;
  private cy = 0;

  /** 当前震动的随机偏移（已乘衰减系数） */
  private shakeX = 0;
  private shakeY = 0;
  private shakeMagnitude = 0;
  private shakeTime = 0;
  private shakeTotal = 0;

  private hasBounds = false;
  private mapW = 0;
  private mapH = 0;

  shakeEnabled = true;

  get x(): number {
    return Math.round(this.cx + this.shakeX);
  }

  get y(): number {
    return Math.round(this.cy + this.shakeY);
  }

  shake(amount: number, duration: number): void {
    if (!(amount > 0) || !(duration > 0)) return;
    this.shakeMagnitude = amount;
    this.shakeTime = duration;
    this.shakeTotal = duration;
  }

  update(dt: number, targetX: number, targetY: number): void {
    if (!(dt > 0)) dt = 0;
    const k = Math.min(1, FOLLOW_SPEED * dt);

    // 期望位置 = 目标 − 视口一半（视口固定为逻辑画布大小）
    const desiredX = targetX - LOGICAL_W / 2;
    const desiredY = targetY - LOGICAL_H / 2;
    this.cx += (desiredX - this.cx) * k;
    this.cy += (desiredY - this.cy) * k;
    this.clampBase();

    this.updateShake(dt);
  }

  snapTo(targetX: number, targetY: number): void {
    this.cx = targetX - LOGICAL_W / 2;
    this.cy = targetY - LOGICAL_H / 2;
    this.clampBase();
    // 立即对准时同时清除震动
    this.shakeMagnitude = 0;
    this.shakeTime = 0;
    this.shakeTotal = 0;
    this.shakeX = 0;
    this.shakeY = 0;
  }

  setBounds(width: number, height: number): void {
    this.hasBounds = width > 0 && height > 0;
    this.mapW = width;
    this.mapH = height;
    this.clampBase();
  }

  screenToWorld(sx: number, sy: number): Vec2 {
    return { x: sx + this.x, y: sy + this.y };
  }

  worldToScreen(wx: number, wy: number): Vec2 {
    return { x: wx - this.x, y: wy - this.y };
  }

  private clampBase(): void {
    if (!this.hasBounds) return;
    if (this.mapW <= LOGICAL_W) {
      // 地图比视口窄：居中显示（left 为负，两侧留空）
      this.cx = (this.mapW - LOGICAL_W) / 2;
    } else {
      this.cx = clamp(this.cx, 0, this.mapW - LOGICAL_W);
    }
    if (this.mapH <= LOGICAL_H) {
      this.cy = (this.mapH - LOGICAL_H) / 2;
    } else {
      this.cy = clamp(this.cy, 0, this.mapH - LOGICAL_H);
    }
  }

  private updateShake(dt: number): void {
    if (this.shakeTime <= 0) {
      this.shakeX = 0;
      this.shakeY = 0;
      return;
    }

    this.shakeTime = Math.max(0, this.shakeTime - dt);
    if (this.shakeTime <= 0 || !this.shakeEnabled || this.shakeTotal <= 0) {
      this.shakeX = 0;
      this.shakeY = 0;
      return;
    }

    // 幅度随剩余时间线性衰减
    const amplitude = this.shakeMagnitude * (this.shakeTime / this.shakeTotal);
    this.shakeX = (Math.random() * 2 - 1) * amplitude;
    this.shakeY = (Math.random() * 2 - 1) * amplitude;
  }
}
