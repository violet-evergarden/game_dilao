/**
 * 游戏世界：IWorld 的实现，持有全部系统与实体，负责固定步进的更新顺序。
 *
 * 组装根：只有这里和 Game 知道各模块的具体实现类；其余模块只依赖 IWorld 接口。
 * 还没接入的系统先用 nulls.ts 里的空实现占位，每接入一个真实系统就在这里替换。
 */
import { FIXED_DT, Rarity, RoomType, SAVE_VERSION, SECRET_WALL_DECOR, TILE, TileType } from './contracts';
import type {
  AllyKind,
  EquipmentInstance,
  GameState,
  IBoss,
  IChest,
  IShopStand,
  IAlly,
  IAnimationManager,
  IAudioSystem,
  ICollisionSystem,
  ICombatSystem,
  IDamageSystem,
  IDungeon,
  IEnemy,
  IEventBus,
  IFogOfWar,
  IFxSystem,
  IInput,
  IInteractable,
  IItemSystem,
  ILevelSystem,
  ILootSystem,
  IPickup,
  IProjectile,
  IRng,
  IRoom,
  ISaveSystem,
  ISpriteManager,
  ITime,
  IWeaponSystem,
  IWorld,
  PickupKind,
  ProjectileInit,
  RunStats,
  SaveData,
  Settings,
} from './contracts';
import { distSq, hashInt } from './math';
import { RNG } from './RNG';
import { EventBus } from './EventBus';
import { Camera } from './Camera';
import { NullSave } from './nulls';
import { CodexSystem } from '../systems/CodexSystem';
import { CombatSystem } from '../combat/CombatSystem';
import { DamageSystem } from '../combat/DamageSystem';
import { WeaponSystem } from '../combat/WeaponSystem';
import { BOSS_DEFS, ENEMY_DEFS } from '../data/enemies';
import { WEAPON_DEFS } from '../data/weapons';
import { generate } from '../dungeon/DungeonGenerator';
import { CHALLENGE_WAVES, spawnChallengeWave, spawnRoom } from '../dungeon/EnemySpawner';
import { FogOfWar } from '../dungeon/FogOfWar';
import { Ally } from '../entities/Ally';
import { Boss } from '../entities/Boss';
import { Enemy } from '../entities/Enemy';
import { Pickup } from '../entities/Pickup';
import { rollRarity } from '../items/Equipment';
import { EventShrine } from '../items/EventShrine';
import type { EventKind } from '../items/EventShrine';
import { GroundItem } from '../items/GroundItem';
import { ItemSystem } from '../items/ItemSystem';
import { SpikeTrap } from '../items/SpikeTrap';
import { Portal } from '../items/Portal';
import { Shopkeeper } from '../items/Shopkeeper';
import { ShopStand } from '../items/ShopStand';
import { SecretWall } from '../items/SecretWall';
import { TreasureChest } from '../items/TreasureChest';
import { Player } from '../entities/Player';
import { Projectile } from '../entities/Projectile';
import { AnimationManager } from '../renderer/AnimationManager';
import { SpriteManager } from '../renderer/SpriteManager';
import { registerAllSprites } from '../renderer/sprites';
import { AudioSystem } from '../systems/AudioSystem';
import { CollisionSystem } from '../systems/CollisionSystem';
import { FxSystem } from '../systems/FxSystem';
import { LevelSystem, xpToNext } from '../systems/LevelSystem';
import { LootSystem } from '../systems/LootSystem';
import { MetaProgress } from '../systems/MetaProgress';

/** 读档时套用到楼层上的标记 */
export interface FloorFlags {
  cleared: Set<number>;
  visited: Set<number>;
  openedChests: Set<string>;
  soldShop: Set<string>;
  bossDefeated: boolean;
}

function chestUid(floor: number, roomId: number): string {
  return `${floor}-${roomId}`;
}

export class World implements IWorld {
  readonly time: ITime = { elapsed: 0, dt: FIXED_DT, frame: 0 };
  readonly rng: IRng = new RNG(1);
  readonly events: IEventBus = new EventBus();
  readonly input: IInput;
  readonly camera: Camera = new Camera();
  readonly audio: IAudioSystem = new AudioSystem();
  readonly settings: Settings;
  readonly sprites: ISpriteManager;
  readonly anim: IAnimationManager;
  readonly fx: IFxSystem;

  dungeon!: IDungeon;
  fog!: IFogOfWar;

