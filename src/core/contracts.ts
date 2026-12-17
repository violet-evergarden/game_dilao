/**
 * 深渊地牢 —— 跨模块契约（唯一事实来源）
 *
 * 规则：
 * 1. 所有跨模块调用只通过本文件声明的接口进行。实现类可以增加自己的公开方法，
 *    但不得修改这里的签名；需要改契约时由 M4 统一修改。
 * 2. 本文件只放类型声明、常量与枚举，不放任何运行时逻辑。
 * 3. 所有系统只依赖 IWorld（接口），不依赖 Game / World 的具体实现，
 *    这样各模块可以并行开发、独立通过类型检查。
 * 4. 坐标单位一律是"世界像素"（1 瓦片 = TILE 像素），原点在地图左上角，Y 轴向下。
 */

// ============================================================
// 常量
// ============================================================

/** 逻辑画布宽度（像素）。显示时只做整数倍放大。 */
export const LOGICAL_W = 640;
/** 逻辑画布高度（像素）。 */
export const LOGICAL_H = 360;
/** 瓦片边长（像素）。 */
export const TILE = 16;
/** 固定逻辑步长（秒）。 */
export const FIXED_DT = 1 / 60;
/** 地牢总层数；击败第 MAX_FLOORS 层 Boss 即胜利。 */
export const MAX_FLOORS = 3;
/** 存档格式版本。 */
export const SAVE_VERSION = 1;
/** LocalStorage 键名前缀。 */
export const STORAGE_PREFIX = 'abyss-dungeon:';
/** 剑气斩（Q 技能）最大蓄力时间（秒） */
export const SWORD_WAVE_MAX_CHARGE = 3;
/** 剑气斩释放后的冷却（秒） */
export const SWORD_WAVE_COOLDOWN = 1.0;
/** 玩家受击后的无敌时长（秒）；渲染层据此在刚受伤的 0.3 秒内画脉冲环、无敌期间闪烁 */
export const HIT_INVULN = 0.8;
/** 连击窗口（秒）：超过该时间没有新的非持续伤害命中则连击清零 */
export const COMBO_WINDOW = 3;

/** 墙面装饰标记（写入 TileMap.decor 的墙格上）：21 = 可疑裂缝墙（隐藏房入口的视觉标记，生成逻辑在 G2 接入） */
export const SECRET_WALL_DECOR = 21;

// ============================================================
// 基础类型
// ============================================================

export interface Vec2 {
  x: number;
  y: number;
}

/** 可复现随机数。玩法逻辑（地牢、掉落、升级选项）必须用它，不要用 Math.random。 */
export interface IRng {
  seed(n: number): void;
  /** [0, 1) */
  next(): number;
  /** [min, max) */
  range(min: number, max: number): number;
  /** 闭区间整数 [min, max] */
  int(min: number, max: number): number;
  chance(p: number): boolean;
  pick<T>(list: readonly T[]): T;
  /** 按权重抽取；权重全为 0 时退化为均匀抽取 */
  weighted<T>(list: readonly T[], weight: (item: T) => number): T;
  /** 原地洗牌并返回同一个数组 */
  shuffle<T>(list: T[]): T[];
}

/** 游戏时间（只在逻辑步进时前进；暂停、菜单中不前进）。 */
export interface ITime {
  /** 累计游戏时间（秒） */
  elapsed: number;
  /** 当前步长（秒） */
  dt: number;
  /** 逻辑帧计数 */
  frame: number;
}

// ============================================================
// 游戏状态
// ============================================================

export type GameState =
  | 'menu' // 主菜单
  | 'playing' // 正常游玩
  | 'paused' // 暂停界面
  | 'inventory' // 背包界面
  | 'shop' // 商店界面
  | 'levelup' // 升级三选一
  | 'transition' // 换层过场（黑屏淡入淡出）
  | 'dead' // 失败界面
  | 'victory'; // 胜利界面

// ============================================================
// 事件总线
// ============================================================

/**
 * 事件表。payload 为 void 的事件在 emit 时不需要传参。
 * 'cmd:*' 是 UI 发给 Game 的命令；其余是游戏内通知（音效、特效、UI 订阅）。
 */
export interface GameEvents {
  'player:attack': { weapon: WeaponKind };
  'player:hurt': { amount: number };
  'player:died': void;
  'player:dodge': void;
  'player:heal': { amount: number };
  'player:levelup': { level: number };
  'enemy:hurt': { enemy: IEnemy; amount: number; crit: boolean };
  'enemy:died': { enemy: IEnemy };
  'boss:spawn': { boss: IBoss };
  'boss:phase': { boss: IBoss; phase: number };
  'boss:defeated': { boss: IBoss };
  'room:entered': { room: IRoom };
  'room:locked': { room: IRoom };
  'room:cleared': { room: IRoom };
  'chest:opened': { chest: IChest };
  'pickup:collected': { kind: PickupKind; value: number };
  'equipment:changed': void;
  'item:acquired': { itemId: string };
  'floor:enter': { floor: number };
  'floor:cleared': { floor: number };
  'game:over': { victory: boolean };
  'fx:shake': { amount: number; duration: number };
  'fx:hitstop': { duration: number };
  'ui:toast': { text: string; color?: string };
  'cmd:newGame': void;
  'cmd:continue': void;
  'cmd:resume': void;
  'cmd:restart': void;
  'cmd:toMenu': void;
  /** 打开设置 / 操作说明 / 灵魂祭坛浮层 */
  'cmd:settings': void;
  'cmd:help': void;
  'cmd:meta': void;
  /** 关闭当前浮层，或从暂停 / 背包返回游戏 */
  'cmd:back': void;
  /** 打开背包界面（点击 HUD 的背包按钮时发出） */
  'cmd:inventory': void;
  /** 玩家在传送门按交互：前往 targetFloor 层（超过 MAX_FLOORS 时由 Game 判定为胜利） */
  'cmd:portal': { targetFloor: number };
  /** 玩家与商店货架交互：打开商店界面 */
  'shop:open': { stand: IShopStand };
  /** 敲开隐藏房的可疑裂缝墙后发出（第 8 批 G2） */
  'secret:found': { roomId: number; tiles: number[] };
}

export interface IEventBus {
  /** 订阅事件，返回取消订阅函数 */
  on<K extends keyof GameEvents>(event: K, handler: (payload: GameEvents[K]) => void): () => void;
  emit<K extends keyof GameEvents>(event: K, ...args: GameEvents[K] extends void ? [] : [GameEvents[K]]): void;
  /** 清空所有订阅（重开游戏时用） */
  clear(): void;
}

// ============================================================
// 输入
// ============================================================

export type AimMode = 'mouse' | 'auto';

