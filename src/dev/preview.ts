/**
 * 开发预览页（不参与游戏本体）。
 *
 *   preview.html?page=text                      中文像素文字样例
 *   preview.html?page=sprites&scale=4&only=item 所有精灵的网格
 *   preview.html?page=scene                     假 IWorld 的场景自检
 *
 * 所有页面加载后都会同步绘制一次，方便无头浏览器截图。
 */
import type {
  AnimState,
  EquipmentInstance,
  IDoor,
  IDungeon,
  IEntity,
  IInteractable,
  IPlayer,
  IPickup,
  IProjectile,
  IRoom,
  ITileMap,
  IWorld,
  SpriteDef,
  SpriteSheetDef,
} from '../core/contracts';
import { Fog, RoomType, TILE, TileType } from '../core/contracts';
import { Palette, UI_COLORS } from '../renderer/Palette';
import { PixelFont } from '../renderer/PixelFont';
import { PixelRenderer } from '../renderer/PixelRenderer';
import { AnimationManager } from '../renderer/AnimationManager';
import { Renderer } from '../renderer/Renderer';
import { SpriteManager } from '../renderer/SpriteManager';
import { collectSprites, registerAllSprites } from '../renderer/sprites';

/** 场景页右上角假 UI 面板的 x 偏移。 */
const LOGICAL_PANEL_W = 248;

const canvas = document.querySelector<HTMLCanvasElement>('#game')!;
if (!canvas) throw new Error('预览页缺少 #game 画布');

const params = new URLSearchParams(location.search);
const page = params.get('page') ?? 'text';
const scaleParam = Number(params.get('scale') ?? '4');
const spriteScale = clampInt(Number.isFinite(scaleParam) ? scaleParam : 4, 1, 8);

function clampInt(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(n)));
}

// ============================================================
// 文字页
// ============================================================

function runText(): void {
  const SAMPLE = [
    '深渊地牢', '第1层', '生命', '12/12', '金币', '125', '攻击力', '暴击率', '移动速度', '攻击速度',
    '防御力', '经验值', '升级选择', '宝箱', '商店', '精英', '骷髅兵', '弓箭手', '幽灵', '地牢守卫',
    '史莱姆', '短剑', '长剑', '法杖', '火焰法术', '闪避', '交互', '暂停', '设置', '背包', '继续',
    '开始', '胜利', '失败', '深渊之主', '骸骨领主', '史莱姆王', '磨刀石', '寒冰符文', '守护之盾',
    '玻璃大炮', '吸血獠牙', '雷霆', '火焰', '冰霜', '毒素', '召唤', '暴击', '急速', '迅捷', '生命',
    '力量', '财富', '幸运', '0123456789', 'ABCxyz', '+-/%:!',
  ].join(' ');

  const colors = [UI_COLORS.text, UI_COLORS.accent, UI_COLORS.danger, Palette.blue4];
  const scales = [1, 2, 3];
  const marginX = 24;
  const canvasW = 1000;
  const maxTextW = canvasW - marginX * 2;

  interface TextLine {
    text: string;
    x: number;
    y: number;
    color: string;
    scale: number;
  }
  const lines: TextLine[] = [];
  let y = 84;

  for (const scale of scales) {
    lines.push({ text: `— scale ${scale} —`, x: marginX, y, color: UI_COLORS.textDim, scale: 1 });
    y += 20;
    for (const color of colors) {
      const wrapped = wrapText(SAMPLE, maxTextW, scale);
      for (const line of wrapped) {
        lines.push({ text: line, x: marginX, y, color, scale });
        y += (PixelFont.height + 4) * scale;
      }
      y += 7 * scale;
    }
    y += 12;
  }

  canvas.width = canvasW;
  canvas.height = y + 24;
  canvas.style.width = `${canvasW}px`;
  canvas.style.height = `${canvas.height}px`;

  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('预览页无法获取 2D 上下文');
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = Palette.black;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  PixelFont.draw(ctx, '深渊地牢 · 像素文字预览', marginX, 20, {
    color: UI_COLORS.accent,
    scale: 3,
    shadow: Palette.pureBlack,
  });
  PixelFont.draw(ctx, '12px 系统字体 → 0.4 alpha 二值化 → 最近邻整数放大', marginX, 62, {
    color: UI_COLORS.textDim,
    scale: 1,
  });

  for (const line of lines) {
    PixelFont.draw(ctx, line.text, line.x, line.y, {
      color: line.color,
      scale: line.scale,
      shadow: Palette.pureBlack,
    });
  }
}

