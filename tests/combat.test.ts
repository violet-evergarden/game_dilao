/**
 * 伤害、武器、战斗系统的单元测试（纯逻辑，不依赖 DOM）。
 */
import { describe, expect, it } from 'vitest';
import { CombatSystem } from '../src/combat/CombatSystem';
import { DamageSystem } from '../src/combat/DamageSystem';
import { WeaponSystem } from '../src/combat/WeaponSystem';
import { Rarity } from '../src/core/contracts';
import type { AttackInfo, EquipmentInstance, IWorld, WeaponKind } from '../src/core/contracts';
import { ENEMY_DEFS } from '../src/data/enemies';
import { makeEnemy, makePlayer, makeWorld, wire } from './helpers/fakeWorld';
import type { FakeWorld } from './helpers/fakeWorld';

function setup(over: Partial<IWorld> = {}) {
  const world = makeWorld(over);
  const damage = new DamageSystem(world);
  const combat = new CombatSystem(world);
  const weapons = new WeaponSystem(world);
  wire(world, { damage, combat, weapons, level: { addXp() {}, pending: () => 0, generateChoices: () => [], applyChoice() {}, levelOf: () => 0 } });
  return { world, damage, combat, weapons };
}

const weapon = (kind: WeaponKind): EquipmentInstance => ({
  uid: 'w',
  slot: 'weapon',
  kind,
  baseId: kind,
  name: kind,
  rarity: Rarity.Common,
  level: 1,
  mods: {},
  special: null,
  desc: '',
  sprite: '',
  price: 0,
});

/** 玩家向右射出一颗子弹 */
function shoot(world: FakeWorld, over: Partial<Parameters<FakeWorld['spawnProjectile']>[0]> = {}) {
  return world.spawnProjectile({ x: 0, y: 0, angle: 0, speed: 100, owner: 'player', damage: 10, sprite: 'proj_arrow', radius: 2, life: 2, from: world.player, ...over });
}

