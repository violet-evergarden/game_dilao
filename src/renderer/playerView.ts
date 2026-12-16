/**
 * 人物朝向 → 高清精灵表的选择（渲染器与背包预览共用）。
 * 三张精灵表：player（侧面朝右，向左时翻转）、player_front（正面朝下）、player_back（背面朝上）。
 */
import type { IPlayer, ViewDir } from '../core/contracts';

/** 人物当前应使用的朝向：攻击 / 攻击姿态时由瞄准方向决定，否则跟随移动方向 */
export function playerViewDir(p: IPlayer, useAim: boolean): ViewDir {
  if (useAim) {
    const c = Math.cos(p.aimAngle);
    const s = Math.sin(p.aimAngle);
    if (Math.abs(c) >= Math.abs(s)) return c >= 0 ? 'right' : 'left';
    return s >= 0 ? 'down' : 'up';
  }
  return p.viewDir ?? 'down';
}

/** 朝向 → 精灵表 key 与是否需要水平翻转 */
export function playerSheet(dir: ViewDir): { sheet: string; flipX: boolean } {
  if (dir === 'up') return { sheet: 'player_back', flipX: false };
  if (dir === 'down') return { sheet: 'player_front', flipX: false };
  return { sheet: 'player', flipX: dir === 'left' };
}