/** 每帧输入快照。带"边沿"字样的字段只在按下的那一帧为 true。 */
export interface InputState {
  /** 移动向量，长度 0..1 */
  moveX: number;
  moveY: number;
  /** 瞄准点（逻辑画布坐标）。鼠标模式下玩家朝这个点瞄准；自动模式下由玩家逻辑决定方向。 */
  aimX: number;
  aimY: number;
  /** mouse = 朝指针瞄准；auto = 自动瞄准最近敌人或沿移动方向（触摸设备） */
  aimMode: AimMode;
  /** 攻击键是否按住（持续） */
  attack: boolean;
  /** 技能键（Q / 触摸技能按钮）是否按住（持续）：按住蓄力 */
  skillHeld: boolean;
  /** 边沿：技能键按下 / 松开（松开时释放剑气斩） */
  skillDown: boolean;
  skillUp: boolean;
  /** 边沿 */
  dodge: boolean;
  interact: boolean;
  swap: boolean;
  map: boolean;
  pause: boolean;
  inventory: boolean;
  /** 菜单导航边沿（方向键 / WASD） */
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  confirm: boolean;
  cancel: boolean;
  /** 指针在逻辑画布上的坐标 */
  pointerX: number;
  pointerY: number;
  /** 指针按住（持续） */
  pointerDown: boolean;
  /** 边沿 */
  pointerPressed: boolean;
  pointerReleased: boolean;
}

export interface IInput {
  readonly state: InputState;
  /** 最近一次输入是否来自触摸设备（决定是否显示虚拟摇杆和按钮） */
  readonly isTouch: boolean;
  /** 每个渲染帧开始时调用一次：汇总键盘、鼠标、触摸 */
  poll(): void;
  /** 每个渲染帧结束时调用：清除所有边沿标志 */
  endFrame(): void;
  /** 逻辑步进后调用：清除边沿标志，避免同一次按键被同一帧内的多个逻辑步重复处理 */
  consumeEdges(): void;
  /** 窗口失焦时调用：清空所有按键与触摸状态，避免"卡键" */
  reset(): void;
}

// ============================================================
// 相机
// ============================================================

export interface ICamera {
  /** 视口左上角的世界坐标（整数像素） */
  readonly x: number;
  readonly y: number;
  /** 震动开关（来自设置） */
  shakeEnabled: boolean;
  shake(amount: number, duration: number): void;
  /** 平滑跟随目标并衰减震动 */
  update(dt: number, targetX: number, targetY: number): void;
  /** 立即对准目标（换层、读档时用） */
  snapTo(targetX: number, targetY: number): void;
  /** 设置地图尺寸（像素），相机不会越出地图；地图比视口小时居中 */
  setBounds(width: number, height: number): void;
  /** 逻辑画布坐标 → 世界坐标 */
  screenToWorld(sx: number, sy: number): Vec2;
  /** 世界坐标 → 逻辑画布坐标 */
  worldToScreen(wx: number, wy: number): Vec2;
}

// ============================================================
// 渲染 / 精灵 / 动画
// ============================================================

export interface IRenderer {
  /** 逻辑画布，固定 LOGICAL_W × LOGICAL_H */
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
  /** 每个逻辑像素对应多少个设备像素（整数） */
  readonly scale: number;
  /** 根据窗口尺寸与设备像素比重新计算整数缩放并调整显示画布 */
  resize(): void;
  /**
   * 绘制一帧世界：地图 → 实体 → 特效 → 迷雾。
   * alpha 为固定步长累加器的插值系数（0..1），用于在 px/py 与 x/y 之间插值。
   */
  renderWorld(world: IWorld, alpha: number): void;
  /** 把逻辑画布整数倍放大到显示画布 */
  present(): void;
  clear(color?: string): void;
}

/**
 * 像素矩阵精灵。rows 中每个字符是一个像素：
 * '.' 透明，其余字符查 Palette.CHAR_COLORS（见 renderer/Palette.ts）。
 * 例：['.kk.', 'k77k', 'k77k', '.kk.'] 是一个白底黑边的 4×4 方块。
 */
export interface SpriteDef {
  key: string;
  rows: string[];
  /** 可选：覆盖个别字符的颜色（同一形状换色时用，例如稀有度描边） */
  colors?: Record<string, string>;
  /** 锚点（默认取中心）。锚点是绘制时对齐到 (x, y) 的像素位置。 */
  anchorX?: number;
  anchorY?: number;
}

/** 精灵表：同一个 key 下的多帧。帧的完整 key 为 `${key}#${index}`。 */
export interface SpriteSheetDef {
  key: string;
  frames: SpriteDef[];
}

/** 动画定义：帧索引序列 + 播放速度。 */
export interface AnimDef {
  frames: number[];
  fps: number;
  loop: boolean;
}

export type AnimSet = Record<string, AnimDef>;

/** 实体上的动画播放状态。 */
export interface AnimState {
  name: string;
  frame: number;
  t: number;
  /** 非循环动画播放完毕 */
  done: boolean;
}

export interface SpriteFrame {
  canvas: HTMLCanvasElement;
  w: number;
  h: number;
  /** 锚点 */
  ax: number;
  ay: number;
}

export interface DrawOpts {
  flipX?: boolean;
  flipY?: boolean;
  alpha?: number;
  /** 整数放大倍数（默认 1） */
  scale?: number;
  /** 旋转弧度（仅用于子弹、武器等，角色不要旋转） */
  rotation?: number;
  /** 用纯色剪影覆盖（受击闪白等），如 '#ffffff' */
  flash?: string;
}

export interface ISpriteManager {
  /** 把像素矩阵编译成离屏画布并缓存。重复注册同一 key 会覆盖。 */
  register(def: SpriteDef | SpriteSheetDef): void;
  /** 为精灵表注册动画集 */
  registerAnims(sheetKey: string, anims: AnimSet): void;
  /** 查询动画定义（没有则返回 undefined） */
  animDef(sheetKey: string, name: string): AnimDef | undefined;
  has(key: string): boolean;
  /** 取单帧。key 可以是 'slime'（第 0 帧）或 'slime#3'。找不到时返回 1×1 洋红色方块，绝不抛错。 */
  get(key: string): SpriteFrame;
  size(key: string): { w: number; h: number };
  /** 以锚点对齐绘制单帧 */
  draw(ctx: CanvasRenderingContext2D, key: string, x: number, y: number, opts?: DrawOpts): void;
  /** 按动画状态绘制当前帧 */
  drawAnim(ctx: CanvasRenderingContext2D, sheetKey: string, anim: AnimState, x: number, y: number, opts?: DrawOpts): void;
}

export interface IAnimationManager {
  /** 切换动画。名称不存在时保持当前动画。restart = 从头播放。 */
  play(anim: AnimState, sheetKey: string, name: string, restart?: boolean): void;
  update(anim: AnimState, dt: number): void;
}

// ============================================================
// 地牢
// ============================================================