  readonly collision: ICollisionSystem = new CollisionSystem();
  readonly damage: IDamageSystem;
  readonly weapons: IWeaponSystem;
  readonly combat: ICombatSystem;
  readonly loot: ILootSystem;
  readonly level: ILevelSystem;
  readonly items: ItemSystem;
  readonly save: ISaveSystem;
  /** 永久成长（灵魂结晶 / 灵魂祭坛） */
  readonly meta: MetaProgress = new MetaProgress();
  /** 图鉴与成就（第 8 批 F1，跨局持久） */
  readonly codex: CodexSystem;

  readonly player: Player;
  readonly enemies: IEnemy[] = [];
  readonly allies: IAlly[] = [];
  readonly projectiles: IProjectile[] = [];
  readonly pickups: IPickup[] = [];
  readonly interactables: IInteractable[] = [];

  floor = 1;
  seed = 1;
  state: GameState = 'menu';
  stats: RunStats = { kills: 0, bossKills: 0, damageDealt: 0, damageTaken: 0, goldCollected: 0, chestsOpened: 0 };

  currentRoom: IRoom | null = null;
  focus: IInteractable | null = null;

  /** 空闲的子弹对象（对象池） */
  private readonly projectilePool: Projectile[] = [];
  /** 当前上了锁的战斗房间 id */
  private readonly lockedRooms = new Set<number>();
  // ---- 诅咒房 / 挑战房（第 8 批 G2） ----
  private challengeRoomId = -1;
  private challengeWave = 0;
  /** 下一波挑战怪的倒计时（秒；0 = 尚未开始倒计时） */
  private challengeNext = 0;
  /** 已发现的隐藏房（uid `${floor}-${roomId}-secret`）与已使用的休息房（uid `${floor}-${roomId}-rest`），并入存档 openedChests（第 8 批 G2） */
  private readonly foundSecrets = new Set<string>();
  private readonly restUsed = new Set<string>();
  /** 当前层 Boss 是否已击败 */
  bossDefeated = false;

  constructor(input: IInput, settings: Settings, save: ISaveSystem = new NullSave()) {
    this.input = input;
    this.settings = settings;
    this.save = save;
    this.codex = new CodexSystem(this);
    this.sprites = new SpriteManager();
    registerAllSprites(this.sprites);
    this.anim = new AnimationManager(this.sprites);
    this.fx = new FxSystem(this);
    this.damage = new DamageSystem(this);
    this.combat = new CombatSystem(this);
    this.weapons = new WeaponSystem(this);
    this.loot = new LootSystem(this);
    this.level = new LevelSystem(this);
    this.items = new ItemSystem(this);
    this.player = new Player(this);
    this.camera.shakeEnabled = settings.shake;
    this.codex.attach();

    // 隐藏房（第 8 批 G2）：敲开可疑裂缝墙 → 恢复门洞瓦片、揭示房间、记入存档
    this.events.on('secret:found', ({ roomId, tiles }) => {
      const map = this.dungeon.tileMap;
      const mw = map.width;
      for (const idx of tiles) {
        map.set(idx % mw, Math.floor(idx / mw), TileType.Door);
        map.decor[idx] = 0;
      }
      const room = this.dungeon.roomById(roomId);
      if (room) {
        room.visited = true;
        this.fog.revealRoom(room);
        this.fx.burst('crit', room.centerX, room.centerY);
        this.fx.ring(room.centerX, room.centerY, 22, '#8ee8d0', 0.4);
      }
      this.foundSecrets.add(`${this.floor}-${roomId}-secret`);
      this.events.emit('ui:toast', { text: '发现隐藏房间！', color: '#8ee8d0' });
      this.events.emit('equipment:changed'); // 触发自动存档
    });

    // Boss 击败：留下金色宝箱与通往下一层的传送门
    this.events.on('boss:defeated', ({ boss }) => {
      this.bossDefeated = true;
      this.spawnBossRewards(boss.x, boss.y, boss.roomId);
      this.events.emit('floor:cleared', { floor: this.floor });
    });
  }

  /** 开始新的一局 */
  newGame(seed: number): void {
    this.seed = seed >>> 0 || 1;
    this.rng.seed(hashInt(this.seed, 0x9e37));
    this.time.elapsed = 0;
    this.time.frame = 0;
    this.stats.kills = 0;
    this.stats.bossKills = 0;
    this.stats.damageDealt = 0;
    this.stats.damageTaken = 0;
    this.stats.goldCollected = 0;
    this.stats.chestsOpened = 0;
    this.player.resetProgress();
    this.items.reset();
    // 永久强化（灵魂祭坛）在新开一局时生效
    this.meta.applyTo(this);
    this.items.recompute();
    this.player.hp = this.player.stats.maxHp;
    this.player.weapons[0] = starterWeapon();
    this.loadFloor(1);
  }

