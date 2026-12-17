/**
 * 世界渲染器：内部维护 640×360 的逻辑画布，所有内容先画在逻辑画布上，
 * present() 时再整数倍放大到显示画布。
 *
 * 瓦片按 8×8 瓦片（128×128 像素）分块缓存，最多 64 块；换地牢或换层时清空。
 * 渲染循环内不创建临时对象：实体排序使用复用的数组与稳定的插入排序。
 */
import type { IEntity, IRenderer, IWorld, ViewDir } from '../core/contracts';
import { Fog, LOGICAL_H, LOGICAL_W, RoomType, SECRET_WALL_DECOR, SWORD_WAVE_MAX_CHARGE, TILE, TileType } from '../core/contracts';
import { PixelRenderer } from './PixelRenderer';
import { playerSheet, playerViewDir } from './playerView';
import { ThreeWorld } from './ThreeWorld';
import { computeWeaponPose, drawHand2D } from './weaponView';
import { playerGearRects } from './playerGear';
import { hurtFlashColor, hurtRing, invulnBlinkAlpha, PLAYER_HURT_FLASH } from './feedback';
import { paintRoomMotifs } from './roomDecor';
import { pickFloorVariant } from './sprites/tileSprites';
import { floorTheme, motifTint, roomAmbient, sampleDust } from './floorTheme';
import { capsFor, effectiveQuality } from '../core/quality';
import type { DustSample } from './floorTheme';

/** 装饰编号 1..10 对应的精灵 key（编号 20 是火把，单独处理）。 */
export const DECOR_KEYS: readonly string[] = [
  'decor_crack_0',
  'decor_crack_1',
  'decor_bones_0',
  'decor_bones_1',
  'decor_moss_0',
  'decor_moss_1',
  'decor_pebbles',
  'decor_blood',
  'decor_web',
  'decor_puddle',
];

const TORCH_DECOR = 20;
/** 光照层：1/4 分辨率的离屏画布（160×90），画完再按 4 倍像素放大叠到逻辑画布上 */
const LIGHT_W = LOGICAL_W / 4;
const LIGHT_H = LOGICAL_H / 4;
const LIGHT_SCALE = 4;
/** 玩家自身的光照半径（逻辑像素） */
const PLAYER_LIGHT_RADIUS = 78;
/** 火把的光照半径（逻辑像素） */
const TORCH_LIGHT_RADIUS = 46;
const CHUNK_TILES = 8;
const CHUNK_PX = CHUNK_TILES * TILE;
const MAX_CHUNKS = 64;
/** 高速投射物身后的像素拖尾长度（按精灵） */
const STREAK_LEN: Record<string, number> = {
  proj_arrow: 7,
  proj_bolt: 4,
  proj_fire: 3,
  proj_wave: 3,
  proj_enemy: 2,
  proj_bone: 2,
  proj_slime: 2,
  proj_abyss: 3,
};
const STREAK_COLORS: Record<string, string> = {
  proj_arrow: '#fff0a0',
  proj_bolt: '#8ee8d0',
  proj_fire: '#f7a83b',
  proj_wave: '#8ee8d0',
  proj_enemy: '#d1403f',
  proj_bone: '#f2f0e6',
  proj_slime: '#8fd65a',
  proj_abyss: '#b07cf0',
};

/** 环境辉光（屏幕逻辑坐标；Two 层共用：2D 回退画径向渐变，Three 层画加法混合精灵） */
export interface GlowLight {
  x: number;
  y: number;
  r: number;
  color: string;
  alpha: number;
}

const RGBA_CACHE = new Map<string, [number, number, number]>();
function hexRgb(hex: string): [number, number, number] {
  let c = RGBA_CACHE.get(hex);
  if (!c) {
    const v = hex.charAt(0) === '#' && hex.length === 7 ? parseInt(hex.slice(1), 16) : 0xffffff;
    c = [(v >> 16) & 255, (v >> 8) & 255, v & 255];
    RGBA_CACHE.set(hex, c);
  }
  return c;
}

export class Renderer implements IRenderer {
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
  scale = 1;

  private readonly displayCanvas: HTMLCanvasElement;
  private readonly displayCtx: CanvasRenderingContext2D;

  /** 瓦片块缓存：key = cy * 1024 + cx */
  private readonly chunks = new Map<number, HTMLCanvasElement>();
  private lastDungeon: unknown = null;
  private lastFloor = -1;

  /** 复用的实体绘制列表（玩家 + 敌人 + 友军） */
  private readonly drawList: IEntity[] = [];

  /** 光照层画布与上下文（低分辨率，靠像素放大得到块状的光照衰减） */
  private readonly lightCanvas: HTMLCanvasElement;
  private readonly lightCtx: CanvasRenderingContext2D | null;

  /** Three.js 世界渲染层（WebGL 不可用时为 null，退回 Canvas2D 世界渲染） */
  private readonly three: ThreeWorld | null = null;
  private readonly stage: HTMLDivElement | null = null;
  private currentWorld: IWorld | null = null;
  /** 当前使用的世界渲染方式（调试 / 测试用） */
  readonly mode: 'webgl' | 'canvas';
  /** 每帧由光照计算顺带收集的辉光（暖色火把 / 玩家 / 火焰弹 / 爆炸闪光等） */
  private readonly glows: GlowLight[] = [];
  /** 环境粒子取样复用对象（避免每帧分配） */
  private readonly dustScratch: DustSample = { x: 0, y: 0, a: 0, c: 0 };

  private readonly onResize = (): void => this.resize();

  constructor(displayCanvas: HTMLCanvasElement) {
    this.displayCanvas = displayCanvas;
    const displayCtx = displayCanvas.getContext('2d');
    if (!displayCtx) throw new Error('Renderer: 无法获取显示画布的 2D 上下文');
    this.displayCtx = displayCtx;

    const logical = document.createElement('canvas');
    logical.width = LOGICAL_W;
    logical.height = LOGICAL_H;
    const ctx = logical.getContext('2d');
    if (!ctx) throw new Error('Renderer: 无法获取逻辑画布的 2D 上下文');
    ctx.imageSmoothingEnabled = false;

    this.canvas = logical;
    this.ctx = ctx;

    const light = document.createElement('canvas');
    light.width = LIGHT_W;
    light.height = LIGHT_H;
    this.lightCanvas = light;
    this.lightCtx = light.getContext('2d');

    // Three.js WebGL 世界渲染层：把 WebGL 画布垫在 UI 画布（displayCanvas）下面，两者重叠在同一舞台容器里
    let three: ThreeWorld | null = null;
    let stage: HTMLDivElement | null = null;
    try {
      three = new ThreeWorld();
      const parent = displayCanvas.parentElement;
      if (parent) {
        stage = document.createElement('div');
        stage.className = 'game-stage';
        parent.insertBefore(stage, displayCanvas);
        stage.appendChild(three.glCanvas);
        stage.appendChild(displayCanvas);
      }
      three.setChunkSource((cx, cy) => this.ensureChunk(this.currentWorld as IWorld, cx, cy), CHUNK_PX, CHUNK_TILES);
    } catch (err) {
      console.warn('[Renderer] WebGL 初始化失败，退回 Canvas2D 渲染：', err);
      three = null;
      stage = null;
    }
    this.three = three;
    this.stage = stage;
    this.mode = three ? 'webgl' : 'canvas';

    window.addEventListener('resize', this.onResize);
    this.resize();
  }