/** 瓦片类型。写成常量对象而不是 enum：用法与 enum 相同，但 Node 的类型剥离（开发工具直接加载 .ts）也能处理。 */
export const TileType = {
  /** 虚空（未挖掘） */
  Void: 0,
  Floor: 1,
  Wall: 2,
  /** 门（打开时可通行） */
  Door: 3,
  /** 石柱等障碍物：挡移动，也挡子弹 */
  Pillar: 4,
  /** 深坑：挡移动，不挡子弹 */
  Pit: 5,
  /** 锁住的门：挡移动，也挡子弹 */
  DoorLocked: 6,
} as const;
export type TileType = (typeof TileType)[keyof typeof TileType];

export interface ITileMap {
  readonly width: number;
  readonly height: number;
  /** 装饰编号（0 = 无）。纯视觉，不影响碰撞。 */
  readonly decor: Uint8Array;
  /** 外观变体（0..255），由坐标哈希决定 */
  readonly variant: Uint8Array;
  index(tx: number, ty: number): number;
  inBounds(tx: number, ty: number): boolean;
  /** 越界返回 Void */
  get(tx: number, ty: number): TileType;
  set(tx: number, ty: number, type: TileType): void;
  /** 是否阻挡移动 */
  isSolid(tx: number, ty: number): boolean;
  /** 是否阻挡子弹与视线 */
  blocksShot(tx: number, ty: number): boolean;
}

/** 一扇门占两个相邻瓦片。 */
export interface IDoor {
  readonly id: number;
  /** 门的两个瓦片在 ITileMap 中的索引 */
  readonly tiles: number[];
  /** true = 门洞沿竖直方向排列（房间上/下两侧的门） */
  readonly vertical: boolean;
  /** 门所属房间 */
  readonly roomId: number;
  /** 门另一侧通向的房间（经走廊） */
  readonly targetRoomId: number;
  /** 战斗开始时上锁；清场后解锁 */
  locked: boolean;
}

/** 房间类型 */
export const RoomType = {
  Start: 0,
  Normal: 1,
  Treasure: 2,
  Elite: 3,
  Shop: 4,
  Boss: 5,
} as const;
export type RoomType = (typeof RoomType)[keyof typeof RoomType];

export interface IRoom {
  readonly id: number;
  readonly type: RoomType;
  /** 内部地板矩形（瓦片坐标，不含墙） */
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  /** 所在网格槽位 */
  readonly slotX: number;
  readonly slotY: number;
  /** 距离起点的房间步数 */
  readonly depth: number;
  readonly neighbors: number[];
  readonly doors: IDoor[];
  /** 布局模板名（'open' | 'pillars' | 'blocks' | ...） */
  readonly layout: string;
  /** 房间中心的世界坐标 */
  readonly centerX: number;
  readonly centerY: number;
  /** 房间专属随机种子（敌人配置、装饰用） */
  readonly seed: number;
  /** 已清理（没有存活敌人）。起点、宝箱、商店房间初始即为 true。 */
  cleared: boolean;
  /** 玩家是否进入过 */
  visited: boolean;
  /** 玩家当前是否在房间内 */
  active: boolean;
  /** 可选：特殊房间修饰（V3 预留纹章与地面染色，G2 接入生成逻辑）：隐藏 / 诅咒 / 挑战 / 休息 / 传送 */
  motif?: 'hidden' | 'cursed' | 'challenge' | 'rest' | 'teleport';
  contains(tx: number, ty: number): boolean;
}

export interface ICorridor {
  readonly id: number;
  readonly fromRoom: number;
  readonly toRoom: number;
  /** 走廊地板瓦片索引（不含门） */
  readonly tiles: number[];
}

export interface IDungeon {
  readonly seed: number;
  readonly floor: number;
  readonly width: number;
  readonly height: number;
  readonly tileMap: ITileMap;
  readonly rooms: IRoom[];
  readonly corridors: ICorridor[];
  readonly startRoom: IRoom;
  readonly bossRoom: IRoom;
  roomById(id: number): IRoom | undefined;
  /** 瓦片是否在某房间内部（不含门与走廊） */
  roomAt(tx: number, ty: number): IRoom | null;
  /** 在房间内随机取一个可站立的地面点（世界坐标）。找不到返回 null。 */
  randomFloorPoint(room: IRoom, rng: IRng, minDoorDist?: number): Vec2 | null;
  /** 设置某房间所有门的锁定状态 */
  setRoomLocked(room: IRoom, locked: boolean): void;
}

/** 迷雾状态 */
export const Fog = {
  /** 未探索 */
  None: 0,
  /** 已探索但当前不可见（画面压暗） */
  Explored: 1,
  /** 当前可见 */
  Visible: 2,
} as const;
export type Fog = (typeof Fog)[keyof typeof Fog];

export interface IFogOfWar {
  readonly width: number;
  readonly height: number;
  readonly state: Uint8Array;
  /** 每次状态变化 +1，渲染层据此判断是否需要重建迷雾缓存 */
  version: number;
  /** 根据玩家位置更新可见范围（视野半径 + 视线检测 + 所在房间整体可见） */
  update(dungeon: IDungeon, px: number, py: number): void;
  /** 揭示整个房间及其门 */
  revealRoom(room: IRoom): void;
  /** 换层时重置为全部未探索 */
  reset(width: number, height: number): void;
  isVisible(tx: number, ty: number): boolean;
  isExplored(tx: number, ty: number): boolean;
  /** 世界坐标处是否可见（实体是否绘制） */
  isVisibleAt(wx: number, wy: number): boolean;
}

// ============================================================
// 碰撞
// ============================================================

export interface ICollisionSystem {
  setMap(tileMap: ITileMap): void;
  /** 轴分离移动（AABB 对瓦片网格）。返回是否被墙阻挡。 */
  move(body: { x: number; y: number; hw: number; hh: number }, dx: number, dy: number): boolean;
  /** 以 (x, y) 为中心、半宽高 hw/hh 的矩形是否与阻挡物重叠 */
  blockedAt(x: number, y: number, hw: number, hh: number): boolean;
  /** 视线检测。true = 两点之间没有挡子弹的瓦片。 */
  lineOfSight(x0: number, y0: number, x1: number, y1: number): boolean;
  /** 把一个卡进墙里的矩形推到最近的合法位置，返回新中心 */
  resolve(x: number, y: number, hw: number, hh: number): Vec2;
  /** 沿方向到最近挡子弹瓦片的距离（不超过 maxDist） */
  rayDistance(x: number, y: number, dirX: number, dirY: number, maxDist: number): number;
}

// ============================================================
// 数据定义
// ============================================================

/** 稀有度 */
export const Rarity = {
  Common: 0,
  Uncommon: 1,
  Rare: 2,
  Epic: 3,
  Legendary: 4,
} as const;
export type Rarity = (typeof Rarity)[keyof typeof Rarity];

export const RARITY_NAMES = ['普通', '优秀', '稀有', '史诗', '传说'] as const;
export const RARITY_COLORS = ['#b9b7c4', '#8fd65a', '#73a9f2', '#b07cf0', '#ffd24a'] as const;

export type WeaponKind = 'shortsword' | 'longsword' | 'greatsword' | 'bow' | 'staff' | 'fire';

