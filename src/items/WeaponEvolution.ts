/**
 * 武器进化（第 8 批 B2）：每把武器一条进化路线。
 * 触发条件：当前武器已在本局锻造台强化过一次（mods.attackPct ≥ 10，即 +10%）且玩家等级 ≥ 4；
 * 满足条件后再到锻造台锻造，会消耗同样的金币把武器进化为新形态：
 *   - 名字与描述替换（裂空刃 / 裁决 / 碎地者 / 鹰眼 / 星轨 / 日珥）
 *   - 基础伤害 +15%，技能质变（见 WeaponSystem 各技能里的 evolved 分支）
 * 状态存进 equipment.mods.evolved，随装备实例一起存档。
 */
import type { EquipmentInstance, IWorld } from '../core/contracts';
import { EVOLVED_DESC, EVOLVED_NAMES } from '../data/weapons';

/** 触发进化所需的最低玩家等级 */
export const EVOLVE_MIN_LEVEL = 4;
/** 触发进化所需的锻造强化百分比（锻造台一次 +10） */
export const EVOLVE_FORGE_PCT = 10;

/** 该装备是否为已进化的武器 */
export function isEvolvedWeapon(inst: EquipmentInstance | null | undefined): boolean {
  return !!(inst && inst.kind && inst.mods.evolved);
}

/** 是否可以进化：是武器、尚未进化、等级达标、且已在锻造台强化过至少一次 */
export function canEvolveWeapon(world: IWorld, inst: EquipmentInstance | null | undefined): boolean {
  if (!inst || !inst.kind) return false;
  if (inst.mods.evolved) return false;
  if (world.player.level < EVOLVE_MIN_LEVEL) return false;
  return (inst.mods.attackPct ?? 0) >= EVOLVE_FORGE_PCT;
}

/** 进化武器（调用方负责扣费 / 特效 / 提示）；成功返回 true */
export function evolveWeapon(world: IWorld, inst: EquipmentInstance): boolean {
  if (!canEvolveWeapon(world, inst)) return false;
  const kind = inst.kind!;
  inst.mods.evolved = 1;
  inst.name = EVOLVED_NAMES[kind] ?? inst.name;
  inst.desc = EVOLVED_DESC[kind] ?? inst.desc;
  world.items.recompute();
  world.events.emit('equipment:changed');
  return true;
}
