/**
 * 测试用的假世界：只包含战斗与特效系统需要的部分，不依赖 DOM。
 * 真实的 EventBus / RNG + 纯对象实现的玩家、敌人、子弹 + 记录调用的系统替身。
 */
import { EventBus } from '../../src/core/EventBus';
import { RNG } from '../../src/core/RNG';
import type {
  AllyKind,
  AnimState,
  DamageKind,
  EquipmentInstance,
  IAlly,
  IEnemy,
  IEntity,
  IInteractable,
  IPlayer,
  IProjectile,
  IPickup,
  IRoom,
  IWorld,
  PickupKind,
  ProjectileInit,
  StatusEffect,
  StatusType,
} from '../../src/core/contracts';
import { ENEMY_DEFS } from '../../src/data/enemies';

const anim = (): AnimState => ({ name: 'idle', frame: 0, t: 0, done: false });

export function makePlayer(over: Partial<IPlayer> = {}): IPlayer {
  const p = {
    id: 1,
    x: 0,
    y: 0,
    px: 0,
    py: 0,
    vx: 0,
    vy: 0,
    hw: 5,
    hh: 5,
    facing: 0,
    sprite: 'player',
    anim: anim(),
    flash: 0,
    alive: true,
    alpha: 1,
    base: { maxHp: 12, attack: 10, moveSpeed: 78, attackSpeed: 1, critRate: 0, critDamage: 1.5, defense: 0, luck: 0, pickupRange: 26, lifesteal: 0, goldBonus: 0, xpBonus: 0, regen: 0 },
    stats: { maxHp: 12, attack: 10, moveSpeed: 78, attackSpeed: 1, critRate: 0, critDamage: 1.5, defense: 0, luck: 0, pickupRange: 26, lifesteal: 0, goldBonus: 0, xpBonus: 0, regen: 0 },
    hp: 12,
    level: 1,
    xp: 0,
    xpToNext: 18,
    gold: 0,
    weapons: [null, null],
    activeWeapon: 0,
    armor: null,
    accessories: [null, null],
    upgrades: {},
    invuln: 0,
    combo: 0,
    comboTimer: 0,
    maxCombo: 0,
    dodgeTime: 0,
    jumpHeight: 0,
    landTime: 0,
    dodgeCooldown: 0,
    dodgeDirX: 0,
    dodgeDirY: 0,
    shield: 0,
    aimAngle: 0,
    weaponAngle: 0,
    attackPose: 0,
    charging: false,
    chargeTime: 0,
    skillCooldown: 0,
    skillCooldownMax: 1,
    viewDir: 'down',
    dead: false,
    dodgeCooldownMax: 0.8,
    get weapon(): EquipmentInstance | null {
      return this.weapons[this.activeWeapon] ?? null;
    },
    takeDamage(amount: number, _from: IEntity | null, _kind: DamageKind): number {
      if (this.dead || this.invuln > 0) return 0;
      let dmg = Math.round(amount);
      const absorbed = Math.min(this.shield, dmg);
      this.shield -= absorbed;
      dmg -= absorbed;
      if (dmg > 0) {
        this.hp = Math.max(0, this.hp - dmg);
        this.flash = 0.15;
        if (this.hp <= 0) this.dead = true;
      }
      this.invuln = 0.8;
      return dmg;
    },
    heal(amount: number): number {
      const before = this.hp;
      this.hp = Math.min(this.stats.maxHp, this.hp + amount);
      return this.hp - before;
    },
    addGold(n: number): void {
      this.gold += Math.round(n);
    },
    update(): void {},
    ...over,
  };
  return p as unknown as IPlayer;
}

