/**
 * Boss 实体：多阶段血量阈值、12 种攻击模式（生成器驱动）、技能预警与死亡连环爆炸演出。
 * 只通过 IWorld 与战斗、特效、渲染系统交互。
 */
import type { BossDef, EnemyDef, IBoss, IRoom, IWorld } from '../core/contracts';
import { TAU, angleTo, clamp, distSq, lerp } from '../core/math';
import { Enemy } from './Enemy';

// 通用常量
const BOSS_AGGRO_RANGE = 9999;
const APPROACH_FACTOR = 0.6;
const APPROACH_STOP_DIST = 48;
const PHASE_INVULN_TIME = 0.8;
const PHASE_PAUSE_TIME = 1;
const DEATH_DURATION = 1.2;
const DEATH_FX_INTERVAL = 0.15;
const SLICE = 1 / 60;

// 子弹
const BULLET_RADIUS = 3;
const BULLET_LIFE = 4;

// 模式常量
const HOP_RADIUS = 26;
const HOP_TELEGRAPH = 0.9;
const HOP_LEAP_TIME = 0.7;
const RING_SPIT_COUNT = 12;
const RING_SPIT_SPEED = 80;
const SUMMON_WINDUP = 0.6;
const SUMMON_MIN_DIST = 40;
const SUMMON_COUNT = 2;
const MAX_MINIONS = 6;
const AIMED_WINDUP = 0.45;
const AIMED_SPEED = 130;
const AIMED_STEP_DEG = 6;
const DASH_LENGTH = 170;
const DASH_WIDTH = 16;
const DASH_TELEGRAPH = 0.7;
const DASH_SPEED = 320;
const DASH_RECOVER = 0.6;
const SPIRAL_TIME = 3;
const SPIRAL_INTERVAL = 0.12;
const SPIRAL_STEP = 0.35;
const SPIRAL_SPEED = 75;
const SPIKE_RADIUS = 15;
const SPIKE_RADIUS_SPREAD = 70;
const SPIKE_TIME = 0.8;
const METEOR_COUNT = 5;
const METEOR_RADIUS = 18;
const METEOR_SPREAD = 60;
const METEOR_TIME = 1;
const FAN_SPEED = 120;
const FAN_SPREAD_DEG = 24;
const FAN_GAP = 0.35;
const BLINK_FADE = 0.3;
const BLINK_MIN_DIST = 60;
const RING_BURST_COUNT = 16;
const RING_BURST_SPEED = 70;
const RING_BURST_GAP = 0.5;
const RAY_LENGTH = 220;
const RAY_WIDTH = 10;
const RAY_TIME = 0.9;

const PROJECTILE_SPRITES: Record<string, string> = {
  boss_slime: 'proj_slime',
  boss_bone: 'proj_bone',
  boss_abyss: 'proj_abyss',
};

const SUMMON_DEF_IDS: Record<string, string> = {
  boss_slime: 'slime',
  boss_bone: 'skeleton',
  boss_abyss: 'ghost',
};

/** 点到线段的距离 */
function distToSegment(px: number, py: number, x0: number, y0: number, x1: number, y1: number): number {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len2 = dx * dx + dy * dy;
  if (len2 < 1e-6) {
    const ex = px - x0;
    const ey = py - y0;
    return Math.sqrt(ex * ex + ey * ey);
  }
  const t = clamp(((px - x0) * dx + (py - y0) * dy) / len2, 0, 1);
  const cx = x0 + t * dx;
  const cy = y0 + t * dy;
  const ex = px - cx;
  const ey = py - cy;
  return Math.sqrt(ex * ex + ey * ey);
}

export class Boss extends Enemy implements IBoss {
  bossDef: BossDef;
  /** 当前阶段下标（从 0 开始） */
  phase = 0;
  /** 跳砸腾空期间为 true（渲染时抬升并半透明，落到地面伤害判定不受影响） */
  airborne = false;

  private readonly w: IWorld;
  private readonly arena: IRoom;
  private readonly projSprite: string;