/** 人物四向朝向（跟随移动方向，用于选择高清人物精灵表） */
export type ViewDir = 'down' | 'up' | 'left' | 'right';

/** 武器的固定属性（data/weapons.ts）。 */
export interface WeaponDef {
  kind: WeaponKind;
  name: string;
  desc: string;
  /** 16×16 武器精灵 key */
  sprite: string;
  /** 武器技能（右键 / Q 按住蓄力释放）的名称、说明、冷却与 HUD 图标 */
  skillName: string;
  skillDesc: string;
  skillCooldown: number;
  skillIcon: string;
  ranged: boolean;
  /** 伤害倍率（× 玩家攻击力） */
  damage: number;
  /** 攻击间隔（秒），实际间隔 = cooldown / 玩家攻击速度 */
  cooldown: number;
  /** 近战：扇形半径；远程：最大射程（像素） */
  range: number;
  /** 近战扇形角度（弧度） */
  arc: number;
  /** 击退速度（像素/秒） */
  knockback: number;
  /** 额外暴击率（百分点） */
  critBonus: number;
  projectileSpeed: number;
  projectileSprite: string;
  projectileRadius: number;
  /** 穿透敌人数 */
  pierce: number;
  /** 追踪转向速率（弧度/秒），0 = 不追踪 */
  homing: number;
  /** 命中爆炸半径，0 = 无爆炸 */
  aoeRadius: number;
  burnDps: number;
  burnTime: number;
  /** 无视目标防御的比例 0..1 */
  armorPen: number;
  sfx: SfxName;
}

/** 装备词条。百分比类以"百分点"为单位（20 = +20%）。 */
export interface StatMods {
  maxHp?: number;
  attack?: number;
  attackPct?: number;
  moveSpeedPct?: number;
  attackSpeedPct?: number;
  critRate?: number;
  critDamage?: number;
  defense?: number;
  luck?: number;
  pickupRange?: number;
  lifesteal?: number;
  goldBonus?: number;
  /** 每秒回复的生命值 */
  regen?: number;
  /** 武器是否已进化（第 8 批 B2：1 = 已进化，可由锻造台二次强化触发，随装备实例存档） */
  evolved?: number;
}

/** 一件具体的装备实例（可 JSON 序列化，存档里直接存它）。 */
export interface EquipmentInstance {
  uid: string;
  slot: 'weapon' | 'armor' | 'accessory';
  /** 武器类型；非武器为 null */
  kind: WeaponKind | null;
  /** 模板 id（对应 data/equipment.ts；武器为 WeaponKind） */
  baseId: string;
  name: string;
  rarity: Rarity;
  /** 物品等级（掉落时的层数） */
  level: number;
  mods: StatMods;
  /** 特殊效果 id（由 items/ItemEffects.ts 处理），没有则为 null */
  special: string | null;
  desc: string;
  sprite: string;
  price: number;
}

/** 护甲 / 饰品模板（data/equipment.ts）。 */
export interface EquipmentDef {
  baseId: string;
  slot: 'armor' | 'accessory';
  name: string;
  desc: string;
  sprite: string;
  mods: StatMods;
  special: string | null;
  /** 可选：套装 id（第 8 批 G3：同时装备同套装的全部件数激活套装效果） */
  setId?: string;
  /** 出现权重 */
  weight: number;
  price: number;
}

export type ItemTag =
  | 'might' // 力量
  | 'vitality' // 生命
  | 'haste' // 急速
  | 'swift' // 迅捷
  | 'crit' // 暴击
  | 'fire' // 火焰
  | 'frost' // 冰霜
  | 'storm' // 雷电
  | 'summon' // 召唤
  | 'guard' // 守护
  | 'gold' // 财富
  | 'luck' // 幸运
  | 'poison'; // 毒素

/** 道具钩子。全部可选，由 ItemSystem 在对应时机调用（按道具顺序）。 */
export interface ItemHooks {
  /** 玩家发起一次攻击时（可修改 info） */
  attack?(w: IWorld, info: AttackInfo): void;
  /** 对敌人造成伤害后 */
  dealtDamage?(w: IWorld, enemy: IEnemy, dealt: number, info: DamageInfo): void;
  /** 击杀敌人后 */
  kill?(w: IWorld, enemy: IEnemy): void;
  /** 玩家受到伤害后 */
  playerHurt?(w: IWorld, from: IEntity | null, amount: number): void;
  /** 玩家闪避时 */
  dodge?(w: IWorld): void;
  /** 每个逻辑帧 */
  update?(w: IWorld, dt: number): void;
}

/** 被动道具（data/items.ts）。 */
export interface ItemDef {
  id: string;
  name: string;
  desc: string;
  sprite: string;
  rarity: Rarity;
  tags: ItemTag[];
  maxStacks: number;
  /** 纯属性加成 */
  mods?: StatMods;
  /** 特殊效果 */
  hooks?: ItemHooks;
  price: number;
}

export interface ItemStack {
  id: string;
  count: number;
}

/** 升级时可选的强化（data/upgrades.ts）。 */
export interface UpgradeDef {
  id: string;
  name: string;
  desc: string;
  /** 8×8 图标精灵 key */
  icon: string;
  /** 抽取权重 */
  weight: number;
  /** 最多可选次数；0 = 不限 */
  maxLevel: number;
  /** 可选：稀有度 0 普通 / 1 稀有 / 2 史诗（第 8 批 U4；缺省视为普通） */
  rarity?: 0 | 1 | 2;
  apply(w: IWorld): void;
}

export type EnemyAIKind = 'slime' | 'melee' | 'ranged' | 'ghost' | 'guard' | 'bomber' | 'boss';

/** 怪物固定属性（data/enemies.ts）。实际数值会按层数缩放。 */
export interface EnemyDef {
  id: string;
  name: string;
  /** 精灵表 key */
  sprite: string;
  ai: EnemyAIKind;
  hp: number;
  attack: number;
  defense: number;
  /** 移动速度（像素/秒） */
  speed: number;
  /** 碰撞半宽 / 半高（像素） */
  hw: number;
  hh: number;
  /** 发现玩家的距离 */
  aggroRange: number;
  /** 进入攻击动作的距离 */
  attackRange: number;
  /** 远程怪与玩家保持的距离；0 = 不保持 */
  keepDistance: number;
  /** 两次攻击的最小间隔（秒） */
  attackCooldown: number;
  /** 攻击前摇（秒），期间显示预警 */
  windup: number;
  /** 接触伤害；0 = 无 */
  contactDamage: number;
  /** 远程子弹速度 */
  projectileSpeed: number;
  projectileSprite: string;
  projectileRadius: number;
  xp: number;
  goldMin: number;
  goldMax: number;
  /** true = 无视深坑 */
  flying: boolean;
  elite: boolean;
  boss: boolean;
  /** 击退抗性 0..1（1 = 完全免疫） */
  knockbackResist: number;
  desc: string;
}

