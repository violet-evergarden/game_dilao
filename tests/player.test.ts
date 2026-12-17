import { describe, expect, it, vi } from 'vitest';
import { Camera } from '../src/core/Camera';
import { EventBus } from '../src/core/EventBus';
import type {
  AimMode,
  AnimSet,
  IEnemy,
  IInput,
  IInteractable,
  IWorld,
  InputState,
} from '../src/core/contracts';
import { COMBO_WINDOW, TileType } from '../src/core/contracts';
import { TileMap } from '../src/dungeon/TileMap';
import { Player } from '../src/entities/Player';
import { AnimationManager } from '../src/renderer/AnimationManager';
import { CollisionSystem } from '../src/systems/CollisionSystem';

const ANIMS: AnimSet = {
  idle: { frames: [0, 1], fps: 6, loop: true },
  walk: { frames: [0, 1, 2, 3], fps: 10, loop: true },
  dodge: { frames: [0, 1], fps: 12, loop: false },
  hurt: { frames: [0], fps: 10, loop: false },
  attack: { frames: [0, 1, 2], fps: 12, loop: false },
  cast: { frames: [0, 1], fps: 12, loop: false },
  pickup: { frames: [0], fps: 12, loop: false },
  victory: { frames: [0], fps: 6, loop: true },
  death: { frames: [0, 1, 2, 3], fps: 8, loop: false },
};

const fakeSprites = {
  animDef: (_sheet: string, name: string) => ANIMS[name],
};

function makeInputState(): InputState {
  return {
    moveX: 0,
    moveY: 0,
    aimX: 0,
    aimY: 0,
    aimMode: 'mouse' as AimMode,
    attack: false,
    skillHeld: false,
    skillDown: false,
    skillUp: false,
    dodge: false,
    interact: false,
    swap: false,
    map: false,
    pause: false,
    inventory: false,
    up: false,
    down: false,
    left: false,
    right: false,
    confirm: false,
    cancel: false,
    pointerX: 0,
    pointerY: 0,
    pointerDown: false,
    pointerPressed: false,
    pointerReleased: false,
  };
}

interface TestEnv {
  world: IWorld;
  player: Player;
  state: InputState;
  events: EventBus;
  camera: Camera;
  map: TileMap;
  weapons: { attackCalls: number; waveCharges: number[] };
  fx: { burst: ReturnType<typeof vi.fn>; ring: ReturnType<typeof vi.fn> };
  getFocus: () => IInteractable | null;
  setFocus: (f: IInteractable | null) => void;
  setEnemy: (e: IEnemy | null) => void;
  lastNearestQuery: { x: number; y: number; maxDist: number; requireLos: boolean } | null;
}

function makeEnv(): TestEnv {
  // 20×12 瓦片（320×192 像素），四周墙，内部全是地板
  const map = new TileMap(20, 12, 7);
  for (let y = 0; y < 12; y++) {
    for (let x = 0; x < 20; x++) {
      const border = x === 0 || y === 0 || x === 19 || y === 11;
      map.set(x, y, border ? TileType.Wall : TileType.Floor);
    }
  }
  const collision = new CollisionSystem();
  collision.setMap(map);

  const events = new EventBus();
  const state = makeInputState();
  const input: IInput = {
    state,
    isTouch: false,
    poll() {},
    endFrame() {},
    consumeEdges() {},
    reset() {},
  };
  const anim = new AnimationManager(fakeSprites);
  const camera = new Camera();
  camera.snapTo(0, 0); // cx = -160, cy = -90

  const weapons = {
    attackCalls: 0,
    waveCharges: [] as number[],
    tryAttack(): boolean {
      weapons.attackCalls++;
      events.emit('player:attack', { weapon: 'shortsword' });
      return true;
    },
    cooldownRatio: () => 1,
    cooldownRemaining: () => 0,
    update() {},
    castWeaponSkill(chargeSec: number): void {
      weapons.waveCharges.push(chargeSec);
    },
    castSwordWave(chargeSec: number): void {
      weapons.waveCharges.push(chargeSec);
    },
  };

  let focus: IInteractable | null = null;
  let enemy: IEnemy | null = null;
  const env = {
    lastNearestQuery: null as TestEnv['lastNearestQuery'],
  } as TestEnv;

  const fx = { burst: vi.fn(), ring: vi.fn(), text: vi.fn(), trail: vi.fn(), bolt: vi.fn(), slash: vi.fn(), update() {}, render() {}, clear() {}, telegraphCircle() {}, telegraphLine() {} };
  const world = {
    events,
    input,
    camera,
    anim,
    collision,
    weapons,
    fx,
    time: { elapsed: 0, dt: 1 / 60, frame: 0 },
    focus: null as IInteractable | null,
    nearestEnemy(x: number, y: number, maxDist: number, requireLos?: boolean) {
      env.lastNearestQuery = { x, y, maxDist, requireLos: !!requireLos };
      if (!enemy) return null;
      const d = Math.hypot(enemy.x - x, enemy.y - y);
      return d <= maxDist ? enemy : null;
    },
  } as unknown as IWorld;

  const player = new Player(world);
  player.reset(80, 80);

  env.world = world;
  env.player = player;
  env.state = state;
  env.events = events;
  env.camera = camera;
  env.map = map;
  env.weapons = weapons;
  env.getFocus = () => focus;
  env.setFocus = (f) => {
    focus = f;
    world.focus = f;
  };
  env.setEnemy = (e) => {
    enemy = e;
  };
  return env;
}

