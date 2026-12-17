/**
 * 第 8 批战斗扩充测试：大剑（震地斩）与六把武器的进化条件 / 进化效果。
 */
import { describe, expect, it, vi } from 'vitest';
import { CombatSystem } from '../src/combat/CombatSystem';
import { DamageSystem } from '../src/combat/DamageSystem';
import { WeaponSystem } from '../src/combat/WeaponSystem';
import { Rarity } from '../src/core/contracts';
import type { EquipmentInstance, IWorld, WeaponKind } from '../src/core/contracts';
import { EVOLVED_DESC, EVOLVED_NAMES, WEAPON_DEFS, WEAPON_KINDS } from '../src/data/weapons';
import { EVOLVE_FORGE_PCT, EVOLVE_MIN_LEVEL, canEvolveWeapon, evolveWeapon, isEvolvedWeapon } from '../src/items/WeaponEvolution';
import { makeEnemy, makePlayer, makeWorld, wire } from './helpers/fakeWorld';

const weapon = (kind: WeaponKind, over: Partial<EquipmentInstance> = {}): EquipmentInstance => ({
  uid: 'w',
  slot: 'weapon',
  kind,
  baseId: kind,
  name: WEAPON_DEFS[kind].name,
  rarity: Rarity.Common,
  level: 1,
  mods: {},
  special: null,
  desc: '',
  sprite: '',
  price: 0,
  ...over,
});

function setup(player = makePlayer()) {
  const world = makeWorld({ player });
  const damage = new DamageSystem(world);
  const combat = new CombatSystem(world);
  const weapons = new WeaponSystem(world);
  wire(world, { damage, combat, weapons, level: { addXp() {}, pending: () => 0, generateChoices: () => [], applyChoice() {}, levelOf: () => 0 } });
  return { world, damage, combat, weapons };
}

describe('大剑（第 8 批 B1）', () => {
  it('武器表包含第六把武器大剑，独立数值与技能名', () => {
    expect(WEAPON_KINDS).toContain('greatsword');
    const def = WEAPON_DEFS.greatsword;
    expect(def.name).toBe('大剑');
    expect(def.skillName).toBe('震地斩');
    expect(def.range).toBe(52);
    expect(def.sfx).toBe('swingHeavy');
    expect(def.ranged).toBe(false);
  });

  it('震地斩命中周围一圈敌人（含身后）并强击退，蓄满附带眩晕；远处敌人不受影响', () => {
    const player = makePlayer({ weapons: [weapon('greatsword'), null], aimAngle: 0 });
    const s = setup(player);
    const front = makeEnemy(1, 30, 0);
    const back = makeEnemy(2, -30, 0);
    const side = makeEnemy(3, 0, 40);
    const far = makeEnemy(4, 140, 0);
    s.world.enemies.push(front, back, side, far);
    s.weapons.castWeaponSkill(3);
    expect(front.hp).toBeLessThan(100);
    expect(back.hp).toBeLessThan(100);
    expect(side.hp).toBeLessThan(100);
    expect(far.hp).toBe(100);
    expect(s.world.combat.hasStatus(front, 'stun')).toBe(true);
    expect(s.world.calls.audio).toContain('slam');
    // 击退方向：身后敌人被朝负方向推开
    expect(back.knockVx).toBeLessThan(0);
  });

  it('大剑进化「碎地者」：震地斩范围 +20%、蓄满眩晕延长到 1 秒', () => {
    const base = makePlayer({ weapons: [weapon('greatsword'), null], aimAngle: 0 });
    const s1 = setup(base);
    const edge = makeEnemy(1, 92, 0); // 基础最大半径 82 + 半宽 5 = 87 < 92
    const near = makeEnemy(2, 40, 0);
    s1.world.enemies.push(edge, near);
    s1.weapons.castWeaponSkill(3);
    expect(edge.hp).toBe(100);
    expect(s1.world.combat.hasStatus(near, 'stun')).toBe(true);

    const evolved = makePlayer({ weapons: [weapon('greatsword', { mods: { evolved: 1 } }), null], aimAngle: 0 });
    const s2 = setup(evolved);
    const edge2 = makeEnemy(1, 92, 0); // 进化最大半径 82 × 1.2 = 98.4 + 5 > 92
    const near2 = makeEnemy(2, 40, 0);
    s2.world.enemies.push(edge2, near2);
    s2.weapons.castWeaponSkill(3);
    expect(edge2.hp).toBeLessThan(100);
    const stun = near2.statuses.find((st) => st.type === 'stun');
    expect(stun).toBeDefined();
    expect(stun!.time).toBeCloseTo(1.0, 5);
  });
});