/** Boss 阶段（data/enemies.ts 的 BOSS_DEFS）。 */
export interface BossPhaseDef {
  /** 进入该阶段时血量比例 ≤ 此值（第一阶段为 1） */
  hpThreshold: number;
  /** 该阶段可用的攻击模式 id（实现见 entities/Boss.ts） */
  patterns: string[];
  /** 两次攻击模式之间的间隔（秒） */
  interval: number;
}

export interface BossDef {
  id: string;
  name: string;
  title: string;
  sprite: string;
  hp: number;
  attack: number;
  defense: number;
  speed: number;
  hw: number;
  hh: number;
  phases: BossPhaseDef[];
  xp: number;
  gold: number;
  desc: string;
}

export interface ShopEntry {
  kind: 'equipment' | 'item' | 'heart';
  equipment: EquipmentInstance | null;
  itemId: string | null;
  /** 恢复的生命值（kind = heart） */
  heal: number;
  price: number;
  sold: boolean;
}

// ============================================================
// 实体
// ============================================================

export interface IEntity {
  readonly id: number;
  /** 中心点世界坐标 */
  x: number;
  y: number;
  /** 上一个逻辑步的位置（渲染插值用） */
  px: number;
  py: number;
  vx: number;
  vy: number;
  /** 碰撞半宽 / 半高 */
  hw: number;
  hh: number;
  /** 朝向角度（弧度） */
  facing: number;
  /** 精灵表 key */
  sprite: string;
  anim: AnimState;
  /** 受击闪白剩余时间（秒） */
  flash: number;
  /** false = 等待从活动列表移除 */
  alive: boolean;
  /** 整体不透明度 0..1（默认 1）。幽灵虚化、Boss 淡出等使用。 */
  alpha: number;
  /**
   * 可选：自定义绘制。提供时渲染器不再画默认精灵，改在已平移到世界坐标的 ctx 上调用它
   * （Boss 腾空只画影子、精英怪放大与光环等）。
   */
  render?(ctx: CanvasRenderingContext2D, w: IWorld): void;
  update(dt: number): void;
}

export interface PlayerStats {
  maxHp: number;
  attack: number;
  /** 移动速度（像素/秒） */
  moveSpeed: number;
  /** 攻击速度倍率（1 = 100%） */
  attackSpeed: number;
  /** 暴击率 0..1 */
  critRate: number;
  /** 暴击伤害倍率（1.5 = 150%） */
  critDamage: number;
  defense: number;
  /** 幸运：提升稀有掉落概率 */
  luck: number;
  /** 拾取吸附范围（像素） */
  pickupRange: number;
  /** 吸血比例 0..1 */
  lifesteal: number;
  /** 金币加成 0..1 */
  goldBonus: number;
  /** 经验加成 0..1 */
  xpBonus: number;
  /** 每秒回复的生命值 */
  regen: number;
  /** 可选：闪避冷却倍率（第 8 批 G3：迅捷共鸣 0.8；缺省 1） */
  dodgeCooldownMult?: number;
}

export type DamageKind = 'melee' | 'projectile' | 'aoe' | 'dot' | 'thorns' | 'summon' | 'contact' | 'hazard';

export interface IPlayer extends IEntity {
  /** 基础属性：升级强化直接改这里 */
  base: PlayerStats;
  /** 最终属性 = base + 装备 + 道具。由 ItemSystem.recompute() 计算。 */
  stats: PlayerStats;
  hp: number;
  level: number;
  xp: number;
  xpToNext: number;
  gold: number;
  /** 两个武器栏 */
  weapons: (EquipmentInstance | null)[];
  /** 当前使用的武器栏下标 */
  activeWeapon: number;
  armor: EquipmentInstance | null;
  /** 两个饰品栏 */
  accessories: (EquipmentInstance | null)[];
  /** 已选强化次数 */
  upgrades: Record<string, number>;
  /** 受击无敌剩余时间（秒） */
  invuln: number;
  /** 连击数：非持续伤害命中累加；超过 COMBO_WINDOW 秒无命中或玩家受伤清零（不存档） */
  combo: number;
  /** 连击剩余时间（秒） */
  comboTimer: number;
  /** 本局最高连击（结算展示用，不存档） */
  maxCombo: number;
  /** 闪避位移剩余时间（秒） */
  dodgeTime: number;
  /** 跳跃闪避时的离地高度（像素，0 = 站在地面）：渲染层把人物与武器抬高、影子留在地面 */
  jumpHeight: number;
  /** 落地后的余韵计时（秒，0..0.12）：用于落地尘土 / 轻微下沉 */
  landTime: number;
  /** 闪避冷却剩余时间（秒） */
  dodgeCooldown: number;
  dodgeDirX: number;
  dodgeDirY: number;
  /** 护盾层数：抵消等量伤害 */
  shield: number;
  /** 瞄准方向（攻击、子弹、挥砍实际使用的方向，弧度） */
  aimAngle: number;
  /** 武器的显示朝向：移动时跟随移动方向（上下左右都会转），站定时跟随瞄准方向（弧度） */
  weaponAngle: number;
  /** 攻击姿态剩余时间（秒）：大于 0 时武器朝向瞄准方向（攻击中/刚攻击完） */
  attackPose: number;
  /** 剑气斩：是否正在蓄力 */
  charging: boolean;
  /** 剑气斩：已蓄力时间（秒，0..SWORD_WAVE_MAX_CHARGE） */
  chargeTime: number;
  /** 剑气斩：剩余冷却（秒） */
  skillCooldown: number;
  /** 武器技能总冷却（秒），供 UI 显示 */
  readonly skillCooldownMax: number;
  /** 人物当前朝向（跟随移动方向；攻击时由瞄准方向决定） */
  viewDir: ViewDir;
  dead: boolean;
  /** 当前武器 */
  readonly weapon: EquipmentInstance | null;
  /** 闪避总冷却（秒），供 UI 显示 */
  readonly dodgeCooldownMax: number;
  takeDamage(amount: number, from: IEntity | null, kind: DamageKind): number;
  heal(amount: number): number;
  addGold(amount: number): void;
}

export type EnemyState = 'idle' | 'patrol' | 'chase' | 'windup' | 'attack' | 'recover' | 'hurt' | 'dead';

export type StatusType = 'burn' | 'poison' | 'slow' | 'stun';

/** 状态效果。power 的含义：burn/poison = 每秒伤害；slow = 减速比例 0..1；stun = 1。 */
export interface StatusEffect {
  type: StatusType;
  /** 剩余时间（秒） */
  time: number;
  power: number;
  stacks: number;
  /** 距离上次结算伤害（burn / poison）经过的时间 */
  tick: number;
}

