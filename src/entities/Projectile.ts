/**
 * 投射物实体（玩家子弹与敌方子弹共用，通过对象池复用）。
 * 命中、撞墙、爆炸全部由 CombatSystem 处理；这里只负责按 ProjectileInit 重置字段与直线飞行。
 */
import type { IEntity, IProjectile, ProjectileInit } from '../core/contracts';
import { Entity } from './Entity';

export class Projectile extends Entity implements IProjectile {
  owner: 'player' | 'enemy' = 'player';
  damage = 0;
  radius = 0;
  /** 剩余寿命（秒） */
  life = 0;
  /** 还能穿透几个敌人 */
  pierce = 0;
  homing = 0;
  aoeRadius = 0;
  crit = false;
  knockback = 0;
  burnDps = 0;
  burnTime = 0;
  slowPct = 0;
  slowTime = 0;
  poisonDps = 0;
  poisonTime = 0;
  armorPen = 0;
  /** 伤害来源 */
  from: IEntity | null = null;
  /** 已命中过的实体 id（穿透时防止重复命中） */
  hitIds: number[] = [];
  /** 绘制放大倍数（整数） */
  scale = 1;
  /** 是否为抛物线弹 */
  lob = false;

  constructor() {
    super();
  }

  /** 对象池复用：按 ProjectileInit 重置所有字段（缺省值见 contracts.ts） */
  reset(init: ProjectileInit): void {
    this.x = init.x;
    this.y = init.y;
    this.px = init.x;
    this.py = init.y;
    this.facing = init.angle;
    this.vx = Math.cos(init.angle) * init.speed;
    this.vy = Math.sin(init.angle) * init.speed;
    this.owner = init.owner;
    this.damage = init.damage;
    this.radius = init.radius;
    this.hw = init.radius;
    this.hh = init.radius;
    this.life = init.life;
    this.pierce = init.pierce ?? 0;
    this.homing = init.homing ?? 0;
    this.aoeRadius = init.aoeRadius ?? 0;
    this.crit = init.crit ?? false;
    this.knockback = init.knockback ?? 0;
    this.burnDps = init.burnDps ?? 0;
    this.burnTime = init.burnTime ?? 0;
    this.slowPct = init.slowPct ?? 0;
    this.slowTime = init.slowTime ?? 0;
    this.poisonDps = init.poisonDps ?? 0;
    this.poisonTime = init.poisonTime ?? 0;
    this.armorPen = init.armorPen ?? 0;
    this.from = init.from ?? null;
    this.lob = init.lob ?? false;
    this.scale = Math.max(1, Math.round(init.scale ?? 1));
    this.hitIds.length = 0;
    this.sprite = init.sprite;
    this.alive = true;
    this.alpha = 1;
    this.flash = 0;
    this.anim.name = 'idle';
    this.anim.frame = 0;
    this.anim.t = 0;
    this.anim.done = false;
  }

  update(dt: number): void {
    this.px = this.x;
    this.py = this.y;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.life -= dt;
  }
}
