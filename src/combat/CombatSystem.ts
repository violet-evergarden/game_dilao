/**
 * 战斗系统：子弹推进与命中、状态效果结算、敌人接触伤害、范围爆炸。
 * 数值规则见 docs/ARCHITECTURE.md 第 7.4、7.5 章。
 */
import { TILE } from '../core/contracts';
import type { FxKind, ICombatSystem, IEnemy, IEntity, IProjectile, IWorld, ProjectileInit, StatusType } from '../core/contracts';
import { angleDiff, distSq } from '../core/math';
import { applyHitStatuses } from './WeaponSystem';
import { hasResonance } from '../items/ItemSystem';

/** 追踪子弹搜索目标的最大距离（像素） */
const HOMING_RANGE = 150;
/** 追踪子弹的预判提前量（秒）：朝目标即将到达的位置拐弯 */
const HOMING_LEAD = 0.12;
/** 持续伤害的结算间隔（秒） */
const DOT_INTERVAL = 0.5;
/** 接触伤害的最小间隔（秒） */
const CONTACT_INTERVAL = 0.6;
const MAX_POISON_STACKS = 8;
const MAX_SLOW = 0.5;
/** 眩晕结束后多久内不再被冰冻（秒） */
const FREEZE_IMMUNE = 6;
/** Boss 眩晕时间缩放 */
const BOSS_STUN_SCALE = 0.3;

/** 投射物拖尾颜色（按精灵） */
const TRAIL_COLORS: Record<string, string> = {
  proj_arrow: '#fff0a0',
  proj_bolt: '#8ee8d0',
  proj_fire: '#f7a83b',
  proj_enemy: '#d1403f',
  proj_bone: '#f2f0e6',
  proj_slime: '#8fd65a',
  proj_abyss: '#b07cf0',
  proj_wave: '#8ee8d0',
};

/** 投影物飞到尽头时的小爆裂（无爆炸半径的子弹） */
const IMPACT_BURST: Record<string, FxKind> = {
  proj_arrow: 'spark',
  proj_bolt: 'magic',
  proj_fire: 'fire',
  proj_enemy: 'spark',
  proj_bone: 'spark',
  proj_slime: 'poison',
  proj_abyss: 'magic',
  proj_wave: 'magic',
};

/** 敌人是否可以被攻击（存活且不在死亡动画中）。用函数而不是内联判断，避免类型收窄导致误报。 */
function isTargetable(e: IEnemy): boolean {
  return e.alive && e.state !== 'dead';
}

/** 线段 (ax,ay)→(bx,by) 到点 (cx,cy) 的最短距离平方（高速子弹用扫掠判定，避免从敌人身上"穿过"） */
function segDistSq(ax: number, ay: number, bx: number, by: number, cx: number, cy: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy;
  let t = l2 > 0 ? ((cx - ax) * dx + (cy - ay) * dy) / l2 : 0;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const px = ax + dx * t - cx;
  const py = ay + dy * t - cy;
  return px * px + py * py;
}

export class CombatSystem implements ICombatSystem {
  constructor(private readonly world: IWorld) {}

  update(dt: number): void {
    this.updateProjectiles(dt);
    this.updateStatuses(dt);
    this.updateContact(dt);
  }

  // ------------------------------------------------------------
  // 子弹
  // ------------------------------------------------------------