function step(env: { player: Player }, frames: number, dt = 1 / 60): void {
  for (let i = 0; i < frames; i++) env.player.update(dt);
}

describe('Player', () => {
  it('初始字段与基础属性正确', () => {
    const { player } = makeEnv();
    expect(player.sprite).toBe('player');
    expect(player.hw).toBe(5);
    expect(player.hh).toBe(5);
    expect(player.level).toBe(1);
    expect(player.xp).toBe(0);
    expect(player.xpToNext).toBe(18);
    expect(player.gold).toBe(0);
    expect(player.weapons).toEqual([null, null]);
    expect(player.activeWeapon).toBe(0);
    expect(player.armor).toBeNull();
    expect(player.accessories).toEqual([null, null]);
    expect(player.upgrades).toEqual({});
    expect(player.shield).toBe(0);
    expect(player.dead).toBe(false);
    expect(player.weapon).toBeNull();
    expect(player.dodgeCooldownMax).toBeCloseTo(0.8, 6);
    expect(player.alpha).toBe(1);
    expect(player.anim.name).toBe('idle');
    expect(player.hp).toBe(12);
    expect(player.base).toEqual({
      maxHp: 12,
      attack: 10,
      moveSpeed: 78,
      attackSpeed: 1,
      critRate: 0.05,
      critDamage: 1.5,
      defense: 0,
      luck: 0,
      pickupRange: 26,
      lifesteal: 0,
      goldBonus: 0,
      xpBonus: 0,
      regen: 0,
    });
    expect(player.stats).toEqual(player.base);
    expect(player.stats).not.toBe(player.base);
  });

  it('移动加速度与上限，px/py 记录上一逻辑步位置', () => {
    const { player, state } = makeEnv();
    const startX = player.x;
    state.moveX = 1;
    player.update(1 / 60);
    expect(player.px).toBe(startX);
    expect(player.vx).toBeCloseTo(15, 6); // 900 * 1/60
    expect(player.x).toBeCloseTo(startX + 15 / 60, 6);
    expect(player.anim.name).toBe('walk');

    step({ player, state } as TestEnv, 10);
    expect(player.vx).toBeCloseTo(78, 6);
    expect(player.x).toBeGreaterThan(startX + 10);

    // 松开后按减速度 1400 停下
    state.moveX = 0;
    step({ player, state } as TestEnv, 1);
    expect(player.vx).toBeCloseTo(78 - 1400 / 60, 6);
    step({ player, state } as TestEnv, 5);
    expect(player.vx).toBe(0);
    expect(player.anim.name).toBe('idle');
  });

  it('斜向移动归一化，速度不超过 moveSpeed', () => {
    const { player, state } = makeEnv();
    state.moveX = 1;
    state.moveY = 1;
    step({ player, state } as TestEnv, 20);
    expect(player.vx).toBeCloseTo(78 / Math.SQRT2, 4);
    expect(player.vy).toBeCloseTo(78 / Math.SQRT2, 4);
    expect(Math.hypot(player.vx, player.vy)).toBeCloseTo(78, 4);
  });

  it('撞墙停下且不进入墙内', () => {
    const { player, state, world } = makeEnv();
    player.reset(280, 80); // 右边墙从 x=304 开始，最大中心 x=299
    state.moveX = 1;
    step({ player, state } as TestEnv, 90);
    expect(player.x + player.hw).toBeLessThanOrEqual(304);
    expect(player.x).toBeGreaterThan(290);
    expect(world.collision.blockedAt(player.x, player.y, player.hw, player.hh)).toBe(false);
  });

  it('闪避：位移约 42 像素、速度 210、持续 0.2 秒', () => {
    const { player, state, events } = makeEnv();
    const dodgeSpy = vi.fn();
    events.on('player:dodge', dodgeSpy);
    const startX = player.x;
    state.moveX = 1;
    state.dodge = true;
    player.update(1 / 60); // 起闪避
    expect(dodgeSpy).toHaveBeenCalledTimes(1);
    state.dodge = false;
    state.moveX = 0;
    expect(player.dodgeTime).toBeCloseTo(0.2 - 1 / 60, 6);
    expect(player.vx).toBeCloseTo(210, 6);
    expect(player.anim.name).toBe('dodge');
    step({ player, state } as TestEnv, 11); // 共 12 帧 = 0.2 秒
    expect(player.dodgeTime).toBe(0);
    expect(player.x - startX).toBeCloseTo(42, 4);
    // 归零时速度降到 30%
    expect(player.vx).toBeCloseTo(210 * 0.3, 4);
  });

  it('跳跃闪避：离地高度按弧线先升后落，落地归零并有余韵与落地尘土', () => {
    const { player, state } = makeEnv();
    const fx = (player['world'] as unknown as { fx: { burst: { mock: { calls: unknown[][] } }; ring: { mock: { calls: unknown[][] } } } }).fx;
    state.moveX = 1;
    state.dodge = true;
    player.update(1 / 60);
    state.dodge = false;
    state.moveX = 0;
    // 起跳帧：高度开始上升
    expect(player.jumpHeight).toBeGreaterThan(0);
    expect(player.landTime).toBe(0);
    // 走过约一半时长：接近最高点
    let peak = 0;
    for (let i = 0; i < 5; i++) {
      player.update(1 / 60);
      peak = Math.max(peak, player.jumpHeight);
    }
    expect(peak).toBeGreaterThan(10);
    expect(player.jumpHeight).toBeGreaterThan(6);
    // 闪避结束时落地：高度归零、进入落地余韵、扬起落地尘土与气浪
    for (let i = 0; i < 8; i++) player.update(1 / 60);
    expect(player.dodgeTime).toBe(0);
    expect(player.jumpHeight).toBe(0);
    expect(player.landTime).toBeGreaterThan(0);
    const dustCalls = fx.burst.mock.calls.filter((c) => c[0] === 'dust');
    expect(dustCalls.length).toBeGreaterThanOrEqual(2); // 起跳 + 落地
    expect(fx.ring.mock.calls.length).toBeGreaterThanOrEqual(2);
    // 落地余韵随时间归零
    for (let i = 0; i < 12; i++) player.update(1 / 60);
    expect(player.landTime).toBe(0);
  });

  it('连击：窗口超时清零，受伤清零，最高连击保留，重开一局清零', () => {
    const { player } = makeEnv();
    player.combo = 5;
    player.comboTimer = COMBO_WINDOW;
    player.maxCombo = 7;
    // 3 秒窗口内连击保留
    for (let i = 0; i < 60; i++) player.update(1 / 60);
    expect(player.combo).toBe(5);
    expect(player.comboTimer).toBeGreaterThan(0);
    // 超过窗口后清零
    for (let i = 0; i < 130; i++) player.update(1 / 60);
    expect(player.combo).toBe(0);
    expect(player.comboTimer).toBe(0);
    expect(player.maxCombo).toBe(7);
    // 受伤立刻打断连击
    player.combo = 9;
    player.comboTimer = 2;
    player.maxCombo = 9;
    expect(player.takeDamage(1, null, 'melee')).toBe(1);
    expect(player.combo).toBe(0);
    expect(player.comboTimer).toBe(0);
    expect(player.maxCombo).toBe(9);
    // 新开一局清零
    player.resetProgress();
    expect(player.combo).toBe(0);
    expect(player.maxCombo).toBe(0);
  });

  it('武器攻击动画：近战播放 attack，远程武器（弓 / 法杖 / 火焰）播放施法姿态 cast', () => {
    const { player, events } = makeEnv();
    events.emit('player:attack', { weapon: 'bow' });
    expect(player.anim.name).toBe('cast');
    events.emit('player:attack', { weapon: 'staff' });
    expect(player.anim.name).toBe('cast');
    events.emit('player:attack', { weapon: 'fire' });
    expect(player.anim.name).toBe('cast');
    events.emit('player:attack', { weapon: 'shortsword' });
    expect(player.anim.name).toBe('attack');
    events.emit('player:attack', { weapon: 'longsword' });
    expect(player.anim.name).toBe('attack');
  });

  it('拾取姿态：拾取道具 / 心时播放一次 pickup，金币不打断待机，播完自动回到 idle', () => {
    const { player, events } = makeEnv();
    events.emit('pickup:collected', { kind: 'gold', value: 3 });
    expect(player.anim.name).toBe('idle');
    events.emit('pickup:collected', { kind: 'item', value: 1 });
    expect(player.anim.name).toBe('pickup');
    // 一次性动画未播完前保持拾取姿态
    player.update(1 / 60);
    expect(player.anim.name).toBe('pickup');
    for (let i = 0; i < 20; i++) player.update(1 / 60);
    expect(player.anim.name).toBe('idle');
    events.emit('pickup:collected', { kind: 'heart', value: 2 });
    expect(player.anim.name).toBe('pickup');
  });

  it('蓄满瞬间金色闪光只触发一次，蓄力光点由外向内汇聚（第 8 批 V6）', () => {
    const { player, state } = makeEnv();
    player.reset(100, 100);
    const fx = (player['world'] as unknown as {
      fx: { ring: ReturnType<typeof vi.fn>; burst: ReturnType<typeof vi.fn>; trail: ReturnType<typeof vi.fn> };
    }).fx;
    state.skillDown = true;
    state.skillHeld = true;
    player.update(1 / 60);
    state.skillDown = false;
    fx.ring.mockClear();
    fx.burst.mockClear();
    fx.trail.mockClear();
    // 按住蓄力 3 秒以上
    for (let i = 0; i < 185; i++) player.update(1 / 60);
    expect(player.chargeTime).toBe(3);
    const flashes = fx.ring.mock.calls.filter((c) => c[3] === '#fff0a0');
    expect(flashes).toHaveLength(1); // 蓄满闪光每次蓄力只触发一次
    expect(fx.burst.mock.calls.some((c) => c[0] === 'crit')).toBe(true);
    // 汇聚光点：首次出现的光点离人物更远，末次更近（半径 26 → 14 收拢）
    expect(fx.trail.mock.calls.length).toBeGreaterThan(10);
    const first = fx.trail.mock.calls[0];
    const last = fx.trail.mock.calls[fx.trail.mock.calls.length - 1];
    expect(Math.hypot(last[0] - 100, last[1] - 100)).toBeLessThan(Math.hypot(first[0] - 100, first[1] - 100));
    // 松开释放
    state.skillHeld = false;
    state.skillUp = true;
    player.update(1 / 60);
    state.skillUp = false;
  });

  it('治疗光环与护盾吸收反馈（第 8 批 V6）：回复 ≥ 2 点生命触发绿环，护盾吸收触发蓝色护盾环与碎光', () => {
    const { player } = makeEnv();
    const fx = (player['world'] as unknown as {
      fx: { burst: ReturnType<typeof vi.fn>; ring: ReturnType<typeof vi.fn> };
    }).fx;
    fx.ring.mockClear();
    fx.burst.mockClear();
    player.hp = 5;
    expect(player.heal(1)).toBe(1);
    expect(fx.ring.mock.calls.some((c) => c[3] === '#8fd65a')).toBe(false); // 1 点回复不刷光环
    expect(player.heal(2)).toBe(2);
    expect(fx.ring.mock.calls.some((c) => c[3] === '#8fd65a')).toBe(true);

    fx.ring.mockClear();
    fx.burst.mockClear();
    player.hp = 12;
    player.shield = 2;
    player.invuln = 0;
    const dealt = player.takeDamage(2, null, 'melee');
    expect(dealt).toBe(0);
    expect(player.shield).toBe(0);
    expect(player.hp).toBe(12);
    expect(fx.burst.mock.calls.some((c) => c[0] === 'shield')).toBe(true);
    expect(fx.ring.mock.calls.some((c) => c[3] === '#73a9f2')).toBe(true);
  });

  it('闪避冷却 0.8 秒内不能再次闪避', () => {
    const { player, state, events } = makeEnv();
    const dodgeSpy = vi.fn();
    events.on('player:dodge', dodgeSpy);
    state.moveX = 1;
    state.dodge = true;
    player.update(1 / 60);
    expect(player.dodgeCooldown).toBeCloseTo(0.8, 6);
    state.dodge = false;
    state.moveX = 0;
    step({ player, state } as TestEnv, 12); // 等闪避位移结束
    expect(player.dodgeTime).toBe(0);
    expect(player.dodgeCooldown).toBeGreaterThan(0);
    // 冷却中再按闪避无效
    state.dodge = true;
    player.update(1 / 60);
    state.dodge = false;
    expect(dodgeSpy).toHaveBeenCalledTimes(1);
    expect(player.dodgeTime).toBe(0);
    // 等待冷却结束（总共超过 0.8 秒）
    step({ player, state } as TestEnv, 60);
    expect(player.dodgeCooldown).toBe(0);
    state.dodge = true;
    player.update(1 / 60);
    expect(dodgeSpy).toHaveBeenCalledTimes(2);
  });

  it('闪避无敌共 0.35 秒，期间及结束后 0.15 秒内不掉血', () => {
    const { player, state } = makeEnv();
    state.moveX = 1;
    state.dodge = true;
    player.update(1 / 60);
    state.dodge = false;
    state.moveX = 0;
    expect(player.invuln).toBeCloseTo(0.35, 6);
    expect(player.takeDamage(3, null, 'melee')).toBe(0);
    expect(player.hp).toBe(12);
    // 闪避 0.2 秒结束后仍有 0.15 秒左右无敌
    step({ player, state } as TestEnv, 11);
    expect(player.dodgeTime).toBe(0);
    expect(player.invuln).toBeCloseTo(0.35 - 11 / 60, 5);
    expect(player.invuln).toBeGreaterThan(0.15);
    expect(player.takeDamage(3, null, 'melee')).toBe(0);
    // 0.35 秒后无敌结束（此时闪避冷却尚未结束）
    step({ player, state } as TestEnv, 11);
    expect(player.invuln).toBe(0);
    expect(player.dodgeCooldown).toBeGreaterThan(0);
    expect(player.takeDamage(3, null, 'melee')).toBe(3);
    expect(player.hp).toBe(9);
  });

  it('静止时闪避方向使用瞄准方向', () => {
    const { player, state, camera } = makeEnv();
    player.reset(120, 100);
    state.aimMode = 'mouse';
    // 瞄准正上方世界坐标 (120, 40)
    const s = camera.worldToScreen(120, 40);
    state.aimX = s.x;
    state.aimY = s.y;
    state.moveX = 0;
    state.moveY = 0;
    state.dodge = true;
    player.update(1 / 60);
    state.dodge = false;
    step({ player, state } as TestEnv, 11);
    expect(player.x).toBeCloseTo(120, 4);
    expect(player.y).toBeCloseTo(100 - 42, 3);
  });

  it('鼠标瞄准：根据相机换算世界坐标并设置 facing', () => {
    const { player, state, camera } = makeEnv();
    player.reset(70, 70);
    state.aimMode = 'mouse';
    // 瞄准世界坐标 (110, 100)，相对玩家 (40, 30)
    const s = camera.worldToScreen(110, 100);
    state.aimX = s.x;
    state.aimY = s.y;
    player.update(1 / 60);
    const expected = Math.atan2(30, 40);
    expect(player.aimAngle).toBeCloseTo(expected, 6);
    expect(player.facing).toBeCloseTo(expected, 6);
  });

  it('自动瞄准：110 像素内有视线的最近敌人，否则沿移动方向', () => {
    const env = makeEnv();
    const { player, state, setEnemy } = env;
    player.reset(100, 100);
    state.aimMode = 'auto';

    // 敌人在正上方 40 像素
    setEnemy({ x: 100, y: 60 } as IEnemy);
    player.update(1 / 60);
    expect(env.lastNearestQuery).not.toBeNull();
    expect(env.lastNearestQuery!.maxDist).toBe(110);
    expect(env.lastNearestQuery!.requireLos).toBe(true);
    expect(player.aimAngle).toBeCloseTo(-Math.PI / 2, 6);

    // 敌人超出 110 像素：沿移动方向
    setEnemy({ x: 400, y: 100 } as IEnemy);
    player.reset(100, 100);
    state.moveX = 0;
    state.moveY = 1;
    player.update(1 / 60);
    expect(player.aimAngle).toBeCloseTo(Math.PI / 2, 6);

    // 没有敌人且不移动：保持原朝向
    setEnemy(null);
    player.reset(100, 100);
    state.moveX = 0;
    state.moveY = 0;
    player.facing = 0.5;
    player.aimAngle = 0.5;
    player.update(1 / 60);
    expect(player.aimAngle).toBeCloseTo(0.5, 6);
  });

  it('朝向：移动时跟随移动方向左右翻转，站定时跟随瞄准方向', () => {
    const { player, state, camera } = makeEnv();
    player.reset(100, 100);
    state.aimMode = 'mouse';
    // 鼠标指向右边（瞄准角 0）
    const right = camera.worldToScreen(200, 100);
    state.aimX = right.x;
    state.aimY = right.y;

    // 站着不动：朝向 = 瞄准方向
    player.update(1 / 60);
    expect(player.aimAngle).toBeCloseTo(0, 6);
    expect(Math.cos(player.facing)).toBeGreaterThan(0);

    // 按 A 往左走：人物朝左转，即使鼠标仍指着右边
    state.moveX = -1;
    player.update(1 / 60);
    expect(player.aimAngle).toBeCloseTo(0, 6);
    expect(player.facing).toBeCloseTo(Math.PI, 6);
    expect(Math.cos(player.facing)).toBeLessThan(0);

    // 按 D 往右走：朝右
    state.moveX = 1;
    player.update(1 / 60);
    expect(player.facing).toBeCloseTo(0, 6);

    // 只按 W 往上走：没有水平分量，保持上一次的左右朝向
    state.moveX = 0;
    state.moveY = -1;
    player.update(1 / 60);
    expect(player.facing).toBeCloseTo(0, 6);
  });

  it('武器显示朝向：移动时跟随移动方向（含上下），站定时跟随瞄准方向；攻击后短暂保持瞄准姿态', () => {
    const env = makeEnv();
    const { player, state, camera, events } = env;
    player.reset(100, 100);
    state.aimMode = 'mouse';
    const right = camera.worldToScreen(200, 100);
    state.aimX = right.x;
    state.aimY = right.y;

    // 站定：武器朝瞄准方向（右）
    player.update(1 / 60);
    expect(player.weaponAngle).toBeCloseTo(0, 6);

    // 向上走：武器朝上
    state.moveY = -1;
    player.update(1 / 60);
    expect(player.weaponAngle).toBeCloseTo(-Math.PI / 2, 6);

    // 向下走：武器朝下
    state.moveY = 1;
    player.update(1 / 60);
    expect(player.weaponAngle).toBeCloseTo(Math.PI / 2, 6);

    // 向左走：武器朝左，即使鼠标仍指着右边
    state.moveY = 0;
    state.moveX = -1;
    player.update(1 / 60);
    expect(player.weaponAngle).toBeCloseTo(Math.PI, 6);
    // 瞄准方向仍然指向右边（人物移动了几帧后角度略有偏差，只验证方向符号）
    expect(Math.cos(player.aimAngle)).toBeGreaterThan(0.99);

    // 攻击后进入攻击姿态，计时随时间归零
    state.moveX = 0;
    state.moveY = 0;
    events.emit('player:attack', { weapon: 'shortsword' });
    expect(player.attackPose).toBeGreaterThan(0);
    for (let i = 0; i < 30; i++) player.update(1 / 60);
    expect(player.attackPose).toBe(0);
  });

  it('剑气斩：按住 Q 蓄力（最多 3 秒），松开时按蓄力时长释放并进入冷却', () => {
    const { player, state, weapons } = makeEnv();
    player.reset(100, 100);

    // 按住 Q 1 秒：进入蓄力并累计时长；蓄力期间可以正常移动
    state.skillDown = true;
    state.skillHeld = true;
    player.update(1 / 60);
    state.skillDown = false;
    expect(player.charging).toBe(true);
    const x0 = player.x;
    state.moveX = 1;
    for (let i = 0; i < 59; i++) player.update(1 / 60);
    expect(player.chargeTime).toBeCloseTo(1, 5);
    expect(weapons.waveCharges).toHaveLength(0);
    expect(player.x).toBeGreaterThan(x0 + 30); // 蓄力中照样向右移动
    state.moveX = 0;

    // 松开 Q：释放剑气，charge 约为 1 秒
    state.skillHeld = false;
    state.skillUp = true;
    player.update(1 / 60);
    state.skillUp = false;
    expect(player.charging).toBe(false);
    expect(player.chargeTime).toBe(0);
    expect(weapons.waveCharges).toHaveLength(1);
    expect(weapons.waveCharges[0]).toBeCloseTo(1, 5);
    expect(player.skillCooldown).toBeGreaterThan(0);
    expect(player.skillCooldownMax).toBe(1);

    // 冷却期间再按 Q 不会开始蓄力
    state.skillDown = true;
    state.skillHeld = true;
    player.update(1 / 60);
    expect(player.charging).toBe(false);
    state.skillDown = false;

    // 冷却结束后按住 Q 超过 3 秒：蓄力封顶在 3 秒
    for (let i = 0; i < 70; i++) player.update(1 / 60);
    state.skillDown = true;
    player.update(1 / 60);
    state.skillDown = false;
    for (let i = 0; i < 240; i++) player.update(1 / 60);
    expect(player.charging).toBe(true);
    expect(player.chargeTime).toBe(3);
    state.skillHeld = false;
    state.skillUp = true;
    player.update(1 / 60);
    state.skillUp = false;
    expect(weapons.waveCharges).toHaveLength(2);
    expect(weapons.waveCharges[1]).toBe(3);
  });

  it('交互：只对 world.focus 调用 interact', () => {
    const { player, state, setFocus } = makeEnv();
    const interact = vi.fn();
    const focus = {
      id: 1,
      x: 80,
      y: 80,
      radius: 22,
      prompt: '打开',
      enabled: true,
      canInteract: () => true,
      interact,
      render() {},
    } as IInteractable;
    setFocus(focus);
    state.interact = true;
    player.update(1 / 60);
    expect(interact).toHaveBeenCalledTimes(1);
    expect(interact).toHaveBeenCalledWith(player['world']);

    // focus 为 null 时不报错
    setFocus(null);
    expect(() => player.update(1 / 60)).not.toThrow();
  });

  it('切换武器：交换两个武器栏并派发 equipment:changed', () => {
    const { player, state, events, weapons } = makeEnv();
    const w1 = { uid: 'a', slot: 'weapon', kind: 'sword' } as never;
    const w2 = { uid: 'b', slot: 'weapon', kind: 'bow' } as never;
    player.weapons = [w1, w2];
    const changed = vi.fn();
    events.on('equipment:changed', changed);
    state.swap = true;
    player.update(1 / 60);
    expect(player.weapons[0]).toBe(w2);
    expect(player.weapons[1]).toBe(w1);
    expect(changed).toHaveBeenCalledTimes(1);
    expect(player.activeWeapon).toBe(0);
    expect(player.weapon).toBe(w2);
    expect(weapons.attackCalls).toBe(0);
  });

  it('攻击：非闪避时调用 tryAttack，闪避中不攻击，攻击事件播放 attack 动画', () => {
    const { player, state, weapons, events } = makeEnv();
    state.attack = true;
    player.update(1 / 60);
    expect(weapons.attackCalls).toBe(1);
    expect(player.anim.name).toBe('attack');

    // 攻击动画播放中不会被 idle 覆盖
    state.attack = false;
    player.update(1 / 60);
    expect(player.anim.name).toBe('attack');
    // 攻击动画播完后回到 idle
    step({ player, state } as TestEnv, 20);
    expect(player.anim.name).toBe('idle');

    // 闪避中按攻击无效
    state.moveX = 1;
    state.dodge = true;
    state.attack = true;
    player.update(1 / 60);
    expect(weapons.attackCalls).toBe(1);
    expect(player.anim.name).toBe('dodge');
    // 事件订阅：直接派发也会播放 attack
    state.dodge = false;
    state.moveX = 0;
    state.attack = false;
    events.emit('player:attack', { weapon: 'shortsword' });
    expect(player.anim.name).toBe('attack');
  });

  it('受伤动画优先于行走，闪白随时间衰减', () => {
    const { player, state } = makeEnv();
    state.moveX = 1;
    expect(player.takeDamage(2, null, 'melee')).toBe(2);
    expect(player.flash).toBeCloseTo(0.15, 6);
    player.update(1 / 60);
    expect(player.anim.name).toBe('hurt');
    // 0.15 秒后闪白结束，恢复行走动画
    step({ player, state } as TestEnv, 9);
    expect(player.flash).toBe(0);
    expect(player.anim.name).toBe('walk');
  });

  it('受击：伤害、无敌 0.8 秒、受击事件与闪白', () => {
    const { player, events } = makeEnv();
    const hurt = vi.fn();
    events.on('player:hurt', hurt);
    const dealt = player.takeDamage(3, null, 'melee');
    expect(dealt).toBe(3);
    expect(player.hp).toBe(9);
    expect(player.flash).toBeCloseTo(0.15, 6);
    expect(player.invuln).toBeCloseTo(0.8, 6);
    expect(hurt).toHaveBeenCalledTimes(1);
    expect(hurt).toHaveBeenCalledWith({ amount: 3 });

    // 无敌期间免伤
    expect(player.takeDamage(5, null, 'melee')).toBe(0);
    expect(player.hp).toBe(9);
    expect(player.invuln).toBeCloseTo(0.8, 6);

    // 0.8 秒后无敌结束
    step({ player, events, state: makeInputState() } as TestEnv, 50);
    expect(player.invuln).toBe(0);
    expect(player.takeDamage(2, null, 'projectile')).toBe(2);
    expect(player.hp).toBe(7);
  });

  it('受击：护盾 1 层抵 1 点，余下扣生命', () => {
    const { player, events } = makeEnv();
    const hurt = vi.fn();
    const died = vi.fn();
    events.on('player:hurt', hurt);
    events.on('player:died', died);
    player.shield = 2;
    const dealt = player.takeDamage(3, null, 'melee');
    expect(dealt).toBe(1);
    expect(player.shield).toBe(0);
    expect(player.hp).toBe(11);
    expect(hurt).toHaveBeenCalledWith({ amount: 1 });

    // 护盾完全吸收：不扣血、不触发受击事件，但仍进入无敌
    step({ player, state: makeInputState() } as TestEnv, 50);
    player.shield = 4;
    hurt.mockClear();
    const dealt2 = player.takeDamage(2, null, 'melee');
    expect(dealt2).toBe(0);
    expect(player.shield).toBe(2);
    expect(player.hp).toBe(11);
    expect(hurt).not.toHaveBeenCalled();
    expect(player.invuln).toBeCloseTo(0.8, 6);
    expect(died).not.toHaveBeenCalled();
  });

  it('受击死亡：dead = true、播放 death 动画、派发 player:died，之后 update 只更新动画', () => {
    const { player, events, state } = makeEnv();
    const died = vi.fn();
    events.on('player:died', died);
    player.hp = 2;
    const dealt = player.takeDamage(5, null, 'melee');
    expect(dealt).toBe(2);
    expect(player.hp).toBe(0);
    expect(player.dead).toBe(true);
    expect(died).toHaveBeenCalledTimes(1);
    expect(player.anim.name).toBe('death');

    // 死亡后不再受伤
    player.invuln = 0;
    expect(player.takeDamage(3, null, 'melee')).toBe(0);

    // 死亡后 update 不移动，只推进动画
    const x = player.x;
    state.moveX = 1;
    const beforeT = player.anim.t;
    player.update(0.1);
    expect(player.x).toBe(x);
    expect(player.anim.t).toBeGreaterThan(beforeT);
  });

  it('治疗：不超过 maxHp，有回复时派发 player:heal', () => {
    const { player, events } = makeEnv();
    const heal = vi.fn();
    events.on('player:heal', heal);
    player.hp = 5;
    expect(player.heal(4)).toBe(4);
    expect(player.hp).toBe(9);
    expect(heal).toHaveBeenLastCalledWith({ amount: 4 });
    expect(player.heal(100)).toBe(3);
    expect(player.hp).toBe(12);
    expect(heal).toHaveBeenLastCalledWith({ amount: 3 });
    // 满血或非法数值不触发事件
    heal.mockClear();
    expect(player.heal(2)).toBe(0);
    expect(player.heal(0)).toBe(0);
    expect(player.heal(-3)).toBe(0);
    expect(heal).not.toHaveBeenCalled();
  });

  it('生命回复：每满 1 点回复 1 点生命', () => {
    const { player, events } = makeEnv();
    const heal = vi.fn();
    events.on('player:heal', heal);
    player.hp = 5;
    player.stats.regen = 4; // 每 0.25 秒回复 1 点
    for (let i = 0; i < 3; i++) player.update(0.25);
    expect(player.hp).toBe(8);
    expect(heal).toHaveBeenCalledTimes(3);
    expect(heal).toHaveBeenNthCalledWith(1, { amount: 1 });
  });

  it('addGold 四舍五入累加', () => {
    const { player } = makeEnv();
    player.addGold(1.4);
    expect(player.gold).toBe(1);
    player.addGold(2.6);
    expect(player.gold).toBe(4);
    player.addGold(0.5);
    expect(player.gold).toBe(5);
  });

  it('reset 清空速度、闪避、无敌、闪白但不改变属性与生命', () => {
    const { player, state } = makeEnv();
    player.hp = 7;
    player.vx = 50;
    player.vy = -20;
    player.dodgeTime = 0.1;
    player.dodgeCooldown = 0.5;
    player.invuln = 0.4;
    player.flash = 0.1;
    player.reset(150, 120);
    expect(player.x).toBe(150);
    expect(player.y).toBe(120);
    expect(player.px).toBe(150);
    expect(player.py).toBe(120);
    expect(player.vx).toBe(0);
    expect(player.vy).toBe(0);
    expect(player.dodgeTime).toBe(0);
    expect(player.dodgeCooldown).toBe(0);
    expect(player.invuln).toBe(0);
    expect(player.flash).toBe(0);
    expect(player.hp).toBe(7);
    expect(player.base.maxHp).toBe(12);
    void state;
  });
});

