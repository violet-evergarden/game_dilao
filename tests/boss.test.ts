/**
 * Boss 单元测试：多阶段、12 种攻击模式、预警回调、死亡演出、眩晕与击退免疫（纯逻辑，不依赖 DOM）。
 */
import { describe, expect, it } from 'vitest';
import { DamageSystem } from '../src/combat/DamageSystem';
import { RoomType } from '../src/core/contracts';
import type { DrawOpts, IRoom } from '../src/core/contracts';
import { TAU, wrapAngle } from '../src/core/math';
import { BOSS_DEFS } from '../src/data/enemies';
import { Boss } from '../src/entities/Boss';
import { makeEnemy, makePlayer, makeProjectile, makeWorld, wire } from './helpers/fakeWorld';

const DT = 1 / 60;

function makeRoom(over: Partial<IRoom> = {}): IRoom {
  return {
    id: 9,
    type: RoomType.Boss,
    x: 2,
    y: 2,
    w: 24,
    h: 24,
    slotX: 0,
    slotY: 0,
    depth: 3,
    neighbors: [],
    doors: [],
    layout: 'open',
    centerX: 200,
    centerY: 200,
    seed: 42,
    cleared: false,
    visited: true,
    active: true,
    contains: () => true,
    ...over,
  } as IRoom;
}

interface SetupOpts {
  bossIndex?: number;
  phase?: number;
  bx?: number;
  by?: number;
  px?: number;
  py?: number;
  floor?: number;
}

function setup(opts: SetupOpts = {}) {
  const def = BOSS_DEFS[opts.bossIndex ?? 0];
  const player = makePlayer({ x: opts.px ?? 100, y: opts.py ?? 0 });
  const world = makeWorld({ player, floor: opts.floor ?? 1 });
  const room = makeRoom();
  const boss = new Boss(world, def, opts.bx ?? 0, opts.by ?? 0, room);
  if (opts.phase !== undefined) boss.phase = opts.phase;
  world.enemies.push(boss);
  return { world, room, boss, player, def };
}

/** 以固定步长推进 Boss 逻辑 */
function step(boss: Boss, seconds: number, dt = DT): void {
  const n = Math.ceil(seconds / dt - 1e-9);
  for (let i = 0; i < n; i++) boss.update(dt);
}

describe('Boss 构造', () => {
  it('三个 Boss 的数值不随层数缩放，EnemyDef 字段正确', () => {
    const projByBoss = ['proj_slime', 'proj_bone', 'proj_abyss'];
    for (let i = 0; i < BOSS_DEFS.length; i++) {
      const def = BOSS_DEFS[i];
      const { world, boss } = setup({ bossIndex: i, floor: 3 });
      expect(boss.bossDef).toBe(def);
      expect(boss.phase).toBe(0);
      expect(boss.phaseCount).toBe(def.phases.length);
      expect(boss.phaseCount).toBe(3);
      expect(boss.hp).toBe(def.hp);
      expect(boss.maxHp).toBe(def.hp);
      expect(boss.attack).toBe(def.attack);
      expect(boss.hw).toBe(def.hw);
      expect(boss.hh).toBe(def.hh);
      expect(boss.roomId).toBe(9);
      expect(boss.sprite).toBe(def.sprite);
      expect(boss.boss).toBe(true);
      expect(boss.contactDamage).toBe(0);
      expect(boss.def.ai).toBe('boss');
      expect(boss.def.boss).toBe(true);
      expect(boss.def.defense).toBe(def.defense);
      expect(boss.def.speed).toBe(def.speed);
      expect(boss.def.knockbackResist).toBe(1);
      expect(boss.def.contactDamage).toBe(0);
      expect(boss.def.aggroRange).toBe(9999);
      expect(boss.def.goldMin).toBe(def.gold);
      expect(boss.def.goldMax).toBe(def.gold);
      expect(boss.def.xp).toBe(def.xp);
      expect(boss.def.projectileSprite).toBe(projByBoss[i]);
      expect(boss.def.projectileRadius).toBe(3);
      expect(boss.alive).toBe(true);
      // 子弹精灵与伤害（max(1, attack − 1)）
      boss.forcePattern('ringSpit');
      step(boss, 0.6);
      expect(world.logs.enemyShots).toHaveLength(12);
      const shot = world.logs.enemyShots[0];
      expect(shot.enemy).toBe(boss);
      expect(shot.damage).toBe(Math.max(1, def.attack - 1));
      expect(shot.opts.sprite).toBe(projByBoss[i]);
      expect(shot.opts.speed).toBe(80);
      expect(shot.opts.radius).toBe(3);
      expect(shot.opts.life).toBe(4);
    }
  });
});