export interface IEnemy extends IEntity {
  def: EnemyDef;
  hp: number;
  maxHp: number;
  /** 按层数与精英缩放后的攻击力 */
  attack: number;
  /** 所属房间 id */
  roomId: number;
  elite: boolean;
  boss: boolean;
  state: EnemyState;
  stateTime: number;
  statuses: StatusEffect[];
  /** 距下次可攻击的剩余时间（秒） */
  attackTimer: number;
  /** 击退速度（像素/秒），在 update 中衰减并叠加到移动上 */
  knockVx: number;
  knockVy: number;
  /** 按层数与精英缩放后的接触伤害（0 = 无） */
  contactDamage: number;
  /** 精英词条 */
  berserk: boolean;
  tank: boolean;
  /** 冰冻类效果的免疫计时（秒），防止无限冰冻 */
  freezeImmune: number;
  /** 当前对玩家造成接触伤害的间隔计时 */
  contactTimer: number;
  /** 击杀奖励已发放 */
  rewarded: boolean;
  /** true 时不会受到伤害（Boss 阶段转换的短暂无敌） */
  invulnerable: boolean;
  /** 进入死亡状态：播放死亡动画，结束后由 World 移除。已处于死亡状态时什么也不做。 */
  die(): void;
}

export interface IBoss extends IEnemy {
  /** Boss 固定属性（data/enemies.ts 的 BOSS_DEFS） */
  bossDef: BossDef;
  /** 当前阶段下标（从 0 开始） */
  phase: number;
  readonly phaseCount: number;
}

export type AllyKind = 'wisp' | 'skeleton';

export interface IAlly extends IEntity {
  kind: AllyKind;
  /** 剩余存活时间（秒） */
  life: number;
  attackTimer: number;
}

export interface IProjectile extends IEntity {
  owner: 'player' | 'enemy';
  damage: number;
  radius: number;
  /** 剩余寿命（秒） */
  life: number;
  /** 还能穿透几个敌人 */
  pierce: number;
  homing: number;
  aoeRadius: number;
  crit: boolean;
  knockback: number;
  burnDps: number;
  burnTime: number;
  slowPct: number;
  slowTime: number;
  poisonDps: number;
  poisonTime: number;
  armorPen: number;
  /** 伤害来源 */
  from: IEntity | null;
  /** 已命中过的实体 id（穿透时防止重复命中） */
  hitIds: number[];
  /** 绘制放大倍数（整数，剑气等大号投射物使用） */
  scale: number;
  /** 是否为抛物线弹（落地后爆炸，不直接命中敌人） */
  lob: boolean;
  /** 对象池复用：重置所有字段 */
  reset(init: ProjectileInit): void;
}

export interface ProjectileInit {
  x: number;
  y: number;
  /** 飞行方向（弧度） */
  angle: number;
  speed: number;
  owner: 'player' | 'enemy';
  /** 基础伤害（玩家子弹为已含暴击的最终伤害；敌方子弹为对玩家的伤害） */
  damage: number;
  sprite: string;
  radius: number;
  /** 寿命（秒） */
  life: number;
  pierce?: number;
  homing?: number;
  aoeRadius?: number;
  crit?: boolean;
  knockback?: number;
  burnDps?: number;
  burnTime?: number;
  slowPct?: number;
  slowTime?: number;
  poisonDps?: number;
  poisonTime?: number;
  armorPen?: number;
  from?: IEntity | null;
  lob?: boolean;
  /** 绘制放大倍数（整数，默认 1） */
  scale?: number;
}

/** 走过即可拾取的东西。装备不走这里：地面上的装备是需要按交互键拾取的 IGroundItem。 */
export type PickupKind = 'gold' | 'heart' | 'item';

export interface IPickup extends IEntity {
  kind: PickupKind;
  /** 金币数 / 恢复生命值 */
  value: number;
  /** 被动道具 id（kind = item） */
  itemId: string | null;
  /** 是否正被吸向玩家 */
  magnet: boolean;
  age: number;
}

/** 可交互对象：宝箱、商店货架、传送门、地面上的装备。 */
export interface IInteractable {
  readonly id: number;
  x: number;
  y: number;
  /** 交互半径（像素） */
  radius: number;
  /** 提示文字，例如 "开启宝箱" */
  prompt: string;
  enabled: boolean;
  canInteract(w: IWorld): boolean;
  interact(w: IWorld): void;
  /** 可选：每帧更新（仅在玩家所在房间内调用） */
  update?(dt: number, w: IWorld): void;
  /** 在世界层绘制自己（宝箱、货架、传送门等） */
  render(ctx: CanvasRenderingContext2D, w: IWorld): void;
}

export interface IChest extends IInteractable {
  /** 存档用的唯一 id：'${floor}-${roomId}' */
  readonly uid: string;
  rarity: Rarity;
  opened: boolean;
}

export type ShopBuyResult = 'ok' | 'sold' | 'poor' | 'full' | 'maxed';

export interface IShopStand extends IInteractable {
  readonly uid: string;
  entry: ShopEntry;
  /** 尝试购买这件货物：扣款并发货。返回结果码，由商店界面据此显示提示。 */
  buy(w: IWorld): ShopBuyResult;
}

/** 地面上的装备：按交互键拾取（拾取前可以在提示里看到名称与词条）。 */
export interface IGroundItem extends IInteractable {
  equipment: EquipmentInstance;
}

export interface IPortal extends IInteractable {
  targetFloor: number;
}

// ============================================================
// 战斗
// ============================================================

export interface DamageInfo {
  /** 最终伤害值 */
  amount: number;
  crit: boolean;
  kind: DamageKind;
  /** 伤害来源 */
  from: IEntity | null;
  /** 击退速度（像素/秒） */
  knockX: number;
  knockY: number;
  /** 无视防御的比例 0..1 */
  armorPen: number;
  /** kind === 'dot' 时标明是哪一种持续伤害（灼烧 / 中毒），用于区分飘字颜色与小粒子 */
  status?: StatusType;
}

/** 一次攻击的可变参数。道具钩子可以在攻击前修改它。 */
export interface AttackInfo {
  weapon: WeaponKind;
  ranged: boolean;
  damageMult: number;
  critBonus: number;
  extraProjectiles: number;
  pierce: number;
  burnDps: number;
  burnTime: number;
  slowPct: number;
  slowTime: number;
  poisonDps: number;
  poisonTime: number;
}

export interface IDamageSystem {
  /** 掷出玩家一次攻击的伤害（攻击力 × 倍率 × 暴击），不含目标防御 */
  rollPlayerDamage(mult: number, critBonus?: number): { amount: number; crit: boolean };
  /** 对敌人造成伤害（处理防御、状态、击退、吸血、道具钩子、飘字）。返回实际伤害。 */
  damageEnemy(enemy: IEnemy, amount: number, info: Partial<DamageInfo>): number;
  /** 对玩家造成伤害（处理无敌、护盾、防御、道具钩子、死亡）。返回实际伤害。 */
  damagePlayer(amount: number, from: IEntity | null, kind: DamageKind): number;
  healPlayer(amount: number): number;
}