  // 生成器驱动
  private pattern: Generator<number, void, void> | null = null;
  /** 剩余等待时间（模式内 yield 的秒数，或模式间的间隔） */
  private wait = 0;
  private patternName = '';
  private lastPattern = '';
  /** 阶段切换后的 1 秒原地等待 */
  private holdStill = false;

  // 其他状态
  private invulnTimer = 0;
  private dashHit = false;
  private deathFxTimer = 0;

  constructor(world: IWorld, def: BossDef, x: number, y: number, room: IRoom) {
    const projSprite = PROJECTILE_SPRITES[def.id] ?? 'proj_enemy';
    const enemyDef: EnemyDef = {
      id: def.id,
      name: def.name,
      sprite: def.sprite,
      ai: 'boss',
      hp: def.hp,
      attack: def.attack,
      defense: def.defense,
      speed: def.speed,
      hw: def.hw,
      hh: def.hh,
      aggroRange: BOSS_AGGRO_RANGE,
      attackRange: 0,
      keepDistance: 0,
      attackCooldown: 0,
      windup: 0,
      contactDamage: 0,
      projectileSpeed: 0,
      projectileSprite: projSprite,
      projectileRadius: BULLET_RADIUS,
      xp: def.xp,
      goldMin: def.gold,
      goldMax: def.gold,
      flying: false,
      elite: false,
      boss: true,
      knockbackResist: 1,
      desc: def.desc,
    };
    super(world, enemyDef, x, y, room, false);

    this.bossDef = def;
    this.w = world;
    this.arena = room;
    this.projSprite = projSprite;

    // Boss 数值不按层数缩放
    this.hp = def.hp;
    this.maxHp = def.hp;
    this.attack = def.attack;
    this.contactDamage = 0;
    this.boss = true;
    this.sprite = def.sprite;
    this.alpha = 1;
    this.wait = def.phases[0]?.interval ?? 1;
  }

  get phaseCount(): number {
    return this.bossDef.phases.length;
  }

  /** 当前正在执行的模式名（空闲时为空串） */
  get currentPattern(): string {
    return this.patternName;
  }

  // ============================================================
  // 主循环
  // ============================================================

  update(dt: number): void {
    const world = this.w;
    this.px = this.x;
    this.py = this.y;
    this.stateTime += dt;
    if (this.flash > 0) this.flash = Math.max(0, this.flash - dt);
    if (this.freezeImmune > 0) this.freezeImmune = Math.max(0, this.freezeImmune - dt);
    if (this.attackTimer > 0) this.attackTimer = Math.max(0, this.attackTimer - dt);

    // 死亡：连环爆炸后消失
    if (this.state === 'dead') {
      this.updateDeath(dt);
      return;
    }

    // 阶段无敌计时
    if (this.invulnTimer > 0) {
      this.invulnTimer -= dt;
      if (this.invulnTimer <= 0) {
        this.invulnTimer = 0;
        this.invulnerable = false;
      }
    }

    // 阶段切换：血量比例达到下一阶段阈值
    if (this.tryAdvancePhase()) {
      world.anim.play(this.anim, this.sprite, 'idle');
      world.anim.update(this.anim, dt);
      return;
    }

    // 眩晕：不行动（暂停模式与移动，不推进等待计时）
    if (this.isStunned()) {
      world.anim.play(this.anim, this.sprite, 'idle');
      world.anim.update(this.anim, dt);
      return;
    }

    const player = world.player;
    if (!player.dead && (player.x !== this.x || player.y !== this.y)) {
      this.facing = angleTo(this.x, this.y, player.x, player.y);
    }

    if (this.pattern === null) {
      // 模式间隔：缓慢逼近玩家，然后抽取下一个模式
      if (this.wait > 0) this.wait -= dt;
      if (!this.holdStill) this.approachPlayer(dt);
      if (this.wait <= 0) {
        this.holdStill = false;
        this.startGenerator(this.pickPattern());
      }
    } else {
      // 推进当前生成器
      this.wait -= dt;
      let guard = 0;
      while (this.pattern !== null && this.wait <= 0 && guard++ < 1024) {
        const step = this.pattern.next();
        if (step.done) {
          this.endPattern();
        } else {
          this.wait += step.value;
        }
      }
    }

    // 动画：模式中 attack，移动 walk，否则 idle
    let animName: string;
    if (this.pattern !== null) animName = 'attack';
    else if (this.x !== this.px || this.y !== this.py) animName = 'walk';
    else animName = 'idle';
    world.anim.play(this.anim, this.sprite, animName);
    world.anim.update(this.anim, dt);
  }