describe('阶段切换', () => {
  it('达到阈值进入下一阶段：无敌 0.8 秒、清敌弹、事件/音效/震屏、中断模式等待 1 秒', () => {
    const { world, boss } = setup({ bossIndex: 0 });
    const phaseEvents: { boss: unknown; phase: number }[] = [];
    world.events.on('boss:phase', (e) => phaseEvents.push({ boss: e.boss, phase: e.phase }));
    const shakes: { amount: number; duration: number }[] = [];
    world.events.on('fx:shake', (e) => shakes.push(e));

    const enemyProj = makeProjectile({ x: 10, y: 10, angle: 0, speed: 50, owner: 'enemy', damage: 1, sprite: 'proj_slime', radius: 3, life: 2 }, 501);
    const playerProj = makeProjectile({ x: 10, y: 10, angle: 0, speed: 50, owner: 'player', damage: 1, sprite: 'proj_arrow', radius: 2, life: 2 }, 502);
    world.projectiles.push(enemyProj, playerProj);

    boss.forcePattern('ringSpit');
    // 未到阈值不切换
    boss.hp = Math.floor(boss.maxHp * 0.61);
    boss.update(DT);
    expect(boss.phase).toBe(0);
    expect(phaseEvents).toHaveLength(0);

    // 恰好 60%（下一阶段阈值）→ 进入阶段 1
    boss.hp = Math.floor(boss.maxHp * 0.6);
    boss.update(DT);
    expect(boss.phase).toBe(1);
    expect(boss.invulnerable).toBe(true);
    expect(boss.currentPattern).toBe('');
    expect(boss.airborne).toBe(false);
    expect(enemyProj.alive).toBe(false);
    expect(playerProj.alive).toBe(true);
    expect(phaseEvents).toEqual([{ boss, phase: 1 }]);
    expect(world.calls.audio.filter((a) => a === 'bossPhase')).toHaveLength(1);
    expect(shakes).toEqual([{ amount: 4, duration: 0.3 }]);

    // 等待 1 秒：原地不动、不放技能
    const x0 = boss.x;
    const y0 = boss.y;
    step(boss, 0.5);
    expect(boss.x).toBe(x0);
    expect(boss.y).toBe(y0);
    expect(world.logs.enemyShots).toHaveLength(0);
    expect(boss.invulnerable).toBe(true);

    // 0.8 秒后无敌解除但仍在等待
    step(boss, 0.35);
    expect(boss.invulnerable).toBe(false);
    expect(boss.x).toBe(x0);

    // 1 秒后从新阶段模式表抽取（且不与被打断的 ringSpit 连续重复）
    step(boss, 0.3);
    expect(boss.currentPattern).not.toBe('');
    expect(boss.currentPattern).not.toBe('ringSpit');
  });

  it('切换到下一阶段后再次达到 70% 以下可继续进入阶段 2', () => {
    const { world, boss } = setup({ bossIndex: 2 });
    const phases: number[] = [];
    world.events.on('boss:phase', (e) => phases.push(e.phase));
    boss.hp = Math.floor(boss.maxHp * 0.66);
    boss.update(DT);
    expect(boss.phase).toBe(1);
    boss.hp = Math.floor(boss.maxHp * 0.33);
    boss.update(DT);
    expect(boss.phase).toBe(2);
    expect(phases).toEqual([1, 2]);
    expect(boss.invulnerable).toBe(true);
  });
});