function wrapText(text: string, maxWidth: number, scale: number): string[] {
  const out: string[] = [];
  let line = '';
  let lineW = 0;
  for (const ch of text) {
    const w = PixelFont.measure(ch, scale);
    if (lineW + w > maxWidth && line.length > 0) {
      out.push(line);
      line = '';
      lineW = 0;
      if (ch === ' ') continue;
    }
    line += ch;
    lineW += w;
  }
  if (line.length > 0) out.push(line);
  return out;
}

// ============================================================
// 精灵页
// ============================================================

interface SpriteEntry {
  key: string;
  w: number;
  h: number;
  labelW: number;
}

function isSheet(def: SpriteDef | SpriteSheetDef): def is SpriteSheetDef {
  return Array.isArray((def as SpriteSheetDef).frames);
}

function runSprites(): void {
  const only = params.get('only') ?? '';
  const sprites = new SpriteManager();
  registerAllSprites(sprites);

  const entries: SpriteEntry[] = [];
  for (const def of collectSprites().sprites) {
    if (isSheet(def)) {
      for (let i = 0; i < def.frames.length; i++) {
        const key = `${def.key}#${i}`;
        addEntry(key);
      }
    } else {
      addEntry(def.key);
    }
  }

  function addEntry(key: string): void {
    if (only && !key.startsWith(only)) return;
    const f = sprites.get(key);
    entries.push({ key, w: f.w, h: f.h, labelW: PixelFont.measure(key) });
  }

  entries.sort((a, b) => a.key.localeCompare(b.key, undefined, { numeric: true }));

  const canvasW = Math.max(900, Math.floor(window.innerWidth || 1280));
  const margin = 16;
  const gap = 10;
  const headerH = 46;
  const labelH = PixelFont.height + 6;

  // 先排版，算出画布高度
  interface Placed {
    entry: SpriteEntry;
    x: number;
    y: number;
    cellW: number;
    cellH: number;
  }
  const placed: Placed[] = [];
  let x = margin;
  let y = headerH;
  let rowH = 0;
  for (const entry of entries) {
    const cellW = Math.max(entry.w * spriteScale + 16, entry.labelW + 12);
    const cellH = entry.h * spriteScale + labelH + 12;
    if (x + cellW > canvasW - margin && x > margin) {
      x = margin;
      y += rowH + gap;
      rowH = 0;
    }
    placed.push({ entry, x, y, cellW, cellH });
    x += cellW + gap;
    if (cellH > rowH) rowH = cellH;
  }
  const canvasH = Math.max(200, y + rowH + margin);

  canvas.width = canvasW;
  canvas.height = canvasH;
  canvas.style.width = `${canvasW}px`;
  canvas.style.height = `${canvasH}px`;

  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('预览页无法获取 2D 上下文');
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = Palette.black;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  PixelFont.draw(ctx, `精灵预览 · ${entries.length} 帧 · ${spriteScale}x`, margin, 14, {
    color: UI_COLORS.accent,
    scale: 1,
    shadow: Palette.pureBlack,
  });
  if (only) {
    PixelFont.draw(ctx, `only=${only}`, canvas.width - margin, 14, {
      color: UI_COLORS.textDim,
      scale: 1,
      align: 'right',
    });
  }

  for (const p of placed) {
    PixelRenderer.panel(ctx, p.x, p.y, p.cellW, p.cellH, {
      fill: Palette.ink,
      border: Palette.gray1,
      innerLine: false,
    });
    const e = p.entry;
    const f = sprites.get(e.key);
    const drawW = f.w * spriteScale;
    const drawH = f.h * spriteScale;
    const left = p.x + Math.floor((p.cellW - drawW) / 2);
    const top = p.y + 6 + Math.floor((p.cellH - labelH - 12 - drawH) / 2);
    sprites.draw(ctx, e.key, left + f.ax * spriteScale, top + f.ay * spriteScale, { scale: spriteScale });
    PixelFont.draw(ctx, e.key, p.x + p.cellW / 2, p.y + p.cellH - labelH, {
      color: UI_COLORS.text,
      scale: 1,
      align: 'center',
      shadow: Palette.pureBlack,
    });
  }

  if (entries.length === 0) {
    PixelFont.draw(ctx, '没有精灵数据（sprites/*Sprites.ts 可能还没写好）', margin, headerH + 20, {
      color: UI_COLORS.danger,
      scale: 2,
      shadow: Palette.pureBlack,
    });
  }
}