describe('武器进化（第 8 批 B2）', () => {
  it('六把武器都有进化名与进化说明', () => {
    for (const k of WEAPON_KINDS) {
      expect(EVOLVED_NAMES[k], k).toBeTruthy();
      expect(EVOLVED_DESC[k], k).toContain('已进化');
      expect(EVOLVED_NAMES[k]).not.toBe(WEAPON_DEFS[k].name);
    }
  });

  it('进化条件：武器、未进化、等级 ≥ 4 且已锻造过 +10%', () => {
    const w = weapon('shortsword');
    const low = makePlayer({ level: 1 });
    expect(canEvolveWeapon(setup(low).world, weapon('shortsword', { mods: { attackPct: EVOLVE_FORGE_PCT } }))).toBe(false);
    const w4 = weapon('shortsword', { mods: { attackPct: EVOLVE_FORGE_PCT } });
    const s = setup(makePlayer({ level: EVOLVE_MIN_LEVEL, weapons: [w4, null] }));
    expect(canEvolveWeapon(s.world, w)).toBe(false); // 没强化过
    expect(canEvolveWeapon(s.world, w4)).toBe(true);
    expect(canEvolveWeapon(s.world, weapon('shortsword', { mods: { attackPct: 10, evolved: 1 } }))).toBe(false); // 已进化
    expect(canEvolveWeapon(s.world, null)).toBe(false);
    const armor: EquipmentInstance = { ...weapon('shortsword'), slot: 'armor', kind: null };
    expect(canEvolveWeapon(s.world, armor)).toBe(false);
  });

  it('evolveWeapon 改写名字与描述、标记 mods.evolved、触发装备变更事件，且不可重复进化', () => {
    const inst = weapon('shortsword', { mods: { attackPct: 10 } });
    const s = setup(makePlayer({ level: EVOLVE_MIN_LEVEL, weapons: [inst, null] }));
    const spy = vi.fn();
    s.world.events.on('equipment:changed', spy);
    expect(evolveWeapon(s.world, inst)).toBe(true);
    expect(inst.mods.evolved).toBe(1);
    expect(inst.name).toBe('裂空刃');
    expect(inst.desc).toBe(EVOLVED_DESC.shortsword);
    expect(isEvolvedWeapon(inst)).toBe(true);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(evolveWeapon(s.world, inst)).toBe(false);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(canEvolveWeapon(s.world, inst)).toBe(false);
  });

  it('进化后基础伤害 +15%（同种子对照普攻）', () => {
    const hit = (mods: Record<string, number>): number => {
      const p = makePlayer({ weapons: [weapon('longsword', { mods }), null], aimAngle: 0 });
      const s = setup(p);
      const target = makeEnemy(1, 40, 0);
      s.world.enemies.push(target);
      s.weapons.tryAttack();
      return 100 - target.hp;
    };
    const normal = hit({});
    const evolved = hit({ evolved: 1 });
    expect(normal).toBeGreaterThan(0);
    expect(evolved).toBeGreaterThan(normal);
  });

  it('各武器进化技能差异：裁决眩晕 1 秒、鹰眼箭雨 +2 支、星轨魔弹 +2 枚带小爆炸', () => {
    // 长剑：旋风斩蓄满眩晕 1 秒（原 0.6 秒）
    const long = setup(makePlayer({ weapons: [weapon('longsword', { mods: { evolved: 1 } }), null], aimAngle: 0 }));
    const e1 = makeEnemy(1, 30, 0);
    long.world.enemies.push(e1);
    long.weapons.castWeaponSkill(3);
    const stun1 = e1.statuses.find((st) => st.type === 'stun');
    expect(stun1).toBeDefined();
    expect(stun1!.time).toBeCloseTo(1.0, 5);

    // 弓：箭雨蓄满 7 + 2 = 9 支
    const bow = setup(makePlayer({ weapons: [weapon('bow', { mods: { evolved: 1 } }), null], aimAngle: 0 }));
    bow.weapons.castWeaponSkill(3);
    expect(bow.world.projectiles).toHaveLength(9);
    const bowBase = setup(makePlayer({ weapons: [weapon('bow'), null], aimAngle: 0 }));
    bowBase.weapons.castWeaponSkill(3);
    expect(bowBase.world.projectiles).toHaveLength(7);

    // 法杖：魔弹蓄满 6 + 普攻额外 1 + 进化技能 +2 = 9 枚，且带 14 范围小爆炸
    const staff = setup(makePlayer({ weapons: [weapon('staff', { mods: { evolved: 1 } }), null], aimAngle: 0 }));
    staff.weapons.castWeaponSkill(3);
    expect(staff.world.projectiles).toHaveLength(9);
    expect(staff.world.projectiles.every((pr) => (pr as unknown as { aoeRadius: number }).aoeRadius === 14)).toBe(true);
  });
});