describe('12 种攻击模式', () => {
  it('hopSlam：预警 → 腾空 → 落地范围伤害与震屏/音效/尘土；P1 不放子弹', () => {
    const { world, boss, player } = setup({ bossIndex: 0, px: 100, py: 0 });
    const shakes: { amount: number; duration: number }[] = [];
    world.events.on('fx:shake', (e) => shakes.push(e));
    const bursts: string[] = [];
    world.fx.burst = (kind) => {
      bursts.push(kind);
    };

    boss.forcePattern('hopSlam');
    expect(world.logs.telegraphCircles).toHaveLength(1);
    expect(world.logs.telegraphCircles[0]).toMatchObject({ x: 100, y: 0, radius: 26, duration: 0.9 });

    step(boss, 1.0);
    expect(boss.airborne).toBe(true);
    expect(world.logs.playerDamage).toHaveLength(0);

    step(boss, 0.7);
    expect(boss.airborne).toBe(false);
    expect(boss.x).toBeCloseTo(100, 5);
    expect(boss.y).toBeCloseTo(0, 5);
    expect(world.logs.playerDamage).toHaveLength(1);
    expect(world.logs.playerDamage[0]).toMatchObject({ amount: 2, from: boss, kind: 'aoe' });
    expect(world.calls.audio).toContain('slam');
    expect(shakes).toEqual([{ amount: 4, duration: 0.3 }]);
    expect(bursts).toContain('dust');
    expect(world.logs.enemyShots).toHaveLength(0);
    expect(player.x).toBe(100);
  });

  it('hopSlam：离开落点不受伤；P2 起落地放一圈 8 发子弹（速度 70）', () => {
    const { world, boss, player } = setup({ bossIndex: 0, phase: 1, px: 100, py: 0 });
    boss.forcePattern('hopSlam');
    player.x = 300;
    step(boss, 1.7);
    // 落点在原玩家位置 (100,0)，之后间隔期继续逼近玩家（300,0）
    expect(boss.x).toBeGreaterThanOrEqual(100);
    expect(boss.x).toBeLessThan(120);
    expect(world.projectiles[0]).toMatchObject({ x: 100, y: 0 });
    expect(world.logs.playerDamage).toHaveLength(0);
    expect(world.calls.audio).toContain('slam');
    const shots = world.logs.enemyShots;
    expect(shots).toHaveLength(8);
    expect(shots[0].damage).toBe(1);
    expect(shots[0].opts.speed).toBe(70);
    for (let i = 1; i < 8; i++) {
      expect(wrapAngle(shots[i].angle - shots[0].angle - (i * TAU) / 8)).toBeCloseTo(0, 5);
    }
  });

  it('ringSpit：前摇 0.5 秒后放射 12 发；P2 起 0.4 秒后错开半格再放一圈', () => {
    const a = setup({ bossIndex: 0, phase: 0 });
    a.boss.forcePattern('ringSpit');
    expect(a.world.logs.enemyShots).toHaveLength(0);
    step(a.boss, 0.4);
    expect(a.world.logs.enemyShots).toHaveLength(0);
    step(a.boss, 0.2);
    const shots = a.world.logs.enemyShots;
    expect(shots).toHaveLength(12);
    expect(shots[0].opts.speed).toBe(80);
    expect(shots[0].damage).toBe(1);
    for (let i = 1; i < 12; i++) {
      expect(wrapAngle(shots[i].angle - shots[0].angle - (i * TAU) / 12)).toBeCloseTo(0, 5);
    }

    const b = setup({ bossIndex: 0, phase: 1 });
    b.boss.forcePattern('ringSpit');
    step(b.boss, 0.6);
    expect(b.world.logs.enemyShots).toHaveLength(12);
    step(b.boss, 0.45);
    const shots2 = b.world.logs.enemyShots;
    expect(shots2).toHaveLength(24);
    const half = TAU / 24;
    expect(wrapAngle(shots2[12].angle - shots2[0].angle - half)).toBeCloseTo(0, 5);
  });

  it('summon：前摇 0.6 秒后按 Boss 类型召唤 2 个随从，落点离玩家 ≥ 40', () => {
    const expected = ['slime', 'skeleton', 'ghost'];
    for (let i = 0; i < 3; i++) {
      const { world, boss, room, player } = setup({ bossIndex: i, px: 100, py: 0 });
      world.dungeon.randomFloorPoint = () => ({ x: 200, y: 0 });
      boss.forcePattern('summon');
      step(boss, 0.5);
      expect(world.logs.spawnEnemy).toHaveLength(0);
      step(boss, 0.2);
      expect(world.logs.spawnEnemy).toHaveLength(2);
      for (const s of world.logs.spawnEnemy) {
        expect(s.defId).toBe(expected[i]);
        expect(s.room).toBe(room);
        expect(Math.hypot(s.x - player.x, s.y - player.y)).toBeGreaterThanOrEqual(40);
      }
      expect(world.calls.audio).toContain('summon');
    }
  });

  it('summon：离玩家太近的落点跳过，场上随从上限 6', () => {
    const { world, boss } = setup({ bossIndex: 0, px: 100, py: 0 });
    let first = true;
    let floorCalls = 0;
    world.dungeon.randomFloorPoint = () => {
      floorCalls++;
      if (first) {
        first = false;
        return { x: 110, y: 0 }; // 距离 10，应被拒绝
      }
      return { x: 200, y: 0 };
    };
    boss.forcePattern('summon');
    step(boss, 0.7);
    expect(floorCalls).toBeGreaterThanOrEqual(3);
    expect(world.logs.spawnEnemy).toHaveLength(2);
    for (const s of world.logs.spawnEnemy) expect(s.x).toBe(200);

    // 已有 2 个随从，再加 4 个达到上限 6 → 不再召唤
    for (let i = 0; i < 4; i++) world.enemies.push(makeEnemy(500 + i, 300, 0));
    boss.forcePattern('summon');
    step(boss, 0.7);
    expect(world.logs.spawnEnemy).toHaveLength(2);
  });

  it('aimedVolley：前摇 0.45 秒，按阶段扇形射 3 / 4 / 5 发（间隔 6°，速度 130）', () => {
    for (const phase of [0, 1, 2]) {
      const { world, boss } = setup({ bossIndex: 1, phase, px: 100, py: 0 });
      boss.forcePattern('aimedVolley');
      step(boss, 0.4);
      expect(world.logs.enemyShots).toHaveLength(0);
      step(boss, 0.15);
      const shots = world.logs.enemyShots;
      const n = 3 + phase;
      expect(shots).toHaveLength(n);
      const stepRad = (6 * Math.PI) / 180;
      for (let i = 0; i < n; i++) {
        expect(shots[i].opts.speed).toBe(130);
        expect(shots[i].damage).toBe(1);
        const expected = (i - (n - 1) / 2) * stepRad;
        expect(wrapAngle(shots[i].angle - expected)).toBeCloseTo(0, 5);
      }
    }
  });

  it('dashCharge：直线预警 0.7 秒后冲刺 170 像素，命中一次并恢复 0.6 秒', () => {
    const { world, boss } = setup({ bossIndex: 1, px: 100, py: 0 });
    boss.forcePattern('dashCharge');
    expect(world.logs.telegraphLines).toHaveLength(1);
    const line = world.logs.telegraphLines[0];
    expect(line).toMatchObject({ x0: 0, y0: 0, width: 16, duration: 0.7 });
    expect(line.x1).toBeCloseTo(170, 5);
    expect(line.y1).toBeCloseTo(0, 5);

    step(boss, 0.65);
    expect(boss.x).toBe(0);
    expect(world.logs.playerDamage).toHaveLength(0);

    step(boss, 0.65); // 总 1.3 秒：冲刺完毕，仍在恢复期
    expect(boss.x).toBeCloseTo(170, 3);
    expect(world.logs.playerDamage).toHaveLength(1);
    expect(world.logs.playerDamage[0]).toMatchObject({ amount: 2, from: boss });

    step(boss, 0.4); // 总 1.7 秒：仍在 0.6 秒恢复期（至 1.833 秒）
    expect(boss.x).toBeCloseTo(170, 3);

    step(boss, 0.2); // 进入间隔期，开始缓慢逼近玩家
    expect(boss.x).toBeLessThan(170);
  });

  it('dashCharge：P2 起连续冲锋两次；撞墙即停', () => {
    const { world, boss } = setup({ bossIndex: 1, phase: 1, px: 100, py: 0 });
    boss.forcePattern('dashCharge');
    step(boss, 4.0);
    expect(world.logs.telegraphLines).toHaveLength(2);
    expect(world.logs.playerDamage).toHaveLength(2);
    for (const d of world.logs.playerDamage) expect(d.amount).toBe(2);
    // 第二次冲锋位于第一次终点，朝反方向锁定玩家
    expect(world.logs.telegraphLines[1].x1).toBeLessThan(world.logs.telegraphLines[1].x0);

    const wall = setup({ bossIndex: 1, px: 100, py: 0 });
    wall.world.shouldBlockMove = () => true;
    wall.boss.forcePattern('dashCharge');
    step(wall.boss, 1.4);
    expect(wall.boss.x).toBe(0);
    expect(wall.world.logs.playerDamage).toHaveLength(0);
  });

  it('spiral：原地 3 秒，每 0.12 秒射 2（P1/P2）/ 3（P3）发，角度每次 +0.35', () => {
    const a = setup({ bossIndex: 1, phase: 0 });
    a.boss.forcePattern('spiral');
    step(a.boss, 3.05);
    const shots = a.world.logs.enemyShots;
    expect(shots).toHaveLength(50);
    expect(shots[0].opts.speed).toBe(75);
    expect(shots[0].damage).toBe(1);
    expect(wrapAngle(shots[1].angle - shots[0].angle - Math.PI)).toBeCloseTo(0, 5);
    for (let k = 1; k < 25; k++) {
      expect(wrapAngle(shots[2 * k].angle - shots[0].angle - k * 0.35)).toBeCloseTo(0, 4);
    }

    const b = setup({ bossIndex: 1, phase: 2 });
    b.boss.forcePattern('spiral');
    step(b.boss, 3.05);
    const shots3 = b.world.logs.enemyShots;
    expect(shots3).toHaveLength(75);
    expect(wrapAngle(shots3[1].angle - shots3[0].angle - TAU / 3)).toBeCloseTo(0, 5);
  });

  it('spikeRain：P2 前 6 个 / P3 9 个圆形预警；onFire 圈内受伤并放 hit 特效', () => {
    const cases: [number, number][] = [
      [0, 6],
      [1, 6],
      [2, 9],
    ];
    for (const [phase, count] of cases) {
      const { world, boss, player } = setup({ bossIndex: 1, phase, px: 100, py: 0 });
      boss.forcePattern('spikeRain');
      const circles = world.logs.telegraphCircles;
      expect(circles).toHaveLength(count);
      for (const c of circles) {
        expect(c.radius).toBe(15);
        expect(c.duration).toBe(0.8);
        expect(typeof c.onFire).toBe('function');
      }
      expect(circles[0]).toMatchObject({ x: 100, y: 0 });
      for (let i = 1; i < count; i++) {
        expect(Math.hypot(circles[i].x - 100, circles[i].y)).toBeLessThanOrEqual(70 + 1e-6);
      }

      if (phase === 1) {
        const bursts: string[] = [];
        world.fx.burst = (kind) => {
          bursts.push(kind);
        };
        // 玩家在圈内 → 受伤 + hit 特效
        player.x = circles[1].x;
        player.y = circles[1].y;
        circles[1].onFire?.();
        expect(world.logs.playerDamage).toHaveLength(1);
        expect(world.logs.playerDamage[0]).toMatchObject({ amount: 2, from: boss });
        expect(bursts).toEqual(['hit']);

        // 圈外不受伤
        player.x = 1000;
        player.y = 1000;
        circles[0].onFire?.();
        expect(world.logs.playerDamage).toHaveLength(1);

        // 边界：距离 ≤ 15 + 玩家 hw（5）
        player.x = 100 + 19.5;
        player.y = 0;
        circles[0].onFire?.();
        expect(world.logs.playerDamage).toHaveLength(2);
        player.x = 100 + 20.5;
        circles[0].onFire?.();
        expect(world.logs.playerDamage).toHaveLength(2);
      }
      step(boss, 0.85);
    }
  });

  it('meteor：5 个圆形预警（半径 18，1.0 秒）；onFire 圈内爆炸伤害与 explosion 特效', () => {
    const { world, boss, player } = setup({ bossIndex: 2, px: 100, py: 0 });
    boss.forcePattern('meteor');
    const circles = world.logs.telegraphCircles;
    expect(circles).toHaveLength(5);
    for (const c of circles) {
      expect(c.radius).toBe(18);
      expect(c.duration).toBe(1);
      expect(typeof c.onFire).toBe('function');
    }
    expect(circles[0]).toMatchObject({ x: 100, y: 0 });
    for (let i = 1; i < 5; i++) {
      expect(Math.hypot(circles[i].x - 100, circles[i].y)).toBeLessThanOrEqual(60 + 1e-6);
    }

    const bursts: { kind: string; x: number; y: number }[] = [];
    world.fx.burst = (kind, x, y) => {
      bursts.push({ kind, x, y });
    };
    player.x = circles[0].x;
    player.y = circles[0].y;
    circles[0].onFire?.();
    expect(world.logs.playerDamage).toHaveLength(1);
    expect(world.logs.playerDamage[0]).toMatchObject({ amount: 3, from: boss });
    expect(bursts).toEqual([{ kind: 'explosion', x: 100, y: 0 }]);

    player.x = 999;
    player.y = 999;
    circles[2].onFire?.();
    expect(world.logs.playerDamage).toHaveLength(1);
    step(boss, 1.05);
  });

  it('fan：朝玩家扇形 5 发（±24°，速度 120）；P3 间隔 0.35 秒再射一轮', () => {
    const a = setup({ bossIndex: 2, phase: 0, px: 100, py: 0 });
    a.boss.forcePattern('fan');
    const shots = a.world.logs.enemyShots;
    expect(shots).toHaveLength(5);
    for (let i = 0; i < 5; i++) {
      expect(shots[i].opts.speed).toBe(120);
      expect(shots[i].damage).toBe(2);
      const deg = -24 + i * 12;
      expect(wrapAngle(shots[i].angle - (deg * Math.PI) / 180)).toBeCloseTo(0, 5);
    }
    step(a.boss, 0.5);
    expect(a.world.logs.enemyShots).toHaveLength(5);

    const b = setup({ bossIndex: 2, phase: 2, px: 100, py: 0 });
    b.boss.forcePattern('fan');
    expect(b.world.logs.enemyShots).toHaveLength(5);
    step(b.boss, 0.25);
    expect(b.world.logs.enemyShots).toHaveLength(5);
    step(b.boss, 0.25);
    expect(b.world.logs.enemyShots).toHaveLength(10);
  });

  it('blink：0.3 秒淡出 → 传送到离玩家 ≥ 60 的地面点 → 0.3 秒淡入', () => {
    const { world, boss, player } = setup({ bossIndex: 2, px: 100, py: 0 });
    let calls = 0;
    world.dungeon.randomFloorPoint = () => {
      calls++;
      return calls === 1 ? { x: 130, y: 0 } : { x: 300, y: 0 }; // 第一次距离 30 被拒绝
    };
    boss.forcePattern('blink');
    expect(boss.alpha).toBeLessThan(1);
    expect(boss.alpha).toBeGreaterThan(0);

    step(boss, 0.15);
    expect(boss.x).toBe(0);
    expect(boss.alpha).toBeGreaterThan(0);
    expect(boss.alpha).toBeLessThan(1);

    step(boss, 0.17);
    expect(boss.x).toBe(300);
    expect(boss.y).toBe(0);
    expect(boss.alpha).toBeLessThan(0.3);
    expect(Math.hypot(boss.x - player.x, boss.y - player.y)).toBeGreaterThanOrEqual(60);
    expect(calls).toBe(2);

    step(boss, 0.3);
    expect(boss.alpha).toBe(1);
  });

  it('ringBurst：3 圈各 16 发，间隔 0.5 秒，相邻两圈错开半格，速度 70', () => {
    const { world, boss } = setup({ bossIndex: 2, phase: 0 });
    boss.forcePattern('ringBurst');
    expect(world.logs.enemyShots).toHaveLength(16);
    step(boss, 0.55);
    expect(world.logs.enemyShots).toHaveLength(32);
    step(boss, 0.55);
    const shots = world.logs.enemyShots;
    expect(shots).toHaveLength(48);
    for (const s of shots) {
      expect(s.opts.speed).toBe(70);
      expect(s.damage).toBe(2);
    }
    const ringStep = TAU / 16;
    for (let i = 1; i < 16; i++) {
      expect(wrapAngle(shots[i].angle - shots[0].angle - i * ringStep)).toBeCloseTo(0, 5);
    }
    expect(wrapAngle(shots[16].angle - shots[0].angle - ringStep / 2)).toBeCloseTo(0, 5);
    expect(wrapAngle(shots[32].angle - shots[0].angle)).toBeCloseTo(0, 5);
  });

  it('abyssRay：P2 3 条 / P3 5 条等间隔直线预警（长 220、宽 10、0.9 秒）；在线段内受伤并放 zap', () => {
    const cases: [number, number][] = [
      [1, 3],
      [2, 5],
    ];
    for (const [phase, count] of cases) {
      const { world, boss, player } = setup({ bossIndex: 2, phase, px: 100, py: 0 });
      boss.forcePattern('abyssRay');
      const lines = world.logs.telegraphLines;
      expect(lines).toHaveLength(count);
      for (let i = 0; i < count; i++) {
        const l = lines[i];
        expect(l.width).toBe(10);
        expect(l.duration).toBe(0.9);
        expect(l.x0).toBe(0);
        expect(l.y0).toBe(0);
        expect(Math.hypot(l.x1 - l.x0, l.y1 - l.y0)).toBeCloseTo(220, 4);
        if (i > 0) {
          const prev = lines[i - 1];
          const a = Math.atan2(l.y1 - l.y0, l.x1 - l.x0);
          const pa = Math.atan2(prev.y1 - prev.y0, prev.x1 - prev.x0);
          expect(wrapAngle(a - pa - TAU / count)).toBeCloseTo(0, 5);
        }
      }

      if (phase === 1) {
        const bursts: string[] = [];
        world.fx.burst = (kind) => {
          bursts.push(kind);
        };
        const l = lines[0];
        const dirX = (l.x1 - l.x0) / 220;
        const dirY = (l.y1 - l.y0) / 220;
        const mx = l.x0 + dirX * 110;
        const my = l.y0 + dirY * 110;

        player.x = mx;
        player.y = my;
        l.onFire?.();
        expect(world.logs.playerDamage).toHaveLength(1);
        expect(world.logs.playerDamage[0]).toMatchObject({ amount: 3, from: boss });
        expect(bursts).toEqual(['zap']);

        // 垂直距离 9.5 ≤ 宽/2(5) + hw(5) → 受伤
        player.x = mx - dirY * 9.5;
        player.y = my + dirX * 9.5;
        l.onFire?.();
        expect(world.logs.playerDamage).toHaveLength(2);

        // 垂直距离 10.5 > 10 → 不受伤
        player.x = mx - dirY * 10.5;
        player.y = my + dirX * 10.5;
        l.onFire?.();
        expect(world.logs.playerDamage).toHaveLength(2);

        // 越过线段端点 20 像素 → 不在线段上，不受伤
        player.x = l.x1 + dirX * 20;
        player.y = l.y1 + dirY * 20;
        l.onFire?.();
        expect(world.logs.playerDamage).toHaveLength(2);
      }
      step(boss, 1.0);
    }
  });
});

