/**
 * 武器系统：冷却管理、近战扇形判定、远程投射物发射，以及每把武器各自的蓄力技能。
 * 攻击前会先经过 items.hooks.attack(info)，让被动道具修改本次攻击参数。
 */
import { SWORD_WAVE_MAX_CHARGE } from '../core/contracts';
import type {
  AttackInfo,
  IEnemy,
  IWeaponSystem,
  IWorld,
  WeaponDef,
} from '../core/contracts';
import { angleDiff } from '../core/math';
import { WEAPON_DEFS } from '../data/weapons';

const SLASH_COLOR = '#f2f0e6'; // Palette.white
const SLASH_COLOR_HEAVY = '#ffe9a0'; // 长剑：更亮的金色刀光
const MUZZLE_COLORS: Record<string, string[]> = {
  proj_arrow: ['#fff0a0', '#f2f0e6'],
  proj_bolt: ['#8ee8d0', '#b9dcff', '#dcb8ff'],
  proj_fire: ['#f7a83b', '#ffd24a', '#f0705a'],
};
const MIN_COOLDOWN = 0.08;
// ---- 剑气斩（短剑技能） ----
/** 蓄力 0 秒时的最小伤害倍率 / 蓄满（3 秒）时的最大伤害倍率 */
const WAVE_MIN_MULT = 1.0;
const WAVE_MAX_MULT = 3.5;
/** 剑气飞行距离：最短 64，蓄满 240（像素） */
const WAVE_MIN_RANGE = 64;
const WAVE_MAX_RANGE = 240;
/** 剑气飞行速度（像素/秒） */
const WAVE_SPEED = 260;
/** 剑气命中半径：最短 6，蓄满 14（像素） */
const WAVE_MIN_RADIUS = 6;
const WAVE_MAX_RADIUS = 14;
/** 剑气击退：最短 100，蓄满 220 */
const WAVE_MIN_KNOCKBACK = 100;
const WAVE_MAX_KNOCKBACK = 220;
// ---- 旋风斩（长剑技能） ----
const WHIRL_MIN_RADIUS = 30;
const WHIRL_MAX_RADIUS = 52;
const WHIRL_MIN_MULT = 1.1;
const WHIRL_MAX_MULT = 3.2;
const WHIRL_MIN_KNOCKBACK = 130;
const WHIRL_MAX_KNOCKBACK = 260;
/** 蓄满时的眩晕时间（秒） */
const WHIRL_FULL_STUN = 0.6;
// ---- 箭雨（弓箭技能） ----
const VOLLEY_MIN_ARROWS = 3;
const VOLLEY_MAX_ARROWS = 7;
/** 扇形总张角：最小约 21°，蓄满约 46° */
const VOLLEY_MIN_SPREAD = 0.36;
const VOLLEY_MAX_SPREAD = 0.8;
const VOLLEY_MIN_MULT = 0.75;
const VOLLEY_MAX_MULT = 1.35;
const VOLLEY_MIN_RANGE = 150;
const VOLLEY_MAX_RANGE = 240;
const VOLLEY_SPEED = 300;
// ---- 追踪魔弹（法杖技能） ----
const BOLT_MIN_COUNT = 2;
const BOLT_MAX_COUNT = 6;
const BOLT_MIN_MULT = 0.7;
const BOLT_MAX_MULT = 1.25;
const BOLT_SPEED = 165;
const BOLT_LIFE = 1.6;
const BOLT_HOMING = 5.5;
// ---- 烈焰新星（火焰法术技能） ----
const NOVA_MIN_MULT = 1.5;
const NOVA_MAX_MULT = 3.8;
const NOVA_MIN_AOE = 24;
const NOVA_MAX_AOE = 44;
const NOVA_MIN_RANGE = 110;
const NOVA_MAX_RANGE = 200;
const NOVA_SPEED = 170;
const NOVA_MIN_BURN = 3;
const NOVA_MAX_BURN = 6;
// ---- 震地斩（大剑技能，第 8 批 B1） ----
const QUAKE_MIN_RADIUS = 44;
const QUAKE_MAX_RADIUS = 82;
const QUAKE_MIN_MULT = 1.6;
const QUAKE_MAX_MULT = 3.2;
const QUAKE_MIN_KNOCK = 180;
const QUAKE_MAX_KNOCK = 300;
const QUAKE_FULL_STUN = 0.7;