export function makeEnemy(id: number, x: number, y: number, over: Partial<IEnemy> = {}): IEnemy {
  const e = {
    id,
    x,
    y,
    px: x,
    py: y,
    vx: 0,
    vy: 0,
    hw: 5,
    hh: 5,
    facing: 0,
    sprite: 'slime',
    anim: anim(),
    flash: 0,
    alive: true,
    alpha: 1,
    def: ENEMY_DEFS.slime,
    hp: 100,
    maxHp: 100,
    roomId: 0,
    elite: false,
    boss: false,
    state: 'chase',
    stateTime: 0,
    statuses: [] as StatusEffect[],
    attackTimer: 0,
    knockVx: 0,
    knockVy: 0,
    contactDamage: 0,
    berserk: false,
    tank: false,
    freezeImmune: 0,
    contactTimer: 0,
    rewarded: false,
    invulnerable: false,
    die(): void {
      if (this.state === 'dead') return;
      this.state = 'dead';
      this.stateTime = 0;
      this.statuses.length = 0;
    },
    update(): void {},
    ...over,
  };
  return e as unknown as IEnemy;
}

export function makeProjectile(init: ProjectileInit, id = 1000): IProjectile {
  const p = {
    id,
    x: init.x,
    y: init.y,
    px: init.x,
    py: init.y,
    vx: Math.cos(init.angle) * init.speed,
    vy: Math.sin(init.angle) * init.speed,
    hw: init.radius,
    hh: init.radius,
    facing: init.angle,
    sprite: init.sprite,
    anim: anim(),
    flash: 0,
    alive: true,
    alpha: 1,
    owner: init.owner,
    damage: init.damage,
    radius: init.radius,
    life: init.life,
    pierce: init.pierce ?? 0,
    homing: init.homing ?? 0,
    aoeRadius: init.aoeRadius ?? 0,
    crit: init.crit ?? false,
    knockback: init.knockback ?? 0,
    burnDps: init.burnDps ?? 0,
    burnTime: init.burnTime ?? 0,
    slowPct: init.slowPct ?? 0,
    slowTime: init.slowTime ?? 0,
    poisonDps: init.poisonDps ?? 0,
    poisonTime: init.poisonTime ?? 0,
    armorPen: init.armorPen ?? 0,
    from: init.from ?? null,
    hitIds: [] as number[],
    lob: init.lob ?? false,
    scale: init.scale ?? 1,
    reset(next: ProjectileInit): void {
      Object.assign(this, makeProjectile(next, this.id));
    },
    update(dt: number): void {
      this.px = this.x;
      this.py = this.y;
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      this.life -= dt;
    },
  };
  return p as unknown as IProjectile;
}

/** 记录系统替身被调用的情况 */
export interface CallLog {
  audio: string[];
  loot: number;
  dealt: number;
  kill: number;
  hurt: number;
  shake: number;
  hitstop: number;
}

/** 怪物 / 刷怪测试用记录：combat / damage / fx / anim / spawner 的调用 */
export interface EnemyLogs {
  enemyShots: { enemy: IEnemy; angle: number; damage: number; opts: Partial<ProjectileInit> }[];
  playerDamage: { amount: number; from: IEntity | null; kind: DamageKind }[];
  telegraphLines: { x0: number; y0: number; x1: number; y1: number; width: number; duration: number; onFire?: () => void }[];
  telegraphCircles: { x: number; y: number; radius: number; duration: number; onFire?: () => void }[];
  slashes: { x: number; y: number; angle: number; range: number; arc: number; color: string }[];
  animPlay: { name: string; restart: boolean }[];
  spawnEnemy: { defId: string; x: number; y: number; room: IRoom; opts?: { elite?: boolean; delay?: number } }[];
  floorPoints: { room: IRoom; minDoorDist?: number }[];
  spriteDraws: { key: string; x: number; y: number; flash?: string; scale?: number; alpha?: number }[];
  bursts: { kind: string; x: number; y: number }[];
  texts: { x: number; y: number; text: string; color: string; big: boolean }[];
  rings: { x: number; y: number; radius: number; color: string; duration: number }[];
}