  /** 与普通敌人共用的渲染入口：腾空抬升、blink 透明度、闪白剪影、朝向翻转 */
  render = (ctx: CanvasRenderingContext2D, world: IWorld): void => {
    const lift = this.airborne ? 16 : 0;
    world.sprites.drawAnim(ctx, this.sprite, this.anim, Math.round(this.x), Math.round(this.y + this.hh - lift), {
      flipX: Math.cos(this.facing) < 0,
      alpha: this.airborne ? 0.85 : this.alpha,
      flash: this.flash > 0 ? '#ffffff' : undefined,
    });
  };

  die(): void {
    if (this.state === 'dead') return;
    super.die();
    this.w.audio.play('bossDie');
    this.pattern = null;
    this.patternName = '';
    this.holdStill = false;
    this.airborne = false;
    this.alpha = 1;
    this.deathFxTimer = 0;
  }

  // ============================================================
  // 阶段、死亡、移动
  // ============================================================

  private currentPhaseDef() {
    const phases = this.bossDef.phases;
    const idx = this.phase < phases.length ? this.phase : phases.length - 1;
    return phases[idx];
  }

  private isStunned(): boolean {
    const list = this.statuses;
    for (let i = 0; i < list.length; i++) {
      if (list[i].type === 'stun') return true;
    }
    return false;
  }

  private tryAdvancePhase(): boolean {
    const next = this.bossDef.phases[this.phase + 1];
    if (!next) return false;
    if (this.hp / this.maxHp > next.hpThreshold) return false;
    this.enterPhase(this.phase + 1);
    return true;
  }

  private enterPhase(next: number): void {
    const world = this.w;
    this.phase = next;
    this.invulnerable = true;
    this.invulnTimer = PHASE_INVULN_TIME;

    // 清除所有敌方子弹
    const projs = world.projectiles;
    for (let i = 0; i < projs.length; i++) {
      if (projs[i].owner === 'enemy') projs[i].alive = false;
    }

    world.events.emit('boss:phase', { boss: this, phase: this.phase });
    world.audio.play('bossPhase');
    world.events.emit('fx:shake', { amount: 4, duration: 0.3 });
    // 阶段转换演出（第 8 批 B3）：随阶段变大的橙金冲击环 + 爆炸碎光 + 阶段横幅
    world.fx.ring(this.x, this.y, 26 + this.phase * 8, '#f7a83b', 0.45);
    world.fx.ring(this.x, this.y, 16 + this.phase * 5, '#fff0a0', 0.3);
    world.fx.burst('explosion', this.x, this.y);
    world.events.emit('ui:toast', { text: `${this.bossDef.name} · 第 ${this.phase + 1} 阶段`, color: '#ffd24a' });

    // 中断当前模式，原地等待 1 秒
    this.pattern = null;
    this.patternName = '';
    this.airborne = false;
    this.alpha = 1;
    this.dashHit = false;
    this.holdStill = true;
    this.wait = PHASE_PAUSE_TIME;
  }

  private updateDeath(dt: number): void {
    const world = this.w;
    world.anim.update(this.anim, dt);
    if (!this.alive) return;

    // 每 0.15 秒在随机偏移处炸一次
    this.deathFxTimer -= dt;
    let guard = 0;
    while (this.deathFxTimer <= 0 && guard++ < 32) {
      const ox = world.rng.range(-this.hw * 1.5, this.hw * 1.5);
      const oy = world.rng.range(-this.hh * 1.5, this.hh * 1.5);
      world.fx.burst('explosion', this.x + ox, this.y + oy);
      this.deathFxTimer += DEATH_FX_INTERVAL;
    }

    if (this.stateTime >= DEATH_DURATION - 1e-6) {
      this.alive = false;
      world.events.emit('boss:defeated', { boss: this });
    }
  }