const SPREAD_STEP = 0.14; // 多发子弹之间的夹角（弧度，约 8°）
const MUZZLE_OFFSET = 9;

/** 命中后施加异常状态所需的最小字段集（AttackInfo 与 IProjectile 都满足） */
export interface HitStatusSource {
  burnDps: number;
  burnTime: number;
  slowPct: number;
  slowTime: number;
  poisonDps: number;
  poisonTime: number;
}

/** 近战命中与子弹命中共用的状态施加逻辑 */
export function applyHitStatuses(world: IWorld, target: IEnemy, src: HitStatusSource): void {
  if (!target.alive || target.state === 'dead') return;
  const combat = world.combat;
  if (src.burnDps > 0) combat.applyStatus(target, 'burn', src.burnDps, src.burnTime);
  if (src.slowPct > 0) combat.applyStatus(target, 'slow', src.slowPct, src.slowTime);
  if (src.poisonDps > 0) combat.applyStatus(target, 'poison', src.poisonDps, src.poisonTime);
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export class WeaponSystem implements IWeaponSystem {
  /** 剩余冷却（秒） */
  cooldown = 0;
  /** 上次攻击的总冷却（秒），供 UI 计算冷却比例 */
  total = 0;

  constructor(private readonly world: IWorld) {}

  update(dt: number): void {
    if (this.cooldown > 0) {
      this.cooldown -= dt;
      if (this.cooldown < 0) this.cooldown = 0;
    }
  }

  cooldownRatio(): number {
    if (!this.world.player.weapon || this.total <= 0) return 1;
    const r = 1 - this.cooldown / this.total;
    return r < 0 ? 0 : r > 1 ? 1 : r;
  }

  cooldownRemaining(): number {
    return this.cooldown;
  }

  tryAttack(): boolean {
    const world = this.world;
    const player = world.player;
    const weapon = player.weapon;
    if (!weapon || player.dead || this.cooldown > 0) return false;
    const kind = weapon.kind;
    if (!kind) return false;
    const def: WeaponDef | undefined = WEAPON_DEFS[kind];
    if (!def) return false;

    const info = this.buildAttackInfo(def);
    const aim = player.aimAngle;
    if (info.ranged) this.fireRanged(def, info, aim);
    else this.swingMelee(def, info, aim);

    world.audio.play(def.sfx);
    world.events.emit('player:attack', { weapon: def.kind });
    this.total = Math.max(MIN_COOLDOWN, def.cooldown / player.stats.attackSpeed);
    this.cooldown = this.total;
    return true;
  }

  /** 组装一次攻击的可变参数，并交给被动道具 / 饰品钩子修改 */
  private buildAttackInfo(def: WeaponDef): AttackInfo {
    const info: AttackInfo = {
      weapon: def.kind,
      ranged: def.ranged,
      damageMult: def.damage,
      critBonus: def.critBonus,
      extraProjectiles: 0,
      pierce: def.pierce,
      burnDps: def.burnDps,
      burnTime: def.burnTime,
      slowPct: 0,
      slowTime: 0,
      poisonDps: 0,
      poisonTime: 0,
    };
    this.world.items.hooks.attack(info);
    // 武器进化通用加成（第 8 批 B2）：基础伤害 +15%；弓多穿透 1、法杖普攻多发 1 枚、火焰灼烧 +1 秒
    const weapon = this.world.player.weapon;
    if (weapon && weapon.mods.evolved) {
      info.damageMult *= 1.15;
      if (def.kind === 'bow') info.pierce += 1;
      else if (def.kind === 'staff') info.extraProjectiles += 1;
      else if (def.kind === 'fire') info.burnTime += 1;
    }
    return info;
  }

  // ============================================================
  // 武器技能（右键 / Q 按住蓄力，松开释放；每把武器各不相同）
  // ============================================================

  /** 按当前武器释放对应技能；空手时释放剑气斩 */
  castWeaponSkill(chargeSec: number): void {
    const kind = this.world.player.weapon?.kind;
    switch (kind) {
      case 'longsword':
        this.castWhirlwind(chargeSec);
        break;
      case 'greatsword':
        this.castQuake(chargeSec);
        break;
      case 'bow':
        this.castArrowVolley(chargeSec);
        break;
      case 'staff':
        this.castArcaneBolts(chargeSec);
        break;
      case 'fire':
        this.castFireNova(chargeSec);
        break;
      default:
        this.castSwordWave(chargeSec);
        break;
    }
  }

  /**
   * 剑气斩（短剑）：沿玩家的攻击方向（aimAngle）发出一道月牙剑气，穿透路径上的所有敌人。
   * 蓄力越久（chargeSec 越大，最多 3 秒）→ 飞得越远、伤害越高、剑气越大、击退越强。
   */
  castSwordWave(chargeSec: number): void {
    const world = this.world;
    const player = world.player;
    const r = clamp01(chargeSec / SWORD_WAVE_MAX_CHARGE);
    const mult = WAVE_MIN_MULT + (WAVE_MAX_MULT - WAVE_MIN_MULT) * r;
    const range = WAVE_MIN_RANGE + (WAVE_MAX_RANGE - WAVE_MIN_RANGE) * r;
    const radius = WAVE_MIN_RADIUS + (WAVE_MAX_RADIUS - WAVE_MIN_RADIUS) * r;
    const knockback = WAVE_MIN_KNOCKBACK + (WAVE_MAX_KNOCKBACK - WAVE_MIN_KNOCKBACK) * r;
    const full = r >= 0.999;
    const color = full ? '#ffd24a' : r >= 0.6 ? '#ffe9a0' : '#8ee8d0';

    const angle = player.aimAngle;
    const info = this.skillInfo('shortsword', mult);
    const sx = player.x + Math.cos(angle) * 12;
    const sy = player.y + Math.sin(angle) * 12;
    // 进化「裂空刃」（第 8 批 B2）：主剑气之外再向两侧各分出一道稍小的剑气
    const evolved = !!(player.weapon && player.weapon.mods.evolved);
    const offsets: number[] = evolved ? [0, -0.2, 0.2] : [0];
    for (let k = 0; k < offsets.length; k++) {
      const isSide = offsets[k] !== 0;
      const ang = angle + offsets[k];
      const roll = world.damage.rollPlayerDamage(info.damageMult * (isSide ? 0.75 : 1), info.critBonus);
      world.spawnProjectile({
        x: player.x + Math.cos(ang) * 12,
        y: player.y + Math.sin(ang) * 12,
        angle: ang,
        speed: WAVE_SPEED,
        owner: 'player',
        damage: roll.amount,
        sprite: 'proj_wave',
        radius: isSide ? Math.max(4, radius - 2) : radius,
        life: (isSide ? range * 0.82 : range) / WAVE_SPEED,
        pierce: 99, // 穿透路径上的所有敌人
        crit: roll.crit,
        knockback,
        armorPen: 0.25,
        from: player,
        burnDps: info.burnDps,
        burnTime: info.burnTime,
        slowPct: info.slowPct,
        slowTime: info.slowTime,
        poisonDps: info.poisonDps,
        poisonTime: info.poisonTime,
        scale: isSide ? 2 + Math.round(r) : 2 + Math.round(r * 2), // 2～4 倍：蓄力越久剑气越大
      });
    }

    // 释放演出：刀光 + 剑尖闪光 + 扩散环
    world.fx.slash(player.x, player.y, angle, 26 + 14 * r, 1.3, color);
    world.fx.burst(full ? 'crit' : 'magic', sx, sy);
    world.fx.ring(sx, sy, 12 + 14 * r, color, 0.25);
    world.audio.play('wave');
    if (full) world.audio.play('magic');
    world.events.emit('player:attack', { weapon: player.weapon?.kind ?? 'shortsword' });
  }

  /** 旋风斩（长剑）：以自身为中心横扫一圈，命中范围内所有敌人并强力击退；蓄满附带眩晕 */
  private castWhirlwind(chargeSec: number): void {
    const world = this.world;
    const player = world.player;
    const r = clamp01(chargeSec / SWORD_WAVE_MAX_CHARGE);
    // 进化「裁决」（第 8 批 B2）：范围 +25%、击退 ×1.5、蓄满眩晕延长到 1 秒
    const evolved = !!(player.weapon && player.weapon.mods.evolved);
    const radius = (WHIRL_MIN_RADIUS + (WHIRL_MAX_RADIUS - WHIRL_MIN_RADIUS) * r) * (evolved ? 1.25 : 1);
    const mult = WHIRL_MIN_MULT + (WHIRL_MAX_MULT - WHIRL_MIN_MULT) * r;
    const knockback = (WHIRL_MIN_KNOCKBACK + (WHIRL_MAX_KNOCKBACK - WHIRL_MIN_KNOCKBACK) * r) * (evolved ? 1.5 : 1);
    const full = r >= 0.999;
    const color = full ? '#ffd24a' : '#ffe9a0';
    const info = this.skillInfo('longsword', mult);
    const enemies = world.enemies;

    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (!e.alive || e.state === 'dead') continue;
      const dx = e.x - player.x;
      const dy = e.y - player.y;
      const d2 = dx * dx + dy * dy;
      const reach = radius + Math.max(e.hw, e.hh);
      if (d2 > reach * reach) continue;
      if (!world.collision.lineOfSight(player.x, player.y, e.x, e.y)) continue;
      const d = Math.sqrt(d2) || 1;
      const nx = d2 < 1e-6 ? Math.cos(player.aimAngle) : dx / d;
      const ny = d2 < 1e-6 ? Math.sin(player.aimAngle) : dy / d;
      const roll = world.damage.rollPlayerDamage(info.damageMult, info.critBonus);
      world.damage.damageEnemy(e, roll.amount, {
        kind: 'melee',
        from: player,
        crit: roll.crit,
        knockX: nx * knockback,
        knockY: ny * knockback,
      });
      applyHitStatuses(world, e, info);
      if (full) world.combat.applyStatus(e, 'stun', 1, evolved ? 1.0 : WHIRL_FULL_STUN);
      world.fx.ring(e.x, e.y, 9, color, 0.14);
      if (roll.crit) world.fx.burst('crit', e.x, e.y);
    }

    // 两段相对的刀光合起来是一整圈
    world.fx.slash(player.x, player.y, player.aimAngle, radius, Math.PI * 0.95, color);
    world.fx.slash(player.x, player.y, player.aimAngle + Math.PI, radius, Math.PI * 0.95, SLASH_COLOR);
    world.fx.ring(player.x, player.y, radius, color, 0.26);
    world.fx.burst(full ? 'crit' : 'spark', player.x + Math.cos(player.aimAngle) * radius * 0.6, player.y + Math.sin(player.aimAngle) * radius * 0.6);
    world.audio.play('swingHeavy');
    world.audio.play('wave');
    if (full) world.events.emit('fx:shake', { amount: 2, duration: 0.12 });
    world.events.emit('player:attack', { weapon: 'longsword' });
  }

  /** 箭雨（弓箭）：蓄力后呈扇形一次射出多支利箭，蓄得越久箭越多、射得越远，箭矢可穿透 1 个敌人 */
  private castArrowVolley(chargeSec: number): void {
    const world = this.world;
    const player = world.player;
    const r = clamp01(chargeSec / SWORD_WAVE_MAX_CHARGE);
    const mult = VOLLEY_MIN_MULT + (VOLLEY_MAX_MULT - VOLLEY_MIN_MULT) * r;
    const range = VOLLEY_MIN_RANGE + (VOLLEY_MAX_RANGE - VOLLEY_MIN_RANGE) * r;
    const spread = VOLLEY_MIN_SPREAD + (VOLLEY_MAX_SPREAD - VOLLEY_MIN_SPREAD) * r;
    const full = r >= 0.999;
    const aim = player.aimAngle;
    const info = this.skillInfo('bow', mult);
    const evolved = !!(player.weapon && player.weapon.mods.evolved);
    const count = Math.round(VOLLEY_MIN_ARROWS + (VOLLEY_MAX_ARROWS - VOLLEY_MIN_ARROWS) * r) + Math.max(0, info.extraProjectiles) + (evolved ? 2 : 0);
    const life = range / VOLLEY_SPEED;
    const mx = player.x + Math.cos(aim) * MUZZLE_OFFSET;
    const my = player.y + Math.sin(aim) * MUZZLE_OFFSET;
    world.fx.ring(mx, my, 10 + r * 10, full ? '#ffd24a' : '#fff0a0', 0.18);

    for (let i = 0; i < count; i++) {
      const angle = aim + (count > 1 ? (i / (count - 1) - 0.5) * spread : 0);
      const roll = world.damage.rollPlayerDamage(info.damageMult, info.critBonus);
      const sx = player.x + Math.cos(angle) * MUZZLE_OFFSET;
      const sy = player.y + Math.sin(angle) * MUZZLE_OFFSET;
      world.fx.trail(sx, sy, '#fff0a0');
      world.spawnProjectile({
        x: sx,
        y: sy,
        angle,
        speed: VOLLEY_SPEED,
        owner: 'player',
        damage: roll.amount,
        sprite: 'proj_arrow',
        radius: 2,
        life,
        pierce: 1 + info.pierce + (evolved ? 1 : 0),
        crit: roll.crit,
        knockback: 70,
        burnDps: info.burnDps,
        burnTime: info.burnTime,
        slowPct: info.slowPct,
        slowTime: info.slowTime,
        poisonDps: info.poisonDps,
        poisonTime: info.poisonTime,
        armorPen: 0.1,
        from: player,
      });
    }
    world.fx.burst('muzzle', mx, my);
    world.audio.play('shoot');
    world.audio.play('wave');
    if (full) world.fx.burst('spark', mx, my);
    world.events.emit('player:attack', { weapon: 'bow' });
  }

  /** 追踪魔弹（法杖）：释放一圈奥术飞弹，自动追踪最近的敌人，可穿透护甲 */
  private castArcaneBolts(chargeSec: number): void {
    const world = this.world;
    const player = world.player;
    const r = clamp01(chargeSec / SWORD_WAVE_MAX_CHARGE);
    const mult = BOLT_MIN_MULT + (BOLT_MAX_MULT - BOLT_MIN_MULT) * r;
    const full = r >= 0.999;
    const aim = player.aimAngle;
    const info = this.skillInfo('staff', mult);
    const evolved = !!(player.weapon && player.weapon.mods.evolved);
    const count = Math.round(BOLT_MIN_COUNT + (BOLT_MAX_COUNT - BOLT_MIN_COUNT) * r) + Math.max(0, info.extraProjectiles) + (evolved ? 2 : 0);

    for (let i = 0; i < count; i++) {
      // 从瞄准方向开始绕一圈散开，再各自拐向附近的敌人
      const angle = aim + (i / count) * Math.PI * 2;
      const roll = world.damage.rollPlayerDamage(info.damageMult, info.critBonus);
      const sx = player.x + Math.cos(angle) * 8;
      const sy = player.y + Math.sin(angle) * 8;
      world.spawnProjectile({
        x: sx,
        y: sy,
        angle,
        speed: BOLT_SPEED,
        owner: 'player',
        damage: roll.amount,
        sprite: 'proj_bolt',
        radius: 3,
        life: BOLT_LIFE,
        pierce: info.pierce,
        homing: BOLT_HOMING,
        aoeRadius: evolved ? 14 : 0,
        crit: roll.crit,
        knockback: 35,
        burnDps: info.burnDps,
        burnTime: info.burnTime,
        slowPct: info.slowPct,
        slowTime: info.slowTime,
        poisonDps: info.poisonDps,
        poisonTime: info.poisonTime,
        armorPen: 0.5,
        from: player,
      });
    }
    world.fx.ring(player.x, player.y, 10 + r * 10, full ? '#dcb8ff' : '#8ee8d0', 0.22);
    world.fx.burst('magic', player.x, player.y);
    world.audio.play('magic');
    world.audio.play('wave');
    if (full) world.fx.burst('crit', player.x, player.y);
    world.events.emit('player:attack', { weapon: 'staff' });
  }

  /** 烈焰新星（火焰法术）：掷出一颗巨大的爆裂火球，命中或飞到尽头时爆炸并灼烧范围内敌人 */
  private castFireNova(chargeSec: number): void {
    const world = this.world;
    const player = world.player;
    const r = clamp01(chargeSec / SWORD_WAVE_MAX_CHARGE);
    const mult = NOVA_MIN_MULT + (NOVA_MAX_MULT - NOVA_MIN_MULT) * r;
    // 进化「日珥」（第 8 批 B2）：爆炸范围 +20%、灼烧延长 2 秒
    const evolved = !!(player.weapon && player.weapon.mods.evolved);
    const aoe = (NOVA_MIN_AOE + (NOVA_MAX_AOE - NOVA_MIN_AOE) * r) * (evolved ? 1.2 : 1);
    const range = NOVA_MIN_RANGE + (NOVA_MAX_RANGE - NOVA_MIN_RANGE) * r;
    const full = r >= 0.999;
    const aim = player.aimAngle;
    const info = this.skillInfo('fire', mult);
    info.burnDps = Math.max(info.burnDps, NOVA_MIN_BURN + (NOVA_MAX_BURN - NOVA_MIN_BURN) * r);
    info.burnTime = Math.max(info.burnTime, 3 + r) + (evolved ? 2 : 0);
    const roll = world.damage.rollPlayerDamage(info.damageMult, info.critBonus);
    const sx = player.x + Math.cos(aim) * 14;
    const sy = player.y + Math.sin(aim) * 14;

    world.spawnProjectile({
      x: sx,
      y: sy,
      angle: aim,
      speed: NOVA_SPEED,
      owner: 'player',
      damage: roll.amount,
      sprite: 'proj_fire',
      radius: 4 + Math.round(r * 2),
      life: range / NOVA_SPEED,
      pierce: 0,
      crit: roll.crit,
      knockback: 90,
      aoeRadius: aoe,
      burnDps: info.burnDps,
      burnTime: info.burnTime,
      armorPen: 0.1,
      from: player,
      scale: 2 + Math.round(r * 2), // 2～4 倍大火球
    });

    world.fx.ring(sx, sy, 12 + 10 * r, '#f7a83b', 0.2);
    world.fx.burst('fire', sx, sy);
    world.fx.burst('ember', sx, sy);
    world.audio.play('fire');
    world.audio.play('wave');
    if (full) world.audio.play('explosion');
    if (full) world.events.emit('fx:shake', { amount: 2, duration: 0.12 });
    world.events.emit('player:attack', { weapon: 'fire' });
  }

  /** 震地斩（大剑）：蓄力重砸地面，对周围一圈敌人造成伤害与强击退；蓄满附带眩晕。进化「碎地者」范围 +20%、眩晕更长 */
  private castQuake(chargeSec: number): void {
    const world = this.world;
    const player = world.player;
    const r = clamp01(chargeSec / SWORD_WAVE_MAX_CHARGE);
    const evolved = !!(player.weapon && player.weapon.mods.evolved);
    const radius = (QUAKE_MIN_RADIUS + (QUAKE_MAX_RADIUS - QUAKE_MIN_RADIUS) * r) * (evolved ? 1.2 : 1);
    const mult = QUAKE_MIN_MULT + (QUAKE_MAX_MULT - QUAKE_MIN_MULT) * r;
    const knockback = QUAKE_MIN_KNOCK + (QUAKE_MAX_KNOCK - QUAKE_MIN_KNOCK) * r;
    const full = r >= 0.999;
    const color = full ? '#ffd24a' : '#ffb066';
    const info = this.skillInfo('greatsword', mult);
    const enemies = world.enemies;

    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (!e.alive || e.state === 'dead') continue;
      const dx = e.x - player.x;
      const dy = e.y - player.y;
      const d2 = dx * dx + dy * dy;
      const reach = radius + Math.max(e.hw, e.hh);
      if (d2 > reach * reach) continue;
      if (!world.collision.lineOfSight(player.x, player.y, e.x, e.y)) continue;
      const d = Math.sqrt(d2) || 1;
      const nx = d2 < 1e-6 ? Math.cos(player.aimAngle) : dx / d;
      const ny = d2 < 1e-6 ? Math.sin(player.aimAngle) : dy / d;
      const roll = world.damage.rollPlayerDamage(info.damageMult, info.critBonus);
      world.damage.damageEnemy(e, roll.amount, {
        kind: 'melee',
        from: player,
        crit: roll.crit,
        knockX: nx * knockback,
        knockY: ny * knockback,
      });
      applyHitStatuses(world, e, info);
      if (full) world.combat.applyStatus(e, 'stun', 1, evolved ? QUAKE_FULL_STUN + 0.3 : QUAKE_FULL_STUN);
      world.fx.ring(e.x, e.y, 9, color, 0.14);
    }

    world.fx.ring(player.x, player.y, radius, color, 0.28);
    world.fx.ring(player.x, player.y, Math.round(radius * 0.55), full ? '#fff0a0' : '#ffe9a0', 0.2);
    world.fx.burst(full ? 'crit' : 'dust', player.x, player.y + player.hh);
    world.fx.burst(full ? 'explosion' : 'spark', player.x + Math.cos(player.aimAngle) * 14, player.y + Math.sin(player.aimAngle) * 14);
    world.audio.play('slam');
    world.audio.play('wave');
    world.events.emit('fx:shake', { amount: full ? 3 : 1.5, duration: full ? 0.18 : 0.1 });
    world.events.emit('player:attack', { weapon: 'greatsword' });
  }

  /** 技能参数：在武器基础攻击参数上覆盖伤害倍率 */
  private skillInfo(kind: WeaponDef['kind'], mult: number): AttackInfo {
    const info = this.buildAttackInfo(WEAPON_DEFS[kind]);
    info.damageMult = mult;
    return info;
  }

  // ============================================================
  // 普通攻击
  // ============================================================

  /** 远程：生成投射物，多发时围绕瞄准方向呈扇形分布 */
  private fireRanged(def: WeaponDef, info: AttackInfo, aim: number): void {
    const world = this.world;
    const player = world.player;
    const n = Math.max(1, 1 + info.extraProjectiles);
    const life = def.projectileSpeed > 0 ? def.range / def.projectileSpeed : 0;

    // 施法 / 放箭光环：在武器尖端扩散一圈
    const castColor = def.kind === 'fire' ? '#f7a83b' : def.kind === 'staff' ? '#8ee8d0' : '#fff0a0';
    const mx = player.x + Math.cos(aim) * MUZZLE_OFFSET;
    const my = player.y + Math.sin(aim) * MUZZLE_OFFSET;
    world.fx.ring(mx, my, def.kind === 'fire' ? 13 : 9, castColor, 0.15);
    if (def.kind === 'fire') world.fx.burst('ember', mx, my);

    for (let i = 0; i < n; i++) {
      const angle = aim + (i - (n - 1) / 2) * SPREAD_STEP;
      const roll = world.damage.rollPlayerDamage(info.damageMult, info.critBonus);
      const sx = player.x + Math.cos(angle) * MUZZLE_OFFSET;
      const sy = player.y + Math.sin(angle) * MUZZLE_OFFSET;
      // 枪口 / 杖尖闪光
      world.fx.burst('muzzle', sx, sy);
      const glow = MUZZLE_COLORS[def.projectileSprite];
      if (glow) world.fx.trail(sx, sy, glow[(i + Math.floor(world.time.frame / 3)) % glow.length]);
      world.spawnProjectile({
        x: sx,
        y: sy,
        angle,
        speed: def.projectileSpeed,
        owner: 'player',
        damage: roll.amount,
        sprite: def.projectileSprite,
        radius: def.projectileRadius,
        life,
        pierce: info.pierce,
        homing: def.homing,
        aoeRadius: def.aoeRadius,
        crit: roll.crit,
        knockback: def.knockback,
        burnDps: info.burnDps,
        burnTime: info.burnTime,
        slowPct: info.slowPct,
        slowTime: info.slowTime,
        poisonDps: info.poisonDps,
        poisonTime: info.poisonTime,
        armorPen: def.armorPen,
        from: player,
      });
    }
  }

  /** 近战：对扇形范围内、有视线的存活敌人逐个结算伤害与击退 */
  private swingMelee(def: WeaponDef, info: AttackInfo, aim: number): void {
    const world = this.world;
    const player = world.player;
    const enemies = world.enemies;
    const reach = def.range;
    const halfArc = def.arc / 2;
    const heavy = def.kind === 'longsword' || def.kind === 'greatsword';
    let hits = 0;

    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (!e.alive || e.state === 'dead') continue;
      const dx = e.x - player.x;
      const dy = e.y - player.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      const half = Math.max(e.hw, e.hh);
      if (d > reach + half) continue;
      const ang = d < 1e-6 ? aim : Math.atan2(dy, dx);
      // 敌人有体积，允许的角度容差随其半宽增大
      if (Math.abs(angleDiff(aim, ang)) > halfArc + Math.atan2(half, d)) continue;
      if (!world.collision.lineOfSight(player.x, player.y, e.x, e.y)) continue;

      const roll = world.damage.rollPlayerDamage(info.damageMult, info.critBonus);
      const nx = d < 1e-6 ? Math.cos(aim) : dx / d;
      const ny = d < 1e-6 ? Math.sin(aim) : dy / d;
      world.damage.damageEnemy(e, roll.amount, {
        kind: 'melee',
        from: player,
        crit: roll.crit,
        knockX: nx * def.knockback,
        knockY: ny * def.knockback,
      });
      applyHitStatuses(world, e, info);
      // 每个被砍中的敌人身上闪一圈命中环（长剑为金色，短剑为白色）
      world.fx.ring(e.x, e.y, 8, heavy ? SLASH_COLOR_HEAVY : SLASH_COLOR, 0.12);
      hits++;
    }

    // 刀光：长剑用更亮的金色并带一圈冲击环；命中多个目标时额外迸出火花
    world.fx.slash(player.x, player.y, aim, def.range, def.arc, heavy ? SLASH_COLOR_HEAVY : SLASH_COLOR);
    const tipX = player.x + Math.cos(aim) * def.range;
    const tipY = player.y + Math.sin(aim) * def.range;
    if (heavy) {
      world.fx.ring(player.x + Math.cos(aim) * def.range * 0.55, player.y + Math.sin(aim) * def.range * 0.55, 12, SLASH_COLOR_HEAVY, 0.14);
      world.fx.burst('spark', tipX, tipY);
    } else if (hits > 0) {
      world.fx.burst('spark', tipX, tipY);
    }
    if (hits >= 3) world.fx.burst('spark', player.x + Math.cos(aim) * def.range * 0.6, player.y + Math.sin(aim) * def.range * 0.6);
  }
}