describe('DamageSystem', () => {
  it('按防御减伤，且至少造成 1 点', () => {
    const { damage } = setup();
    const guard = makeEnemy(1, 0, 0, { def: ENEMY_DEFS.guard }); // 防御 3
    expect(damage.damageEnemy(guard, 10)).toBe(9); // 10 × (1 − 3/23) = 8.70
    expect(damage.damageEnemy(guard, 0.1)).toBe(1);
  });

  it('坦克词条 +4 防御，破甲按比例无视防御', () => {
    const { damage } = setup();
    const tank = makeEnemy(1, 0, 0, { def: ENEMY_DEFS.guard, tank: true });
    expect(damage.damageEnemy(tank, 10)).toBe(7); // 10 × (1 − 7/27) = 7.41
    const normal = makeEnemy(2, 0, 0, { def: ENEMY_DEFS.guard });
    expect(damage.damageEnemy(normal, 10, { armorPen: 0.5 })).toBe(9); // 防御 1.5 → 9.30
  });

  it('暴击率 100% 时必定暴击，伤害乘暴击倍率', () => {
    const { damage } = setup({ player: makePlayer({ stats: { ...makePlayer().stats, critRate: 1, critDamage: 2 } }) });
    const roll = damage.rollPlayerDamage(1);
    expect(roll.crit).toBe(true);
    expect(roll.amount).toBeGreaterThanOrEqual(18);
    expect(roll.amount).toBeLessThanOrEqual(22);
  });

  it('吸血按比例回复生命', () => {
    const base = makePlayer().stats;
    const player = makePlayer({ hp: 6, stats: { ...base, lifesteal: 0.5 } });
    const { damage } = setup({ player });
    damage.damageEnemy(makeEnemy(1, 0, 0), 10);
    expect(player.hp).toBe(11); // 6 + 10 × 0.5
  });

  it('击杀时进入死亡状态，发放掉落并触发事件与钩子', () => {
    const { world, damage } = setup();
    const e = makeEnemy(1, 0, 0, { hp: 5 });
    let died = 0;
    world.events.on('enemy:died', () => died++);
    expect(damage.damageEnemy(e, 10)).toBe(10);
    expect(e.state).toBe('dead');
    expect(world.stats.kills).toBe(1);
    expect(world.calls.loot).toBe(1);
    expect(world.calls.kill).toBe(1);
    expect(died).toBe(1);
    // 已死亡的目标不再受伤
    expect(damage.damageEnemy(e, 10)).toBe(0);
  });

  it('持续伤害不触发命中钩子', () => {
    const { world, damage } = setup();
    const e = makeEnemy(1, 0, 0);
    damage.damageEnemy(e, 5, { kind: 'dot' });
    expect(world.calls.dealt).toBe(0);
    damage.damageEnemy(e, 5, { kind: 'melee' });
    expect(world.calls.dealt).toBe(1);
  });

  it('击退按抗性衰减，坦克与 Boss 免疫', () => {
    const { damage } = setup();
    const slime = makeEnemy(1, 0, 0);
    damage.damageEnemy(slime, 1, { knockX: 100, knockY: 0 });
    expect(slime.knockVx).toBe(100);
    const skeleton = makeEnemy(2, 0, 0, { def: ENEMY_DEFS.skeleton });
    damage.damageEnemy(skeleton, 1, { knockX: 100, knockY: 0 });
    expect(skeleton.knockVx).toBeCloseTo(80);
    const boss = makeEnemy(3, 0, 0, { boss: true });
    damage.damageEnemy(boss, 1, { knockX: 100, knockY: 0 });
    expect(boss.knockVx).toBe(0);
  });

  it('玩家受伤：防御减伤、护盾抵消、无敌帧、震屏与钩子', () => {
    const base = makePlayer().stats;
    const player = makePlayer({ stats: { ...base, defense: 20 }, shield: 2 });
    const { world, damage } = setup({ player });
    let shakes = 0;
    world.events.on('fx:shake', () => shakes++);
    // 10 × (1 − 20/40) = 5，其中 2 点被护盾抵消
    expect(damage.damagePlayer(10, null, 'melee')).toBe(3);
    expect(player.shield).toBe(0);
    expect(player.hp).toBe(9);
    expect(world.calls.hurt).toBe(1);
    expect(shakes).toBe(1);
    expect(damage.damagePlayer(4, null, 'melee')).toBe(0); // 无敌帧内
    player.invuln = 0;
    expect(damage.damagePlayer(4, null, 'melee')).toBe(2);
    expect(player.hp).toBe(7);
    expect(shakes).toBe(2);
  });

  it('生命归零时玩家死亡', () => {
    const player = makePlayer({ hp: 1 });
    const { damage } = setup({ player });
    damage.damagePlayer(5, null, 'melee');
    expect(player.dead).toBe(true);
    expect(damage.damagePlayer(5, null, 'melee')).toBe(0);
  });
});