export interface IWeaponSystem {
  /** 用当前武器攻击一次。冷却中返回 false。 */
  tryAttack(): boolean;
  /** 当前武器冷却进度 0..1（1 = 就绪） */
  cooldownRatio(): number;
  /** 距下次可攻击的剩余时间（秒） */
  cooldownRemaining(): number;
  update(dt: number): void;
  /** 武器技能：按当前武器释放对应技能（无武器时释放剑气斩）。chargeSec 为已蓄力秒数（0..SWORD_WAVE_MAX_CHARGE） */
  castWeaponSkill(chargeSec: number): void;
  /** 剑气斩（短剑技能）：沿攻击方向发出一道剑气。chargeSec 为已蓄力秒数（0..SWORD_WAVE_MAX_CHARGE） */
  castSwordWave(chargeSec: number): void;
}

export interface ICombatSystem {
  /** 推进子弹、处理命中与爆炸、状态效果结算、敌人接触伤害 */
  update(dt: number): void;
  applyStatus(target: IEnemy, type: StatusType, power: number, duration: number): void;
  hasStatus(target: IEnemy, type: StatusType): boolean;
  /** 范围伤害 + 爆炸特效。from 为 null 时不触发道具钩子。 */
  explode(x: number, y: number, radius: number, damage: number, from: IEntity | null, opts?: { burnDps?: number; burnTime?: number; hurtPlayer?: boolean }): void;
  /** 敌人发射一颗子弹的便捷方法 */
  enemyShot(enemy: IEnemy, angle: number, damage: number, opts?: Partial<ProjectileInit>): IProjectile;
  /** 换层时清空所有子弹 */
  clear(): void;
}

// ============================================================
// 系统
// ============================================================

export interface ILootSystem {
  /** 敌人死亡时掉落（金币、心、装备），生成拾取物 */
  dropFromEnemy(enemy: IEnemy): void;
  /** 宝箱开启时掉落 */
  dropFromChest(chest: IChest): void;
  rollEquipment(floor: number, minRarity?: Rarity): EquipmentInstance;
  rollItemId(floor: number, minRarity?: Rarity): string;
  rollShopStock(floor: number): ShopEntry[];
}

export interface ILevelSystem {
  /** 增加经验并处理升级（可能产生多次待选升级） */
  addXp(amount: number): void;
  /** 待选择的升级次数 */
  pending(): number;
  /** 生成 count 个不重复的随机强化选项 */
  generateChoices(count?: number): UpgradeDef[];
  applyChoice(id: string): void;
  /** 某强化已选次数 */
  levelOf(id: string): number;
}

export interface Settings {
  /** 0..1 */
  master: number;
  sfx: number;
  music: number;
  shake: boolean;
  damageNumbers: boolean;
  fullscreen: boolean;
  /** 可选：特效强度档位（第 8 批 U6 起可设置；actual 降级效果在 F5 接入） */
  quality?: 'high' | 'medium' | 'low' | 'auto';
  /** 可选：高对比度模式（预留） */
  highContrast?: boolean;
}

export interface PlayerSave {
  base: PlayerStats;
  hp: number;
  level: number;
  xp: number;
  gold: number;
  weapons: (EquipmentInstance | null)[];
  activeWeapon: number;
  armor: EquipmentInstance | null;
  accessories: (EquipmentInstance | null)[];
  bag: EquipmentInstance[];
  items: ItemStack[];
  upgrades: Record<string, number>;
}

export interface SaveData {
  v: number;
  seed: number;
  floor: number;
  elapsed: number;
  kills: number;
  player: PlayerSave;
  /** 已清理的房间 id */
  clearedRooms: number[];
  /** 玩家进入过的房间 id（读档后据此恢复迷雾） */
  visitedRooms: number[];
  /** 已开启的宝箱 uid */
  openedChests: string[];
  /** 已售出的商店货架 uid */
  soldShop: string[];
  /** 当前层 Boss 是否已击败 */
  bossDefeated: boolean;
}

/** 永久成长（局外成长）：灵魂结晶与祭坛强化 */
export interface IMetaProgress {
  read(): { souls: number; levels: Record<string, number> };
  levelOf(id: string): number;
  /** 下一级价格；已满级返回 null */
  nextCost(id: string): number | null;
  canBuy(id: string): boolean;
  buy(id: string): boolean;
  /** 给一次冒险结算发放灵魂结晶，返回发放数量 */
  award(floor: number, kills: number, victory: boolean): number;
  /** 把已购买的永久强化应用到新一局的玩家身上 */
  applyTo(world: IWorld): Record<string, number>;
}

export interface BestRecord {
  floor: number;
  level: number;
  kills: number;
  victory: boolean;
}

export interface ISaveSystem {
  hasSave(): boolean;
  write(data: SaveData): boolean;
  read(): SaveData | null;
  clearSave(): void;
  readSettings(): Settings;
  writeSettings(s: Settings): void;
  readBest(): BestRecord;
  writeBest(b: BestRecord): void;
  /** 图鉴解锁与成就（第 8 批 F1，跨局持久） */
  readCodex(): { entries: string[]; achievements: string[] };
  writeCodex(data: { entries: string[]; achievements: string[] }): void;
}

/** 图鉴与成就系统的只读接口（HUD / 主菜单展示用） */
export interface ICodexSystem {
  isUnlocked(key: string): boolean;
  isAchievementUnlocked(id: string): boolean;
  unlockedCount(): number;
  totalCount(): number;
  achievementsUnlocked(): number;
  achievementsTotal(): number;
}

export type SfxName =
  | 'swing'
  | 'swingHeavy'
  | 'shoot'
  | 'magic'
  | 'fire'
  | 'explosion'
  | 'hit'
  | 'crit'
  | 'kill'
  | 'hurt'
  | 'dodge'
  | 'coin'
  | 'heart'
  | 'chest'
  | 'levelup'
  | 'pickup'
  | 'door'
  | 'lock'
  | 'bossIntro'
  | 'bossRoar'
  | 'bossPhase'
  | 'bossDie'
  | 'uiMove'
  | 'uiOk'
  | 'uiBack'
  | 'portal'
  | 'buy'
  | 'deny'
  | 'shield'
  | 'burn'
  | 'freeze'
  | 'zap'
  | 'heal'
  | 'summon'
  | 'slam'
  | 'warn'
  | 'wave';

export type MusicTrack = 'none' | 'menu' | 'explore' | 'combat' | 'elite' | 'shop' | 'boss' | 'victory' | 'dead';

export interface IAudioSystem {
  /** 浏览器要求用户手势后才能发声：首次点击 / 按键时调用 */
  unlock(): void;
  play(name: SfxName, opts?: { volume?: number; pitch?: number }): void;
  setVolumes(master: number, sfx: number, music: number): void;
  /** 切换背景音乐（同一首重复调用不重启） */
  music(track: MusicTrack): void;
}

export type FxKind =
  | 'hit'
  | 'crit'
  | 'blood'
  | 'dust'
  | 'fire'
  | 'explosion'
  | 'magic'
  | 'heal'
  | 'levelup'
  | 'death'
  | 'spark'
  | 'smoke'
  | 'frost'
  | 'zap'
  | 'coin'
  | 'poison'
  | 'shield'
  | 'portal'
  | 'muzzle'
  | 'ember'
  | 'goo'
  | 'bone'
  | 'wisp';

