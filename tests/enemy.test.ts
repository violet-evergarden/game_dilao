/**
 * 怪物 AI 与投射物单元测试（纯逻辑，不依赖 DOM）。
 */
import { describe, expect, it } from 'vitest';
import { RoomType } from '../src/core/contracts';
import type { IRoom } from '../src/core/contracts';
import { Enemy } from '../src/entities/Enemy';
import { Projectile } from '../src/entities/Projectile';
import { ENEMY_DEFS } from '../src/data/enemies';
import { ELITE_SCALE, eliteTint } from '../src/renderer/feedback';
import { DamageSystem } from '../src/combat/DamageSystem';
import { makeEnemy, makePlayer, makeWorld, wire } from './helpers/fakeWorld';
import type { FakeWorld } from './helpers/fakeWorld';

function makeRoom(over: Partial<IRoom> = {}): IRoom {
  return {
    id: 7,
    type: RoomType.Normal,
    x: 2,
    y: 2,
    w: 20,
    h: 20,
    slotX: 0,
    slotY: 0,
    depth: 1,
    neighbors: [],
    doors: [],
    layout: 'open',
    centerX: 200,
    centerY: 200,
    seed: 123,
    cleared: false,
    visited: true,
    active: true,
    contains: () => true,
    ...over,
  } as IRoom;
}

interface SetupOpts {
  x?: number;
  y?: number;
  floor?: number;
  elite?: boolean;
  playerX?: number;
  playerY?: number;
}

function setup(defId: keyof typeof ENEMY_DEFS, opts: SetupOpts = {}) {
  const world = makeWorld({
    floor: opts.floor ?? 1,
    player: makePlayer({ x: opts.playerX ?? 0, y: opts.playerY ?? 0 }),
  });
  const room = makeRoom();
  const enemy = new Enemy(world, ENEMY_DEFS[defId], opts.x ?? 0, opts.y ?? 0, room, opts.elite ?? false);
  world.enemies.push(enemy);
  return { world, room, enemy };
}