describe('WeaponSystem', () => {
  it('没有武器时不能攻击', () => {
    const { weapons } = setup();
    expect(weapons.tryAttack()).toBe(false);
    expect(weapons.cooldownRatio()).toBe(1);
  });

  it('近战命中扇形内有视线的敌人，背后的敌人不受伤', () => {
    const player = makePlayer({ weapons: [weapon('shortsword'), null], aimAngle: 0 });
    const { world, weapons } = setup({ player });
    const front = makeEnemy(1, 20, 0);
    const behind = makeEnemy(2, -20, 0);
    const side = makeEnemy(3, 0, 30);
    world.enemies.push(front, behind, side);
    expect(weapons.tryAttack()).toBe(true);
    expect(front.hp).toBeLessThan(100);
    expect(behind.hp).toBe(100);
    expect(side.hp).toBe(100);
    expect(world.calls.audio).toContain('swing');
  });

  it('攻击受冷却限制', () => {
    const player = makePlayer({ weapons: [weapon('shortsword'), null] });
    const { weapons } = setup({ player });
    expect(weapons.tryAttack()).toBe(true);
    expect(weapons.tryAttack()).toBe(false);
    expect(weapons.cooldownRatio()).toBe(0);
    expect(weapons.cooldownRemaining()).toBeCloseTo(0.34);
    weapons.update(0.2);
    expect(weapons.cooldownRatio()).toBeGreaterThan(0.5);
    weapons.update(0.2);
    expect(weapons.tryAttack()).toBe(true);
  });

  it('攻击速度缩短冷却', () => {
    const base = makePlayer().stats;
    const player = makePlayer({ weapons: [weapon('shortsword'), null], stats: { ...base, attackSpeed: 2 } });
    const { weapons } = setup({ player });
    weapons.tryAttack();
    expect(weapons.cooldownRemaining()).toBeCloseTo(0.17);
  });

  it('远程武器发射子弹；道具钩子追加弹数时呈扇形', () => {
    const player = makePlayer({ weapons: [weapon('bow'), null], aimAngle: 0 });
    const { world, weapons } = setup({ player });
    world.items.hooks.attack = (info: AttackInfo) => {
      info.extraProjectiles += 1;
    };
    expect(weapons.tryAttack()).toBe(true);
    expect(world.projectiles.length).toBe(2);
    const [a, b] = world.projectiles;
    expect(a.owner).toBe('player');
    expect(a.sprite).toBe('proj_arrow');
    expect(a.facing).toBeCloseTo(-0.07);
    expect(b.facing).toBeCloseTo(0.07);
    expect(a.vx).toBeGreaterThan(200);
  });

  it('火焰法术发射带灼烧与爆炸半径的子弹', () => {
    const player = makePlayer({ weapons: [weapon('fire'), null], aimAngle: 0 });
    const { world, weapons } = setup({ player });
    expect(weapons.tryAttack()).toBe(true);
    const p = world.projectiles[0];
    expect(p.burnDps).toBe(3);
    expect(p.burnTime).toBe(3);
    expect(p.aoeRadius).toBe(20);
    expect(p.life).toBeCloseTo(1.2);
  });

  it('近战命中后施加道具追加的异常状态', () => {
    const player = makePlayer({ weapons: [weapon('shortsword'), null], aimAngle: 0 });
    const { world, weapons } = setup({ player });
    world.items.hooks.attack = (info: AttackInfo) => {
      info.slowPct = 0.3;
      info.slowTime = 2;
    };
    const e = makeEnemy(1, 16, 0);
    world.enemies.push(e);
    weapons.tryAttack();
    expect(world.combat.hasStatus(e, 'slow')).toBe(true);
    expect(e.statuses[0].power).toBe(0.3);
  });
});

describe('WeaponSystem 剑气斩', () => {
  it('蓄力越久：剑气越大、伤害越高、飞得越远（通过寿命体现），并穿透所有敌人', () => {
    const player = makePlayer({ weapons: [weapon('shortsword'), null], aimAngle: 0 });
    const { world, weapons } = setup({ player });
    weapons.castSwordWave(0);
    weapons.castSwordWave(3);
    expect(world.projectiles).toHaveLength(2);
    const [minWave, maxWave] = world.projectiles;
    expect(minWave.sprite).toBe('proj_wave');
    expect(minWave.owner).toBe('player');
    expect(maxWave.damage).toBeGreaterThan(minWave.damage * 2.5); // 倍率 1.0 → 3.5
    expect(maxWave.radius).toBeGreaterThan(minWave.radius);
    expect(maxWave.life).toBeGreaterThan(minWave.life);
    expect(maxWave.scale).toBeGreaterThan(minWave.scale);
    expect(minWave.pierce).toBe(99);
  });

  it('剑气飞行时能连续命中路径上的多个敌人（每只一次）', () => {
    const player = makePlayer({ weapons: [weapon('shortsword'), null], aimAngle: 0 });
    const { world, weapons, combat } = setup({ player });
    const a = makeEnemy(1, 30, 0);
    const b = makeEnemy(2, 50, 2);
    const behind = makeEnemy(3, -30, 0);
    world.enemies.push(a, b, behind);
    weapons.castSwordWave(3);
    for (let i = 0; i < 80; i++) combat.update(1 / 60);
    expect(a.hp).toBeLessThan(100);
    expect(b.hp).toBeLessThan(100);
    expect(behind.hp).toBe(100);
  });
});