  /** 模式间隔：缓慢逼近玩家，距离小于 48 像素就停 */
  private approachPlayer(dt: number): void {
    const p = this.w.player;
    if (p.dead) return;
    const dx = p.x - this.x;
    const dy = p.y - this.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d <= APPROACH_STOP_DIST || d < 1e-4) return;
    const speed = this.def.speed * APPROACH_FACTOR;
    const step = Math.min(speed * dt, d - APPROACH_STOP_DIST);
    if (step <= 0) return;
    this.w.collision.move(this, (dx / d) * step, (dy / d) * step);
  }

  // ============================================================
  // 生成器调度
  // ============================================================

  /** 从当前阶段模式表中随机抽一个，尽量不与上一个重复 */
  private pickPattern(): string {
    const list = this.currentPhaseDef().patterns;
    if (list.length === 0) return '';
    if (list.length === 1) return list[0];
    let choice = this.w.rng.pick(list);
    if (choice === this.lastPattern) {
      const others = list.filter((p) => p !== this.lastPattern);
      if (others.length > 0) choice = this.w.rng.pick(others);
    }
    return choice;
  }

  private createPattern(name: string): Generator<number, void, void> | null {
    switch (name) {
      case 'hopSlam':
        return this.hopSlam();
      case 'ringSpit':
        return this.ringSpit();
      case 'summon':
        return this.summon();
      case 'aimedVolley':
        return this.aimedVolley();
      case 'dashCharge':
        return this.dashCharge();
      case 'spiral':
        return this.spiral();
      case 'spikeRain':
        return this.spikeRain();
      case 'meteor':
        return this.meteor();
      case 'fan':
        return this.fan();
      case 'blink':
        return this.blink();
      case 'ringBurst':
        return this.ringBurst();
      case 'abyssRay':
        return this.abyssRay();
      default:
        return null;
    }
  }

  private startGenerator(name: string): boolean {
    const gen = this.createPattern(name);
    if (!gen) {
      this.endPattern();
      return false;
    }
    this.pattern = gen;
    this.patternName = name;
    this.lastPattern = name;
    this.wait = 0;
    const first = gen.next();
    if (first.done) {
      this.endPattern();
    } else {
      this.wait = first.value;
    }
    return true;
  }

  private endPattern(): void {
    this.pattern = null;
    this.patternName = '';
    this.airborne = false;
    this.alpha = 1;
    this.dashHit = false;
    this.holdStill = false;
    this.wait = this.currentPhaseDef().interval;
  }

  /** 测试 / 调试用：立即中断当前模式并开始指定模式 */
  forcePattern(name: string): boolean {
    this.pattern = null;
    this.patternName = '';
    this.holdStill = false;
    this.airborne = false;
    this.dashHit = false;
    this.alpha = 1;
    return this.startGenerator(name);
  }

  // ============================================================
  // 通用工具
  // ============================================================

  private bulletDamage(): number {
    return Math.max(1, this.attack - 1);
  }

  /** 发射一颗敌方子弹 */
  private shoot(angle: number, speed: number, damage = this.bulletDamage()): void {
    this.w.combat.enemyShot(this, angle, damage, {
      speed,
      sprite: this.projSprite,
      radius: BULLET_RADIUS,
      life: BULLET_LIFE,
    });
  }

  /** 以 offset 为起始角均匀放射 count 发子弹 */
  private shootRing(count: number, speed: number, offset: number, damage = this.bulletDamage()): void {
    const step = TAU / count;
    for (let i = 0; i < count; i++) this.shoot(offset + i * step, speed, damage);
  }

  /** 以 (cx, cy) 为圆心、radius 为半径的圆内随机一点 */
  private randomAround(cx: number, cy: number, radius: number): { x: number; y: number } {
    const a = this.w.rng.range(0, TAU);
    const r = Math.sqrt(this.w.rng.next()) * radius;
    return { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r };
  }

  /** 离玩家至少 minPlayerDist 的随机地面点 */
  private randomGroundPoint(minPlayerDist: number): { x: number; y: number } {
    const w = this.w;
    const p = w.player;
    const minSq = minPlayerDist * minPlayerDist;
    for (let i = 0; i < 16; i++) {
      const pt = w.dungeon.randomFloorPoint(this.arena, w.rng);
      if (!pt) continue;
      if (distSq(pt.x, pt.y, p.x, p.y) >= minSq) return pt;
    }
    // 兜底：在离玩家 minPlayerDist 处的随机方向上取点
    const a = w.rng.range(0, TAU);
    return { x: p.x + Math.cos(a) * minPlayerDist, y: p.y + Math.sin(a) * minPlayerDist };
  }

  /** 在 duration 秒内按帧切片推进，每帧回调归一化进度 t（0..1），每片 yield 一次 */
  private *overTime(duration: number, fn: (t: number) => void): Generator<number, void, void> {
    const steps = Math.max(1, Math.round(duration * 60));
    const slice = duration / steps;
    for (let i = 1; i <= steps; i++) {
      fn(i / steps);
      yield slice;
    }
  }

  // ============================================================
  // 12 种攻击模式（每次 yield 的值为等待秒数）
  // ============================================================

  /** 跳砸：预警 → 腾空飞向落点 → 落地范围伤害（P2 起落地再放一圈 8 发） */
  private *hopSlam(): Generator<number, void, void> {
    const world = this.w;
    const player = world.player;
    const tx = player.x;
    const ty = player.y;
    world.fx.telegraphCircle(tx, ty, HOP_RADIUS, HOP_TELEGRAPH);
    yield HOP_TELEGRAPH;

    this.airborne = true;
    const sx = this.x;
    const sy = this.y;
    yield* this.overTime(HOP_LEAP_TIME, (t) => {
      this.x = lerp(sx, tx, t);
      this.y = lerp(sy, ty, t);
    });
    this.airborne = false;
    this.x = tx;
    this.y = ty;

    const p = world.player;
    const hitR = HOP_RADIUS + p.hw;
    if (distSq(p.x, p.y, tx, ty) <= hitR * hitR) {
      world.damage.damagePlayer(this.attack, this, 'aoe');
    }
    world.audio.play('slam');
    world.events.emit('fx:shake', { amount: 4, duration: 0.3 });
    world.fx.burst('dust', tx, ty);
    if (this.phase >= 1) {
      this.shootRing(8, 70, world.rng.range(0, TAU));
    }
  }

  /** 环形喷吐：前摇 0.5 秒后放射 12 发；P2 起 0.4 秒后错开半格再放一圈 */
  private *ringSpit(): Generator<number, void, void> {
    yield 0.5;
    const dmg = this.bulletDamage();
    const base = this.w.rng.range(0, TAU);
    const step = TAU / RING_SPIT_COUNT;
    for (let i = 0; i < RING_SPIT_COUNT; i++) this.shoot(base + i * step, RING_SPIT_SPEED, dmg);
    if (this.phase >= 1) {
      yield 0.4;
      for (let i = 0; i < RING_SPIT_COUNT; i++) {
        this.shoot(base + step / 2 + i * step, RING_SPIT_SPEED, dmg);
      }
    }
  }

  /** 召唤：前摇 0.6 秒，在离玩家 ≥ 40 像素的地面点召唤随从，场上随从上限 6 */
  private *summon(): Generator<number, void, void> {
    yield SUMMON_WINDUP;
    const world = this.w;
    const defId = SUMMON_DEF_IDS[this.bossDef.id] ?? 'slime';
    let alive = 0;
    const list = world.enemies;
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (e !== this && e.alive && !e.boss && e.state !== 'dead') alive++;
    }
    const n = Math.min(SUMMON_COUNT, Math.max(0, MAX_MINIONS - alive));
    for (let i = 0; i < n; i++) {
      const pt = this.randomGroundPoint(SUMMON_MIN_DIST);
      world.spawnEnemy(defId, pt.x, pt.y, this.arena);
    }
    if (n > 0) world.audio.play('summon');
  }

  /** 瞄准齐射：前摇 0.45 秒后朝玩家扇形射出 3 / 4 / 5 发（间隔 6°） */
  private *aimedVolley(): Generator<number, void, void> {
    yield AIMED_WINDUP;
    const world = this.w;
    const p = world.player;
    const count = Math.min(5, 3 + this.phase);
    const base = angleTo(this.x, this.y, p.x, p.y);
    const step = (AIMED_STEP_DEG * Math.PI) / 180;
    const dmg = this.bulletDamage();
    for (let i = 0; i < count; i++) {
      const a = base + (i - (count - 1) / 2) * step;
      this.shoot(a, AIMED_SPEED, dmg);
    }
  }

  /** 冲锋：直线预警 0.7 秒后以 320 像素/秒冲刺，撞墙即停，命中一次；P2 起连续两次 */
  private *dashCharge(): Generator<number, void, void> {
    const world = this.w;
    const times = this.phase >= 1 ? 2 : 1;
    for (let n = 0; n < times; n++) {
      const p = world.player;
      const angle = angleTo(this.x, this.y, p.x, p.y);
      const dx = Math.cos(angle);
      const dy = Math.sin(angle);
      world.fx.telegraphLine(
        this.x,
        this.y,
        this.x + dx * DASH_LENGTH,
        this.y + dy * DASH_LENGTH,
        DASH_WIDTH,
        DASH_TELEGRAPH,
      );
      yield DASH_TELEGRAPH;

      this.dashHit = false;
      let remaining = DASH_LENGTH;
      while (remaining > 0) {
        const move = Math.min(DASH_SPEED * SLICE, remaining);
        const blocked = world.collision.move(this, dx * move, dy * move);
        remaining -= move;
        if (!this.dashHit) {
          const pl = world.player;
          const hx = pl.x - this.x;
          const hy = pl.y - this.y;
          const r = this.hw + pl.hw + 2;
          if (hx * hx + hy * hy <= r * r) {
            this.dashHit = true;
            world.damage.damagePlayer(this.attack, this, 'contact');
          }
        }
        if (blocked) break;
        yield SLICE;
      }
      yield DASH_RECOVER;
    }
  }

  /** 螺旋弹幕：原地 3 秒，每 0.12 秒射出 2（P1/P2）或 3（P3）发，角度每次 +0.35 */
  private *spiral(): Generator<number, void, void> {
    const world = this.w;
    const p = world.player;
    let angle = angleTo(this.x, this.y, p.x, p.y);
    const count = this.phase < 2 ? 2 : 3;
    const stepA = TAU / count;
    const dmg = this.bulletDamage();
    const volleys = Math.round(SPIRAL_TIME / SPIRAL_INTERVAL);
    for (let i = 0; i < volleys; i++) {
      for (let k = 0; k < count; k++) this.shoot(angle + k * stepA, SPIRAL_SPEED, dmg);
      angle += SPIRAL_STEP;
      yield SPIRAL_INTERVAL;
    }
  }

  /** 尖刺雨：玩家位置及周围 70 像素内放 6（P2 前）/ 9（P3）个圆形预警 */
  private *spikeRain(): Generator<number, void, void> {
    const world = this.w;
    const p = world.player;
    const count = this.phase >= 2 ? 9 : 6;
    for (let i = 0; i < count; i++) {
      let x = p.x;
      let y = p.y;
      if (i > 0) {
        const pt = this.randomAround(p.x, p.y, SPIKE_RADIUS_SPREAD);
        x = pt.x;
        y = pt.y;
      }
      const cx = x;
      const cy = y;
      world.fx.telegraphCircle(cx, cy, SPIKE_RADIUS, SPIKE_TIME, () => {
        const pl = world.player;
        const r = SPIKE_RADIUS + pl.hw;
        if (distSq(pl.x, pl.y, cx, cy) <= r * r) {
          world.damage.damagePlayer(this.attack, this, 'aoe');
          world.fx.burst('hit', pl.x, pl.y);
        }
      });
    }
    yield SPIKE_TIME;
  }

  /** 陨石：5 个圆形预警，一个在玩家位置，其余在 60 像素内随机 */
  private *meteor(): Generator<number, void, void> {
    const world = this.w;
    const p = world.player;
    for (let i = 0; i < METEOR_COUNT; i++) {
      let x = p.x;
      let y = p.y;
      if (i > 0) {
        const pt = this.randomAround(p.x, p.y, METEOR_SPREAD);
        x = pt.x;
        y = pt.y;
      }
      const cx = x;
      const cy = y;
      world.fx.telegraphCircle(cx, cy, METEOR_RADIUS, METEOR_TIME, () => {
        const pl = world.player;
        const r = METEOR_RADIUS + pl.hw;
        if (distSq(pl.x, pl.y, cx, cy) <= r * r) {
          world.damage.damagePlayer(this.attack, this, 'aoe');
          world.fx.burst('explosion', cx, cy);
        }
      });
    }
    yield METEOR_TIME;
  }

  /** 扇形射击：朝玩家方向 5 发（±24°）；P3 再射一轮 */
  private fireFan(): void {
    const world = this.w;
    const p = world.player;
    const base = angleTo(this.x, this.y, p.x, p.y);
    const spread = (FAN_SPREAD_DEG * Math.PI) / 180;
    const count = 5;
    const dmg = this.bulletDamage();
    for (let i = 0; i < count; i++) {
      const a = base - spread + (i * spread * 2) / (count - 1);
      this.shoot(a, FAN_SPEED, dmg);
    }
  }

  private *fan(): Generator<number, void, void> {
    this.fireFan();
    yield FAN_GAP;
    if (this.phase >= 2) {
      this.fireFan();
      yield FAN_GAP;
    }
  }

  /** 闪烁：淡出 0.3 秒 → 传送到离玩家 ≥ 60 像素的地面点 → 淡入 0.3 秒 */
  private *blink(): Generator<number, void, void> {
    yield* this.overTime(BLINK_FADE, (t) => {
      this.alpha = 1 - t;
    });
    this.alpha = 0;
    const pt = this.randomGroundPoint(BLINK_MIN_DIST);
    this.x = pt.x;
    this.y = pt.y;
    this.px = pt.x;
    this.py = pt.y;
    yield* this.overTime(BLINK_FADE, (t) => {
      this.alpha = t;
    });
    this.alpha = 1;
  }

  /** 环形爆发：3 圈各 16 发，间隔 0.5 秒，相邻两圈错开半格 */
  private *ringBurst(): Generator<number, void, void> {
    const world = this.w;
    const step = TAU / RING_BURST_COUNT;
    const base = world.rng.range(0, TAU);
    const dmg = this.bulletDamage();
    for (let ring = 0; ring < 3; ring++) {
      const offset = base + (ring % 2) * (step / 2);
      for (let i = 0; i < RING_BURST_COUNT; i++) {
        this.shoot(offset + i * step, RING_BURST_SPEED, dmg);
      }
      if (ring < 2) yield RING_BURST_GAP;
    }
  }

  /** 深渊射线：从 Boss 发出 3（P2）/ 5（P3）条等间隔的直线预警，起始角随机 */
  private *abyssRay(): Generator<number, void, void> {
    const world = this.w;
    const count = this.phase >= 2 ? 5 : 3;
    const ox = this.x;
    const oy = this.y;
    const base = world.rng.range(0, TAU);
    const stepA = TAU / count;
    for (let i = 0; i < count; i++) {
      const a = base + i * stepA;
      const ex = ox + Math.cos(a) * RAY_LENGTH;
      const ey = oy + Math.sin(a) * RAY_LENGTH;
      world.fx.telegraphLine(ox, oy, ex, ey, RAY_WIDTH, RAY_TIME, () => {
        const pl = world.player;
        if (distToSegment(pl.x, pl.y, ox, oy, ex, ey) <= RAY_WIDTH / 2 + pl.hw) {
          world.damage.damagePlayer(this.attack, this, 'aoe');
          world.fx.burst('zap', pl.x, pl.y);
        }
      });
    }
    yield RAY_TIME;
  }
}