  resize(): void {
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    const scale = Math.max(1, Math.floor(Math.min((w * dpr) / LOGICAL_W, (h * dpr) / LOGICAL_H)));
    this.scale = scale;

    this.displayCanvas.width = LOGICAL_W * scale;
    this.displayCanvas.height = LOGICAL_H * scale;
    const cssW = (LOGICAL_W * scale) / dpr;
    const cssH = (LOGICAL_H * scale) / dpr;
    this.displayCanvas.style.width = `${cssW}px`;
    this.displayCanvas.style.height = `${cssH}px`;

    if (this.stage) {
      this.stage.style.width = `${cssW}px`;
      this.stage.style.height = `${cssH}px`;
    }
    if (this.three) {
      // WebGL 画布始终按逻辑分辨率（640×360）渲染，再由浏览器以最近邻（pixelated）整数倍放大：
      // 像素边缘与原方案一致，但填充率降低到 1/scale²，移动端与低端设备也能稳定 60 FPS。
      const gl = this.three.glCanvas;
      gl.style.width = `${cssW}px`;
      gl.style.height = `${cssH}px`;
      this.three.setSize(LOGICAL_W, LOGICAL_H);
      this.three.setPixelScale(1);
    }

    this.ctx.imageSmoothingEnabled = false;
    this.displayCtx.imageSmoothingEnabled = false;
  }

