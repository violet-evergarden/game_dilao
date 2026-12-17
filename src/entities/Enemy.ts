/**
 * 普通怪物实体：通用行为（状态计时、减速眩晕、击退、互推、巡逻）+ 按 AI 类型分派。
 * 接触伤害与状态效果结算由 CombatSystem 负责，这里绝不直接扣玩家生命（除非是 AI 主动攻击）。
 */
import type {
  EnemyDef,
  EnemyState,
  IEnemy,
  IRoom,
  IWorld,
  StatusEffect,
  StatusType,
} from '../core/contracts';
import { angleTo } from '../core/math';
import { scaleEnemyStats } from '../data/enemies';
import { Entity } from './Entity';
import { PixelRenderer } from '../renderer/PixelRenderer';
import { ELITE_RING_COLOR, ELITE_SCALE, eliteRingRadius, eliteTint } from '../renderer/feedback';

// 与 contracts.ts 的 TileType / TILE 一致（contracts 只允许 type 导入）
const TILE_SIZE = 16;
const TILE_WALL = 2;
const TILE_PILLAR = 4;
const TILE_DOOR_LOCKED = 6;

const HOP_DURATION = 0.35;
const SLIME_HOP_SPEED_MUL = 3;
const MELEE_DASH_DURATION = 0.15;
const MELEE_DASH_DISTANCE = 28;
const MELEE_HIT_PAD = 2;
const MELEE_RECOVER = 0.4;
const RANGED_RECOVER = 0.3;
const RANGED_TELEGRAPH_WIDTH = 2;
const GUARD_RECOVER = 0.7;
const GUARD_TELEGRAPH_OFFSET = 12;
const GUARD_TELEGRAPH_RADIUS = 20;
/** 自爆虫（第 8 批 B5）：触发引爆的距离、爆炸半径与误伤同伴倍率 */
const BOMBER_TRIGGER_DIST = 26;
const BOMBER_BLAST_RADIUS = 30;
const BOMBER_ALLY_DAMAGE_MULT = 1.5;
/** 史莱姆扑击 / 骷髅突进的直线预警宽度（约等于怪物身宽，第 8 批 V5） */
const SLIME_HOP_TELEGRAPH_WIDTH = 10;
const MELEE_TELEGRAPH_WIDTH = 8;
const GUARD_SLASH_RANGE = 26;
const GUARD_SLASH_ARC = (100 * Math.PI) / 180;
const GUARD_SLASH_COLOR = '#d1403f';

const DEATH_MAX_TIME = 0.7;
const KNOCK_DECAY = 10;
const KNOCK_STOP = 1;
const STUCK_TIME = 0.4;
const STUCK_MOVE_RATIO = 0.3;
const DETOUR_TIME = 0.5;
const PATROL_SPEED_FACTOR = 0.4;
const PATROL_MAX_TIME = 2;
const PATROL_WAIT_MIN = 1;
const PATROL_WAIT_MAX = 2.5;
const PATROL_ARRIVE_SQ = 9;

const GHOST_NORMAL_TIME = 3;
const GHOST_FADE_TIME = 1.2;
const GHOST_FADE_ALPHA = 0.45;
const GHOST_FADE_SPEED = 1.5;
const GHOST_SWAY_AMP = 0.6;
const GHOST_SWAY_FREQ = 3;

const BERSERK_HP_RATIO = 0.5;
const BERSERK_SPEED = 1.4;
const BERSERK_COOLDOWN = 0.7;