describe('通用循环', () => {
  it('模式间隔：以 speed×0.6 逼近玩家，距离小于 48 像素就停', () => {
    const a = setup({ bossIndex: 0, px: 200, py: 0 });
    a.boss.update(DT);
    expect(a.boss.x).toBeCloseTo(36 * 0.6 * DT, 5);

    const b = setup({ bossIndex: 0, px: 40, py: 0 });
    b.boss.update(DT);
    expect(b.boss.x).toBe(0);
  });

  it('模式不连续重复', () => {
    const { boss } = setup({ bossIndex: 0, phase: 0 }); // 本阶段只有 hopSlam / ringSpit
    const seq: string[] = [];
    let last = '';
    for (let i = 0; i < 60 * 45; i++) {
      boss.update(DT);
      const name = boss.currentPattern;
      if (name && name !== last) seq.push(name);
      last = name;
    }
    expect(seq.length).toBeGreaterThanOrEqual(6);
    for (let i = 1; i < seq.length; i++) expect(seq[i]).not.toBe(seq[i - 1]);
  });

  it('动画：移动用 walk，模式用 attack，否则 idle', () => {
    const a = setup({ bossIndex: 0, px: 200, py: 0 });
    a.boss.update(DT);
    expect(a.world.logs.animPlay[a.world.logs.animPlay.length - 1].name).toBe('walk');

    a.boss.forcePattern('ringSpit');
    a.boss.update(DT);
    expect(a.world.logs.animPlay[a.world.logs.animPlay.length - 1].name).toBe('attack');

    const b = setup({ bossIndex: 0, px: 40, py: 0 });
    b.boss.update(DT);
    expect(b.world.logs.animPlay[b.world.logs.animPlay.length - 1].name).toBe('idle');
  });
});