  private updateProjectiles(dt: number): void {
    const world = this.world;
    const list = world.projectiles;
    const map = world.dungeon.tileMap;

    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      if (!p.alive) continue;

      // 追踪：玩家子弹朝最近敌人的预判位置平滑转向（转向速率受 homing 限制）
      if (p.homing > 0 && p.owner === 'player') {
        const target = world.nearestEnemy(p.x, p.y, HOMING_RANGE, false);
        if (target) {
          const speed = Math.sqrt(p.vx * p.vx + p.vy * p.vy);
          const tx = target.x + target.vx * HOMING_LEAD;
          const ty = target.y + target.vy * HOMING_LEAD;
          const diff = angleDiff(p.facing, Math.atan2(ty - p.y, tx - p.x));
          const maxTurn = p.homing * dt;
          p.facing += diff > maxTurn ? maxTurn : diff < -maxTurn ? -maxTurn : diff;
          p.vx = Math.cos(p.facing) * speed;
          p.vy = Math.sin(p.facing) * speed;
        }
      }

      p.update(dt);

      // 拖尾：箭矢每帧拖尾、其余每两帧；大号弹体（火球等）按放大倍数拉长拖尾；火球额外飘出火星
      const frame = world.time.frame + p.id;
      const trailEvery = p.sprite === 'proj_arrow' ? 1 : 2;
      if (frame % trailEvery === 0) {
        const color = TRAIL_COLORS[p.sprite];
        if (color) {
          const back = p.radius + (p.scale - 1) * 3;
          world.fx.trail(p.x - Math.cos(p.facing) * back, p.y - Math.sin(p.facing) * back, color);
          if (p.scale > 1) {
            const side = ((frame >> 1) & 1) === 0 ? 1 : -1;
            world.fx.trail(p.x - Math.sin(p.facing) * p.radius * side, p.y + Math.cos(p.facing) * p.radius * side, color);
          }
        }
      }
      if (p.sprite === 'proj_fire' && frame % 6 === 0) world.fx.burst('ember', p.x, p.y);

      // 撞墙：除当前位置外再检查线段中点（高速子弹不会隔着薄墙穿过去）
      const mx = (p.px + p.x) / 2;
      const my = (p.py + p.y) / 2;
      let ended =
        map.blocksShot(Math.floor(p.x / TILE), Math.floor(p.y / TILE)) ||
        map.blocksShot(Math.floor(mx / TILE), Math.floor(my / TILE)) ||
        p.life <= 0;
      if (!ended) ended = p.owner === 'player' ? this.hitEnemies(p) : this.hitPlayer(p);
      if (ended) this.endProjectile(p);
    }
  }

  /** 玩家子弹与敌人碰撞。返回 true 表示子弹应当结束。 */
  private hitEnemies(p: IProjectile): boolean {
    const world = this.world;
    const enemies = world.enemies;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (!isTargetable(e)) continue;
      const dx = e.x - p.x;
      const dy = e.y - p.y;
      const r = p.radius + Math.max(e.hw, e.hh);
      // 扫掠判定：用本帧移动轨迹（上一位置 → 当前位置）与敌人做线段碰撞，子弹再快也不会穿过小体型敌人
      if (segDistSq(p.px, p.py, p.x, p.y, e.x, e.y) > r * r) continue;
      if (p.hitIds.indexOf(e.id) >= 0) continue;
      p.hitIds.push(e.id);

      // 爆炸弹：命中即爆炸，不再单独结算直击
      if (p.aoeRadius > 0) return true;

      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      world.damage.damageEnemy(e, p.damage, {
        kind: 'projectile',
        from: p.from,
        crit: p.crit,
        knockX: (dx / d) * p.knockback,
        knockY: (dy / d) * p.knockback,
        armorPen: p.armorPen,
      });
      applyHitStatuses(world, e, p);

      if (p.pierce > 0) {
        p.pierce--;
        continue;
      }
      return true;
    }
    return false;
  }

  /** 敌方子弹与玩家碰撞。 */
  private hitPlayer(p: IProjectile): boolean {
    const player = this.world.player;
    const r = p.radius + player.hw;
    if (segDistSq(p.px, p.py, p.x, p.y, player.x, player.y) > r * r) return false;
    this.world.damage.damagePlayer(p.damage, p.from, 'projectile');
    return true;
  }

  private endProjectile(p: IProjectile): void {
    if (p.aoeRadius > 0) {
      this.explode(p.x, p.y, p.aoeRadius, p.damage, p.from, { burnDps: p.burnDps, burnTime: p.burnTime });
    } else {
      this.world.fx.burst(IMPACT_BURST[p.sprite] ?? 'spark', p.x, p.y);
    }
    p.alive = false;
  }

  // ------------------------------------------------------------
  // 状态效果
  // ------------------------------------------------------------

  private updateStatuses(dt: number): void {
    const world = this.world;
    const enemies = world.enemies;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (!isTargetable(e) || e.statuses.length === 0) continue;
      const list = e.statuses;
      for (let j = list.length - 1; j >= 0; j--) {
        const s = list[j];
        s.time -= dt;
        if (s.type === 'burn' || s.type === 'poison') {
          s.tick += dt;
          // 剧毒共鸣（第 8 批 G3）：毒伤 +30%
          let dmg = s.power * s.stacks * s.tick;
          if (s.type === 'poison' && hasResonance(world, 'poison')) dmg *= 1.3;
          // 不足 1 点的伤害先累计，避免小额持续伤害被取整放大
          if (s.tick >= DOT_INTERVAL && dmg >= 1) {
            s.tick = 0;
            world.damage.damageEnemy(e, dmg, { kind: 'dot', status: s.type });
            if (!isTargetable(e)) break;
          }
        }
        if (s.time <= 0) {
          if (s.type === 'stun') e.freezeImmune = FREEZE_IMMUNE;
          list[j] = list[list.length - 1];
          list.pop();
        }
      }
    }
  }

  applyStatus(target: IEnemy, type: StatusType, power: number, duration: number): void {
    if (!isTargetable(target)) return;
    const list = target.statuses;
    for (let i = 0; i < list.length; i++) {
      const s = list[i];
      if (s.type !== type) continue;
      if (type === 'burn') {
        if (power > s.power) s.power = power;
      } else if (type === 'poison') {
        const cap = MAX_POISON_STACKS + (hasResonance(this.world, 'poison') ? 2 : 0);
        if (s.stacks < cap) s.stacks++;
      } else if (type === 'slow') {
        const p = Math.min(MAX_SLOW, power);
        if (p > s.power) s.power = p;
      } else {
        if (target.freezeImmune > 0) return;
        const d = target.boss ? duration * BOSS_STUN_SCALE : duration;
        if (d > s.time) s.time = d;
        return;
      }
      if (duration > s.time) s.time = duration;
      return;
    }

    let p = power;
    let d = duration;
    if (type === 'slow') {
      p = Math.min(MAX_SLOW, power);
    } else if (type === 'stun') {
      if (target.freezeImmune > 0) return;
      if (target.boss) d = duration * BOSS_STUN_SCALE;
    }
    list.push({ type, time: d, power: p, stacks: 1, tick: 0 });
  }

  hasStatus(target: IEnemy, type: StatusType): boolean {
    const list = target.statuses;
    for (let i = 0; i < list.length; i++) if (list[i].type === type) return true;
    return false;
  }

  // ------------------------------------------------------------
  // 接触伤害
  // ------------------------------------------------------------

  private updateContact(dt: number): void {
    const world = this.world;
    const player = world.player;
    const enemies = world.enemies;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (e.contactTimer > 0) e.contactTimer -= dt;
      if (player.dead || !isTargetable(e) || e.contactDamage <= 0 || e.contactTimer > 0) continue;
      const r = e.hw + player.hw + 1;
      if (distSq(e.x, e.y, player.x, player.y) > r * r) continue;
      world.damage.damagePlayer(e.contactDamage, e, 'contact');
      e.contactTimer = CONTACT_INTERVAL;
    }
  }

  // ------------------------------------------------------------
  // 范围伤害
  // ------------------------------------------------------------

  explode(
    x: number,
    y: number,
    radius: number,
    damage: number,
    from: IEntity | null,
    opts: { burnDps?: number; burnTime?: number; hurtPlayer?: boolean } = {}
  ): void {
    const world = this.world;
    world.fx.burst('explosion', x, y);
    world.fx.ring(x, y, radius, '#f7a83b', 0.22);
    world.events.emit('fx:shake', { amount: 2, duration: 0.15 });
    world.audio.play('explosion');

    const enemies = world.enemies;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (!isTargetable(e)) continue;
      const r = radius + Math.max(e.hw, e.hh);
      if (distSq(x, y, e.x, e.y) > r * r) continue;
      world.damage.damageEnemy(e, damage, { kind: 'aoe', from });
      if (opts.burnDps && opts.burnTime) this.applyStatus(e, 'burn', opts.burnDps, opts.burnTime);
    }

    if (opts.hurtPlayer) {
      const p = world.player;
      const r = radius + p.hw;
      if (distSq(x, y, p.x, p.y) <= r * r) world.damage.damagePlayer(damage, from, 'aoe');
    }
  }

  // ------------------------------------------------------------
  // 敌方射击
  // ------------------------------------------------------------

  enemyShot(enemy: IEnemy, angle: number, damage: number, opts: Partial<ProjectileInit> = {}): IProjectile {
    return this.world.spawnProjectile({
      x: enemy.x,
      y: enemy.y,
      angle,
      speed: 110,
      owner: 'enemy',
      damage,
      sprite: 'proj_enemy',
      radius: 3,
      life: 2.5,
      from: enemy,
      ...opts,
    });
  }

  clear(): void {
    const list = this.world.projectiles;
    for (let i = 0; i < list.length; i++) list[i].alive = false;
  }
}