/** 特效系统：粒子、飘字、刀光、扩散环、技能预警。内部全部用对象池。 */
export interface IFxSystem {
  update(dt: number): void;
  /** camX/camY 为相机左上角世界坐标 */
  render(ctx: CanvasRenderingContext2D, camX: number, camY: number): void;
  clear(): void;
  /** 预设的粒子爆发 */
  burst(kind: FxKind, x: number, y: number): void;
  /** 飘字（伤害数字、提示）。big = 暴击大字。 */
  text(x: number, y: number, text: string, color: string, big?: boolean): void;
  /** 扩散圆环 */
  ring(x: number, y: number, radius: number, color: string, duration: number): void;
  /** 近战刀光：从 (x,y) 沿 angle 方向扫出 range 半径、arc 弧度的扇形 */
  slash(x: number, y: number, angle: number, range: number, arc: number, color: string): void;
  /** 圆形技能预警：duration 秒后触发 onFire（可省略） */
  telegraphCircle(x: number, y: number, radius: number, duration: number, onFire?: () => void): void;
  /** 直线技能预警：duration 秒后触发 onFire（可省略） */
  telegraphLine(x0: number, y0: number, x1: number, y1: number, width: number, duration: number, onFire?: () => void): void;
  /** 投射物拖尾：在 (x, y) 留下一个短暂消散的像素点 */
  trail(x: number, y: number, color: string): void;
  /** 连锁闪电：从 (x0, y0) 到 (x1, y1) 的一条折线闪电，约 0.15 秒消散 */
  bolt(x0: number, y0: number, x1: number, y1: number, color: string): void;
  /** 可选：遍历当前可发光的大号扩散圆环（爆炸 / 技能闪光），供光照层做瞬时照明与辉光 */
  forEachLight?(cb: (x: number, y: number, radius: number, alpha: number, color: string) => void): void;
}

// ============================================================
// 道具 / 装备
// ============================================================

export type EquipSlot = 'weapon0' | 'weapon1' | 'armor' | 'accessory0' | 'accessory1';

export interface IItemHookRunner {
  attack(info: AttackInfo): void;
  dealtDamage(enemy: IEnemy, dealt: number, info: DamageInfo): void;
  kill(enemy: IEnemy): void;
  playerHurt(from: IEntity | null, amount: number): void;
  dodge(): void;
  update(dt: number): void;
}

export interface IItemSystem {
  /** 已拥有的被动道具 */
  readonly items: ItemStack[];
  /** 背包里未装备的装备 */
  readonly bag: EquipmentInstance[];
  readonly bagCapacity: number;
  readonly hooks: IItemHookRunner;
  has(id: string): boolean;
  count(id: string): number;
  /** 获得一个被动道具。已满层时返回 false。 */
  addItem(id: string): boolean;
  removeItem(id: string, count?: number): void;
  /** 放入背包；背包满时返回 false */
  addToBag(inst: EquipmentInstance): boolean;
  removeFromBag(inst: EquipmentInstance): void;
  /** 装备。slot 省略时自动选择合适栏位（武器：空栏，否则替换当前武器）。返回被替换下来的装备（已放入背包）。 */
  equip(inst: EquipmentInstance, slot?: EquipSlot): EquipmentInstance | null;
  unequip(slot: EquipSlot): boolean;
  /** 重新计算玩家最终属性并同步生命上限 */
  recompute(): void;
}

// ============================================================
// UI
// ============================================================

/** 一个界面（菜单、暂停、背包……）。update 每个渲染帧调用一次，render 在世界层之上绘制。 */
export interface IScreen {
  update(dt: number): void;
  render(ctx: CanvasRenderingContext2D): void;
  onShow?(): void;
  onHide?(): void;
}

// ============================================================
// 世界（所有系统的唯一依赖入口）
// ============================================================

export interface RunStats {
  kills: number;
  /** 击杀的 Boss 数（第 8 批 U7 结算展示用，不存档） */
  bossKills: number;
  damageDealt: number;
  damageTaken: number;
  goldCollected: number;
  chestsOpened: number;
}

export interface IWorld {
  readonly time: ITime;
  readonly rng: IRng;
  readonly events: IEventBus;
  readonly input: IInput;
  readonly camera: ICamera;
  readonly audio: IAudioSystem;
  readonly settings: Settings;
  readonly sprites: ISpriteManager;
  readonly anim: IAnimationManager;
  readonly fx: IFxSystem;

  /** 当前层。换层时整体替换。 */
  dungeon: IDungeon;
  fog: IFogOfWar;

  readonly collision: ICollisionSystem;
  readonly damage: IDamageSystem;
  readonly weapons: IWeaponSystem;
  readonly combat: ICombatSystem;
  readonly loot: ILootSystem;
  readonly level: ILevelSystem;
  readonly items: IItemSystem;
  readonly save: ISaveSystem;
  /** 永久成长（灵魂结晶 / 灵魂祭坛），跨局保留 */
  readonly meta: IMetaProgress;
  /** 图鉴与成就（第 8 批 F1，跨局持久） */
  readonly codex: ICodexSystem;

  readonly player: IPlayer;
  /** 活动列表：只遍历，不在遍历时增删（spawn 时 push，alive=false 的在帧末统一移除）。 */
  readonly enemies: IEnemy[];
  readonly allies: IAlly[];
  readonly projectiles: IProjectile[];
  readonly pickups: IPickup[];
  readonly interactables: IInteractable[];

  /** 当前层数（从 1 开始） */
  floor: number;
  /** 本局种子 */
  seed: number;
  state: GameState;
  stats: RunStats;

  /** 玩家当前所在房间；在走廊里时为 null */
  currentRoom: IRoom | null;
  /** 玩家身边可交互的对象（UI 用它显示交互提示） */
  focus: IInteractable | null;

  spawnEnemy(defId: string, x: number, y: number, room: IRoom, opts?: { elite?: boolean; delay?: number }): IEnemy;
  spawnAlly(kind: AllyKind, x: number, y: number, life: number): IAlly;
  /** 从对象池取出一颗子弹并激活 */
  spawnProjectile(init: ProjectileInit): IProjectile;
  spawnPickup(kind: PickupKind, x: number, y: number, value: number, itemId?: string | null): IPickup;
  addInteractable(obj: IInteractable): void;
  removeInteractable(obj: IInteractable): void;
  /** 把一件装备丢到地面上（生成可交互的地面装备并登记），返回该对象 */
  dropEquipment(inst: EquipmentInstance, x: number, y: number): IInteractable;
  /** 最近的敌人（优先取有视线的）。没有则返回 null。 */
  nearestEnemy(x: number, y: number, maxDist: number, requireLos?: boolean): IEnemy | null;
  /** 世界坐标 → 房间 */
  roomAt(x: number, y: number): IRoom | null;
  /** 生成当前进度对应的存档数据 */
  buildSaveData(): SaveData;
}