describe('眩晕与击退免疫', () => {
  it('眩晕时不移动、不放技能，解除后继续当前模式', () => {
    const { world, boss } = setup({ bossIndex: 0, px: 100, py: 0 });
    boss.update(DT);
    expect(boss.x).toBeGreaterThan(0);

    boss.x = 0;
    boss.y = 0;
    boss.px = 0;
    boss.py = 0;
    boss.statuses.push({ type: 'stun', time: 5, power: 1, stacks: 1, tick: 0 });
    boss.forcePattern('ringSpit');
    step(boss, 1.0);
    expect(boss.x).toBe(0);
    expect(boss.y).toBe(0);
    expect(world.logs.enemyShots).toHaveLength(0);

    boss.statuses.length = 0;
    step(boss, 0.6);
    expect(world.logs.enemyShots).toHaveLength(12);
  });

  it('受击不产生击退', () => {
    const { world, boss } = setup({ bossIndex: 0 });
    const damage = new DamageSystem(world);
    wire(world, { damage });
    expect(boss.def.knockbackResist).toBe(1);
    expect(boss.boss).toBe(true);

    const hpBefore = boss.hp;
    damage.damageEnemy(boss, 10, { knockX: 300, knockY: 0, kind: 'melee' });
    expect(boss.hp).toBe(hpBefore - 10);
    expect(boss.knockVx).toBe(0);
    expect(boss.knockVy).toBe(0);

    const x0 = boss.x;
    boss.update(DT);
    expect(boss.x - x0).toBeLessThan(1); // 最多只有正常的缓慢逼近，无击退位移
  });
});