export class Enemy extends Entity implements IEnemy {
  def: EnemyDef;
  hp: number;
  maxHp: number;
  /** 按层数与精英缩放后的攻击力 */
  attack: number;
  /** 所属房间 id */
  roomId: number;
  elite: boolean;
  boss: boolean;
  state: EnemyState = 'idle';
  stateTime = 0;
  statuses: StatusEffect[] = [];
  /** 距下次可攻击的剩余时间（秒） */
  attackTimer = 0;
  /** 击退速度（像素/秒） */
  knockVx = 0;
  knockVy = 0;
  /** 按层数与精英缩放后的接触伤害 */
  contactDamage: number;
  /** 精英词条 */
  berserk = false;
  tank = false;
  /** 冰冻类效果免疫计时（秒） */
  freezeImmune = 0;
  /** 接触伤害间隔计时（由 CombatSystem 维护） */
  contactTimer = 0;
  /** 击杀奖励已发放 */
  rewarded = false;
  invulnerable = false;

  /** 可选自定义绘制：仅精英实例会赋值，非精英保持 undefined 走渲染器默认绘制 */
  render?: (ctx: CanvasRenderingContext2D, w: IWorld) => void;

  private readonly world: IWorld;
  private readonly room: IRoom;
  private readonly flying: boolean;
  private readonly goldMin: number;
  private readonly goldMax: number;

  // 巡逻
  private patrolX = 0;
  private patrolY = 0;
  private patrolTravel = 0;
  private patrolWait = 0;
  private patrolHasPoint = false;

  // 攻击锁定与预警
  private lockedAngle = 0;
  private attackHit = false;
  private teleX = 0;
  private teleY = 0;
  private cooldownMul = 1;

  // 卡墙绕行
  private stuckTime = 0;
  private detourTime = 0;
  private detourSign = 1;

  // 幽灵虚化周期
  private ghostTimer = GHOST_NORMAL_TIME;
  private ghostFading = false;

  // 远程横向游走
  private strafeSign = 1;
  private strafeTimer = 0;

  constructor(world: IWorld, def: EnemyDef, x: number, y: number, room: IRoom, elite = false) {
    super();
    this.world = world;
    this.def = def;
    this.room = room;
    this.elite = elite;
    this.boss = def.boss;

    const stats = scaleEnemyStats(def, world.floor, elite);
    this.hp = stats.hp;
    this.maxHp = stats.hp;
    this.attack = stats.attack;
    this.contactDamage = stats.contactDamage;
    this.hw = stats.hw;
    this.hh = stats.hh;
    this.goldMin = stats.goldMin;
    this.goldMax = stats.goldMax;

    this.roomId = room.id;
    this.sprite = def.sprite;
    this.flying = def.flying;
    this.x = x;
    this.y = y;
    this.px = x;
    this.py = y;

    if (elite) {
      this.render = (ctx: CanvasRenderingContext2D, w: IWorld) => this.drawElite(ctx, w);
    }
  }

  // ============================================================
  // 主循环
  // ============================================================