  /**
   * 生成并进入指定楼层。
   * flags 仅在读档时传入：已清理 / 已进入的房间、已开启的宝箱、已售出的货架。
   */
  loadFloor(floor: number, flags?: FloorFlags): void {
    this.floor = floor;
    this.bossDefeated = flags?.bossDefeated ?? false;
    this.challengeRoomId = -1;
    this.challengeWave = 0;
    this.challengeNext = 0;
    this.foundSecrets.clear();
    this.restUsed.clear();
    this.clearEntities();
    this.dungeon = generate(this.seed, floor);
    this.fog = new FogOfWar(this.dungeon.width, this.dungeon.height);
    this.collision.setMap(this.dungeon.tileMap);
    this.camera.setBounds(this.dungeon.width * TILE, this.dungeon.height * TILE);

    // 事件房：从普通房间里按种子随机挑一间，不刷怪，中心放一个神龛（泉水 / 祭坛 / 圣杯 / 锻造台）
    const evRng = new RNG(hashInt(this.seed, floor * 977 + 13));
    // 诅咒房 / 挑战房（带 motif）不参与事件房抽取
    const normalRooms = this.dungeon.rooms.filter((r) => r.type === RoomType.Normal && !r.motif);
    const eventRoom = normalRooms.length > 0 ? evRng.pick(normalRooms) : null;
    const eventKind: EventKind = evRng.pick(['spring', 'altar', 'cup', 'forge'] as EventKind[]);
    const eventUid = eventRoom ? `${floor}-${eventRoom.id}-ev` : '';
    if (eventRoom) eventRoom.cleared = true;

    for (const room of this.dungeon.rooms) {
      if (flags?.cleared.has(room.id)) room.cleared = true;
      if (flags?.visited.has(room.id)) {
        room.visited = true;
        this.fog.revealRoom(room);
      }
      // 休息房 / 隐藏房（第 8 批 G2）：没有怪物，初始即视为已清
      if (room.motif === 'rest') {
        room.cleared = true;
        const restUid = `${floor}-${room.id}-rest`;
        if (flags?.openedChests.has(restUid)) this.restUsed.add(restUid);
      } else if (room.motif === 'hidden') {
        room.cleared = true;
        const secretUid = `${floor}-${room.id}-secret`;
        if (flags?.openedChests.has(secretUid)) {
          this.foundSecrets.add(secretUid);
          room.visited = true;
          this.fog.revealRoom(room);
        } else {
          this.sealHiddenRoom(room);
        }
        const hcUid = chestUid(floor, room.id);
        if (!flags?.openedChests.has(hcUid)) {
          const rarity = rollRarity(new RNG(room.seed), 0, Rarity.Rare);
          this.addInteractable(new TreasureChest(this, hcUid, room.centerX, room.centerY, rarity));
        }
      }
      // 战斗房间的怪物在生成地牢时就放好；只有玩家所在房间的怪物会更新（事件房没有怪物）
      if (!room.cleared) {
        spawnRoom(this, room);
        // 诅咒房（第 8 批 G2）：怪物生命 +25%、攻击 +1（planRoom 已把预算放大 1.4 倍）
        if (room.motif === 'cursed') {
          for (let i = 0; i < this.enemies.length; i++) {
            const e = this.enemies[i];
            if (e.roomId !== room.id) continue;
            e.maxHp = Math.round(e.maxHp * 1.25);
            e.hp = e.maxHp;
            e.attack += 1;
          }
        }
      }

      if (eventRoom && room.id === eventRoom.id) {
        const shrine = new EventShrine(this, eventUid, room.centerX, room.centerY, eventKind);
        if (flags?.openedChests.has(eventUid)) {
          shrine.used = true;
          shrine.enabled = false;
        }
        this.addInteractable(shrine);
      }

      if (room.type === RoomType.Treasure) {
        const uid = chestUid(floor, room.id);
        if (!flags?.openedChests.has(uid)) {
          const rarity = rollRarity(new RNG(room.seed), 0, Rarity.Uncommon);
          this.addInteractable(new TreasureChest(this, uid, room.centerX, room.centerY, rarity));
        }
      } else if (room.type === RoomType.Boss) {
        if (!room.cleared) {
          const def = BOSS_DEFS[Math.min(floor, BOSS_DEFS.length) - 1];
          this.enemies.push(new Boss(this, def, room.centerX, room.centerY, room));
        } else {
          // 读档时 Boss 已被击败：补上还没开的宝箱和传送门
          this.spawnBossRewards(room.centerX, room.centerY, room.id, flags?.openedChests);
        }
      } else if (room.type === RoomType.Shop) {
        const stock = this.loot.rollShopStock(floor);
        const top = room.y * TILE;
        // 店主站在上方中间，货架在他前面排成一排
        this.addInteractable(new Shopkeeper(this, room.centerX, top + 22));
        for (let i = 0; i < stock.length; i++) {
          const uid = `${floor}-${room.id}-${i}`;
          if (flags?.soldShop.has(uid)) continue;
          const x = room.centerX + (i - (stock.length - 1) / 2) * 22;
          this.addInteractable(new ShopStand(this, uid, x, top + 46, stock[i]));
        }
      }
    }

    // 地刺陷阱：按种子确定性地撒在普通房间（事件房除外），每层 2 + 层数 个
    this.placeTraps(floor, flags, eventRoom ? eventRoom.id : -1);

    // 玩家出现在起点房间中心（起点房间没有障碍，中心一定可以站）
    const start = this.dungeon.startRoom;
    this.player.reset(start.centerX, start.centerY);
    this.currentRoom = null;
    this.updateRooms();
    this.fog.update(this.dungeon, this.player.x, this.player.y);
    this.camera.snapTo(this.player.x, this.player.y);
    this.events.emit('floor:enter', { floor });
  }