describe('死亡演出', () => {
  it('1.2 秒内连环爆炸，之后 alive = false 并抛 boss:defeated（仅一次）', () => {
    const { world, boss } = setup({ bossIndex: 2 });
    const defeated: { boss: unknown }[] = [];
    world.events.on('boss:defeated', (e) => defeated.push(e));
    const bursts: { kind: string; x: number; y: number; t: number }[] = [];
    world.fx.burst = (kind, x, y) => {
      bursts.push({ kind, x, y, t: boss.stateTime });
    };

    boss.forcePattern('ringBurst');
    boss.die();
    expect(boss.state).toBe('dead');
    expect(boss.currentPattern).toBe('');
    expect(world.calls.audio).toContain('bossDie');

    step(boss, 1.0);
    expect(boss.alive).toBe(true);
    expect(defeated).toHaveLength(0);
    const early = bursts.filter((b) => b.kind === 'explosion');
    expect(early.length).toBeGreaterThanOrEqual(6);
    expect(early.length).toBeLessThanOrEqual(8);

    step(boss, 0.25); // 总 1.25 秒
    expect(boss.alive).toBe(false);
    expect(defeated).toHaveLength(1);
    expect(defeated[0].boss).toBe(boss);

    const all = bursts.filter((b) => b.kind === 'explosion');
    expect(all.length).toBeGreaterThanOrEqual(8);
    expect(all.length).toBeLessThanOrEqual(10);
    const uniq = new Set(all.map((b) => `${b.x.toFixed(2)},${b.y.toFixed(2)}`));
    expect(uniq.size).toBeGreaterThan(1);
    for (let i = 1; i < Math.min(all.length, 4); i++) {
      expect(all[i].t - all[i - 1].t).toBeGreaterThan(0.1);
      expect(all[i].t - all[i - 1].t).toBeLessThan(0.2);
    }

    // 之后不再爆炸、不重复抛事件
    step(boss, 1.0);
    expect(bursts.filter((b) => b.kind === 'explosion')).toHaveLength(all.length);
    expect(defeated).toHaveLength(1);

    // 重复调用 die() 不重复播放音效
    const dieCount = world.calls.audio.filter((a) => a === 'bossDie').length;
    boss.die();
    expect(world.calls.audio.filter((a) => a === 'bossDie')).toHaveLength(dieCount);
  });
});