  update(dt: number): void {
    const world = this.world;
    this.px = this.x;
    this.py = this.y;
    this.stateTime += dt;
    if (this.attackTimer > 0) this.attackTimer = Math.max(0, this.attackTimer - dt);
    if (this.flash > 0) this.flash = Math.max(0, this.flash - dt);
    if (this.freezeImmune > 0) this.freezeImmune = Math.max(0, this.freezeImmune - dt);

    // 死亡：只播动画，动画结束或超过 0.7 秒后标记移除
    if (this.state === 'dead') {
      world.anim.update(this.anim, dt);
      if (this.anim.done || this.stateTime > DEATH_MAX_TIME) this.alive = false;
      return;
    }

    // 速度系数：最强减速；精英狂暴时 ×1.4、攻击冷却 ×0.7
    let slow = 0;
    for (let i = 0; i < this.statuses.length; i++) {
      const s = this.statuses[i];
      if (s.type === 'slow' && s.power > slow) slow = s.power;
    }
    let speedMul = 1 - Math.min(1, Math.max(0, slow));
    let cooldownMul = 1;
    if (this.elite && this.berserk && this.hp < this.maxHp * BERSERK_HP_RATIO) {
      speedMul *= BERSERK_SPEED;
      cooldownMul = BERSERK_COOLDOWN;
    }
    this.cooldownMul = cooldownMul;

    // 击退位移与指数衰减
    if (this.knockVx !== 0 || this.knockVy !== 0) {
      this.moveBody(this.knockVx * dt, this.knockVy * dt);
      const decay = Math.exp(-KNOCK_DECAY * dt);
      this.knockVx *= decay;
      this.knockVy *= decay;
      if (Math.abs(this.knockVx) < KNOCK_STOP) this.knockVx = 0;
      if (Math.abs(this.knockVy) < KNOCK_STOP) this.knockVy = 0;
    }

    // 与其它存活敌人互相推开
    const enemies = world.enemies;
    for (let i = 0; i < enemies.length; i++) {
      const other = enemies[i];
      if (other === this || !other.alive || other.state === 'dead') continue;
      let dx = this.x - other.x;
      let dy = this.y - other.y;
      const minDist = this.hw + other.hw;
      const d2 = dx * dx + dy * dy;
      if (d2 >= minDist * minDist) continue;
      let d = Math.sqrt(d2);
      if (d < 1e-4) {
        dx = 1;
        dy = 0;
        d = 1;
      }
      const push = (minDist - d) * 0.5;
      const nx = (dx / d) * push;
      const ny = (dy / d) * push;
      world.collision.move(this, nx, ny);
      world.collision.move(other, -nx, -ny);
    }

    // 眩晕：不移动不攻击，动画 idle
    if (this.hasStatus('stun')) {
      world.anim.play(this.anim, this.sprite, 'idle');
      world.anim.update(this.anim, dt);
      return;
    }

    const player = world.player;
    const pdx = player.x - this.x;
    const pdy = player.y - this.y;
    const aggroSq = this.def.aggroRange * this.def.aggroRange;
    const sees =
      !player.dead && pdx * pdx + pdy * pdy <= aggroSq && world.collision.lineOfSight(this.x, this.y, player.x, player.y);

    if (this.def.ai === 'slime') {
      this.updateSlime(dt, speedMul, sees);
    } else if (this.def.ai === 'ghost') {
      this.updateGhost(dt, speedMul, sees);
    } else if (!sees && !this.inAttackAction()) {
      this.updatePatrol(dt, speedMul);
    } else if (this.def.ai === 'ranged') {
      this.updateRanged(dt, speedMul, sees);
    } else if (this.def.ai === 'guard') {
      this.updateGuard(dt, speedMul, sees);
    } else if (this.def.ai === 'bomber') {
      this.updateBomber(dt, speedMul, sees);
    } else {
      this.updateMelee(dt, speedMul, sees);
    }

    // 动画：受伤 > 攻击动作 > 追击（更快步频）> 移动 > 待机
    let animName: string;
    if (this.flash > 0) animName = 'hurt';
    else if (this.state === 'windup' || this.state === 'attack') animName = 'attack';
    else if (this.state === 'chase') animName = 'chase';
    else if (this.x !== this.px || this.y !== this.py) animName = 'walk';
    else animName = 'idle';
    world.anim.play(this.anim, this.sprite, animName);
    world.anim.update(this.anim, dt);
  }

  // ============================================================
  // 通用工具
  // ============================================================

  private hasStatus(type: StatusType): boolean {
    const list = this.statuses;
    for (let i = 0; i < list.length; i++) if (list[i].type === type) return true;
    return false;
  }

  private setState(s: EnemyState): void {
    if (this.state !== s) {
      this.state = s;
      this.stateTime = 0;
    }
  }

  private inAttackAction(): boolean {
    return this.state === 'windup' || this.state === 'attack' || this.state === 'recover';
  }

  /** 实际位移：飞行怪走轴分离飞行移动，其余走碰撞系统 */
  private moveBody(dx: number, dy: number): boolean {
    if (this.flying) return this.flyMove(dx, dy);
    return this.world.collision.move(this, dx, dy);
  }