  present(): void {
    if (this.three) {
      // WebGL 渲染世界画面（在底层画布），再把逻辑 UI 画布按整数倍最近邻放大叠到上层显示画布
      this.three.present();
      const d = this.displayCtx;
      d.imageSmoothingEnabled = false;
      d.clearRect(0, 0, this.displayCanvas.width, this.displayCanvas.height);
      d.drawImage(this.canvas, 0, 0, this.displayCanvas.width, this.displayCanvas.height);
      d.imageSmoothingEnabled = false;
      return;
    }
    const ctx = this.displayCtx;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.canvas, 0, 0, this.displayCanvas.width, this.displayCanvas.height);
    ctx.imageSmoothingEnabled = false;
  }

  clear(color = '#000000'): void {
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.imageSmoothingEnabled = false;
    if (this.three) {
      // WebGL 模式下逻辑画布只承载 UI：清成透明，让底层的 Three.js 世界画面透出来
      ctx.clearRect(0, 0, LOGICAL_W, LOGICAL_H);
      return;
    }
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
  }

  renderWorld(world: IWorld, alpha: number): void {
    this.currentWorld = world;
    const camX = Math.round(world.camera.x);
    const camY = Math.round(world.camera.y);

    if (world.dungeon !== this.lastDungeon || world.floor !== this.lastFloor) {
      this.chunks.clear();
      this.three?.clearChunks();
      this.lastDungeon = world.dungeon;
      this.lastFloor = world.floor;
    }

    if (this.three) {
      this.clear('#000000');
      // 在低分辨率画布上算出光照分布，再由 Three.js 作为覆盖层贴图渲染
      this.renderLightCanvas(world, camX, camY);
      this.three.build(world, alpha, camX, camY, this.lightCanvas, this.glows);
      return;
    }
    this.renderWorld2D(world, alpha, camX, camY);
  }

  /** Canvas2D 世界渲染路径（WebGL 不可用时的回退，或早期 2D 预览用） */
  private renderWorld2D(world: IWorld, alpha: number, camX: number, camY: number): void {
    const ctx = this.ctx;
    this.clear('#000000');

    ctx.save();
    ctx.translate(-camX, -camY);

    this.drawTiles(world, camX, camY);
    this.drawDoors(world, camX, camY);
    this.drawInteractables(world);
    this.drawPickups(world, alpha);
    // 武器分两层：朝上时画在人物身后，其余时候画在人物身前（配合手里的握柄位置）
    this.drawWeapon(world, alpha, false);
    this.drawEntities(world, alpha);
    this.drawWeapon(world, alpha, true);
    this.drawProjectiles(world, alpha);

    ctx.restore();
    // 特效系统按"屏幕坐标 = 世界坐标 − 相机左上角"绘制（见 IFxSystem.render 的约定），
    // 所以必须在还原平移之后、以未平移的上下文调用。
    world.fx.render(ctx, camX, camY);
    this.drawFog(world, camX, camY);
    // 动态光照（玩家与火把周围的局部照明）+ 暖色辉光 + 漂浮尘埃
    this.renderLightCanvas(world, camX, camY);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.lightCanvas, 0, 0, LOGICAL_W, LOGICAL_H);
    ctx.imageSmoothingEnabled = false;
    this.drawGlows2D(ctx);
    this.drawDust(ctx, world);
  }

  /**
   * 动态光照：把整屏压暗成"地牢夜色"，再用 destination-out 把玩家、火把、传送门、
   * 火焰弹与技能闪光周围挖亮；顺便收集一份辉光列表（暖色照明）供两层渲染画加法混合光晕，
   * 最后叠一圈椭圆形暗角（vignette）增强纵深。光照画在 160×90 的 1/4 分辨率画布上。
   */
  private renderLightCanvas(world: IWorld, camX: number, camY: number): void {
    const lc = this.lightCtx;
    const glows = this.glows;
    glows.length = 0;
    if (!lc) return;
    const t = world.time.elapsed;
    const room = world.currentRoom;
    // 楼层主题（第 8 批 V3）：每层独立的夜色基色、暗角强度、光环 / 火把辉光色与环境粒子
    const th = floorTheme(world.floor);
    // 房间氛围：Boss 房用该层 Boss 的场地色调、商店房偏暖、其余用楼层默认夜色
    const amb = roomAmbient(th, room ? room.type : null);
    lc.globalCompositeOperation = 'source-over';
    lc.globalAlpha = 1;
    lc.clearRect(0, 0, LIGHT_W, LIGHT_H);
    lc.fillStyle = amb;
    lc.fillRect(0, 0, LIGHT_W, LIGHT_H);
    lc.globalCompositeOperation = 'destination-out';

    const glowCap = capsFor(effectiveQuality(world.settings)).glows;
    const addGlow = (sx: number, sy: number, radius: number, color: string, alpha: number): void => {
      if (sx + radius < 0 || sy + radius < 0 || sx - radius > LOGICAL_W || sy - radius > LOGICAL_H) return;
      if (glows.length >= glowCap) return;
      glows.push({ x: sx, y: sy, r: radius, color, alpha });
    };
    const cut = (sx: number, sy: number, radius: number, strength: number): void => {
      // sx/sy 为逻辑画布坐标；光源画布是 1/4 分辨率
      const cx = sx / LIGHT_SCALE;
      const cy = sy / LIGHT_SCALE;
      const r = Math.max(1, radius / LIGHT_SCALE);
      if (cx + r < 0 || cy + r < 0 || cx - r > LIGHT_W || cy - r > LIGHT_H) return;
      const g = lc.createRadialGradient(cx, cy, 0, cx, cy, r);
      g.addColorStop(0, `rgba(0,0,0,${strength})`);
      g.addColorStop(0.55, `rgba(0,0,0,${strength * 0.55})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      lc.fillStyle = g;
      lc.fillRect(cx - r, cy - r, r * 2, r * 2);
    };

    // 玩家（自己就是光源，随呼吸/蓄力微微闪烁；蓄力越满光越亮）
    const p = world.player;
    const pSX = p.x - camX;
    const pSY = p.y - camY;
    let pr = PLAYER_LIGHT_RADIUS + Math.sin(t * 4) * 3;
    if (p.charging) pr += 14;
    const pLightY = pSY - 8; // 光源略偏人物上半身
    cut(pSX, pLightY, pr, 0.96);
    addGlow(pSX, pLightY, pr * 0.95, p.charging ? '#8ee8d0' : th.playerGlow, p.charging ? 0.14 : 0.1);

    // 视野内的火把（轻微摇曳的暖光 + 辉光）与墙根蜡烛（小号暖光，第 8 批 V6）
    const map = world.dungeon.tileMap;
    const tx0 = Math.max(0, Math.floor(camX / TILE));
    const ty0 = Math.max(0, Math.floor(camY / TILE));
    const tx1 = Math.min(map.width - 1, Math.floor((camX + LOGICAL_W - 1) / TILE));
    const ty1 = Math.min(map.height - 1, Math.floor((camY + LOGICAL_H - 1) / TILE));
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        const i2 = map.index(tx, ty);
        const tile = map.get(tx, ty);
        if (tile === TileType.Wall) {
          if (map.decor[i2] !== TORCH_DECOR) continue;
          if (!world.fog.isVisible(tx, ty)) continue;
          const flicker = 1 + Math.sin(t * 11 + tx * 2.3 + ty * 1.7) * 0.08 + Math.sin(t * 23 + tx) * 0.04;
          const lx = tx * TILE + 8 - camX;
          const ly = ty * TILE + 10 - camY;
          cut(lx, ly, TORCH_LIGHT_RADIUS * flicker, 0.9);
          addGlow(lx, ly - 2, TORCH_LIGHT_RADIUS * 0.85 * flicker, th.torchGlow, 0.22 * flicker);
        } else if (tile === TileType.Floor && map.decor[i2] === 0 && map.variant[i2] % 97 === 0 && map.get(tx, ty - 1) === TileType.Wall) {
          // 蜡烛：与 buildChunk 自动点缀同一条件（墙根、无其它装饰、哈希 % 97 === 0）→ 给一小圈呼吸暖光
          if (!world.fog.isVisible(tx, ty)) continue;
          const flicker = 1 + Math.sin(t * 9 + tx * 1.7 + ty * 2.1) * 0.12;
          const lx = tx * TILE + 8 - camX;
          const ly = ty * TILE + 8 - camY;
          cut(lx, ly, 22 * flicker, 0.5);
          addGlow(lx, ly - 2, 20 * flicker, '#ffb85c', 0.16 * flicker);
        }
      }
    }

    // 交互物：传送门（紫色微光）、未开宝箱（金色呼吸光）、未使用的神龛（微光 + 挖亮）
    for (const it of world.interactables) {
      if (!world.fog.isVisibleAt(it.x, it.y)) continue;
      const sx = it.x - camX;
      const sy = it.y - camY;
      if ('targetFloor' in it) {
        cut(sx, sy, 46 + Math.sin(t * 5) * 4, 0.85);
        addGlow(sx, sy, 48, '#b07cf0', 0.24);
      } else if ('opened' in it && 'rarity' in it) {
        const chest = it as { opened: boolean };
        if (!chest.opened) {
          const pulse = 1 + Math.sin(t * 3 + it.x * 0.1) * 0.12;
          cut(sx, sy, 26 * pulse, 0.5);
          addGlow(sx, sy - 4, 26 * pulse, '#ffd24a', 0.16);
        }
      } else if ('used' in it && 'kind' in it) {
        const shrine = it as { used: boolean; kind: string };
        if (!shrine.used) {
          const col = shrine.kind === 'altar' ? '#e85aa8' : shrine.kind === 'cup' || shrine.kind === 'forge' ? '#ffd24a' : '#8ee8d0';
          cut(sx, sy, 24, 0.42);
          addGlow(sx, sy - 4, 26 + Math.sin(t * 2.5) * 3, col, 0.16);
        }
      }
    }

    // 火焰 / 奥术弹丸自带的照明与辉光
    for (const proj of world.projectiles) {
      const sx = proj.x - camX;
      const sy = proj.y - camY;
      if (proj.sprite === 'proj_fire') {
        const rr = 24 + proj.scale * 10 + Math.sin(t * 24 + proj.id) * 3;
        cut(sx, sy, rr, 0.6);
        addGlow(sx, sy, rr * 1.15, '#f7a83b', 0.3 + proj.scale * 0.04);
      } else if (proj.sprite === 'proj_bolt') {
        cut(sx, sy, 18, 0.4);
        addGlow(sx, sy, 20, '#8ee8d0', 0.22);
      } else if (proj.sprite === 'proj_abyss') {
        cut(sx, sy, 20, 0.45);
        addGlow(sx, sy, 22, '#b07cf0', 0.22);
      }
    }

    // 特效系统的大号扩散圆环（爆炸 / 技能释放）→ 瞬时闪光
    const fx = world.fx;
    if (fx.forEachLight) {
      fx.forEachLight((wx, wy, radius, alpha, color) => {
        const sx = wx - camX;
        const sy = wy - camY;
        cut(sx, sy, radius * 0.9, Math.min(0.75, alpha * 1.2));
        addGlow(sx, sy, radius * 1.15, color, alpha * 0.9);
      });
    }

    // 椭圆暗角：中心透明，越靠近四角越暗
    lc.globalCompositeOperation = 'source-over';
    lc.save();
    lc.translate(LIGHT_W / 2, LIGHT_H / 2);
    lc.scale(1, LIGHT_H / LIGHT_W);
    const vg = lc.createRadialGradient(0, 0, LIGHT_W * 0.28, 0, 0, LIGHT_W * 0.66);
    vg.addColorStop(0, 'rgba(4, 3, 10, 0)');
    vg.addColorStop(0.62, 'rgba(4, 3, 10, 0.12)');
    vg.addColorStop(1, `rgba(4, 3, 10, ${th.vignette})`);
    lc.fillStyle = vg;
    lc.fillRect(-LIGHT_W, -LIGHT_W * 2, LIGHT_W * 2, LIGHT_W * 4);
    lc.restore();
    lc.globalCompositeOperation = 'source-over';
  }

  /** Canvas2D 回退路径：把收集到的辉光画成加法混合的径向渐变光晕 */
  private drawGlows2D(ctx: CanvasRenderingContext2D): void {
    const glows = this.glows;
    if (glows.length === 0) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < glows.length; i++) {
      const gl = glows[i];
      const [r, g, b] = hexRgb(gl.color);
      const grad = ctx.createRadialGradient(gl.x, gl.y, 0, gl.x, gl.y, gl.r);
      grad.addColorStop(0, `rgba(${r},${g},${b},${gl.alpha})`);
      grad.addColorStop(0.45, `rgba(${r},${g},${b},${gl.alpha * 0.42})`);
      grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
      ctx.fillStyle = grad;
      ctx.fillRect(gl.x - gl.r, gl.y - gl.r, gl.r * 2, gl.r * 2);
    }
    ctx.restore();
  }

  /** 漂浮在画面上的细小尘埃：低成本的环境动画（纯屏幕空间，确定性轨迹） */
  /** 环境粒子（第 8 批 V3）：按楼层主题画漂浮尘埃（1 层）/ 上浮磷火（2 层）/ 上升火星（3 层），与 ThreeWorld 共用取样函数 */
  private drawDust(ctx: CanvasRenderingContext2D, world: IWorld): void {
    const th = floorTheme(world.floor);
    const d = th.dust;
    const t = world.time.elapsed;
    const prev = ctx.globalAlpha;
    const s = this.dustScratch;
    const n = Math.min(d.count, capsFor(effectiveQuality(world.settings)).dust);
    for (let i = 0; i < n; i++) {
      sampleDust(th, i, t, s);
      ctx.fillStyle = d.colors[s.c];
      ctx.globalAlpha = s.a;
      ctx.fillRect(Math.round(s.x), Math.round(s.y), 1, 1);
    }
    ctx.globalAlpha = prev;
  }

  // ----------------------------------------------------------
  // 瓦片
  // ----------------------------------------------------------

  private drawTiles(world: IWorld, camX: number, camY: number): void {
    const map = world.dungeon.tileMap;
    const cx0 = Math.floor(Math.max(0, camX) / CHUNK_PX);
    const cy0 = Math.floor(Math.max(0, camY) / CHUNK_PX);
    const cx1 = Math.floor(Math.min((camX + LOGICAL_W - 1) / TILE, map.width - 1) / CHUNK_TILES);
    const cy1 = Math.floor(Math.min((camY + LOGICAL_H - 1) / TILE, map.height - 1) / CHUNK_TILES);

    for (let cy = cy0; cy <= cy1; cy++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        const chunk = this.ensureChunk(world, cx, cy);
        this.ctx.drawImage(chunk, cx * CHUNK_PX, cy * CHUNK_PX);
      }
    }

    // 火把是动画，不能进静态块缓存：在可见的墙面上动态叠加
    const mapW = map.width;
    const mapH = map.height;
    const tx0 = Math.max(0, Math.floor(camX / TILE));
    const ty0 = Math.max(0, Math.floor(camY / TILE));
    const tx1 = Math.min(mapW - 1, Math.floor((camX + LOGICAL_W - 1) / TILE));
    const ty1 = Math.min(mapH - 1, Math.floor((camY + LOGICAL_H - 1) / TILE));
    const frame = Math.floor(world.time.elapsed * 6) % 3;
    const torchKey = `torch#${frame}`;
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        const i = map.index(tx, ty);
        if (map.decor[i] !== TORCH_DECOR) continue;
        if (map.get(tx, ty) !== TileType.Wall) continue;
        this.drawTorch(world.sprites, torchKey, tx * TILE, ty * TILE);
      }
    }

    // 水洼 / 积水微光：两帧交替的呼吸反光（第 8 批 V2），画在静态地形之上、实体之下
    const theme = world.floor;
    const shineFrame = Math.floor(world.time.elapsed * 1.6) % 2;
    const shineKey = `decor_puddle_shine#${shineFrame}`;
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        if (map.get(tx, ty) !== TileType.Floor) continue;
        const i = map.index(tx, ty);
        const dec = map.decor[i];
        const puddleTile = dec === 10 ? 1 : pickFloorVariant(theme, map.variant[i]) === 8 ? 2 : 0;
        if (puddleTile === 0) continue;
        world.sprites.draw(this.ctx, shineKey, tx * TILE + 8, ty * TILE + (puddleTile === 1 ? 8 : 6), { alpha: puddleTile === 1 ? 0.9 : 0.65 });
      }
    }
  }

  /** 取（或构建）分块缓存，LRU 淘汰时同步释放 Three.js 网格 */
  private ensureChunk(world: IWorld, cx: number, cy: number): HTMLCanvasElement {
    const key = cy * 1024 + cx;
    let chunk = this.chunks.get(key);
    if (chunk) {
      // LRU：命中后移到末尾
      this.chunks.delete(key);
      this.chunks.set(key, chunk);
      return chunk;
    }
    chunk = this.buildChunk(world, cx, cy);
    if (this.chunks.size >= MAX_CHUNKS) {
      const oldest = this.chunks.keys().next();
      if (!oldest.done) {
        this.chunks.delete(oldest.value);
        this.three?.dropChunk(oldest.value);
      }
    }
    this.chunks.set(key, chunk);
    return chunk;
  }

  private buildChunk(world: IWorld, cx: number, cy: number): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = CHUNK_PX;
    canvas.height = CHUNK_PX;
    const g = canvas.getContext('2d');
    if (!g) throw new Error('Renderer: 无法创建瓦片块画布');
    g.imageSmoothingEnabled = false;

    const map = world.dungeon.tileMap;
    const sprites = world.sprites;
    const theme = world.floor;
    const startX = cx * CHUNK_TILES;
    const startY = cy * CHUNK_TILES;

    for (let ty = startY; ty < startY + CHUNK_TILES && ty < map.height; ty++) {
      for (let tx = startX; tx < startX + CHUNK_TILES && tx < map.width; tx++) {
        const type = map.get(tx, ty);
        if (type === TileType.Void) continue;

        const i = map.index(tx, ty);
        const variant = pickFloorVariant(theme, map.variant[i]);
        const lx = (tx - startX) * TILE;
        const ly = (ty - startY) * TILE;
        const floorKey = `floor_${theme}_${variant}`;

        switch (type) {
          case TileType.Floor:
            this.drawTileSpriteAt(g, sprites, floorKey, lx, ly);
            this.floorTone(g, world, lx, ly, tx, ty, map.variant[i]);
            break;
          case TileType.Wall: {
            const below = map.get(tx, ty + 1);
            const face = below !== TileType.Wall && below !== TileType.Void;
            // 墙面 / 墙顶按哈希挑裂纹、苔藓、缺角变体，打散重复感；
            // 可疑裂缝墙（decor = SECRET_WALL_DECOR）优先用专用暗门墙皮（隐藏房入口，G2 接入生成）
            const wv = (map.variant[i] >> 2) & 3;
            let wallKey: string;
            if (face) {
              if (map.decor[i] === SECRET_WALL_DECOR) wallKey = `wall_${theme}_face_s`;
              else wallKey = wv === 1 ? `wall_${theme}_face_b` : wv === 2 ? `wall_${theme}_face_c` : `wall_${theme}_face`;
            } else wallKey = wv === 3 ? `wall_${theme}_top_b` : `wall_${theme}_top`;
            this.drawTileSpriteAt(g, sprites, wallKey, lx, ly);
            break;
          }
          case TileType.Pillar:
            this.drawTileSpriteAt(g, sprites, floorKey, lx, ly);
            this.floorTone(g, world, lx, ly, tx, ty, map.variant[i]);
            this.drawTileSpriteAt(g, sprites, `pillar_${theme}`, lx, ly);
            break;
          case TileType.Pit:
            this.drawTileSpriteAt(g, sprites, `pit_${theme}`, lx, ly);
            break;
          case TileType.Door:
          case TileType.DoorLocked:
            // 门瓦片先画地板，门本身在动态图层绘制
            this.drawTileSpriteAt(g, sprites, floorKey, lx, ly);
            this.floorTone(g, world, lx, ly, tx, ty, map.variant[i]);
            break;
          default:
            continue;
        }

        // 地面装饰（编号 1..10）：在瓦片内居中；火把在动态图层画
        if (type === TileType.Floor) {
          const decor = map.decor[i];
          if (decor >= 1 && decor <= DECOR_KEYS.length) {
            this.drawCenteredTileSprite(g, sprites, DECOR_KEYS[decor - 1], lx, ly);
          }
        }

        // 相邻关系明暗：地面贴障碍物处压暗（接触阴影），墙体临空地的一侧加高光 + 暗描边，
        // 让"哪里能走、哪里是墙"在不看小地图的情况下也能一眼分清。
        const up = map.get(tx, ty - 1);
        const down = map.get(tx, ty + 1);
        const left = map.get(tx - 1, ty);
        const right = map.get(tx + 1, ty);
        const isOpen = (t: TileType): boolean => t === TileType.Floor || t === TileType.Door || t === TileType.DoorLocked;
        const isObstacle = (t: TileType): boolean => t === TileType.Wall || t === TileType.Pillar || t === TileType.Pit || t === TileType.Void;
        if (type === TileType.Floor) {
          const sh = 'rgba(6, 4, 14, 0.55)';
          const sh2 = 'rgba(6, 4, 14, 0.28)';
          if (isObstacle(up)) {
            g.fillStyle = sh;
            g.fillRect(lx, ly, TILE, 1);
            g.fillStyle = sh2;
            g.fillRect(lx, ly + 1, TILE, 2);
          }
          if (isObstacle(left)) {
            g.fillStyle = sh;
            g.fillRect(lx, ly, 1, TILE);
            g.fillStyle = sh2;
            g.fillRect(lx + 1, ly, 2, TILE);
          }
          if (isObstacle(right)) {
            g.fillStyle = sh2;
            g.fillRect(lx + TILE - 2, ly, 2, TILE);
          }
          if (isObstacle(down)) {
            g.fillStyle = sh2;
            g.fillRect(lx, ly + TILE - 2, TILE, 2);
          }
        } else if (type === TileType.Wall) {
          const rim = theme === 3 ? '#c59bff' : '#aaa5bd';
          const rimDim = theme === 3 ? '#8a5fc4' : '#7a7590';
          const belowWall = map.get(tx, ty + 1);
          const face = belowWall !== TileType.Wall && belowWall !== TileType.Void;
          if (isOpen(up)) {
            g.fillStyle = rim;
            g.fillRect(lx, ly, TILE, 1);
          }
          if (isOpen(left)) {
            g.fillStyle = rimDim;
            g.fillRect(lx, ly, 1, TILE);
          }
          if (isOpen(right)) {
            g.fillStyle = rimDim;
            g.fillRect(lx + TILE - 1, ly, 1, TILE);
          }
          if (isOpen(down)) {
            g.fillStyle = rimDim;
            g.fillRect(lx, ly + TILE - 2, TILE, 1);
            g.fillStyle = '#0d0b14';
            g.fillRect(lx, ly + TILE - 1, TILE, 1);
          }
          // 墙角过渡（第 8 批 V2）：只和空地"对角相邻"的墙顶格是房间外角——朝外两边补高光、
          // 朝内的凹角压暗，并在外角点一块受光倒角石，让墙体转角有体积、不再是生硬的直角
          if (!face && !isOpen(up) && !isOpen(down) && !isOpen(left) && !isOpen(right)) {
            const dRD = isOpen(map.get(tx + 1, ty + 1));
            const dLD = isOpen(map.get(tx - 1, ty + 1));
            const dRU = isOpen(map.get(tx + 1, ty - 1));
            const dLU = isOpen(map.get(tx - 1, ty - 1));
            if (dRD || dLD || dRU || dLU) {
              if (dRD || dLD) {
                g.fillStyle = rim;
                g.fillRect(lx, ly, TILE, 1);
                g.fillStyle = rimDim;
                g.fillRect(lx, ly + 1, TILE, 1);
              }
              if (dRU || dLU) {
                g.fillStyle = rimDim;
                g.fillRect(lx, ly + TILE - 2, TILE, 1);
                g.fillStyle = '#0d0b14';
                g.fillRect(lx, ly + TILE - 1, TILE, 1);
              }
              if (dRD || dRU) {
                g.fillStyle = rim;
                g.fillRect(lx, ly, 1, TILE);
                g.fillStyle = rimDim;
                g.fillRect(lx + 1, ly, 1, TILE);
              }
              if (dLD || dLU) {
                g.fillStyle = rimDim;
                g.fillRect(lx + TILE - 2, ly, 1, TILE);
                g.fillStyle = '#0d0b14';
                g.fillRect(lx + TILE - 1, ly, 1, TILE);
              }
              if (dRD) {
                g.fillStyle = '#0d0b14';
                g.fillRect(lx + TILE - 3, ly + TILE - 3, 3, 3);
              }
              if (dLD) {
                g.fillStyle = '#0d0b14';
                g.fillRect(lx, ly + TILE - 3, 3, 3);
              }
              if (dRU) {
                g.fillStyle = '#0d0b14';
                g.fillRect(lx + TILE - 3, ly, 3, 3);
              }
              if (dLU) {
                g.fillStyle = '#0d0b14';
                g.fillRect(lx, ly, 3, 3);
              }
              // 外角受光倒角石
              g.fillStyle = rim;
              if (dRD) g.fillRect(lx + 1, ly + 1, 2, 2);
              else if (dLD) g.fillRect(lx + TILE - 3, ly + 1, 2, 2);
              else if (dRU) g.fillRect(lx + 1, ly + TILE - 3, 2, 2);
              else g.fillRect(lx + TILE - 3, ly + TILE - 3, 2, 2);
            }
          }
        } else if (type === TileType.Pillar || type === TileType.Pit) {
          g.fillStyle = '#0d0b14';
          if (isOpen(up)) g.fillRect(lx + 2, ly, TILE - 4, 1);
          if (isOpen(down)) g.fillRect(lx + 2, ly + TILE - 1, TILE - 4, 1);
          if (isOpen(left)) g.fillRect(lx, ly + 2, 1, TILE - 4);
          if (isOpen(right)) g.fillRect(lx + TILE - 1, ly + 2, 1, TILE - 4);
        }
      }
    }

    // 特殊房间的地面纹章（Boss 法阵 / 商店地毯 / 宝箱圆徽 / 起点阵纹 / 精英战纹）
    paintRoomMotifs(g, world, startX * TILE, startY * TILE, CHUNK_PX);

    // 随机环境细节：墙根的蜡烛 / 碎石 / 发光蘑菇 / 骷髅堆，墙面垂挂的藤蔓与铁链
    // （只借用瓦片哈希，不改动地牢生成逻辑；只在没有其它装饰的格子上出现）
    for (let ty = startY; ty < startY + CHUNK_TILES && ty < map.height; ty++) {
      for (let tx = startX; tx < startX + CHUNK_TILES && tx < map.width; tx++) {
        const type = map.get(tx, ty);
        const i = map.index(tx, ty);
        const hsh = map.variant[i];
        const lx = (tx - startX) * TILE;
        const ly = (ty - startY) * TILE;
        if (type === TileType.Floor && map.decor[i] === 0) {
          const up = map.get(tx, ty - 1);
          const left = map.get(tx - 1, ty);
          const right = map.get(tx + 1, ty);
          // 房间放大 3 倍后按更稀疏的概率摆放（大房间里保持点缀感而不是堆满）；
          // 第 8 批 V2：墙根 / 墙边新增木箱、木桶、小神像、破损武器、棺材；开阔地新增石像、小祭坛；
          // 第 8 批 V3：装饰倾向随楼层主题变化——腐朽墓穴更多蘑菇 / 骷髅 / 棺材 / 藤蔓，熔岩深渊更多破损武器 / 符文
          if (up === TileType.Wall) {
            if (hsh % 97 === 0) this.drawCenteredTileSprite(g, sprites, 'decor_candles', lx, ly);
            else if (hsh % (theme === 2 ? 79 : 131) === 0) this.drawCenteredTileSprite(g, sprites, 'decor_skulls', lx, ly);
            else if (hsh % 197 === 0) this.drawCenteredTileSprite(g, sprites, 'decor_crate', lx, ly);
            else if (hsh % 211 === 0) this.drawCenteredTileSprite(g, sprites, 'decor_barrel', lx, ly);
            else if (hsh % 223 === 0) this.drawCenteredTileSprite(g, sprites, 'decor_idol', lx, ly);
            else if (hsh % (theme === 3 ? 151 : 229) === 0) this.drawCenteredTileSprite(g, sprites, 'decor_broken_weapon', lx, ly);
          } else if ((left === TileType.Wall || right === TileType.Wall) && hsh % 107 === 0) {
            this.drawCenteredTileSprite(g, sprites, 'decor_rubble', lx, ly);
          } else if ((left === TileType.Wall || right === TileType.Wall) && hsh % (theme === 2 ? 113 : 241) === 0) {
            this.drawCenteredTileSprite(g, sprites, 'decor_coffin', lx, ly);
          } else if (hsh % (theme === 2 ? 59 : 149) === 0) {
            this.drawCenteredTileSprite(g, sprites, 'decor_mushrooms', lx, ly);
          } else if (hsh % 251 === 0) {
            this.drawCenteredTileSprite(g, sprites, 'decor_statue', lx, ly);
          } else if (hsh % 181 === 0) {
            this.drawCenteredTileSprite(g, sprites, 'decor_altar', lx, ly);
          }
        } else if (type === TileType.Wall) {
          const below = map.get(tx, ty + 1);
          const face = below !== TileType.Wall && below !== TileType.Void;
          const wv = (hsh >> 5) & 31;
          if (face) {
            if (wv === 1 || (theme === 2 && wv === 6)) this.drawTileSpriteAt(g, sprites, 'decor_vines', lx, ly);
            else if (wv === 4) this.drawCenteredTileSprite(g, sprites, 'decor_chain', lx, ly);
            else if (wv === 7 || (theme === 3 && wv === 3)) this.drawCenteredTileSprite(g, sprites, 'decor_runes', lx, ly);
          } else if (wv === 5 && (hsh & 3) === 0) {
            // 吊灯：挂在侧面墙顶 / 墙角瓦片上（比藤蔓 / 铁链更稀疏，约 1/32 墙格）
            this.drawCenteredTileSprite(g, sprites, 'decor_chandelier', lx, ly);
          }
        }
      }
    }

    // 拱门门楣（第 8 批 V2）：左右侧墙（两张瓦片纵向排列）的门洞正上方若是墙面，盖一块拱圈叠层
    for (const room of world.dungeon.rooms) {
      for (const door of room.doors) {
        if (door.vertical) continue;
        let topTile = -1;
        let topTy = Infinity;
        for (const idx of door.tiles) {
          const ty2 = Math.floor(idx / map.width);
          if (ty2 < topTy) {
            topTy = ty2;
            topTile = idx;
          }
        }
        if (topTile < 0) continue;
        const ax = topTile % map.width;
        const ay = topTy - 1;
        if (ax < startX || ax >= startX + CHUNK_TILES || ay < startY || ay >= startY + CHUNK_TILES) continue;
        if (map.get(ax, ay) !== TileType.Wall) continue;
        this.drawTileSpriteAt(g, sprites, `door_${theme}_arch`, (ax - startX) * TILE, (ay - startY) * TILE);
      }
    }

    return canvas;
  }

  /**
   * 地面明暗分区（第 8 批 V2）：4×4 瓦片一区的低频哈希分出成片偏暗 / 偏亮区域，再叠加少量单格明暗，打散瓦片网格感。
   * 第 8 批 V3：房间带修饰（隐藏 / 诅咒 / 挑战 / 休息 / 传送，预留）时叠一层对应色调。
   */
  private floorTone(g: CanvasRenderingContext2D, world: IWorld, lx: number, ly: number, tx: number, ty: number, hash: number): void {
    const region = (((tx >> 2) * 374761393 + (ty >> 2) * 668265263) ^ 0x5bd1e995) >>> 0;
    const r = region % 100;
    if (r < 32) {
      g.fillStyle = 'rgba(6, 4, 14, 0.13)';
      g.fillRect(lx, ly, TILE, TILE);
    } else if (r >= 86) {
      g.fillStyle = 'rgba(210, 205, 235, 0.045)';
      g.fillRect(lx, ly, TILE, TILE);
    }
    const m = hash % 9;
    if (m === 0) {
      g.fillStyle = 'rgba(6, 4, 14, 0.10)';
      g.fillRect(lx, ly, TILE, TILE);
    } else if (m === 1) {
      g.fillStyle = 'rgba(210, 205, 235, 0.035)';
      g.fillRect(lx, ly, TILE, TILE);
    }
    const tint = motifTint(world.dungeon.roomAt(tx, ty)?.motif);
    if (tint) {
      g.fillStyle = tint;
      g.fillRect(lx, ly, TILE, TILE);
    }
  }

  // ----------------------------------------------------------
  // 门、交互物、拾取物
  // ----------------------------------------------------------

  private drawDoors(world: IWorld, camX: number, camY: number): void {
    const map = world.dungeon.tileMap;
    const theme = world.floor;
    const tx0 = Math.max(0, Math.floor(camX / TILE));
    const ty0 = Math.max(0, Math.floor(camY / TILE));
    const tx1 = Math.min(map.width - 1, Math.floor((camX + LOGICAL_W - 1) / TILE));
    const ty1 = Math.min(map.height - 1, Math.floor((camY + LOGICAL_H - 1) / TILE));

    for (const room of world.dungeon.rooms) {
      for (const door of room.doors) {
        const key = `door_${theme}_${door.vertical ? 'v' : 'h'}_${door.locked ? 'locked' : 'open'}`;
        for (let k = 0; k < door.tiles.length; k++) {
          const index = door.tiles[k];
          const tx = index % map.width;
          const ty = Math.floor(index / map.width);
          if (tx < tx0 || tx > tx1 || ty < ty0 || ty > ty1) continue;
          this.drawTileSpriteAt(this.ctx, world.sprites, key, tx * TILE, ty * TILE);
        }
      }
    }
  }

  private drawInteractables(world: IWorld): void {
    for (const it of world.interactables) {
      if (!world.fog.isVisibleAt(it.x, it.y)) continue;
      it.render(this.ctx, world);
    }
  }

  private drawPickups(world: IWorld, alpha: number): void {
    const elapsed = world.time.elapsed;
    const coinFrame = Math.floor(elapsed * 8) % 4;
    for (const p of world.pickups) {
      const rx = Math.round(p.px + (p.x - p.px) * alpha);
      const ry = Math.round(p.py + (p.y - p.py) * alpha);
      const bob = Math.sin(elapsed * 4 + p.id * 1.3) > 0 ? 0 : -1;
      let key: string;
      if (p.kind === 'gold') key = `pickup_coin#${coinFrame}`;
      else if (p.kind === 'heart') key = 'pickup_heart';
      else key = `item_${p.itemId ?? 'unknown'}`;
      world.sprites.draw(this.ctx, key, rx, ry + bob, { alpha: p.alpha });
    }
  }

  // ----------------------------------------------------------
  // 角色、武器、投射物
  // ----------------------------------------------------------

  private drawEntities(world: IWorld, alpha: number): void {
    const list = this.drawList;
    list.length = 0;
    list.push(world.player);

    const room = world.currentRoom;
    for (const e of world.enemies) {
      if (world.fog.isVisibleAt(e.x, e.y) || (room !== null && e.roomId === room.id)) list.push(e);
    }
    for (const a of world.allies) list.push(a);

    // 稳定插入排序：按脚底 y 排序
    for (let i = 1; i < list.length; i++) {
      const item = list[i];
      const key = item.y + item.hh;
      let j = i - 1;
      while (j >= 0 && list[j].y + list[j].hh > key) {
        list[j + 1] = list[j];
        j--;
      }
      list[j + 1] = item;
    }

    for (let i = 0; i < list.length; i++) {
      this.drawEntity(world, list[i], alpha);
    }
  }

  private drawEntity(world: IWorld, e: IEntity, alpha: number): void {
    const rx = Math.round(e.px + (e.x - e.px) * alpha);
    const ry = Math.round(e.py + (e.y - e.py) * alpha);
    const isPlayer = e === world.player;
    // 跳跃闪避：人物与武器离地 jumpHeight，影子留在地面并随高度缩小、变淡
    const jump = isPlayer ? world.player.jumpHeight : 0;
    const jr = Math.min(1, jump / 14);
    const sw = (isPlayer ? 18 : Math.max(6, e.hw * 2 + 2)) * (1 - 0.3 * jr);
    if (isPlayer) {
      PixelRenderer.shadow(this.ctx, rx, ry + e.hh, sw * 1.45, 0.14 * (1 - 0.4 * jr));
      PixelRenderer.shadow(this.ctx, rx, ry + e.hh, sw, 0.34 * (1 - 0.35 * jr));
    } else {
      PixelRenderer.shadow(this.ctx, rx, ry + e.hh, sw);
    }

    if (e.render) {
      e.render(this.ctx, world);
      return;
    }

    // 剑气斩蓄力指示：人物周围的光环 + 顺时针进度弧（蓄满变金色并多一圈）
    if (e === world.player && world.player.charging) {
      const t = Math.max(0, Math.min(1, world.player.chargeTime / SWORD_WAVE_MAX_CHARGE));
      const col = t >= 1 ? '#ffd24a' : t >= 0.6 ? '#ffe9a0' : '#8ee8d0';
      const cr = 12 + Math.round(t * 8);
      PixelRenderer.circle(this.ctx, rx, ry, cr, col, false);
      PixelRenderer.arc(this.ctx, rx, ry, cr + 2, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.03, t), col, 2);
      if (t >= 1) PixelRenderer.circle(this.ctx, rx, ry, cr + 4, '#fff0a0', false);
    }

    // 受击无敌反馈：无敌期间 8Hz 闪烁；刚受伤的 0.3 秒脚下红色脉冲环
    const blink = isPlayer ? invulnBlinkAlpha(world.player, world.time.elapsed) : 1;
    if (isPlayer) {
      const hr = hurtRing(world.player);
      if (hr) {
        this.ctx.globalAlpha = hr.alpha;
        PixelRenderer.circle(this.ctx, rx, ry + e.hh - 2, Math.round(hr.radius), PLAYER_HURT_FLASH, false);
        this.ctx.globalAlpha = 1;
      }
    }

    // 能量护盾罩（第 8 批 V6）：有护盾层数时人物周围浮现青色脉动光环
    if (isPlayer && world.player.shield > 0 && !world.player.dead) {
      const pulse = Math.sin(world.time.elapsed * 5);
      this.ctx.globalAlpha = 0.55 + 0.2 * pulse;
      PixelRenderer.circle(this.ctx, rx, ry - jump, Math.round(17 + pulse * 1.5), '#73a9f2', false);
      this.ctx.globalAlpha = 1;
    }

    // 玩家使用三向高清精灵表：攻击 / 施法 / 攻击姿态时朝瞄准方向，其余跟随移动方向
    let flipX = Math.cos(e.facing) < 0;
    let sheet = e.sprite;
    let pDir: ViewDir = 'down';
    if (e === world.player) {
      const p = world.player;
      const attacking = p.attackPose > 0 || ((p.anim.name === 'attack' || p.anim.name === 'cast') && !p.anim.done);
      pDir = playerViewDir(p, attacking);
      const view = playerSheet(pDir);
      sheet = view.sheet;
      flipX = view.flipX;
    }

    // 玩家闪避时在身后留两道残影（高度略低于当前腾空高度，形成上跃的轨迹）
    if (e === world.player && world.player.dodgeTime > 0) {
      const dx = world.player.dodgeDirX;
      const dy = world.player.dodgeDirY;
      for (let k = 2; k >= 1; k--) {
        world.sprites.drawAnim(this.ctx, sheet, e.anim, Math.round(rx - dx * k * 9), Math.round(ry - jump * 0.5 - dy * k * 9 + e.hh), {
          flipX,
          alpha: k === 1 ? 0.35 : 0.18,
        });
      }
    }

    const gy = Math.round(ry - jump) + e.hh;
    world.sprites.drawAnim(this.ctx, sheet, e.anim, rx, gy, {
      flipX,
      alpha: e.alpha * blink,
      flash: hurtFlashColor(isPlayer, e.flash),
    });
    // 装备外观（第 8 批 V4）：在人物之上叠画肩甲 / 胸口稀有度宝石 / 靴口染色 / 手部坠饰（随无敌闪烁一起变淡）
    if (isPlayer) {
      const gear = playerGearRects(world.player, pDir);
      this.ctx.globalAlpha = e.alpha * blink;
      for (let k = 0; k < gear.count; k++) {
        const r = gear.rects[k];
        this.ctx.fillStyle = r.color;
        this.ctx.fillRect(rx + r.dx, gy + r.dy, r.w, r.h);
      }
      this.ctx.globalAlpha = 1;
    }
  }

  /** 2D 回退路径的手持武器绘制：wpnw_* 24×24 世界武器 + 握柄上的手部像素；分身后 / 身前两遍 */
  private drawWeapon(world: IWorld, alpha: number, frontPass: boolean): void {
    const player = world.player;
    const rx = Math.round(player.px + (player.x - player.px) * alpha);
    const ry = Math.round(player.py + (player.y - player.py) * alpha);
    const pose = computeWeaponPose(world, rx, ry - (player.jumpHeight || 0));
    if (!pose) return;
    if (pose.behind === frontPass) return;
    const sprites = world.sprites;
    const ctx = this.ctx;
    if (pose.swinging && (pose.kind === 'shortsword' || pose.kind === 'longsword' || pose.kind === 'greatsword')) {
      const trailColor = pose.kind === 'longsword' || pose.kind === 'greatsword' ? '#ffe9a0' : '#b9dcff';
      sprites.draw(ctx, pose.key, pose.gripX, pose.gripY, { rotation: pose.rotation - 0.5, alpha: 0.45, flash: trailColor });
      sprites.draw(ctx, pose.key, pose.gripX, pose.gripY, { rotation: pose.rotation - 1.0, alpha: 0.22, flash: trailColor });
    }
    // 武器与手随无敌闪烁一起变淡
    ctx.globalAlpha = player.alpha * invulnBlinkAlpha(player, world.time.elapsed);
    sprites.draw(ctx, pose.key, pose.gripX, pose.gripY, { rotation: pose.rotation });
    // 手（握在握柄上，画在武器之上）
    drawHand2D(ctx, pose.handX, pose.handY);
    if (pose.twoHanded) drawHand2D(ctx, pose.offX, pose.offY);
    ctx.globalAlpha = 1;
  }

  private drawProjectiles(world: IWorld, alpha: number): void {
    const ctx = this.ctx;
    for (const p of world.projectiles) {
      const rx = Math.round(p.px + (p.x - p.px) * alpha);
      const ry = Math.round(p.py + (p.y - p.py) * alpha);
      const scale = Math.max(1, Math.round(p.scale));
      // 高速弹道拖尾：弹体后方一条由亮到暗的像素短线（箭矢最长，法球 / 火球次之）
      const streak = STREAK_LEN[p.sprite] ?? 0;
      if (streak > 0) {
        const col = STREAK_COLORS[p.sprite] ?? '#ffffff';
        const c = Math.cos(p.facing);
        const sn = Math.sin(p.facing);
        for (let k = 1; k <= streak; k++) {
          const d = p.radius + (scale - 1) * 2 + k;
          ctx.globalAlpha = (1 - k / (streak + 1)) * p.alpha;
          ctx.fillStyle = k === 1 ? '#ffffff' : col;
          ctx.fillRect(Math.round(rx - c * d), Math.round(ry - sn * d), 1, 1);
        }
        ctx.globalAlpha = 1;
      }
      world.sprites.draw(ctx, p.sprite, rx, ry, { rotation: p.facing, alpha: p.alpha, scale });
    }
  }

  // ----------------------------------------------------------
  // 迷雾
  // ----------------------------------------------------------

  private drawFog(world: IWorld, camX: number, camY: number): void {
    const fog = world.fog;
    const state = fog.state;
    const fw = fog.width;
    const fh = fog.height;
    const tx0 = Math.floor(camX / TILE);
    const ty0 = Math.floor(camY / TILE);
    const tx1 = Math.floor((camX + LOGICAL_W - 1) / TILE);
    const ty1 = Math.floor((camY + LOGICAL_H - 1) / TILE);
    const ctx = this.ctx;

    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        let st: number = Fog.None;
        if (tx >= 0 && ty >= 0 && tx < fw && ty < fh) st = state[ty * fw + tx];
        if (st === Fog.Visible) continue;
        const sx = tx * TILE - camX;
        const sy = ty * TILE - camY;
        ctx.fillStyle = '#000000';
        ctx.globalAlpha = st === Fog.None ? 1 : 0.55;
        ctx.fillRect(sx, sy, TILE, TILE);
      }
    }
    ctx.globalAlpha = 1;
  }

  // ----------------------------------------------------------
  // 内部辅助
  // ----------------------------------------------------------

  private drawTileSpriteAt(
    ctx: CanvasRenderingContext2D,
    sprites: IWorld['sprites'],
    key: string,
    x: number,
    y: number,
  ): void {
    const f = sprites.get(key);
    sprites.draw(ctx, key, x + f.ax, y + f.ay);
  }

  /** 装饰等小于一格的贴图在瓦片内居中。 */
  private drawCenteredTileSprite(
    ctx: CanvasRenderingContext2D,
    sprites: IWorld['sprites'],
    key: string,
    x: number,
    y: number,
  ): void {
    const f = sprites.get(key);
    const px = x + ((TILE - f.w) >> 1) + f.ax;
    const py = y + ((TILE - f.h) >> 1) + f.ay;
    sprites.draw(ctx, key, px, py);
  }

  /** 火把挂在墙面上：水平居中、底边对齐瓦片底部。 */
  private drawTorch(
    sprites: IWorld['sprites'],
    key: string,
    x: number,
    y: number,
  ): void {
    const f = sprites.get(key);
    const px = x + ((TILE - f.w) >> 1) + f.ax;
    const py = y + TILE - 1 - f.h + f.ay;
    sprites.draw(this.ctx, key, px, py);
  }
}