  /** 在普通房间里按种子随机放置地刺陷阱（位置固定可复现，不压住神龛与门） */
  private placeTraps(_floor: number, flags: FloorFlags | undefined, eventRoomId: number): void {
    const rng = new RNG(hashInt(this.seed, this.floor * 613 + 0x74726170));
    const rooms = this.dungeon.rooms.filter((r) => r.type === RoomType.Normal && r.id !== eventRoomId);
    if (rooms.length === 0) return;
    const total = 2 + this.floor;
    const placed: { x: number; y: number }[] = [];
    for (let i = 0; i < total; i++) {
      const room = rng.pick(rooms);
      for (let t = 0; t < 12; t++) {
        const pt = this.dungeon.randomFloorPoint(room, rng, 3);
        if (!pt) break;
        if (distSq(pt.x, pt.y, room.centerX, room.centerY) < 24 * 24) continue;
        let clash = false;
        for (let k = 0; k < placed.length; k++) {
          if (distSq(pt.x, pt.y, placed[k].x, placed[k].y) < 20 * 20) {
            clash = true;
            break;
          }
        }
        if (clash) continue;
        placed.push(pt);
        this.addInteractable(new SpikeTrap(this, pt.x, pt.y, rng.range(0, 3)));
        break;
      }
    }
    void flags;
  }

  /** 一个逻辑步。更新顺序见 docs/ARCHITECTURE.md 3.2。 */
  update(dt: number): void {
    const t = this.time;
    t.dt = dt;
    t.elapsed += dt;
    t.frame++;

    this.player.update(dt);
    this.weapons.update(dt);

    // 敌人只在自己房间激活时更新
    const room = this.currentRoom;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (room && e.roomId === room.id) e.update(dt);
    }
    for (let i = 0; i < this.allies.length; i++) this.allies[i].update(dt);