describe('Player 朝向与视图表', () => {
  it('移动方向驱动 viewDir（上 / 下 / 左 / 右），静止时保持最后的朝向', async () => {
    const { player, state } = makeEnv();
    player.reset(100, 100);
    state.moveY = 1;
    player.update(1 / 60);
    expect(player.viewDir).toBe('down');
    state.moveY = -1;
    player.update(1 / 60);
    expect(player.viewDir).toBe('up');
    state.moveY = 0;
    state.moveX = -1;
    player.update(1 / 60);
    expect(player.viewDir).toBe('left');
    state.moveX = 1;
    player.update(1 / 60);
    expect(player.viewDir).toBe('right');
    state.moveX = 0;
    for (let i = 0; i < 10; i++) player.update(1 / 60);
    expect(player.viewDir).toBe('right'); // 静止时保持
  });

  it('playerViewDir / playerSheet：攻击时按瞄准方向选表，其余按 viewDir；侧面表左右翻转', async () => {
    const { playerViewDir, playerSheet } = await import('../src/renderer/playerView');
    const p = { aimAngle: -Math.PI / 2, viewDir: 'left' as const } as unknown as import('../src/core/contracts').IPlayer;
    // 朝上瞄准攻击 → 背面表
    expect(playerViewDir(p, true)).toBe('up');
    expect(playerSheet('up')).toEqual({ sheet: 'player_back', flipX: false });
    // 不攻击时用移动朝向
    expect(playerViewDir(p, false)).toBe('left');
    expect(playerSheet('left')).toEqual({ sheet: 'player', flipX: true });
    expect(playerSheet('right')).toEqual({ sheet: 'player', flipX: false });
    expect(playerSheet('down')).toEqual({ sheet: 'player_front', flipX: false });
    // 朝右瞄准攻击 → 侧面表不翻转
    p.aimAngle = 0;
    expect(playerViewDir(p, true)).toBe('right');
    // 朝下瞄准攻击 → 正面表
    p.aimAngle = Math.PI / 2;
    expect(playerViewDir(p, true)).toBe('down');
  });
});