function fakeCtx() {
  const rects: unknown[][] = [];
  const target: Record<string | symbol, unknown> = {};
  const ctx = new Proxy(target, {
    get: (t, k) => {
      if (k === 'fillRect') return (...args: unknown[]) => rects.push(args);
      if (k in t) return t[k];
      return () => undefined;
    },
    set: (t, k, v) => {
      t[k] = v;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, rects };
}

describe('Projectile', () => {
  it('reset 填充字段与缺省值，update 按速度直线移动', () => {
    const p = new Projectile();
    const from = makePlayer();
    p.reset({
      x: 10,
      y: 20,
      angle: Math.PI / 2,
      speed: 100,
      owner: 'enemy',
      damage: 3,
      sprite: 'proj_arrow',
      radius: 2,
      life: 1.5,
      pierce: 2,
      crit: true,
      from,
    });
    expect(p.x).toBe(10);
    expect(p.y).toBe(20);
    expect(p.px).toBe(10);
    expect(p.py).toBe(20);
    expect(p.vx).toBeCloseTo(0);
    expect(p.vy).toBeCloseTo(100);
    expect(p.facing).toBeCloseTo(Math.PI / 2);
    expect(p.alive).toBe(true);
    expect(p.sprite).toBe('proj_arrow');
    expect(p.owner).toBe('enemy');
    expect(p.damage).toBe(3);
    expect(p.radius).toBe(2);
    expect(p.life).toBe(1.5);
    expect(p.pierce).toBe(2);
    expect(p.crit).toBe(true);
    expect(p.from).toBe(from);
    expect(p.lob).toBe(false);

    p.hitIds.push(99);
    p.update(0.1);
    expect(p.px).toBe(10);
    expect(p.py).toBe(20);
    expect(p.x).toBeCloseTo(10);
    expect(p.y).toBeCloseTo(30);
    expect(p.life).toBeCloseTo(1.4);

    // 复用时清空所有与上一颗子弹相关的状态
    p.reset({ x: 0, y: 0, angle: 0, speed: 50, owner: 'player', damage: 1, sprite: 'proj_arrow', radius: 1, life: 1 });
    expect(p.hitIds).toHaveLength(0);
    expect(p.pierce).toBe(0);
    expect(p.homing).toBe(0);
    expect(p.aoeRadius).toBe(0);
    expect(p.crit).toBe(false);
    expect(p.knockback).toBe(0);
    expect(p.from).toBeNull();
    expect(p.lob).toBe(false);
    expect(p.vx).toBeCloseTo(50);
    expect(p.vy).toBeCloseTo(0);
  });
});

describe('Enemy 基础', () => {
  it('按层数与精英缩放数值', () => {
    const world = makeWorld({ floor: 3 });
    const room = makeRoom();
    const skel = new Enemy(world, ENEMY_DEFS.skeleton, 10, 20, room);
    expect(skel.maxHp).toBe(80); // round(40 × 2.0)
    expect(skel.hp).toBe(80);
    expect(skel.attack).toBe(5); // 3 + 2
    expect(skel.hw).toBe(5);
    expect(skel.hh).toBe(6);
    expect(skel.roomId).toBe(7);
    expect(skel.sprite).toBe('skeleton');
    expect(skel.contactDamage).toBe(0);
    expect(skel.elite).toBe(false);

    const world2 = makeWorld({ floor: 2 });
    const slime = new Enemy(world2, ENEMY_DEFS.slime, 0, 0, room);
    expect(slime.maxHp).toBe(45); // round(30 × 1.5)
    expect(slime.attack).toBe(2);
    expect(slime.contactDamage).toBe(2);

    const elite = new Enemy(world2, ENEMY_DEFS.slime, 0, 0, room, true);
    expect(elite.elite).toBe(true);
    expect(elite.maxHp).toBe(158); // round(30 × 1.5 × 3.5)
    expect(elite.attack).toBe(Math.ceil(2 * 1.5));
    expect(elite.contactDamage).toBe(Math.ceil(2 * 1.5));
    expect(elite.hw).toBe(Math.round(5 * 1.5));
    expect(elite.hh).toBe(Math.round(5 * 1.5));
  });

  it('die() 清空状态并在约 0.7 秒后标记移除', () => {
    const { world, enemy } = setup('slime', { x: 100, y: 100, playerX: 400, playerY: 400 });
    enemy.knockVx = 50;
    enemy.knockVy = 20;
    enemy.statuses.push({ type: 'slow', time: 2, power: 0.3, stacks: 1, tick: 0 });
    enemy.die();
    expect(enemy.state).toBe('dead');
    expect(enemy.stateTime).toBe(0);
    expect(enemy.statuses).toHaveLength(0);
    expect(enemy.knockVx).toBe(0);
    expect(enemy.knockVy).toBe(0);
    expect(world.logs.animPlay.some((c) => c.name === 'death' && c.restart)).toBe(true);

    const bx = enemy.x;
    for (let i = 0; i < 6; i++) enemy.update(0.1);
    expect(enemy.alive).toBe(true);
    expect(enemy.x).toBe(bx);
    enemy.update(0.15);
    expect(enemy.alive).toBe(false);
    // 重复调用 die 安全
    enemy.die();
    expect(enemy.state).toBe('dead');
  });

  it('击退按 exp(-10·dt) 衰减并在小于 1 时归零', () => {
    const { enemy } = setup('skeleton', { x: 100, y: 100, playerX: 400, playerY: 400 });
    enemy.statuses.push({ type: 'stun', time: 5, power: 1, stacks: 1, tick: 0 });
    enemy.knockVx = 100;
    enemy.update(0.1);
    expect(enemy.x).toBeCloseTo(110);
    expect(enemy.knockVx).toBeCloseTo(100 * Math.exp(-1));
    const x1 = enemy.x;
    enemy.update(0.1);
    const step2 = enemy.x - x1;
    expect(step2).toBeGreaterThan(0);
    expect(step2).toBeLessThan(10);
    for (let i = 0; i < 20; i++) enemy.update(0.1);
    expect(enemy.knockVx).toBe(0);
    expect(enemy.knockVy).toBe(0);
  });

  it('减速降低位移，眩晕时不移动不攻击', () => {
    const normal = setup('skeleton', { x: 100, y: 100, playerX: 160, playerY: 100 });
    normal.enemy.update(0.2);
    const normalDx = normal.enemy.x - 100;
    expect(normalDx).toBeGreaterThan(5);

    const slowed = setup('skeleton', { x: 100, y: 100, playerX: 160, playerY: 100 });
    slowed.enemy.statuses.push({ type: 'slow', time: 5, power: 0.5, stacks: 1, tick: 0 });
    slowed.enemy.update(0.2);
    const slowedDx = slowed.enemy.x - 100;
    expect(slowedDx).toBeCloseTo(normalDx * 0.5, 1);

    const stunned = setup('skeleton', { x: 100, y: 100, playerX: 115, playerY: 100 });
    stunned.enemy.statuses.push({ type: 'stun', time: 5, power: 1, stacks: 1, tick: 0 });
    for (let i = 0; i < 30; i++) stunned.enemy.update(0.05);
    expect(stunned.enemy.x).toBe(100);
    expect(stunned.enemy.y).toBe(100);
    expect(stunned.world.logs.playerDamage).toHaveLength(0);
    expect(stunned.world.logs.animPlay[stunned.world.logs.animPlay.length - 1].name).toBe('idle');
  });

  it('敌人之间互相推开', () => {
    const world = makeWorld();
    const room = makeRoom();
    const a = new Enemy(world, ENEMY_DEFS.slime, 100, 100, room);
    const b = new Enemy(world, ENEMY_DEFS.slime, 104, 100, room);
    a.statuses.push({ type: 'stun', time: 5, power: 1, stacks: 1, tick: 0 });
    b.statuses.push({ type: 'stun', time: 5, power: 1, stacks: 1, tick: 0 });
    world.enemies.push(a, b);
    a.update(0.016);
    expect(a.x).toBeLessThan(100);
    expect(b.x).toBeGreaterThan(104);
    expect(b.x - a.x).toBeCloseTo(a.hw + b.hw);
  });

  it('看不见玩家时巡逻，到达/超时后停下等待', () => {
    const { world, enemy } = setup('skeleton', { x: 100, y: 100, playerX: 400, playerY: 100 });
    enemy.update(0.1);
    expect(enemy.state).toBe('patrol');
    expect(enemy.x).toBeGreaterThan(100);
    expect(enemy.y).toBeGreaterThan(100);
    expect(world.logs.floorPoints.length).toBeGreaterThanOrEqual(1);
    expect(world.logs.floorPoints[0].minDoorDist).toBe(1);

    for (let i = 0; i < 22; i++) enemy.update(0.1);
    expect(enemy.state).toBe('idle');
    const px = enemy.x;
    const py = enemy.y;
    enemy.update(0.1);
    expect(enemy.x).toBe(px);
    expect(enemy.y).toBe(py);
  });

  it('无视线时不进入攻击，改为巡逻', () => {
    const world = makeWorld({ player: makePlayer({ x: 115, y: 100 }) });
    world.collision.lineOfSight = () => false;
    const room = makeRoom();
    const skel = new Enemy(world, ENEMY_DEFS.skeleton, 100, 100, room);
    world.enemies.push(skel);
    for (let i = 0; i < 10; i++) skel.update(0.05);
    expect(world.logs.playerDamage).toHaveLength(0);
    expect(skel.state === 'patrol' || skel.state === 'idle').toBe(true);
  });

  it('精英 berserk 生命低于 50% 时加速并缩短攻击冷却', () => {
    const normal = setup('skeleton', { x: 100, y: 100, playerX: 140, playerY: 100 });
    normal.enemy.attackTimer = 10;
    normal.enemy.update(0.1);
    const dxNormal = normal.enemy.x - 100;

    const enraged = setup('skeleton', { x: 100, y: 100, playerX: 140, playerY: 100, elite: true });
    enraged.enemy.berserk = true;
    enraged.enemy.attackTimer = 10;
    enraged.enemy.hp = Math.floor(enraged.enemy.maxHp * 0.4);
    enraged.enemy.update(0.1);
    const dxEnraged = enraged.enemy.x - 100;
    expect(dxEnraged).toBeCloseTo(dxNormal * 1.4, 1);

    const cd = setup('skeleton', { x: 100, y: 100, playerX: 115, playerY: 100, elite: true });
    cd.enemy.berserk = true;
    cd.enemy.hp = Math.floor(cd.enemy.maxHp * 0.4);
    cd.enemy.update(0.01);
    expect(cd.enemy.state).toBe('windup');
    expect(cd.enemy.attackTimer).toBeCloseTo(ENEMY_DEFS.skeleton.attackCooldown * 0.7, 5);
  });

  it('精英提供 render，非精英不提供', () => {
    const world = makeWorld();
    const room = makeRoom();
    const elite = new Enemy(world, ENEMY_DEFS.slime, 50, 60, room, true);
    const normal = new Enemy(world, ENEMY_DEFS.slime, 50, 60, room);
    expect(normal.render).toBeUndefined();
    expect(typeof elite.render).toBe('function');

    const { ctx, rects } = fakeCtx();
    expect(() => elite.render!(ctx, world)).not.toThrow();
    expect(rects.length).toBeGreaterThan(0);
    // 主精灵 + 精英色调覆层（第 8 批 V5）；两条渲染路径统一 1.5 倍体型
    expect(world.logs.spriteDraws).toHaveLength(2);
    expect(world.logs.spriteDraws[0].key).toBe('slime');
    expect(world.logs.spriteDraws[0].y).toBe(60 + elite.hh);
    expect(world.logs.spriteDraws[0].scale).toBe(ELITE_SCALE);
    expect(world.logs.spriteDraws[1].flash).toBe(eliteTint(elite));
    expect(world.logs.spriteDraws[1].scale).toBe(ELITE_SCALE);
    expect(world.logs.spriteDraws[1].alpha).toBeCloseTo(0.32, 5);
  });

  it('精英色调按词条区分：狂战赤红、铁甲钢蓝、普通精英文金；受击白闪时不叠色调覆层', () => {
    const world = makeWorld();
    const room = makeRoom();
    const { ctx } = fakeCtx();
    const e = new Enemy(world, ENEMY_DEFS.slime, 50, 60, room, true);

    e.berserk = true;
    e.render!(ctx, world);
    expect(world.logs.spriteDraws[1].flash).toBe('#ff6a5a');

    e.berserk = false;
    e.tank = true;
    world.logs.spriteDraws.length = 0;
    e.render!(ctx, world);
    expect(world.logs.spriteDraws[1].flash).toBe('#9fc4ff');

    e.tank = false;
    world.logs.spriteDraws.length = 0;
    e.render!(ctx, world);
    expect(world.logs.spriteDraws[1].flash).toBe('#ffd24a');

    // 受击白闪期间只画主精灵（白色剪影），不叠色调
    e.flash = 0.1;
    world.logs.spriteDraws.length = 0;
    e.render!(ctx, world);
    expect(world.logs.spriteDraws).toHaveLength(1);
    expect(world.logs.spriteDraws[0].flash).toBe('#ffffff');
  });
});

describe('Enemy AI', () => {
  it('史莱姆：前摇原地 → 0.35 秒 3 倍速跳跃 → 静止等待冷却后再次起跳', () => {
    const { enemy } = setup('slime', { x: 100, y: 100, playerX: 130, playerY: 100 });
    const seen: string[] = [];
    let last = enemy.state;
    let movedDuringWindup = false;
    let movedDuringIdle = false;

    for (let i = 0; i < 24; i++) {
      const prev = enemy.state;
      const bx = enemy.x;
      enemy.update(0.05);
      if (enemy.state !== last) {
        seen.push(enemy.state);
        last = enemy.state;
      }
      if (prev === 'windup' && enemy.x !== bx) movedDuringWindup = true;
      if (prev === 'idle' && enemy.x !== bx) movedDuringIdle = true;
    }

    const firstWindup = seen.indexOf('windup');
    expect(firstWindup).toBeGreaterThanOrEqual(0);
    expect(seen.indexOf('attack')).toBeGreaterThan(firstWindup);
    expect(seen.indexOf('idle')).toBeGreaterThan(seen.indexOf('attack'));
    expect(seen.lastIndexOf('windup')).toBeGreaterThan(seen.indexOf('idle'));
    expect(movedDuringWindup).toBe(false);
    expect(movedDuringIdle).toBe(false);
    expect(enemy.x).toBeGreaterThan(130);
  });

  it('骷髅兵：前摇 → 突进命中一次 → recover', () => {
    const { world, enemy } = setup('skeleton', { x: 100, y: 100, playerX: 115, playerY: 100 });
    enemy.update(0.01);
    expect(enemy.state).toBe('windup');
    enemy.update(0.2);
    expect(enemy.state).toBe('windup');
    expect(world.logs.playerDamage).toHaveLength(0);

    for (let i = 0; i < 30 && enemy.state === 'windup'; i++) enemy.update(0.02);
    expect(enemy.state).toBe('attack');
    const bx = enemy.x;
    for (let i = 0; i < 30 && enemy.state === 'attack'; i++) enemy.update(0.02);
    expect(enemy.x).toBeGreaterThan(bx);
    expect(world.logs.playerDamage).toHaveLength(1);
    expect(world.logs.playerDamage[0].amount).toBe(enemy.attack);
    expect(world.logs.playerDamage[0].from).toBe(enemy);
    expect(world.logs.playerDamage[0].kind).toBe('melee');
    expect(enemy.state).toBe('recover');

    // 同一轮攻击只命中一次
    enemy.update(0.1);
    expect(world.logs.playerDamage).toHaveLength(1);

    for (let i = 0; i < 20 && enemy.state === 'recover'; i++) enemy.update(0.05);
    expect(enemy.state).not.toBe('recover');
  });

  it('骷髅兵：未进入攻击距离时不攻击', () => {
    const { world, enemy } = setup('skeleton', { x: 100, y: 100, playerX: 160, playerY: 100 });
    for (let i = 0; i < 20; i++) enemy.update(0.02);
    expect(world.logs.playerDamage).toHaveLength(0);
    expect(enemy.state).toBe('chase');
    expect(enemy.x).toBeGreaterThan(100);
  });

  it('弓箭手：保持距离并在前摇结束后射箭', () => {
    const { world, enemy } = setup('archer', { x: 100, y: 100, playerX: 180, playerY: 100 });
    enemy.update(0.02);
    expect(enemy.state).toBe('windup');
    expect(world.logs.telegraphLines).toHaveLength(1);
    const line = world.logs.telegraphLines[0];
    expect(line.x0).toBeCloseTo(100);
    expect(line.y0).toBeCloseTo(100);
    expect(line.x1).toBeCloseTo(100 + 96); // min(80 + 16, 150)
    expect(line.y1).toBeCloseTo(100);
    expect(line.width).toBe(2);
    expect(line.duration).toBeCloseTo(0.55);
    expect(world.logs.enemyShots).toHaveLength(0);

    enemy.update(0.3);
    expect(enemy.state).toBe('windup');
    expect(world.logs.enemyShots).toHaveLength(0);

    for (let i = 0; i < 30 && enemy.state === 'windup'; i++) enemy.update(0.02);
    expect(enemy.state).toBe('recover');
    expect(world.logs.enemyShots).toHaveLength(0);
    line.onFire!();
    expect(world.logs.enemyShots).toHaveLength(1);
    const shot = world.logs.enemyShots[0];
    expect(shot.enemy).toBe(enemy);
    expect(shot.angle).toBeCloseTo(0);
    expect(shot.damage).toBe(enemy.attack);
    expect(shot.opts.speed).toBe(130);
    expect(shot.opts.sprite).toBe('proj_arrow');
    expect(shot.opts.radius).toBe(2);
    expect(world.projectiles).toHaveLength(1);
  });

  it('弓箭手：太近时后退，中距离横向游走', () => {
    const close = setup('archer', { x: 100, y: 100, playerX: 140, playerY: 100 });
    close.enemy.attackTimer = 5;
    close.enemy.update(0.2);
    expect(close.enemy.x).toBeLessThan(100);

    const mid = setup('archer', { x: 100, y: 100, playerX: 180, playerY: 100 });
    mid.enemy.attackTimer = 5;
    const sx = mid.enemy.x;
    const sy = mid.enemy.y;
    mid.enemy.update(0.2);
    expect(Math.abs(mid.enemy.y - sy)).toBeGreaterThan(Math.abs(mid.enemy.x - sx));
  });

  it('幽灵：能越过深坑，但被墙阻挡，并周期性虚化', () => {
    const pit = setup('ghost', { x: 40, y: 40, playerX: 90, playerY: 40 });
    pit.world.tileAt = (tx) => (tx === 3 ? 5 : 1); // tx = 3 是深坑带
    for (let i = 0; i < 30; i++) pit.enemy.update(0.05);
    expect(pit.enemy.x).toBeGreaterThan(64);

    const wall = setup('ghost', { x: 40, y: 40, playerX: 90, playerY: 40 });
    wall.world.tileAt = (tx) => (tx === 3 ? 2 : 1); // tx = 3 是墙
    for (let i = 0; i < 30; i++) wall.enemy.update(0.05);
    expect(wall.enemy.x).toBeLessThanOrEqual(43.01);
    expect(wall.enemy.x).toBeGreaterThan(40);

    const fade = setup('ghost', { x: 40, y: 40, playerX: 90, playerY: 40 });
    fade.world.tileAt = () => 2;
    fade.enemy.update(3.05);
    expect(fade.enemy.alpha).toBeCloseTo(0.45);
  });

  it('守卫：预警结束时由回调造成范围伤害并播放刀光', () => {
    const { world, enemy } = setup('guard', { x: 100, y: 100, playerX: 115, playerY: 100 });
    enemy.update(0.02);
    expect(enemy.state).toBe('windup');
    expect(world.logs.telegraphCircles).toHaveLength(1);
    const tele = world.logs.telegraphCircles[0];
    expect(tele.radius).toBe(20);
    expect(tele.duration).toBeCloseTo(0.6);
    expect(tele.x).toBeCloseTo(112);
    expect(tele.y).toBeCloseTo(100);
    expect(world.logs.playerDamage).toHaveLength(0);

    enemy.update(0.5);
    expect(enemy.state).toBe('windup');
    expect(world.logs.playerDamage).toHaveLength(0);

    enemy.update(0.1);
    expect(enemy.state).toBe('recover');
    expect(world.logs.playerDamage).toHaveLength(0);
    expect(world.logs.slashes).toHaveLength(0);

    tele.onFire!();
    expect(world.logs.playerDamage).toHaveLength(1);
    expect(world.logs.playerDamage[0].amount).toBe(enemy.attack);
    expect(world.logs.playerDamage[0].from).toBe(enemy);
    expect(world.logs.playerDamage[0].kind).toBe('melee');
    expect(world.logs.slashes).toHaveLength(1);
    const slash = world.logs.slashes[0];
    expect(slash.range).toBe(26);
    expect(slash.arc).toBeCloseTo((100 * Math.PI) / 180);
    expect(slash.color).toBe('#d1403f');
  });

  it('守卫：玩家离开预警范围时不受伤，但仍播放刀光', () => {
    const { world, enemy } = setup('guard', { x: 100, y: 100, playerX: 115, playerY: 100 });
    enemy.update(0.02);
    const tele = world.logs.telegraphCircles[0];
    world.player.x = 100;
    world.player.y = 160;
    tele.onFire!();
    expect(world.logs.playerDamage).toHaveLength(0);
    expect(world.logs.slashes).toHaveLength(1);
  });
});

describe('怪物追击与攻击预警（第 8 批 V5）', () => {
  it('追击状态播放步频更快的 chase 动画', () => {
    const { world, enemy } = setup('skeleton', { x: 100, y: 100, playerX: 160, playerY: 100 });
    enemy.update(0.02);
    expect(enemy.state).toBe('chase');
    expect(world.logs.animPlay.some((a) => a.name === 'chase')).toBe(true);
  });

  it('史莱姆扑击与骷髅突进在前摇开始时发出直线预警（方向 / 距离 / 宽度 / 时长）', () => {
    const slime = setup('slime', { x: 100, y: 100, playerX: 130, playerY: 100 });
    slime.enemy.update(0.01);
    expect(slime.enemy.state).toBe('windup');
    expect(slime.world.logs.telegraphLines).toHaveLength(1);
    const sl = slime.world.logs.telegraphLines[0];
    expect(sl.x0).toBeCloseTo(100, 5);
    expect(sl.y0).toBeCloseTo(100, 5);
    // 扑击距离 = 速度 × 3 × 0.35 秒：落点在目标方向、比玩家更远一点
    expect(sl.x1).toBeGreaterThan(130);
    expect(sl.y1).toBeCloseTo(100, 5);
    expect(sl.width).toBe(10);
    expect(sl.duration).toBeCloseTo(slime.enemy.def.windup, 5);
    expect(sl.onFire).toBeUndefined();

    const sk = setup('skeleton', { x: 100, y: 100, playerX: 115, playerY: 100 });
    sk.enemy.update(0.01);
    expect(sk.enemy.state).toBe('windup');
    expect(sk.world.logs.telegraphLines).toHaveLength(1);
    const line = sk.world.logs.telegraphLines[0];
    expect(line.x0).toBeCloseTo(100, 5);
    expect(line.x1).toBeCloseTo(128, 5); // 突进距离 28
    expect(line.y1).toBeCloseTo(100, 5);
    expect(line.width).toBe(8);
    expect(line.duration).toBeCloseTo(sk.enemy.def.windup, 5);
  });

  it('史莱姆没看到玩家时的巡逻跳不显示预警', () => {
    const { world, enemy } = setup('slime', { x: 100, y: 100, playerX: 400, playerY: 400 });
    enemy.update(0.01);
    expect(world.logs.telegraphLines).toHaveLength(0);
  });
});

describe('自爆虫（第 8 批 B5）', () => {
  it('贴近后原地蓄爆（圆形预警）并炸伤玩家，同归于尽', () => {
    const { world, enemy } = setup('bomber', { x: 100, y: 100, playerX: 118, playerY: 100 });
    wire(world, { damage: new DamageSystem(world) });
    (world as unknown as { level: { addXp(): void } }).level = { addXp() {} };
    enemy.update(0.01);
    expect(enemy.state).toBe('windup');
    expect(world.logs.telegraphCircles).toHaveLength(1);
    const tele = world.logs.telegraphCircles[0];
    expect(tele).toMatchObject({ x: 100, y: 100, radius: 30 });
    expect(tele.duration).toBeCloseTo(ENEMY_DEFS.bomber.windup, 5);
    // 原地蓄爆不移动
    const bx = enemy.x;
    enemy.update(0.3);
    expect(enemy.x).toBe(bx);
    // 等待引爆
    for (let i = 0; i < 40; i++) enemy.update(0.02);
    expect(enemy.state).toBe('dead');
    // 玩家被炸到（真实 DamageSystem 结算：生命减少）
    expect(world.player.hp).toBeLessThan(world.player.stats.maxHp);
    expect(world.stats.damageTaken).toBe(ENEMY_DEFS.bomber.attack);
  });

  it('蓄爆期间玩家跑出范围就炸不到；爆炸会误伤范围内的其他敌人', () => {
    const { world, enemy } = setup('bomber', { x: 100, y: 100, playerX: 118, playerY: 100 });
    wire(world, { damage: new DamageSystem(world) });
    (world as unknown as { level: { addXp(): void } }).level = { addXp() {} };
    const other = makeEnemy(9, 112, 100);
    world.enemies.push(other);
    enemy.update(0.01);
    expect(enemy.state).toBe('windup');
    world.player.x = 300;
    world.player.y = 100;
    for (let i = 0; i < 40; i++) enemy.update(0.02);
    expect(world.player.hp).toBe(world.player.stats.maxHp);
    expect(world.stats.damageTaken).toBe(0);
    expect(other.hp).toBeLessThan(100);
    expect(enemy.state).toBe('dead');
  });
});