    this.combat.update(dt);
    // 特效系统（伤害数字、粒子、光环、刀光、Boss 技能预警）也必须按逻辑步推进，否则永远不会消失/触发
    this.fx.update(dt);
    this.items.hooks.update(dt);
    for (let i = 0; i < this.pickups.length; i++) this.pickups[i].update(dt);
    this.updateInteractables(dt);
    this.updateRooms(dt);
    this.fog.update(this.dungeon, this.player.x, this.player.y);
    this.removeDead();
    this.camera.update(dt, this.player.x, this.player.y);
  }

  // ------------------------------------------------------------
  // 实体管理
  // ------------------------------------------------------------

  spawnEnemy(defId: string, x: number, y: number, room: IRoom, opts: { elite?: boolean; delay?: number } = {}): IEnemy {
    const def = ENEMY_DEFS[defId];
    if (!def) throw new Error(`未知怪物：${defId}`);
    const e = new Enemy(this, def, x, y, room, opts.elite ?? false);
    // 精英怪的碰撞盒更大（守卫精英 22×22 像素），出生点若贴着石柱 / 墙会被卡住：先推到房间内的空位
    this.unstick(e, room);
    if (e.elite) {
      // 精英词条：狂暴或坚韧，各一半概率
      const r = this.rng.next();
      e.berserk = r < 0.5;
      e.tank = r >= 0.5;
    }
    this.enemies.push(e);
    return e;
  }

  spawnAlly(kind: AllyKind, x: number, y: number, life: number): IAlly {
    const a = new Ally(this, kind, x, y, life);
    this.allies.push(a);
    // 召唤阵法（第 8 批 V6）：召唤点扩散一圈青色法阵环 + 魔法碎光
    this.fx.ring(x, y, 12, '#8ee8d0', 0.3);
    this.fx.burst('magic', x, y);
    return a;
  }

  spawnProjectile(init: ProjectileInit): IProjectile {
    const p = this.projectilePool.pop() ?? new Projectile();
    p.reset(init);
    this.projectiles.push(p);
    return p;
  }

  spawnPickup(kind: PickupKind, x: number, y: number, value: number, itemId?: string | null): IPickup {
    const p = new Pickup(this, kind, x, y, value, itemId ?? null);
    this.pickups.push(p);
    return p;
  }

  addInteractable(obj: IInteractable): void {
    this.interactables.push(obj);
  }

  removeInteractable(obj: IInteractable): void {
    const i = this.interactables.indexOf(obj);
    if (i >= 0) {
      this.interactables[i] = this.interactables[this.interactables.length - 1];
      this.interactables.pop();
    }
    if (this.focus === obj) this.focus = null;
  }

  dropEquipment(inst: EquipmentInstance, x: number, y: number): IInteractable {
    const g = new GroundItem(this, inst, x, y);
    this.addInteractable(g);
    return g;
  }

  nearestEnemy(x: number, y: number, maxDist: number, requireLos = false): IEnemy | null {
    let best: IEnemy | null = null;
    let bestD = maxDist * maxDist;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e.alive) continue;
      const d = distSq(x, y, e.x, e.y);
      if (d >= bestD) continue;
      if (requireLos && !this.collision.lineOfSight(x, y, e.x, e.y)) continue;
      best = e;
      bestD = d;
    }
    return best;
  }

  roomAt(x: number, y: number): IRoom | null {
    return this.dungeon.roomAt(Math.floor(x / TILE), Math.floor(y / TILE));
  }

  buildSaveData(): SaveData {
    const p = this.player;
    const openedChests: string[] = [];
    const soldShop: string[] = [];
    for (const it of this.interactables) {
      if ('opened' in it && (it as IChest).opened) openedChests.push((it as IChest).uid);
      else if ('entry' in it && (it as IShopStand).entry.sold) soldShop.push((it as IShopStand).uid);
      else if ('used' in it && (it as EventShrine).used) openedChests.push((it as EventShrine).uid);
    }
    // 隐藏房发现记录与休息房使用记录并入 openedChests（第 8 批 G2）
    for (const uid of this.foundSecrets) openedChests.push(uid);
    for (const uid of this.restUsed) openedChests.push(uid);
    const combatRooms = (r: IRoom): boolean => r.type === RoomType.Normal || r.type === RoomType.Elite || r.type === RoomType.Boss;
    return {
      v: SAVE_VERSION,
      seed: this.seed,
      floor: this.floor,
      elapsed: this.time.elapsed,
      kills: this.stats.kills,
      player: {
        base: { ...p.base },
        hp: p.hp,
        level: p.level,
        xp: p.xp,
        gold: p.gold,
        weapons: p.weapons.slice(),
        activeWeapon: p.activeWeapon,
        armor: p.armor,
        accessories: p.accessories.slice(),
        bag: this.items.bag.slice(),
        items: this.items.items.map((s) => ({ ...s })),
        upgrades: { ...p.upgrades },
      },
      clearedRooms: this.dungeon.rooms.filter((r) => r.cleared && combatRooms(r)).map((r) => r.id),
      visitedRooms: this.dungeon.rooms.filter((r) => r.visited).map((r) => r.id),
      openedChests,
      soldShop,
      bossDefeated: this.bossDefeated,
    };
  }

  /** 用存档数据恢复游戏进度。失败时返回 false（由 Game 决定是否开新局）。 */
  applySave(data: SaveData): boolean {
    try {
      this.seed = data.seed;
      this.rng.seed(hashInt(this.seed, 0x9e37));
      this.time.elapsed = data.elapsed;
      this.stats.kills = data.kills;

      const p = this.player;
      const ps = data.player;
      p.resetProgress();
      Object.assign(p.base, ps.base);
      p.level = ps.level;
      p.xp = ps.xp;
      p.xpToNext = xpToNext(p.level);
      p.gold = ps.gold;
      p.weapons = ps.weapons.slice();
      p.activeWeapon = ps.activeWeapon;
      p.armor = ps.armor;
      p.accessories = ps.accessories.slice();
      p.upgrades = { ...ps.upgrades };
      this.items.reset();
      for (const s of ps.items) this.items.items.push({ ...s });
      for (const e of ps.bag) this.items.addToBag(e);
      this.items.recompute();
      p.hp = Math.max(1, Math.min(ps.hp, p.stats.maxHp));

      this.loadFloor(data.floor, {
        cleared: new Set(data.clearedRooms),
        visited: new Set(data.visitedRooms),
        openedChests: new Set(data.openedChests),
        soldShop: new Set(data.soldShop),
        bossDefeated: data.bossDefeated,
      });
      // 本层 Boss 已击败：直接出现在 Boss 房（宝箱与传送门旁边），不用再走一遍整层
      if (data.bossDefeated) {
        const boss = this.dungeon.bossRoom;
        this.player.reset(boss.centerX, boss.centerY + 24);
        this.fog.update(this.dungeon, this.player.x, this.player.y);
        this.camera.snapTo(this.player.x, this.player.y);
      }
      return true;
    } catch {
      return false;
    }
  }

  // ------------------------------------------------------------
  // 内部
  // ------------------------------------------------------------

  private clearEntities(): void {
    this.enemies.length = 0;
    this.allies.length = 0;
    for (let i = 0; i < this.projectiles.length; i++) this.projectilePool.push(this.projectiles[i] as Projectile);
    this.projectiles.length = 0;
    this.pickups.length = 0;
    this.interactables.length = 0;
    this.lockedRooms.clear();
    this.focus = null;
    this.fx.clear();
  }

  /** 更新可交互物，并找出玩家身边最近的一个 */
  private updateInteractables(dt: number): void {
    const p = this.player;
    let best: IInteractable | null = null;
    let bestD = Infinity;
    for (let i = 0; i < this.interactables.length; i++) {
      const it = this.interactables[i];
      if (it.update) it.update(dt, this);
      if (!it.enabled) continue;
      const r = it.radius + p.hw;
      const d = distSq(p.x, p.y, it.x, it.y);
      if (d <= r * r && d < bestD) {
        best = it;
        bestD = d;
      }
    }
    this.focus = best;
  }

  /** Boss 击败后的奖励：金色宝箱 + 通往下一层的传送门 */
  private spawnBossRewards(x: number, y: number, roomId: number, openedChests?: Set<string>): void {
    const uid = `${this.floor}-${roomId}-boss`;
    // Boss 可能死在墙边 / 石柱旁：把宝箱与传送门挪到周围 3×3 瓦片都可通行的位置，避免生成在障碍里
    const chestPos = this.safeRewardSpot(x - 20, y, roomId);
    const portalPos = this.safeRewardSpot(x + 20, y, roomId);
    if (!openedChests?.has(uid)) this.addInteractable(new TreasureChest(this, uid, chestPos.x, chestPos.y, Rarity.Legendary));
    this.addInteractable(new Portal(this, portalPos.x, portalPos.y, this.floor + 1));
  }

  /** 找一个 3×3 瓦片都不可阻挡的位置（优先给定点，其次房间中心附近，最后退回房间中心） */
  private safeRewardSpot(x: number, y: number, roomId: number): { x: number; y: number } {
    const map = this.dungeon.tileMap;
    const free = (px: number, py: number): boolean => {
      const tx = Math.floor(px / TILE);
      const ty = Math.floor(py / TILE);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (map.isSolid(tx + dx, ty + dy)) return false;
        }
      }
      return true;
    };
    if (free(x, y)) return { x, y };
    const room = this.dungeon.rooms.find((r) => r.id === roomId);
    if (!room) return { x, y };
    // 从房间中心向外按圈寻找空地（不超出房间内部）
    const minX = room.x * TILE + TILE * 1.5;
    const maxX = (room.x + room.w) * TILE - TILE * 1.5;
    const minY = room.y * TILE + TILE * 1.5;
    const maxY = (room.y + room.h) * TILE - TILE * 1.5;
    for (let rad = 0; rad <= 56; rad += 8) {
      for (let a = 0; a < 12; a++) {
        const ang = (a / 12) * Math.PI * 2;
        const px = room.centerX + Math.cos(ang) * rad;
        const py = room.centerY + Math.sin(ang) * rad;
        if (px < minX || px > maxX || py < minY || py > maxY) continue;
        if (free(px, py)) return { x: px, y: py };
      }
    }
    return { x: room.centerX, y: room.centerY };
  }

  /** 玩家进出房间时维护 currentRoom / active / visited；进入未清理的战斗房间时上锁，清场后解锁 */
  private updateRooms(dt = 0): void {
    const room = this.roomAt(this.player.x, this.player.y);
    if (room !== this.currentRoom) {
      if (this.currentRoom) this.currentRoom.active = false;
      this.currentRoom = room;
      if (room) {
        room.active = true;
        room.visited = true;
        this.events.emit('room:entered', { room });
        // 休息房（第 8 批 G2）：每层首次进入时恢复 30% 生命
        if (room.motif === 'rest') {
          const restUid = `${this.floor}-${room.id}-rest`;
          if (!this.restUsed.has(restUid)) {
            this.restUsed.add(restUid);
            const p = this.player;
            if (!p.dead) {
              const healed = p.heal(Math.max(2, Math.ceil(p.stats.maxHp * 0.3)));
              this.fx.ring(p.x, p.y, 18, '#8fd65a', 0.4);
              this.fx.burst('heal', p.x, p.y);
              this.events.emit('ui:toast', {
                text: healed > 0 ? `篝火旁休整：恢复 ${healed} 点生命` : '篝火旁很温暖，但你状态已满',
                color: '#8fd65a',
              });
            }
          }
        }
        if (!room.cleared && !this.lockedRooms.has(room.id)) {
          this.lockedRooms.add(room.id);
          this.dungeon.setRoomLocked(room, true);
          // 锁门的那一刻，刚进门的玩家身体还压着门洞瓦片（门瓦片变成实心后会把他卡死在门口）；
          // 房间里的怪物也可能有同样的重叠。统一把它们推到房间内的空位。
          this.unstick(this.player, room);
          for (let i = 0; i < this.enemies.length; i++) {
            const e = this.enemies[i];
            if (e.roomId === room.id) this.unstick(e, room);
          }
          this.audio.play('lock');
          this.events.emit('room:locked', { room });
          // 第 8 批 G2：诅咒房 / 挑战房入场
          if (room.motif === 'cursed') {
            this.fx.ring(this.player.x, this.player.y, 26, '#b02c7a', 0.45);
            this.events.emit('ui:toast', { text: '诅咒笼罩：怪物更强，清场奖励翻倍', color: '#e85aa8' });
          } else if (room.motif === 'challenge') {
            this.challengeRoomId = room.id;
            this.challengeWave = 1;
            this.challengeNext = 0;
            spawnChallengeWave(this, room, 1);
            this.fx.ring(this.player.x, this.player.y, 24, '#ffb066', 0.4);
            this.events.emit('ui:toast', { text: `挑战开始：第 1/${CHALLENGE_WAVES} 波`, color: '#ffb066' });
          }
          if (room.type === RoomType.Boss) {
            for (let i = 0; i < this.enemies.length; i++) {
              const e = this.enemies[i];
              if (e.boss && e.alive && e.roomId === room.id) {
                this.events.emit('boss:spawn', { boss: e as IBoss });
                // Boss 登场演出（第 8 批 B3）：金环 + 碎光 + 震屏 + 名字横幅
                this.fx.ring(e.x, e.y, 34, '#ffd24a', 0.55);
                this.fx.burst('crit', e.x, e.y);
                this.events.emit('fx:shake', { amount: 2, duration: 0.25 });
                const bd = (e as unknown as { bossDef?: { name: string } }).bossDef;
                this.events.emit('ui:toast', { text: `首领 · ${bd?.name ?? e.def.name} 登场`, color: '#ffb0a0' });
                break;
              }
            }
          }
        }
      }
    }

    const cur = this.currentRoom;
    if (cur && !cur.cleared && this.roomIsCleared(cur)) {
      // 挑战房（第 8 批 G2）：清空一波后稍作喘息再刷下一波，三波全清才算过关
      if (cur.motif === 'challenge' && this.challengeRoomId === cur.id && this.challengeWave > 0 && this.challengeWave < CHALLENGE_WAVES) {
        if (this.challengeNext <= 0) {
          this.challengeNext = 0.9;
          this.events.emit('ui:toast', { text: `挑战 · 第 ${this.challengeWave + 1}/${CHALLENGE_WAVES} 波即将来袭`, color: '#ffb066' });
          this.audio.play('warn');
        } else {
          this.challengeNext -= dt;
          if (this.challengeNext <= 0) {
            this.challengeWave++;
            spawnChallengeWave(this, cur, this.challengeWave);
          }
        }
      } else {
        cur.cleared = true;
        this.lockedRooms.delete(cur.id);
        this.dungeon.setRoomLocked(cur, false);
        this.audio.play('door');
        this.events.emit('room:cleared', { room: cur });
        // 清场奖励：25% 几率掉落 1 个心
        if ((cur.type === RoomType.Normal || cur.type === RoomType.Elite) && this.rng.chance(0.25)) {
          const pt = this.dungeon.randomFloorPoint(cur, this.rng, 2) ?? { x: cur.centerX, y: cur.centerY };
          this.spawnPickup('heart', pt.x, pt.y, 2);
        }
        // 诅咒房 / 挑战房奖励（第 8 批 G2）：必掉一件装备 + 一堆金币
        if (cur.motif === 'cursed' || cur.motif === 'challenge') {
          const pt = this.dungeon.randomFloorPoint(cur, this.rng, 2) ?? { x: cur.centerX, y: cur.centerY };
          const eq = this.loot.rollEquipment(this.floor);
          this.dropEquipment(eq, pt.x, pt.y);
          this.spawnPickup('gold', pt.x + 14, pt.y + 6, cur.motif === 'cursed' ? 35 : 30);
          this.fx.ring(pt.x, pt.y, 22, '#ffd24a', 0.4);
          this.events.emit('ui:toast', {
            text: cur.motif === 'cursed' ? '诅咒解除：奖励已掉落' : '挑战完成：奖励已掉落',
            color: '#ffd24a',
          });
        }
      }
    }
  }

  /** 隐藏房（第 8 批 G2）：把它唯一的门洞封成一面可疑裂缝墙，并挂上可交互的 SecretWall */
  private sealHiddenRoom(room: IRoom): void {
    const map = this.dungeon.tileMap;
    const mw = map.width;
    const door = room.doors[0];
    if (!door) return;
    let cx = 0;
    let cy = 0;
    for (const idx of door.tiles) {
      const tx = idx % mw;
      const ty = Math.floor(idx / mw);
      map.set(tx, ty, TileType.Wall);
      map.decor[idx] = SECRET_WALL_DECOR;
      cx += tx + 0.5;
      cy += ty + 0.5;
    }
    // 整扇门只挂一个可交互点，放在门洞两格的中点
    this.addInteractable(new SecretWall(this, (cx / door.tiles.length) * TILE, (cy / door.tiles.length) * TILE, room.id, door.tiles));
  }

  /**
   * 如果实体的碰撞盒与实心瓦片重叠（例如门在身后关上），把它挪到最近的空位。
   * 给了房间时只在房间内部找，保证被推回房间里面而不是推出门外。
   */
  private unstick(e: { x: number; y: number; px: number; py: number; hw: number; hh: number }, room: IRoom | null): void {
    if (!this.collision.blockedAt(e.x, e.y, e.hw, e.hh)) return;
    const inside = (x: number, y: number): boolean => {
      if (!room) return true;
      const tx = Math.floor(x / TILE);
      const ty = Math.floor(y / TILE);
      return tx >= room.x && tx < room.x + room.w && ty >= room.y && ty < room.y + room.h;
    };
    // 由近到远一圈圈找：最多 24 像素，每圈 16 个方向
    for (let r = 1; r <= 24; r++) {
      for (let i = 0; i < 16; i++) {
        const a = (i * Math.PI * 2) / 16;
        const nx = e.x + Math.cos(a) * r;
        const ny = e.y + Math.sin(a) * r;
        if (!inside(nx, ny)) continue;
        if (this.collision.blockedAt(nx, ny, e.hw, e.hh)) continue;
        e.x = nx;
        e.y = ny;
        e.px = nx;
        e.py = ny;
        return;
      }
    }
    // 房间内找不到：退回通用推出
    const pos = this.collision.resolve(e.x, e.y, e.hw, e.hh);
    if (!this.collision.blockedAt(pos.x, pos.y, e.hw, e.hh)) {
      e.x = pos.x;
      e.y = pos.y;
      e.px = pos.x;
      e.py = pos.y;
    }
  }

  private roomIsCleared(room: IRoom): boolean {
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (e.roomId === room.id && e.alive && e.state !== 'dead') return false;
    }
    return true;
  }

  /** 移除 alive === false 的实体（原地交换删除，不产生新数组）；子弹回收进对象池 */
  private removeDead(): void {
    removeDeadFrom(this.enemies);
    removeDeadFrom(this.allies);
    removeDeadFrom(this.pickups);

    const shots = this.projectiles;
    for (let i = shots.length - 1; i >= 0; i--) {
      if (shots[i].alive) continue;
      this.projectilePool.push(shots[i] as Projectile);
      shots[i] = shots[shots.length - 1];
      shots.pop();
    }
  }
}

function removeDeadFrom<T extends { alive: boolean }>(list: T[]): void {
  for (let i = list.length - 1; i >= 0; i--) {
    if (!list[i].alive) {
      list[i] = list[list.length - 1];
      list.pop();
    }
  }
}

/** 开局武器：一把普通短剑 */
function starterWeapon(): EquipmentInstance {
  const def = WEAPON_DEFS.shortsword;
  return {
    uid: 'starter',
    slot: 'weapon',
    kind: 'shortsword',
    baseId: 'shortsword',
    name: def.name,
    rarity: Rarity.Common,
    level: 1,
    mods: {},
    special: null,
    desc: def.desc,
    sprite: def.sprite,
    price: 10,
  };
}