export interface FakeWorld extends IWorld {
  calls: CallLog;
  logs: EnemyLogs;
  /** 哪些瓦片挡子弹（测试里按需替换） */
  solid: (tx: number, ty: number) => boolean;
  /** 自定义瓦片类型查询（默认地板 = 1） */
  tileAt: (tx: number, ty: number) => number;
  /** 自定义碰撞阻挡判定（返回 true 则 move 不移动并返回 true） */
  shouldBlockMove: (body: { x: number; y: number; hw: number; hh: number }, dx: number, dy: number) => boolean;
  /** 掉落系统记录 */
  pickupLogs: { kind: PickupKind; x: number; y: number; value: number; itemId: string | null }[];
  droppedEquipment: { equipment: EquipmentInstance; x: number; y: number }[];
  allyLogs: { kind: AllyKind; x: number; y: number; life: number }[];
}

export function makeWorld(over: Partial<FakeWorld> = {}): FakeWorld {
  const calls: CallLog = { audio: [], loot: 0, dealt: 0, kill: 0, hurt: 0, shake: 0, hitstop: 0 };
  const logs: EnemyLogs = {
    enemyShots: [],
    playerDamage: [],
    telegraphLines: [],
    telegraphCircles: [],
    slashes: [],
    animPlay: [],
    spawnEnemy: [],
    floorPoints: [],
    spriteDraws: [],
    bursts: [],
    texts: [],
    rings: [],
  };
  const pickupLogs: FakeWorld['pickupLogs'] = [];
  const droppedEquipment: FakeWorld['droppedEquipment'] = [];
  const allyLogs: FakeWorld['allyLogs'] = [];
  // 测试替身：字段大多在下面被覆盖，这里用宽松类型避免自引用带来的推断问题
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const world: any = {
    time: { elapsed: 0, dt: 1 / 60, frame: 0 },
    rng: new RNG(1),
    events: new EventBus(),
    input: {},
    camera: {
      x: 0,
      y: 0,
      shakeEnabled: true,
      shake() {},
      update() {},
      snapTo() {},
      setBounds() {},
      screenToWorld: (x: number, y: number) => ({ x, y }),
      worldToScreen: (x: number, y: number) => ({ x, y }),
    },
    audio: {
      unlock() {},
      play(name: string) {
        calls.audio.push(name);
      },
      setVolumes() {},
      music() {},
    },
    settings: { master: 1, sfx: 1, music: 1, shake: true, damageNumbers: true, fullscreen: false },
    sprites: {
      draw() {},
      drawAnim(
        _ctx: CanvasRenderingContext2D,
        key: string,
        _anim: AnimState,
        x: number,
        y: number,
        o?: { flash?: string; scale?: number; alpha?: number },
      ) {
        logs.spriteDraws.push({ key, x, y, flash: o?.flash, scale: o?.scale, alpha: o?.alpha });
      },
    },
    anim: {
      play(a: AnimState, _sheetKey: string, name: string, restart = false) {
        logs.animPlay.push({ name, restart });
        if (a.name !== name || restart) {
          a.name = name;
          a.frame = 0;
          a.t = 0;
          a.done = false;
        }
      },
      update(a: AnimState, dt: number) {
        a.t += dt;
      },
    },
    fx: {
      update() {},
      render() {},
      clear() {},
      burst(kind: string, x: number, y: number) {
        logs.bursts.push({ kind, x, y });
      },
      text(x: number, y: number, t: string, color: string, big = false) {
        logs.texts.push({ x, y, text: t, color, big });
      },
      ring(x: number, y: number, radius: number, color: string, duration: number) {
        logs.rings.push({ x, y, radius, color, duration });
      },
      slash(x: number, y: number, angle: number, range: number, arc: number, color: string) {
        logs.slashes.push({ x, y, angle, range, arc, color });
      },
      trail() {},
      bolt() {},
      telegraphCircle(x: number, y: number, radius: number, duration: number, onFire?: () => void) {
        logs.telegraphCircles.push({ x, y, radius, duration, onFire });
      },
      telegraphLine(x0: number, y0: number, x1: number, y1: number, width: number, duration: number, onFire?: () => void) {
        logs.telegraphLines.push({ x0, y0, x1, y1, width, duration, onFire });
      },
    },
    dungeon: {
      seed: 1,
      floor: 1,
      width: 64,
      height: 64,
      tileMap: {
        width: 64,
        height: 64,
        decor: new Uint8Array(0),
        variant: new Uint8Array(0),
        index: (tx: number, ty: number) => ty * 64 + tx,
        inBounds: (tx: number, ty: number) => tx >= 0 && ty >= 0 && tx < 64 && ty < 64,
        get: (tx: number, ty: number) => world.tileAt(tx, ty),
        set() {},
        isSolid: () => false,
        blocksShot: (tx: number, ty: number) => world.solid(tx, ty),
      },
      rooms: [],
      corridors: [],
      startRoom: null,
      bossRoom: null,
      roomById: () => undefined,
      roomAt: () => null,
      randomFloorPoint(room: IRoom, _rng: unknown, minDoorDist?: number) {
        logs.floorPoints.push({ room, minDoorDist });
        return { x: room.centerX, y: room.centerY };
      },
      setRoomLocked() {},
    },
    fog: {},
    collision: {
      setMap() {},
      move(body: { x: number; y: number; hw: number; hh: number }, dx: number, dy: number): boolean {
        if (world.shouldBlockMove(body, dx, dy)) return true;
        body.x += dx;
        body.y += dy;
        return false;
      },
      blockedAt: () => false,
      lineOfSight: () => true,
      resolve: (x: number, y: number) => ({ x, y }),
      rayDistance: () => 0,
    },
    damage: {
      rollPlayerDamage: () => ({ amount: 1, crit: false }),
      damageEnemy: () => 0,
      damagePlayer(amount: number, from: IEntity | null, kind: DamageKind) {
        logs.playerDamage.push({ amount, from, kind });
        return amount;
      },
      healPlayer: () => 0,
    },
    weapons: {},
    combat: {
      update() {},
      applyStatus(target: IEnemy, type: StatusType, power: number, duration: number) {
        const list = target.statuses;
        for (let i = 0; i < list.length; i++) {
          if (list[i].type === type) {
            list[i].power = power;
            list[i].time = duration;
            return;
          }
        }
        list.push({ type, time: duration, power, stacks: 1, tick: 0 });
      },
      hasStatus(target: IEnemy, type: StatusType) {
        const list = target.statuses;
        for (let i = 0; i < list.length; i++) if (list[i].type === type) return true;
        return false;
      },
      explode() {},
      enemyShot(enemy: IEnemy, angle: number, damage: number, opts: Partial<ProjectileInit> = {}) {
        logs.enemyShots.push({ enemy, angle, damage, opts });
        const init: ProjectileInit = {
          x: enemy.x,
          y: enemy.y,
          angle,
          speed: 100,
          owner: 'enemy',
          damage,
          sprite: 'proj_enemy',
          radius: 2,
          life: 2,
          from: enemy,
          ...opts,
        };
        return world.spawnProjectile(init);
      },
      clear() {},
    },
    loot: {
      dropFromEnemy() {
        calls.loot++;
      },
      dropFromChest() {},
      rollEquipment: () => {
        throw new Error('测试替身未实现');
      },
      rollItemId: () => 'whetstone',
      rollShopStock: () => [],
    },
    level: {},
    items: {
      items: [],
      bag: [],
      bagCapacity: 8,
      hooks: {
        attack() {},
        dealtDamage() {
          calls.dealt++;
        },
        kill() {
          calls.kill++;
        },
        playerHurt() {
          calls.hurt++;
        },
        dodge() {},
        update() {},
      },
      has: () => false,
      count: () => 0,
      addItem: () => false,
      removeItem() {},
      addToBag: () => false,
      removeFromBag() {},
      equip: () => null,
      unequip: () => false,
      recompute() {},
    },
    save: {
      readCodex: () => ({ entries: [] as string[], achievements: [] as string[] }),
      writeCodex() {},
    },
    codex: {
      isUnlocked: () => false,
      isAchievementUnlocked: () => false,
      unlockedCount: () => 0,
      totalCount: () => 0,
      achievementsUnlocked: () => 0,
      achievementsTotal: () => 0,
    },
    player: over.player ?? makePlayer(),
    enemies: [] as IEnemy[],
    allies: [],
    projectiles: [] as IProjectile[],
    pickups: [],
    interactables: [],
    floor: 1,
    seed: 1,
    state: 'playing',
    stats: { kills: 0, bossKills: 0, damageDealt: 0, damageTaken: 0, goldCollected: 0, chestsOpened: 0 },
    currentRoom: null,
    focus: null,
    spawnEnemy(defId: string, x: number, y: number, room: IRoom, opts?: { elite?: boolean; delay?: number }): IEnemy {
      logs.spawnEnemy.push({ defId, x, y, room, opts });
      const def = ENEMY_DEFS[defId] ?? ENEMY_DEFS.slime;
      const e = makeEnemy(world.enemies.length + 1, x, y, {
        def,
        sprite: def.sprite,
        roomId: room.id,
        elite: opts?.elite === true,
      });
      world.enemies.push(e);
      return e;
    },
    spawnAlly(kind: AllyKind, x: number, y: number, life: number): IAlly {
      allyLogs.push({ kind, x, y, life });
      const a = {
        id: 3000 + world.allies.length,
        kind,
        x,
        y,
        px: x,
        py: y,
        vx: 0,
        vy: 0,
        hw: 4,
        hh: 4,
        facing: 0,
        sprite: `ally_${kind}`,
        anim: anim(),
        flash: 0,
        alive: true,
        alpha: 1,
        life,
        attackTimer: 0,
        update(): void {},
      };
      world.allies.push(a);
      return a as unknown as IAlly;
    },
    spawnProjectile(init: ProjectileInit) {
      const p = makeProjectile(init, world.projectiles.length + 1000);
      world.projectiles.push(p);
      return p;
    },
    spawnPickup(kind: PickupKind, x: number, y: number, value: number, itemId?: string | null): IPickup {
      pickupLogs.push({ kind, x, y, value, itemId: itemId ?? null });
      const p = {
        id: 2000 + world.pickups.length,
        kind,
        x,
        y,
        px: x,
        py: y,
        vx: 0,
        vy: 0,
        hw: 2,
        hh: 2,
        facing: 0,
        sprite: `pickup_${kind}`,
        anim: anim(),
        flash: 0,
        alive: true,
        alpha: 1,
        value,
        itemId: itemId ?? null,
        magnet: false,
        age: 0,
        update(): void {},
      };
      world.pickups.push(p);
      return p as unknown as IPickup;
    },
    dropEquipment(inst: EquipmentInstance, x: number, y: number): IInteractable {
      droppedEquipment.push({ equipment: inst, x, y });
      return {
        id: 4000 + droppedEquipment.length,
        x,
        y,
        radius: 10,
        prompt: inst.name,
        enabled: true,
        canInteract: () => true,
        interact() {},
        render() {},
      } as unknown as IInteractable;
    },
    addInteractable() {},
    removeInteractable() {},
    nearestEnemy(x: number, y: number, maxDist: number): IEnemy | null {
      let best: IEnemy | null = null;
      let bestD = maxDist * maxDist;
      for (const e of world.enemies) {
        if (!e.alive) continue;
        const d = (e.x - x) * (e.x - x) + (e.y - y) * (e.y - y);
        if (d < bestD) {
          best = e;
          bestD = d;
        }
      }
      return best;
    },
    roomAt: () => null,
    buildSaveData: () => {
      throw new Error('测试替身未实现');
    },
    /** 哪些瓦片挡子弹：默认都不挡 */
    solid: (): boolean => false,
    /** 默认所有瓦片都是地板 */
    tileAt: (): number => 1,
    /** 默认不阻挡移动 */
    shouldBlockMove: (): boolean => false,
    calls,
    logs,
    pickupLogs,
    droppedEquipment,
    allyLogs,
    ...over,
  };
  return world as unknown as FakeWorld;
}

/** 把真实的系统装进假世界（IWorld 的字段是只读的，这里绕过类型限制） */
export function wire(world: FakeWorld, systems: Partial<IWorld>): void {
  Object.assign(world, systems);
}