describe('CombatSystem', () => {
  it('玩家子弹飞行并命中敌人后消失', () => {
    const { world, combat } = setup();
    const e = makeEnemy(1, 20, 0);
    world.enemies.push(e);
    const p = shoot(world);
    combat.update(0.1);
    expect(p.x).toBeCloseTo(10);
    expect(e.hp).toBe(100);
    combat.update(0.1);
    expect(e.hp).toBeLessThan(100);
    expect(p.alive).toBe(false);
  });

  it('穿透弹命中第一个敌人后继续飞行并命中第二个', () => {
    const { world, combat } = setup();
    const a = makeEnemy(1, 10, 0);
    const b = makeEnemy(2, 18, 0);
    world.enemies.push(a, b);
    const p = shoot(world, { pierce: 1 });
    combat.update(0.1);
    expect(a.hp).toBeLessThan(100);
    expect(p.alive).toBe(true);
    expect(p.pierce).toBe(0);
    combat.update(0.1);
    expect(b.hp).toBeLessThan(100);
    expect(p.alive).toBe(false);
  });

  it('爆炸弹命中后对范围内敌人造成伤害并点燃', () => {
    const { world, combat } = setup();
    const a = makeEnemy(1, 10, 0);
    const b = makeEnemy(2, 15, 12);
    const far = makeEnemy(3, 80, 0);
    world.enemies.push(a, b, far);
    const p = shoot(world, { aoeRadius: 20, burnDps: 3, burnTime: 3 });
    combat.update(0.1);
    expect(p.alive).toBe(false);
    expect(a.hp).toBeLessThan(100);
    expect(b.hp).toBeLessThan(100);
    expect(far.hp).toBe(100);
    expect(combat.hasStatus(a, 'burn')).toBe(true);
    expect(world.calls.audio).toContain('explosion');
  });

  it('子弹撞墙或寿命结束后消失', () => {
    const { world, combat } = setup();
    world.solid = (tx) => tx >= 1;
    const p = shoot(world);
    combat.update(0.2);
    expect(p.alive).toBe(false);
    expect(world.calls.audio).not.toContain('explosion');

    const s2 = setup();
    const q = shoot(s2.world, { life: 0.05 });
    s2.combat.update(0.1);
    expect(q.alive).toBe(false);
  });

  it('敌方子弹命中玩家造成伤害', () => {
    const { world, combat } = setup();
    const p = world.spawnProjectile({ x: 20, y: 0, angle: Math.PI, speed: 100, owner: 'enemy', damage: 3, sprite: 'proj_enemy', radius: 3, life: 2 });
    combat.update(0.2);
    expect(world.player.hp).toBe(9);
    expect(p.alive).toBe(false);
  });

  it('追踪弹朝敌人转向', () => {
    const { world, combat } = setup();
    world.enemies.push(makeEnemy(1, 0, 40));
    const p = shoot(world, { homing: 4 });
    for (let i = 0; i < 30; i++) combat.update(1 / 60);
    expect(p.facing).toBeGreaterThan(0.5); // 敌人在 +y 方向：已从 0 转向正角度
    expect(p.vy).toBeGreaterThan(0);
  });

  it('状态叠加规则：灼烧取强、毒素叠层、减速封顶、眩晕对 Boss 缩减', () => {
    const { world, combat } = setup();
    const e = makeEnemy(1, 50, 0);
    const boss = makeEnemy(2, 50, 0, { boss: true });
    combat.applyStatus(e, 'burn', 2, 3);
    combat.applyStatus(e, 'burn', 5, 2);
    expect(e.statuses).toHaveLength(1);
    expect(e.statuses[0].power).toBe(5);
    expect(e.statuses[0].time).toBe(3);

    for (let i = 0; i < 10; i++) combat.applyStatus(e, 'poison', 1.5, 4);
    expect(e.statuses.find((s) => s.type === 'poison')?.stacks).toBe(8);

    combat.applyStatus(e, 'slow', 0.8, 2);
    expect(e.statuses.find((s) => s.type === 'slow')?.power).toBe(0.5);

    combat.applyStatus(boss, 'stun', 1, 1);
    expect(boss.statuses[0].time).toBeCloseTo(0.3);
    combat.applyStatus(e, 'stun', 1, 1);
    expect(combat.hasStatus(e, 'stun')).toBe(true);
  });

  it('持续伤害每 0.5 秒结算一次，到期移除；眩晕结束后进入免疫', () => {
    const { world, combat } = setup();
    const e = makeEnemy(1, 50, 0);
    world.enemies.push(e);
    combat.applyStatus(e, 'burn', 4, 1);
    combat.applyStatus(e, 'stun', 1, 0.3);
    combat.update(0.5);
    expect(e.hp).toBe(98); // 4 × 0.5
    combat.update(0.5);
    expect(e.hp).toBe(96);
    expect(combat.hasStatus(e, 'burn')).toBe(false);
    expect(combat.hasStatus(e, 'stun')).toBe(false);
    expect(e.freezeImmune).toBe(6);
    combat.applyStatus(e, 'stun', 1, 1);
    expect(combat.hasStatus(e, 'stun')).toBe(false);
  });

  it('接触伤害有最小间隔', () => {
    const { world, combat } = setup();
    world.enemies.push(makeEnemy(1, 6, 0, { contactDamage: 1 }));
    combat.update(1 / 60);
    expect(world.player.hp).toBe(11);
    world.player.invuln = 0;
    combat.update(1 / 60);
    expect(world.player.hp).toBe(11);
    world.player.invuln = 0;
    for (let i = 0; i < 40; i++) combat.update(1 / 60);
    expect(world.player.hp).toBe(10);
  });

  it('范围爆炸伤害半径内的敌人，可选伤及玩家', () => {
    const { world, combat } = setup();
    const near = makeEnemy(1, 10, 0);
    const far = makeEnemy(2, 60, 0);
    world.enemies.push(near, far);
    combat.explode(0, 0, 20, 10, world.player, { hurtPlayer: true });
    expect(near.hp).toBe(90);
    expect(far.hp).toBe(100);
    expect(world.player.hp).toBe(2);
  });

  it('敌方射击生成敌方子弹；clear 清除全部子弹', () => {
    const { world, combat } = setup();
    const e = makeEnemy(1, 60, 0);
    const p = combat.enemyShot(e, Math.PI, 2);
    expect(p.owner).toBe('enemy');
    expect(p.sprite).toBe('proj_enemy');
    combat.clear();
    expect(p.alive).toBe(false);
  });
});