// ============================================================
// 场景页
// ============================================================

/** 假瓦片地图：20×12 的小房间。 */
class FakeTileMap implements ITileMap {
  readonly width = 20;
  readonly height = 12;
  readonly decor = new Uint8Array(20 * 12);
  readonly variant = new Uint8Array(20 * 12);
  private readonly tiles = new Uint8Array(20 * 12);

  constructor() {
    const W = this.width;
    const H = this.height;
    this.tiles.fill(TileType.Floor);
    for (let x = 0; x < W; x++) {
      this.tiles[x] = TileType.Wall;
      this.tiles[(H - 1) * W + x] = TileType.Wall;
    }
    for (let y = 0; y < H; y++) {
      this.tiles[y * W] = TileType.Wall;
      this.tiles[y * W + W - 1] = TileType.Wall;
    }
    // 上方的横门（未锁）与右侧的竖门（锁住）
    this.tiles[this.index(9, 0)] = TileType.Door;
    this.tiles[this.index(10, 0)] = TileType.Door;
    this.tiles[this.index(19, 5)] = TileType.DoorLocked;
    this.tiles[this.index(19, 6)] = TileType.DoorLocked;

    // 两根石柱与一个坑
    this.tiles[this.index(5, 5)] = TileType.Pillar;
    this.tiles[this.index(14, 5)] = TileType.Pillar;
    this.tiles[this.index(10, 9)] = TileType.Pit;

    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        this.variant[y * W + x] = (x * 7 + y * 13) & 3;
      }
    }

    // 装饰 1..10
    const decors: [number, number, number][] = [
      [3, 3, 1], [4, 3, 2], [7, 8, 3], [8, 8, 4], [12, 3, 5],
      [13, 3, 6], [16, 9, 7], [6, 6, 8], [15, 7, 9], [11, 5, 10],
    ];
    for (const [dx, dy, d] of decors) this.decor[this.index(dx, dy)] = d;
    // 火把（20）放在墙面上
    this.decor[this.index(2, 0)] = 20;
    this.decor[this.index(17, 0)] = 20;
    this.decor[this.index(0, 4)] = 20;
    this.decor[this.index(0, 9)] = 20;
  }

  index(tx: number, ty: number): number {
    return ty * this.width + tx;
  }

  inBounds(tx: number, ty: number): boolean {
    return tx >= 0 && ty >= 0 && tx < this.width && ty < this.height;
  }

  get(tx: number, ty: number): TileType {
    if (!this.inBounds(tx, ty)) return TileType.Void;
    return this.tiles[this.index(tx, ty)] as TileType;
  }

  set(tx: number, ty: number, type: TileType): void {
    if (this.inBounds(tx, ty)) this.tiles[this.index(tx, ty)] = type;
  }

  isSolid(tx: number, ty: number): boolean {
    const t = this.get(tx, ty);
    return t === TileType.Wall || t === TileType.Pillar || t === TileType.Pit || t === TileType.DoorLocked;
  }

  blocksShot(tx: number, ty: number): boolean {
    const t = this.get(tx, ty);
    return t === TileType.Wall || t === TileType.Pillar || t === TileType.DoorLocked;
  }
}

interface PlayerLike extends IEntity {
  aimAngle: number;
  weapon: EquipmentInstance | null;
}

interface EnemyLike extends IEntity {
  roomId: number;
}

interface PickupLike extends IPickup {
  itemId: string | null;
}