describe('渲染', () => {
  it('flash 剪影、朝向翻转、腾空抬高 16 像素且 alpha 0.85、blink 使用 alpha', () => {
    const { boss, world } = setup({ bossIndex: 0 });
    const draws: { key: string; x: number; y: number; opts: DrawOpts | undefined }[] = [];
    world.sprites.drawAnim = (_ctx, key, _anim, x, y, opts) => {
      draws.push({ key, x, y, opts });
    };
    const ctx = {} as CanvasRenderingContext2D;

    boss.flash = 0.2;
    boss.facing = Math.PI; // 朝左
    boss.alpha = 0.5;
    boss.render!(ctx, world);
    expect(draws).toHaveLength(1);
    expect(draws[0].key).toBe('boss_slime');
    expect(draws[0].x).toBe(Math.round(boss.x));
    expect(draws[0].y).toBe(Math.round(boss.y + boss.hh));
    expect(draws[0].opts).toMatchObject({ flipX: true, alpha: 0.5, flash: '#ffffff' });

    draws.length = 0;
    boss.flash = 0;
    boss.facing = 0;
    boss.airborne = true;
    boss.alpha = 0.3;
    boss.render!(ctx, world);
    expect(draws[0].y).toBe(Math.round(boss.y + boss.hh - 16));
    expect(draws[0].opts).toMatchObject({ flipX: false, alpha: 0.85, flash: undefined });
  });
});
