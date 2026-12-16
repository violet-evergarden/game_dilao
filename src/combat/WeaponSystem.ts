/**
 * 武器系统：冷却管理、近战扇形判定与远程投射物发射。
 * 攻击前会先经过 items.hooks.attack(info)，让被动道具修改本次攻击参数。
 */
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
const SPREAD_STEP = 0.14; // 多发子弹之间的夹角（弧度，约 8°）
const MUZZLE_OFFSET = 8;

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
    // 被动道具可以修改攻击参数（额外弹数、穿透、灼烧、减速、中毒等）
    world.items.hooks.attack(info);

    const aim = player.aimAngle;
    if (info.ranged) this.fireRanged(def, info, aim);
    else this.swingMelee(def, info, aim);

    world.audio.play(def.sfx);
    world.events.emit('player:attack', { weapon: def.kind });
    this.total = Math.max(MIN_COOLDOWN, def.cooldown / player.stats.attackSpeed);
    this.cooldown = this.total;
    return true;
  }

  /** 远程：生成投射物，多发时围绕瞄准方向呈扇形分布 */
  private fireRanged(def: WeaponDef, info: AttackInfo, aim: number): void {
    const world = this.world;
    const player = world.player;
    const n = Math.max(1, 1 + info.extraProjectiles);
    const life = def.projectileSpeed > 0 ? def.range / def.projectileSpeed : 0;

    // 施法 / 放箭光环：在武器尖端扩散一圈
    const castColor = def.kind === 'fire' ? '#f7a83b' : def.kind === 'staff' ? '#8ee8d0' : '#fff0a0';
    world.fx.ring(player.x + Math.cos(aim) * MUZZLE_OFFSET, player.y + Math.sin(aim) * MUZZLE_OFFSET, def.kind === 'fire' ? 13 : 9, castColor, 0.15);
    if (def.kind === 'fire') world.fx.burst('ember', player.x + Math.cos(aim) * MUZZLE_OFFSET, player.y + Math.sin(aim) * MUZZLE_OFFSET);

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
    const heavy = def.kind === 'longsword';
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