  /** 朝目标点移动（带卡住检测与垂直绕行） */
  private moveToward(tx: number, ty: number, speed: number, dt: number): void {
    const dx = tx - this.x;
    const dy = ty - this.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d < 1e-6) return;
    this.moveDir(dx / d, dy / d, speed, dt);
  }

  /** 沿单位方向移动；实际位移不足预期 30% 超过 0.4 秒则垂直绕行 0.5 秒 */
  private moveDir(dirX: number, dirY: number, speed: number, dt: number): void {
    const startX = this.x;
    const startY = this.y;

    if (this.detourTime > 0) {
      this.detourTime -= dt;
      const px = -dirY * this.detourSign;
      const py = dirX * this.detourSign;
      this.moveBody(px * speed * dt, py * speed * dt);
      if (this.detourTime <= 0) this.stuckTime = 0;
      return;
    }

    this.moveBody(dirX * speed * dt, dirY * speed * dt);
    const expected = speed * dt;
    if (expected <= 1e-6) return;
    const mdx = this.x - startX;
    const mdy = this.y - startY;
    const moved = Math.sqrt(mdx * mdx + mdy * mdy);
    if (moved < expected * STUCK_MOVE_RATIO) {
      this.stuckTime += dt;
      if (this.stuckTime > STUCK_TIME) {
        this.stuckTime = 0;
        this.detourTime = DETOUR_TIME;
        this.detourSign = this.world.rng.chance(0.5) ? 1 : -1;
      }
    } else {
      this.stuckTime = 0;
    }
  }

  /** 飞行怪轴分离移动：墙、锁住的门、石柱阻挡；深坑不挡 */
  private flyMove(dx: number, dy: number): boolean {
    let moved = false;
    if (dx !== 0) {
      const nx = this.x + dx;
      if (!this.flyBlocked(nx, this.y)) {
        this.x = nx;
        moved = true;
      }
    }
    if (dy !== 0) {
      const ny = this.y + dy;
      if (!this.flyBlocked(this.x, ny)) {
        this.y = ny;
        moved = true;
      }
    }
    return moved;
  }

  private flyBlocked(cx: number, cy: number): boolean {
    const map = this.world.dungeon.tileMap;
    const tx0 = Math.floor((cx - this.hw) / TILE_SIZE);
    const tx1 = Math.floor((cx + this.hw - 1e-6) / TILE_SIZE);
    const ty0 = Math.floor((cy - this.hh) / TILE_SIZE);
    const ty1 = Math.floor((cy + this.hh - 1e-6) / TILE_SIZE);
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        const t = map.get(tx, ty);
        if (t === TILE_WALL || t === TILE_PILLAR || t === TILE_DOOR_LOCKED) return true;
      }
    }
    return false;
  }

  /** 通用巡逻：40% 速度走向随机地板点，到达或 2 秒后停 1～2.5 秒 */
  private updatePatrol(dt: number, speedMul: number): void {
    const world = this.world;
    if (this.patrolWait > 0) {
      this.patrolWait -= dt;
      if (this.patrolWait <= 0) this.patrolHasPoint = false;
      this.setState('idle');
      return;
    }
    if (!this.patrolHasPoint) {
      const pt = world.dungeon.randomFloorPoint(this.room, world.rng, 1);
      if (!pt) {
        this.setState('idle');
        return;
      }
      this.patrolX = pt.x;
      this.patrolY = pt.y;
      this.patrolTravel = 0;
      this.patrolHasPoint = true;
    }
    this.patrolTravel += dt;
    const dx = this.patrolX - this.x;
    const dy = this.patrolY - this.y;
    if (dx * dx + dy * dy <= PATROL_ARRIVE_SQ || this.patrolTravel >= PATROL_MAX_TIME) {
      this.patrolHasPoint = false;
      this.patrolWait = world.rng.range(PATROL_WAIT_MIN, PATROL_WAIT_MAX);
      this.setState('idle');
      return;
    }
    this.setState('patrol');
    this.moveToward(this.patrolX, this.patrolY, this.def.speed * PATROL_SPEED_FACTOR * speedMul, dt);
  }

  // ============================================================
  // 各 AI
  // ============================================================

  /** 史莱姆：前摇原地 → 0.35 秒 3 倍速跳跃 → 静止到冷却归零；未发现玩家时朝巡逻点跳 */
  private updateSlime(dt: number, speedMul: number, sees: boolean): void {
    if (this.state === 'windup') {
      if (this.stateTime >= this.def.windup) this.setState('attack');
      return;
    }
    if (this.state === 'attack') {
      const speed = this.def.speed * SLIME_HOP_SPEED_MUL * speedMul;
      this.moveBody(Math.cos(this.lockedAngle) * speed * dt, Math.sin(this.lockedAngle) * speed * dt);
      if (this.stateTime >= HOP_DURATION) this.setState('idle');
      return;
    }

    const player = this.world.player;
    if (!sees) this.updateSlimePatrolTimer(dt);

    let hasTarget = false;
    let tx = 0;
    let ty = 0;
    if (sees) {
      tx = player.x;
      ty = player.y;
      hasTarget = true;
      this.facing = Math.atan2(player.y - this.y, player.x - this.x);
    } else if (this.patrolHasPoint && this.patrolWait <= 0) {
      tx = this.patrolX;
      ty = this.patrolY;
      hasTarget = true;
      this.facing = Math.atan2(ty - this.y, tx - this.x);
    }

    if (hasTarget && this.attackTimer <= 0) {
      this.lockedAngle = Math.atan2(ty - this.y, tx - this.x);
      this.facing = this.lockedAngle;
      this.attackTimer = this.def.attackCooldown * this.cooldownMul;
      this.setState('windup');
      // 扑击预警（第 8 批 V5）：从当前位置到落点的直线预警带，宽度约等于身宽
      if (sees) {
        const hopDist = this.def.speed * SLIME_HOP_SPEED_MUL * HOP_DURATION;
        this.world.fx.telegraphLine(
          this.x,
          this.y,
          this.x + Math.cos(this.lockedAngle) * hopDist,
          this.y + Math.sin(this.lockedAngle) * hopDist,
          SLIME_HOP_TELEGRAPH_WIDTH,
          this.def.windup,
        );
      }
    } else {
      this.setState('idle');
    }
  }

  /** 史莱姆的巡逻点计时（只选点/计时，不步行） */
  private updateSlimePatrolTimer(dt: number): void {
    const world = this.world;
    if (this.patrolWait > 0) {
      this.patrolWait -= dt;
      if (this.patrolWait <= 0) this.patrolHasPoint = false;
      return;
    }
    if (!this.patrolHasPoint) {
      const pt = world.dungeon.randomFloorPoint(this.room, world.rng, 1);
      if (pt) {
        this.patrolX = pt.x;
        this.patrolY = pt.y;
        this.patrolTravel = 0;
        this.patrolHasPoint = true;
      }
      return;
    }
    this.patrolTravel += dt;
    if (this.patrolTravel >= PATROL_MAX_TIME) {
      this.patrolHasPoint = false;
      this.patrolWait = world.rng.range(PATROL_WAIT_MIN, PATROL_WAIT_MAX);
    }
  }

  /** 骷髅兵：追击 → 前摇 → 0.15 秒突进 28 像素（命中一次）→ 恢复 0.4 秒 */
  private updateMelee(dt: number, speedMul: number, sees: boolean): void {
    const world = this.world;
    const player = world.player;

    if (this.state === 'windup') {
      if (this.stateTime >= this.def.windup) {
        this.setState('attack');
        this.attackHit = false;
      }
      return;
    }

    if (this.state === 'attack') {
      const dashSpeed = MELEE_DASH_DISTANCE / MELEE_DASH_DURATION;
      this.moveBody(Math.cos(this.lockedAngle) * dashSpeed * dt, Math.sin(this.lockedAngle) * dashSpeed * dt);
      if (!this.attackHit) {
        const dx = player.x - this.x;
        const dy = player.y - this.y;
        const hitR = this.hw + player.hw + MELEE_HIT_PAD;
        if (dx * dx + dy * dy <= hitR * hitR) {
          this.attackHit = true;
          world.damage.damagePlayer(this.attack, this, 'melee');
        }
      }
      if (this.stateTime >= MELEE_DASH_DURATION) this.setState('recover');
      return;
    }

    if (this.state === 'recover') {
      if (this.stateTime >= MELEE_RECOVER) this.setState('idle');
      return;
    }

    if (!sees) {
      this.setState('idle');
      return;
    }

    const dx = player.x - this.x;
    const dy = player.y - this.y;
    const d2 = dx * dx + dy * dy;
    this.facing = Math.atan2(dy, dx);
    const range = this.def.attackRange;
    if (d2 <= range * range && this.attackTimer <= 0) {
      this.lockedAngle = this.facing;
      this.attackTimer = this.def.attackCooldown * this.cooldownMul;
      this.attackHit = false;
      this.setState('windup');
      // 突进预警（第 8 批 V5）：标出冲刺方向与距离的直线预警带
      world.fx.telegraphLine(
        this.x,
        this.y,
        this.x + Math.cos(this.lockedAngle) * MELEE_DASH_DISTANCE,
        this.y + Math.sin(this.lockedAngle) * MELEE_DASH_DISTANCE,
        MELEE_TELEGRAPH_WIDTH,
        this.def.windup,
      );
      return;
    }
    this.setState('chase');
    this.moveToward(player.x, player.y, this.def.speed * speedMul, dt);
  }

  /** 弓箭手：保持距离/横向游走；前置瞄准线，前摇结束由预警回调射箭 */
  private updateRanged(dt: number, speedMul: number, sees: boolean): void {
    const world = this.world;
    const player = world.player;

    if (this.state === 'windup') {
      if (this.stateTime >= this.def.windup) this.setState('recover');
      return;
    }
    if (this.state === 'recover') {
      if (this.stateTime >= RANGED_RECOVER) this.setState('idle');
      return;
    }
    if (!sees) {
      this.setState('idle');
      return;
    }

    const dx = player.x - this.x;
    const dy = player.y - this.y;
    const d2 = dx * dx + dy * dy;
    const d = Math.sqrt(d2);
    const angle = Math.atan2(dy, dx);
    this.facing = angle;
    const range = this.def.attackRange;

    if (this.attackTimer <= 0 && d <= range) {
      this.lockedAngle = angle;
      this.attackTimer = this.def.attackCooldown * this.cooldownMul;
      this.setState('windup');
      const len = Math.min(d + 16, range);
      world.fx.telegraphLine(
        this.x,
        this.y,
        this.x + Math.cos(angle) * len,
        this.y + Math.sin(angle) * len,
        RANGED_TELEGRAPH_WIDTH,
        this.def.windup,
        () => {
          if (this.state === 'dead' || !this.alive) return;
          this.world.combat.enemyShot(this, this.lockedAngle, this.attack, {
            speed: this.def.projectileSpeed,
            sprite: this.def.projectileSprite,
            radius: this.def.projectileRadius,
          });
        },
      );
      return;
    }

    const speed = this.def.speed * speedMul;
    if (d > range) {
      this.setState('chase');
      this.moveToward(player.x, player.y, speed, dt);
      return;
    }
    const inv = d > 1e-4 ? 1 / d : 0;
    if (d < this.def.keepDistance - 12) {
      this.setState('chase');
      this.moveDir(-dx * inv, -dy * inv, speed, dt);
      return;
    }
    // 横向游走：每 1.5～3 秒换向
    this.setState('chase');
    this.strafeTimer -= dt;
    if (this.strafeTimer <= 0) {
      this.strafeTimer = world.rng.range(1.5, 3);
      this.strafeSign = world.rng.chance(0.5) ? 1 : -1;
    }
    this.moveDir(-dy * inv * this.strafeSign, dx * inv * this.strafeSign, speed, dt);
  }

  /** 幽灵：正弦摆动接近玩家，每 3 秒虚化 1.2 秒（半透明 + 1.5 倍速）；飞行越过深坑 */
  private updateGhost(dt: number, speedMul: number, sees: boolean): void {
    this.ghostTimer -= dt;
    if (this.ghostTimer <= 0) {
      this.ghostFading = !this.ghostFading;
      this.ghostTimer = this.ghostFading ? GHOST_FADE_TIME : GHOST_NORMAL_TIME;
    }
    this.alpha = this.ghostFading ? GHOST_FADE_ALPHA : 1;

    if (!sees) {
      this.updatePatrol(dt, speedMul);
      return;
    }

    const player = this.world.player;
    const baseAngle = Math.atan2(player.y - this.y, player.x - this.x);
    this.facing = baseAngle;
    const sway = Math.sin(this.world.time.elapsed * GHOST_SWAY_FREQ) * GHOST_SWAY_AMP;
    const angle = baseAngle + sway;
    let speed = this.def.speed * speedMul;
    if (this.ghostFading) speed *= GHOST_FADE_SPEED;
    this.setState('chase');
    this.moveDir(Math.cos(angle), Math.sin(angle), speed, dt);
  }

  /** 地牢守卫：追击 → 前摇（圆形预警）→ 预警触发范围重击与刀光 → 恢复 0.7 秒 */
  private updateGuard(dt: number, speedMul: number, sees: boolean): void {
    const world = this.world;
    const player = world.player;

    if (this.state === 'windup') {
      if (this.stateTime >= this.def.windup) this.setState('recover');
      return;
    }
    if (this.state === 'recover') {
      if (this.stateTime >= GUARD_RECOVER) this.setState('idle');
      return;
    }
    if (!sees) {
      this.setState('idle');
      return;
    }

    const dx = player.x - this.x;
    const dy = player.y - this.y;
    const d2 = dx * dx + dy * dy;
    const angle = Math.atan2(dy, dx);
    this.facing = angle;
    const range = this.def.attackRange;

    if (d2 <= range * range && this.attackTimer <= 0) {
      this.lockedAngle = angle;
      this.attackTimer = this.def.attackCooldown * this.cooldownMul;
      this.setState('windup');
      const cx = this.x + Math.cos(angle) * GUARD_TELEGRAPH_OFFSET;
      const cy = this.y + Math.sin(angle) * GUARD_TELEGRAPH_OFFSET;
      this.teleX = cx;
      this.teleY = cy;
      world.fx.telegraphCircle(cx, cy, GUARD_TELEGRAPH_RADIUS, this.def.windup, () => {
        if (this.state === 'dead' || !this.alive) return;
        const p = this.world.player;
        const pdx = p.x - this.teleX;
        const pdy = p.y - this.teleY;
        const hitR = GUARD_TELEGRAPH_RADIUS + p.hw;
        if (pdx * pdx + pdy * pdy <= hitR * hitR) {
          this.world.damage.damagePlayer(this.attack, this, 'melee');
        }
        this.world.fx.slash(this.x, this.y, this.lockedAngle, GUARD_SLASH_RANGE, GUARD_SLASH_ARC, GUARD_SLASH_COLOR);
      });
      return;
    }

    this.setState('chase');
    this.moveToward(player.x, player.y, this.def.speed * speedMul, dt);
  }

  /**
   * 自爆虫（第 8 批 B5）：追击玩家 → 进入触发距离后原地蓄爆（圆形预警）→ 引爆：
   * 对圈内玩家与其余敌人（1.5 倍误伤）造成范围伤害并同归于尽。
   */
  private updateBomber(dt: number, speedMul: number, sees: boolean): void {
    const world = this.world;
    const player = world.player;

    if (this.state === 'windup') {
      if (this.stateTime >= this.def.windup) {
        const R = BOMBER_BLAST_RADIUS;
        world.fx.burst('explosion', this.x, this.y);
        world.fx.ring(this.x, this.y, R, '#f7a83b', 0.3);
        world.audio.play('explosion');
        world.events.emit('fx:shake', { amount: 2, duration: 0.15 });
        const pdx = player.x - this.x;
        const pdy = player.y - this.y;
        const pr = R + player.hw;
        if (!player.dead && pdx * pdx + pdy * pdy <= pr * pr) {
          world.damage.damagePlayer(this.attack, this, 'aoe');
        }
        const es = world.enemies;
        for (let i = 0; i < es.length; i++) {
          const e = es[i];
          if (e === this || !e.alive || e.state === 'dead') continue;
          const dx = e.x - this.x;
          const dy = e.y - this.y;
          const rr = R + Math.max(e.hw, e.hh);
          if (dx * dx + dy * dy <= rr * rr) {
            world.damage.damageEnemy(e, this.attack * BOMBER_ALLY_DAMAGE_MULT, { kind: 'aoe', from: this });
          }
        }
        // 同归于尽：走正常伤害结算（发经验与掉落），自身已经引爆过了
        this.hp = 1;
        world.damage.damageEnemy(this, this.maxHp + 999, { kind: 'hazard' });
      }
      return;
    }

    if (!sees) {
      this.setState('idle');
      return;
    }
    const dx = player.x - this.x;
    const dy = player.y - this.y;
    this.facing = Math.atan2(dy, dx);
    const d2 = dx * dx + dy * dy;
    if (d2 <= BOMBER_TRIGGER_DIST * BOMBER_TRIGGER_DIST && this.attackTimer <= 0) {
      this.attackTimer = this.def.attackCooldown * this.cooldownMul;
      this.setState('windup');
      world.fx.telegraphCircle(this.x, this.y, BOMBER_BLAST_RADIUS, this.def.windup);
      return;
    }
    this.setState('chase');
    this.moveToward(player.x, player.y, this.def.speed * speedMul, dt);
  }

  // ============================================================
  // 死亡与绘制
  // ============================================================

  die(): void {
    if (this.state === 'dead') return;
    this.state = 'dead';
    this.stateTime = 0;
    this.statuses.length = 0;
    this.knockVx = 0;
    this.knockVy = 0;
    this.vx = 0;
    this.vy = 0;
    this.world.anim.play(this.anim, this.sprite, 'death', true);
  }

  /**
   * 精英自定义绘制（第 8 批 V5 与 Three 路径统一）：脚下金色脉动圆环 + 1.5 倍精灵 + 词条色调半透明覆层
   * （狂战赤红 / 铁甲钢蓝 / 普通精英文金）。
   */
  private drawElite(ctx: CanvasRenderingContext2D, world: IWorld): void {
    const t = world.time.elapsed;
    const r = eliteRingRadius(this, t);
    PixelRenderer.circle(ctx, Math.round(this.x), Math.round(this.y + this.hh), r, ELITE_RING_COLOR, false);
    const flipX = Math.cos(this.facing) < 0;
    const gy = this.y + this.hh;
    world.sprites.drawAnim(ctx, this.sprite, this.anim, this.x, gy, {
      flipX,
      flash: this.flash > 0 ? '#ffffff' : undefined,
      alpha: this.alpha,
      scale: ELITE_SCALE,
    });
    // 精英色调覆层：受击白闪期间不叠，避免盖住受击反馈
    if (this.flash <= 0) {
      world.sprites.drawAnim(ctx, this.sprite, this.anim, this.x, gy, {
        flipX,
        flash: eliteTint(this),
        alpha: this.alpha * 0.32,
        scale: ELITE_SCALE,
      });
    }
  }
}
