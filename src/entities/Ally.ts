/**
 * 召唤物：鬼火（绕玩家环绕并远程射击）与骷髅友军（近战追击）。
 */
import type { AllyKind, IAlly, IWorld } from '../core/contracts';
import { TAU, angleTo } from '../core/math';
import { Entity } from './Entity';
import { hasResonance } from '../items/ItemSystem';

const WISP_ORBIT_RADIUS = 14;
const WISP_ANGULAR_SPEED = 2;
/** 多个鬼火之间按 allies 序号错开的相位间隔（最多 3 个） */
const WISP_PHASE_STEP = TAU / 3;
const WISP_SHOOT_INTERVAL = 1.2;
const WISP_RANGE = 90;
const WISP_BOLT_SPEED = 160;
const WISP_BOLT_LIFE = 0.8;

const SKELETON_CHASE_RANGE = 120;
const SKELETON_SPEED = 60;
const SKELETON_ATTACK_RANGE = 12;
const SKELETON_ATTACK_INTERVAL = 0.8;
const SKELETON_FOLLOW_DIST = 16;

export class Ally extends Entity implements IAlly {
  kind: AllyKind;
  /** 剩余存活时间（秒）；Infinity 表示永久 */
  life: number;
  /** 攻击间隔计时（秒） */
  attackTimer = 0;

  private readonly world: IWorld;
  /** 鬼火环绕累计角度（弧度） */
  private orbitAngle = 0;

  constructor(world: IWorld, kind: AllyKind, x: number, y: number, life: number) {
    super();
    this.world = world;
    this.kind = kind;
    this.x = x;
    this.y = y;
    this.px = x;
    this.py = y;
    this.hw = 4;
    this.hh = 4;
    this.life = life;
    this.sprite = kind === 'wisp' ? 'ally_wisp' : 'ally_skeleton';
  }

  update(dt: number): void {
    if (!this.alive) return;
    const world = this.world;
    this.px = this.x;
    this.py = this.y;

    // 寿命到期：烟雾消散
    this.life -= dt;
    if (this.life <= 0) {
      world.fx.burst('smoke', this.x, this.y);
      this.alive = false;
      return;
    }

    if (this.attackTimer > 0) this.attackTimer -= dt;

    if (this.kind === 'wisp') this.updateWisp(dt);
    else this.updateSkeleton(dt);

    // 动画在 walk / idle 间切换
    const moving = this.x !== this.px || this.y !== this.py;
    world.anim.play(this.anim, this.sprite, moving ? 'walk' : 'idle');
    world.anim.update(this.anim, dt);
  }

  /** 鬼火：绕玩家转圈，位置直接计算，不参与碰撞；定期向最近的敌人射击 */
  private updateWisp(dt: number): void {
    const world = this.world;
    const player = world.player;
    this.orbitAngle += WISP_ANGULAR_SPEED * dt;

    // 按在 allies 中的序号错开相位
    const idx = world.allies.indexOf(this);
    const phase = (idx < 0 ? 0 : idx) * WISP_PHASE_STEP;
    const angle = this.orbitAngle + phase;
    this.x = player.x + Math.cos(angle) * WISP_ORBIT_RADIUS;
    this.y = player.y + Math.sin(angle) * WISP_ORBIT_RADIUS;
    this.facing = angle;

    if (this.attackTimer > 0) return;
    const target = world.nearestEnemy(this.x, this.y, WISP_RANGE, true);
    if (!target || !target.alive) return;

    const shotAngle = angleTo(this.x, this.y, target.x, target.y);
    this.facing = shotAngle;
    world.spawnProjectile({
      x: this.x,
      y: this.y,
      angle: shotAngle,
      speed: WISP_BOLT_SPEED,
      owner: 'player',
      // 召唤共鸣（第 8 批 G3）：召唤物伤害 +25%
      damage: world.damage.rollPlayerDamage(hasResonance(world, 'summon') ? 0.5 * 1.25 : 0.5).amount,
      sprite: 'proj_bolt',
      radius: 2,
      life: WISP_BOLT_LIFE,
      from: this,
    });
    this.attackTimer = WISP_SHOOT_INTERVAL;
  }

  /** 骷髅友军：追击 120 像素内的敌人；没有目标时跟随玩家 */
  private updateSkeleton(dt: number): void {
    const world = this.world;
    // 只追有视线的敌人，避免隔着墙往别的房间跑
    const target = world.nearestEnemy(this.x, this.y, SKELETON_CHASE_RANGE, true);

    if (target && target.alive) {
      const dx = target.x - this.x;
      const dy = target.y - this.y;
      const d2 = dx * dx + dy * dy;
      if (d2 <= SKELETON_ATTACK_RANGE * SKELETON_ATTACK_RANGE) {
        // 近身攻击
        this.facing = angleTo(this.x, this.y, target.x, target.y);
        if (this.attackTimer <= 0) {
          world.damage.damageEnemy(target, world.damage.rollPlayerDamage(hasResonance(world, 'summon') ? 0.8 * 1.25 : 0.8).amount, {
            kind: 'summon',
            from: this,
          });
          this.attackTimer = SKELETON_ATTACK_INTERVAL;
        }
        return;
      }
      // 以 60 像素/秒追向敌人（停在攻击距离外沿）
      const d = Math.sqrt(d2);
      this.facing = angleTo(this.x, this.y, target.x, target.y);
      const step = Math.min(SKELETON_SPEED * dt, d - SKELETON_ATTACK_RANGE);
      if (step > 0) world.collision.move(this, (dx / d) * step, (dy / d) * step);
      return;
    }

    // 没有目标：跟随玩家并保持 16 像素
    const p = world.player;
    const dx = p.x - this.x;
    const dy = p.y - this.y;
    const d2 = dx * dx + dy * dy;
    if (d2 <= SKELETON_FOLLOW_DIST * SKELETON_FOLLOW_DIST) return;
    const d = Math.sqrt(d2);
    this.facing = angleTo(this.x, this.y, p.x, p.y);
    const step = Math.min(SKELETON_SPEED * dt, d - SKELETON_FOLLOW_DIST);
    if (step > 0) world.collision.move(this, (dx / d) * step, (dy / d) * step);
  }
}