function runScene(): void {
  const renderer = new Renderer(canvas);
  const sprites = new SpriteManager();
  registerAllSprites(sprites);
  const anim = new AnimationManager(sprites);

  const map = new FakeTileMap();
  const W = map.width;
  const H = map.height;

  const topDoor: IDoor = {
    id: 0,
    tiles: [map.index(9, 0), map.index(10, 0)],
    vertical: false,
    roomId: 0,
    targetRoomId: 1,
    locked: false,
  };
  const rightDoor: IDoor = {
    id: 1,
    tiles: [map.index(W - 1, 5), map.index(W - 1, 6)],
    vertical: true,
    roomId: 0,
    targetRoomId: 2,
    locked: true,
  };

  const room: IRoom = {
    id: 0,
    type: RoomType.Normal,
    x: 1,
    y: 1,
    w: W - 2,
    h: H - 2,
    slotX: 0,
    slotY: 0,
    depth: 0,
    neighbors: [],
    doors: [topDoor, rightDoor],
    layout: 'pillars',
    centerX: 160,
    centerY: 96,
    seed: 1,
    cleared: false,
    visited: true,
    active: true,
    contains: (tx: number, ty: number) => tx >= 1 && ty >= 1 && tx < W - 1 && ty < H - 1,
  };

  const dungeon = {
    seed: 1,
    floor: 1,
    width: W,
    height: H,
    tileMap: map,
    rooms: [room],
    corridors: [],
    startRoom: room,
    bossRoom: room,
    roomById: () => room,
    roomAt: () => room,
    randomFloorPoint: () => null,
    setRoomLocked: () => undefined,
  } as unknown as IDungeon;

  const fogState = new Uint8Array(W * H);
  const fog = {
    width: W,
    height: H,
    state: fogState,
    version: 0,
    update: () => undefined,
    revealRoom: () => undefined,
    reset: () => undefined,
    isVisible: (tx: number, ty: number) => thisTileFog(fogState, W, tx, ty) === Fog.Visible,
    isExplored: (tx: number, ty: number) => thisTileFog(fogState, W, tx, ty) !== Fog.None,
    isVisibleAt: (wx: number, wy: number) => thisTileFog(fogState, W, Math.floor(wx / TILE), Math.floor(wy / TILE)) === Fog.Visible,
  };

  const time = { elapsed: 0, dt: 1 / 60, frame: 0 };
  const camera = {
    x: 0,
    y: 0,
    shakeEnabled: true,
    shake: () => undefined,
    update: () => undefined,
    snapTo: () => undefined,
    screenToWorld: (sx: number, sy: number) => ({ x: sx, y: sy }),
    worldToScreen: (wx: number, wy: number) => ({ x: wx, y: wy }),
  };

  const player: PlayerLike = {
    id: 1,
    x: 160,
    y: 96,
    px: 160,
    py: 96,
    vx: 0,
    vy: 0,
    hw: 5,
    hh: 7,
    facing: 0,
    sprite: 'player',
    anim: { name: '', frame: 0, t: 0, done: false } as AnimState,
    flash: 0,
    alive: true,
    alpha: 1,
    aimAngle: 0,
    weapon: { kind: 'shortsword' } as EquipmentInstance,
    update: () => undefined,
  };

  const slime: EnemyLike = {
    id: 2,
    x: 90,
    y: 80,
    px: 90,
    py: 80,
    vx: 0,
    vy: 0,
    hw: 5,
    hh: 5,
    facing: Math.PI,
    sprite: 'slime',
    anim: { name: '', frame: 0, t: 0, done: false } as AnimState,
    flash: 0,
    alive: true,
    alpha: 1,
    roomId: 0,
    update: () => undefined,
  };
  const skeleton: EnemyLike = {
    id: 3,
    x: 235,
    y: 100,
    px: 235,
    py: 100,
    vx: 0,
    vy: 0,
    hw: 5,
    hh: 6,
    facing: Math.PI,
    sprite: 'skeleton',
    anim: { name: '', frame: 0, t: 0, done: false } as AnimState,
    flash: 0.4,
    alive: true,
    alpha: 1,
    roomId: 0,
    update: () => undefined,
  };
  const ally = {
    id: 4,
    x: 125,
    y: 125,
    px: 125,
    py: 125,
    vx: 0,
    vy: 0,
    hw: 3,
    hh: 3,
    facing: 0,
    sprite: 'ally_wisp',
    anim: { name: '', frame: 0, t: 0, done: false } as AnimState,
    flash: 0,
    alive: true,
    alpha: 0.75,
    update: () => undefined,
  } as IEntity;
  // 自定义绘制路径：友军画精灵 + 光环
  ally.render = (ctx, w) => {
    PixelRenderer.circle(ctx, Math.round(ally.x), Math.round(ally.y), 7, Palette.blue4, false);
    w.sprites.drawAnim(ctx, 'ally_wisp', ally.anim, Math.round(ally.x), Math.round(ally.y), { alpha: ally.alpha });
  };

  const projectiles: IProjectile[] = [
    makeProjectile(1, 140, 60, 'proj_arrow', 0.3),
    makeProjectile(2, 200, 140, 'proj_fire', Math.PI * 0.8),
    makeProjectile(3, 70, 120, 'proj_enemy', Math.PI),
    makeProjectile(4, 260, 60, 'proj_bolt', Math.PI * 1.6),
  ];

  const pickups: PickupLike[] = [
    makePickup(1, 110, 140, 'gold', 5, null),
    makePickup(2, 118, 145, 'gold', 3, null),
    makePickup(3, 190, 140, 'heart', 2, null),
    makePickup(4, 210, 70, 'item', 0, 'whetstone'),
  ];

  const interactables: IInteractable[] = [
    {
      id: 10,
      x: 60,
      y: 140,
      radius: 20,
      prompt: '开启宝箱',
      enabled: true,
      canInteract: () => true,
      interact: () => undefined,
      render: (ctx, w) => {
        w.sprites.draw(ctx, 'chest_2_closed', 60, 140);
        PixelFont.draw(ctx, '宝箱', 60, 126, { color: UI_COLORS.gold, scale: 1, align: 'center', shadow: Palette.pureBlack });
      },
    },
    {
      id: 11,
      x: 270,
      y: 120,
      radius: 20,
      prompt: '商店',
      enabled: true,
      canInteract: () => true,
      interact: () => undefined,
      render: (ctx, w) => {
        w.sprites.draw(ctx, 'shop_stand', 270, 130);
      },
    },
    {
      id: 12,
      x: 290,
      y: 80,
      radius: 18,
      prompt: '进入传送门',
      enabled: true,
      canInteract: () => true,
      interact: () => undefined,
      render: (ctx, w) => {
        w.sprites.draw(ctx, `portal#${Math.floor(time.elapsed * 8) % 4}`, 290, 80);
      },
    },
  ];

  const world = {
    time,
    camera,
    dungeon,
    floor: 1,
    sprites,
    anim,
    fog,
    fx: {
      render: (ctx: CanvasRenderingContext2D, camX: number, camY: number) => {
        // 刀光、飘字、UI 小样，确保特效/面板/进度条路径都跑到
        PixelRenderer.arc(ctx, player.x, player.y, 16, -0.7, 1.4, UI_COLORS.accent, 1);
        PixelFont.draw(ctx, '暴击 12', skeleton.x, skeleton.y - 22, {
          color: UI_COLORS.danger,
          scale: 1,
          align: 'center',
          shadow: Palette.pureBlack,
        });
        PixelRenderer.panel(ctx, camX + 4, camY + 4, 96, 38, {
          fill: Palette.ink,
          border: Palette.gray2,
        });
        PixelFont.draw(ctx, '深渊地牢', camX + 12, camY + 10, {
          color: UI_COLORS.accent,
          scale: 1,
          shadow: Palette.pureBlack,
        });
        PixelRenderer.bar(ctx, camX + 12, camY + 29, 72, 6, 0.66, UI_COLORS.hp, UI_COLORS.hpBack);
        PixelRenderer.panel(ctx, camX + LOGICAL_PANEL_W, camY + 6, 64, 30, {
          fill: Palette.ink,
          border: Palette.gray2,
        });
        PixelFont.draw(ctx, '12/12', camX + LOGICAL_PANEL_W + 32, camY + 12, {
          color: UI_COLORS.text,
          scale: 1,
          align: 'center',
        });
      },
    },
    player: player as IPlayer,
    enemies: [slime, skeleton],
    allies: [ally],
    projectiles,
    pickups,
    interactables,
    currentRoom: room,
  } as unknown as IWorld;

  anim.play(player.anim, 'player', 'walk');
  anim.play(slime.anim, 'slime', 'walk');
  anim.play(skeleton.anim, 'skeleton', 'walk');
  anim.play(ally.anim, 'ally_wisp', 'idle');

  let elapsed = 0;
  let nextAttack = 1.2;
  const projectilesAngle = [0, 2.2, 3.9, 5.1];

  const updateFog = (): void => {
    const ptx = Math.floor(player.x / TILE);
    const pty = Math.floor(player.y / TILE);
    for (let ty = 0; ty < H; ty++) {
      for (let tx = 0; tx < W; tx++) {
        const dx = tx - ptx;
        const dy = ty - pty;
        const d2 = dx * dx + dy * dy;
        fogState[ty * W + tx] = d2 <= 9 * 9 ? Fog.Visible : d2 <= 12 * 12 ? Fog.Explored : Fog.None;
      }
    }
    fog.version++;
  };

  const update = (dt: number): void => {
    elapsed += dt;
    time.elapsed = elapsed;
    time.dt = dt;
    time.frame++;

    player.px = player.x;
    player.py = player.y;
    player.x = 160 + Math.sin(elapsed * 0.9) * 44;
    player.y = 96 + Math.cos(elapsed * 0.7) * 20;
    const vx = player.x - player.px;
    const vy = player.y - player.py;
    if (Math.abs(vx) > 0.01 || Math.abs(vy) > 0.01) player.facing = Math.atan2(vy, vx);
    player.aimAngle = Math.sin(elapsed * 1.3) * 1.2;

    nextAttack -= dt;
    if (nextAttack <= 0) {
      anim.play(player.anim, 'player', 'attack', true);
      nextAttack = 2.4;
    }
    anim.update(player.anim, dt);
    if (player.anim.done) anim.play(player.anim, 'player', 'walk');

    slime.px = slime.x;
    slime.py = slime.y;
    slime.x = 90 + Math.sin(elapsed * 1.1) * 12;
    slime.y = 80 + Math.cos(elapsed * 0.8) * 8;
    skeleton.px = skeleton.x;
    skeleton.py = skeleton.y;
    skeleton.x = 235 + Math.cos(elapsed * 0.7) * 16;
    skeleton.y = 100 + Math.sin(elapsed * 1.4) * 10;
    slime.facing = player.x < slime.x ? Math.PI : 0;
    skeleton.facing = player.x < skeleton.x ? Math.PI : 0;
    skeleton.flash = 0;
    anim.update(slime.anim, dt);
    anim.update(skeleton.anim, dt);

    ally.px = ally.x;
    ally.py = ally.y;
    ally.x = 125 + Math.cos(elapsed * 1.7) * 20;
    ally.y = 125 + Math.sin(elapsed * 1.3) * 14;
    anim.update(ally.anim, dt);

    for (let i = 0; i < projectiles.length; i++) {
      const p = projectiles[i];
      const a = projectilesAngle[i] + elapsed * (0.6 + i * 0.15);
      p.px = p.x;
      p.py = p.y;
      p.x = 160 + Math.cos(a) * (40 + i * 18);
      p.y = 90 + Math.sin(a) * (24 + i * 10);
      p.facing = a + Math.PI / 2;
    }

    updateFog();
  };

  updateFog();
  update(0);
  renderer.renderWorld(world, 0.5);
  renderer.present();

  let last = performance.now();
  const frame = (now: number): void => {
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    update(dt);
    renderer.renderWorld(world, 0.5);
    renderer.present();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

function thisTileFog(state: Uint8Array, width: number, tx: number, ty: number): Fog {
  if (tx < 0 || ty < 0 || tx >= width || ty * width + tx >= state.length) return Fog.None;
  return state[ty * width + tx] as Fog;
}

function makeProjectile(id: number, x: number, y: number, sprite: string, facing: number): IProjectile {
  return {
    id,
    x,
    y,
    px: x,
    py: y,
    vx: 0,
    vy: 0,
    hw: 2,
    hh: 2,
    facing,
    sprite,
    anim: { name: '', frame: 0, t: 0, done: false },
    flash: 0,
    alive: true,
    alpha: 1,
    owner: 'player',
    damage: 1,
    radius: 2,
    life: 1,
    pierce: 0,
    homing: 0,
    aoeRadius: 0,
    crit: false,
    knockback: 0,
    burnDps: 0,
    burnTime: 0,
    slowPct: 0,
    slowTime: 0,
    poisonDps: 0,
    poisonTime: 0,
    armorPen: 0,
    from: null,
    hitIds: [],
    scale: 1,
    lob: false,
    reset: () => undefined,
    update: () => undefined,
  } as IProjectile;
}

function makePickup(
  id: number,
  x: number,
  y: number,
  kind: 'gold' | 'heart' | 'item',
  value: number,
  itemId: string | null,
): PickupLike {
  return {
    id,
    x,
    y,
    px: x,
    py: y,
    vx: 0,
    vy: 0,
    hw: 3,
    hh: 3,
    facing: 0,
    sprite: 'pickup_coin',
    anim: { name: '', frame: 0, t: 0, done: false },
    flash: 0,
    alive: true,
    alpha: 1,
    kind,
    value,
    itemId,
    magnet: false,
    age: 0,
    update: () => undefined,
  } as PickupLike;
}

// ============================================================
// 入口（放在文件末尾：所有类、常量都已初始化，避免 TDZ）
// ============================================================

if (page === 'sprites') runSprites();
else if (page === 'scene') runScene();
else runText();


