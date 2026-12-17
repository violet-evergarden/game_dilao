/**
 * 共享战斗表现规则（Canvas2D 与 Three.js 两条渲染路径共用，避免两边漂移）：
 * 受击无敌闪烁、刚受伤的脚下脉冲环、受击剪影颜色。
 */
import { HIT_INVULN } from '../core/contracts';
import type { IPlayer } from '../core/contracts';

/** 无敌闪烁频率（Hz）：一个周期内一半透明一半不透明 */
export const INVULN_BLINK_HZ = 8;
/** 闪烁时半透明帧的不透明度 */
export const INVULN_BLINK_ALPHA = 0.4;
/** 刚受伤的脉冲环持续时间（秒） */
export const HURT_RING_TIME = 0.3;
/** 玩家受击剪影颜色（敌人受击仍是白色剪影） */
export const PLAYER_HURT_FLASH = '#ff6b6b';

/** 玩家无敌期间的不透明度系数（1 = 正常显示）；闪避进行中不叠加闪烁（闪避已有残影表现） */
export function invulnBlinkAlpha(player: IPlayer, elapsed: number): number {
  if (player.invuln <= 0 || player.dodgeTime > 0) return 1;
  return Math.floor(elapsed * INVULN_BLINK_HZ * 2) % 2 === 0 ? INVULN_BLINK_ALPHA : 1;
}

/** 刚受伤脉冲环的半径与不透明度（复用的单例对象，避免每帧分配） */
export interface HurtRing {
  radius: number;
  alpha: number;
}
const ringState: HurtRing = { radius: 0, alpha: 0 };

/**
 * 受击后 HIT_INVULN 开始的前 0.3 秒内返回脉冲环参数（半径由 9 扩到 14、渐隐）；
 * 其余时间返回 null。闪避带来的无敌不算"刚受伤"。
 */
export function hurtRing(player: IPlayer): HurtRing | null {
  if (player.invuln <= 0 || player.dodgeTime > 0) return null;
  const since = HIT_INVULN - player.invuln;
  if (since < 0 || since >= HURT_RING_TIME) return null;
  const k = since / HURT_RING_TIME;
  ringState.radius = 9 + k * 5;
  ringState.alpha = 0.7 * (1 - k);
  return ringState;
}

/** 受击剪影颜色：玩家红色、其他实体白色；未闪白时返回 undefined */
export function hurtFlashColor(isPlayer: boolean, flash: number): string | undefined {
  if (flash <= 0) return undefined;
  return isPlayer ? PLAYER_HURT_FLASH : '#ffffff';
}

/** 精英怪体型缩放：碰撞盒按 1.5 倍缩放（scaleEnemyStats），两条渲染路径的精灵也统一按 1.5 倍绘制 */
export const ELITE_SCALE = 1.5;
/** 精英光环颜色（金色脉动圆环，2D 与 Three 共用） */
export const ELITE_RING_COLOR = '#ffd24a';

/** 精英怪色调：狂战 → 赤红、铁甲 → 钢蓝、普通精英 → 金色（半透明剪影叠层用） */
export function eliteTint(enemy: { berserk: boolean; tank: boolean }): string {
  if (enemy.berserk) return '#ff6a5a';
  if (enemy.tank) return '#9fc4ff';
  return ELITE_RING_COLOR;
}

/** 精英光环半径（随脉动）：以碰撞半宽高为基准，2D 与 Three 共用 */
export function eliteRingRadius(enemy: { hw: number; hh: number }, elapsed: number): number {
  return Math.round(Math.max(enemy.hw, enemy.hh) + 6 + Math.sin(elapsed * 8) * 1.2);
}