describe('WeaponSystem 近战射程与武器技能', () => {
  it('短剑与长剑的攻击距离提升（短剑 32、长剑 46），更远的敌人打不到', () => {
    const short = makePlayer({ weapons: [weapon('shortsword'), null], aimAngle: 0 });
    const s1 = setup({ player: short });
    const near = makeEnemy(1, 28, 0);
    const far = makeEnemy(2, 44, 0);
    s1.world.enemies.push(near, far);
    s1.weapons.tryAttack();
    expect(near.hp).toBeLessThan(100);
    expect(far.hp).toBe(100);

    const long = makePlayer({ weapons: [weapon('longsword'), null], aimAngle: 0 });
    const s2 = setup({ player: long });
    const target = makeEnemy(1, 42, 0);
    s2.world.enemies.push(target);
    s2.weapons.tryAttack();
    expect(target.hp).toBeLessThan(100);
  });

  it('每把武器有独立技能：castWeaponSkill 按当前武器分派', () => {
    // 长剑：旋风斩命中四周所有敌人，蓄满附带眩晕
    const long = makePlayer({ weapons: [weapon('longsword'), null], aimAngle: 0 });
    const s1 = setup({ player: long });
    const front = makeEnemy(1, 30, 0);
    const back = makeEnemy(2, -30, 0);
    const side = makeEnemy(3, 0, 38);
    const away = makeEnemy(4, 90, 0);
    s1.world.enemies.push(front, back, side, away);
    s1.weapons.castWeaponSkill(3);
    expect(front.hp).toBeLessThan(100);
    expect(back.hp).toBeLessThan(100);
    expect(side.hp).toBeLessThan(100);
    expect(away.hp).toBe(100);
    expect(s1.world.combat.hasStatus(front, 'stun')).toBe(true);

    // 弓箭：箭雨一次射出多支带穿透的箭，蓄满数量更多
    const bow = makePlayer({ weapons: [weapon('bow'), null], aimAngle: 0 });
    const s2 = setup({ player: bow });
    s2.weapons.castWeaponSkill(0);
    s2.weapons.castWeaponSkill(3);
    const arrows = s2.world.projectiles.filter((p) => p.sprite === 'proj_arrow');
    expect(arrows.length).toBe(3 + 7);
    expect(arrows[0].pierce).toBe(1);
    expect(Math.hypot(arrows[0].vx, arrows[0].vy)).toBeGreaterThan(250);
    const lastTwo = arrows.slice(-2);
    expect(lastTwo[0].facing).toBeLessThan(lastTwo[1].facing); // 扇形展开

    // 法杖：追踪魔弹呈环形散开并带追踪
    const staff = makePlayer({ weapons: [weapon('staff'), null], aimAngle: 0 });
    const s3 = setup({ player: staff });
    s3.weapons.castWeaponSkill(3);
    const bolts = s3.world.projectiles.filter((p) => p.sprite === 'proj_bolt');
    expect(bolts.length).toBe(6);
    expect(bolts.every((b) => b.homing > 0 && b.armorPen >= 0.5)).toBe(true);
    const angles = bolts.map((b) => Math.atan2(b.vy, b.vx));
    expect(new Set(angles.map((a) => a.toFixed(2))).size).toBe(6);

    // 火焰法术：烈焰新星是一颗带爆炸半径与灼烧的大火球
    const fire = makePlayer({ weapons: [weapon('fire'), null], aimAngle: 0 });
    const s4 = setup({ player: fire });
    s4.weapons.castWeaponSkill(3);
    const ball = s4.world.projectiles[0];
    expect(ball.sprite).toBe('proj_fire');
    expect(ball.aoeRadius).toBeGreaterThanOrEqual(40);
    expect(ball.burnDps).toBeGreaterThanOrEqual(5);
    expect(ball.scale).toBeGreaterThan(1);
    s4.weapons.castWeaponSkill(0);
    const small = s4.world.projectiles[1];
    expect(small.aoeRadius).toBeLessThan(ball.aoeRadius);

    // 短剑 / 空手：剑气斩
    const none = makePlayer({ weapons: [null, null], aimAngle: 0 });
    const s5 = setup({ player: none });
    s5.weapons.castWeaponSkill(1);
    expect(s5.world.projectiles[0].sprite).toBe('proj_wave');
  });
});

describe('远程弹道', () => {
  it('高速子弹用扫掠判定，不会从敌人身上穿过', () => {
    const { world, combat } = setup();
    const e = makeEnemy(1, 40, 0);
    world.enemies.push(e);
    const p = shoot(world, { x: 0, y: 0, speed: 2400 }); // 一帧飞 40 像素
    combat.update(1 / 60);
    expect(e.hp).toBeLessThan(100);
    expect(p.alive).toBe(false);
  });

  it('追踪子弹会朝附近敌人拐弯并命中', () => {
    const { world, combat } = setup();
    const e = makeEnemy(1, 60, 40);
    world.enemies.push(e);
    const p = shoot(world, { x: 0, y: 0, angle: 0, speed: 150, homing: 6, life: 3 });
    const start = Math.atan2(p.vy, p.vx);
    combat.update(1 / 60);
    const turned = Math.atan2(p.vy, p.vx);
    expect(turned).toBeGreaterThan(start); // 向下拐向敌人
    for (let i = 0; i < 60 && p.alive; i++) combat.update(1 / 60);
    expect(e.hp).toBeLessThan(100);
  });
});
