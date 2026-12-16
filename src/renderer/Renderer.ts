/**
 * 世界渲染器：内部维护 640×360 的逻辑画布，所有内容先画在逻辑画布上，
 * present() 时再整数倍放大到显示画布。
 *
 * 瓦片按 8×8 瓦片（128×128 像素）分块缓存，最多 64 块；换地牢或换层时清空。
 * 渲染循环内不创建临时对象：实体排序使用复用的数组与稳定的插入排序。
 */
import type { IEntity, IRenderer, IWorld } from '../core/contracts';
import { Fog, LOGICAL_H, LOGICAL_W, SWORD_WAVE_MAX_CHARGE, TILE, TileType } from '../core/contracts';
import { PixelRenderer } from './PixelRenderer';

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
/** 环境暗度（0..1）：整屏蒙上的夜色，由光源挖空 */
const AMBIENT_DARK = 0.46;
/** 玩家自身的光照半径（逻辑像素） */
const PLAYER_LIGHT_RADIUS = 78;
/** 火把的光照半径（逻辑像素） */
const TORCH_LIGHT_RADIUS = 46;
/** 漂浮尘埃粒子数量 */
const DUST_COUNT = 22;
const CHUNK_TILES = 8;
const CHUNK_PX = CHUNK_TILES * TILE;
const MAX_CHUNKS = 64;
/** 近战攻击时武器扫动的总弧度。 */
const ATTACK_SWING_ARC = Math.PI * 0.9;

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
    this.displayCanvas.style.width = `${(LOGICAL_W * scale) / dpr}px`;
    this.displayCanvas.style.height = `${(LOGICAL_H * scale) / dpr}px`;

    this.ctx.imageSmoothingEnabled = false;
    this.displayCtx.imageSmoothingEnabled = false;
  }

  present(): void {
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
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
  }

  renderWorld(world: IWorld, alpha: number): void {
    const ctx = this.ctx;
    this.clear('#000000');

    const camX = Math.round(world.camera.x);
    const camY = Math.round(world.camera.y);

    if (world.dungeon !== this.lastDungeon || world.floor !== this.lastFloor) {
      this.chunks.clear();
      this.lastDungeon = world.dungeon;
      this.lastFloor = world.floor;
    }

    ctx.save();
    ctx.translate(-camX, -camY);

    this.drawTiles(world, camX, camY);
    this.drawDoors(world, camX, camY);
    this.drawInteractables(world);
    this.drawPickups(world, alpha);
    this.drawEntities(world, alpha);
    this.drawWeapon(world, alpha);
    this.drawProjectiles(world, alpha);

    ctx.restore();
    // 特效系统按"屏幕坐标 = 世界坐标 − 相机左上角"绘制（见 IFxSystem.render 的约定），
    // 所以必须在还原平移之后、以未平移的上下文调用。
    world.fx.render(ctx, camX, camY);
    this.drawFog(world, camX, camY);
    // 动态光照（玩家与火把周围的局部照明）与漂浮尘埃
    this.drawLighting(world, camX, camY);
    this.drawDust(ctx, world.time.elapsed);
  }

  /**
   * 动态光照：把整屏压暗成"地牢夜色"，再用 destination-out 把玩家、火把、传送门周围挖亮。
   * 光源画在 160×90 的低分辨率画布上再按 4 倍最近邻放大，得到像素风的光照衰减。
   */
  private drawLighting(world: IWorld, camX: number, camY: number): void {
    const lc = this.lightCtx;
    if (!lc) return;
    lc.globalCompositeOperation = 'source-over';
    lc.globalAlpha = 1;
    lc.clearRect(0, 0, LIGHT_W, LIGHT_H);
    lc.fillStyle = `rgba(8, 6, 20, ${AMBIENT_DARK})`;
    lc.fillRect(0, 0, LIGHT_W, LIGHT_H);
    lc.globalCompositeOperation = 'destination-out';

    const t = world.time.elapsed;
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
    cut(pSX, pSY, pr, 0.96);

    // 视野内的火把（轻微摇曳）
    const map = world.dungeon.tileMap;
    const tx0 = Math.max(0, Math.floor(camX / TILE));
    const ty0 = Math.max(0, Math.floor(camY / TILE));
    const tx1 = Math.min(map.width - 1, Math.floor((camX + LOGICAL_W - 1) / TILE));
    const ty1 = Math.min(map.height - 1, Math.floor((camY + LOGICAL_H - 1) / TILE));
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        if (map.decor[map.index(tx, ty)] !== TORCH_DECOR) continue;
        if (map.get(tx, ty) !== TileType.Wall) continue;
        if (!world.fog.isVisible(tx, ty)) continue;
        const flicker = 1 + Math.sin(t * 11 + tx * 2.3 + ty * 1.7) * 0.08 + Math.sin(t * 23 + tx) * 0.04;
        cut(tx * TILE + 8 - camX, ty * TILE + 10 - camY, TORCH_LIGHT_RADIUS * flicker, 0.9);
      }
    }

    // 传送门（紫色微光）
    for (const it of world.interactables) {
      if (!('targetFloor' in it)) continue;
      if (!world.fog.isVisibleAt(it.x, it.y)) continue;
      cut(it.x - camX, it.y - camY, 46 + Math.sin(t * 5) * 4, 0.85);
    }

    lc.globalCompositeOperation = 'source-over';
    const ctx = this.ctx;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.lightCanvas, 0, 0, LOGICAL_W, LOGICAL_H);
    ctx.imageSmoothingEnabled = false;
  }

  /** 漂浮在画面上的细小尘埃：低成本的环境动画（纯屏幕空间，确定性轨迹） */
  private drawDust(ctx: CanvasRenderingContext2D, t: number): void {
    const prev = ctx.globalAlpha;
    ctx.fillStyle = '#b9b7c4';
    for (let i = 0; i < DUST_COUNT; i++) {
      const seed = i * 127.1 + 43.7;
      const sp = 3 + ((i * 37) % 5);
      const x = (((seed * 61.3 + t * sp) % LOGICAL_W) + LOGICAL_W) % LOGICAL_W;
      const y = (((seed * 23.9 + t * (sp * 0.45) + Math.sin(t * 0.7 + i) * 6) % LOGICAL_H) + LOGICAL_H) % LOGICAL_H;
      const a = 0.18 + 0.2 * (0.5 + 0.5 * Math.sin(t * 1.6 + i * 1.9));
      ctx.globalAlpha = a;
      ctx.fillRect(Math.round(x), Math.round(y), 1, 1);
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
        const key = cy * 1024 + cx;
        let chunk = this.chunks.get(key);
        if (!chunk) {
          chunk = this.buildChunk(world, cx, cy);
          if (this.chunks.size >= MAX_CHUNKS) {
            const oldest = this.chunks.keys().next();
            if (!oldest.done) this.chunks.delete(oldest.value);
          }
          this.chunks.set(key, chunk);
        } else {
          // LRU：命中后移到末尾
          this.chunks.delete(key);
          this.chunks.set(key, chunk);
        }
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
        const variant = map.variant[i] & 3;
        const lx = (tx - startX) * TILE;
        const ly = (ty - startY) * TILE;
        const floorKey = `floor_${theme}_${variant}`;

        switch (type) {
          case TileType.Floor:
            this.drawTileSpriteAt(g, sprites, floorKey, lx, ly);
            break;
          case TileType.Wall: {
            const below = map.get(tx, ty + 1);
            const face = below !== TileType.Wall && below !== TileType.Void;
            this.drawTileSpriteAt(g, sprites, `wall_${theme}_${face ? 'face' : 'top'}`, lx, ly);
            break;
          }
          case TileType.Pillar:
            this.drawTileSpriteAt(g, sprites, floorKey, lx, ly);
            this.drawTileSpriteAt(g, sprites, `pillar_${theme}`, lx, ly);
            break;
          case TileType.Pit:
            this.drawTileSpriteAt(g, sprites, `pit_${theme}`, lx, ly);
            break;
          case TileType.Door:
          case TileType.DoorLocked:
            // 门瓦片先画地板，门本身在动态图层绘制
            this.drawTileSpriteAt(g, sprites, floorKey, lx, ly);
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
      }
    }

    return canvas;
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

    PixelRenderer.shadow(this.ctx, rx, ry + e.hh, Math.max(6, e.hw * 2 + 2));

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

    // 玩家闪避时在身后留两道残影
    const flipX = Math.cos(e.facing) < 0;
    if (e === world.player && world.player.dodgeTime > 0) {
      const dx = world.player.dodgeDirX;
      const dy = world.player.dodgeDirY;
      for (let k = 2; k >= 1; k--) {
        world.sprites.drawAnim(this.ctx, e.sprite, e.anim, Math.round(rx - dx * k * 9), Math.round(ry - dy * k * 9 + e.hh), {
          flipX,
          alpha: k === 1 ? 0.35 : 0.18,
        });
      }
    }

    world.sprites.drawAnim(this.ctx, e.sprite, e.anim, rx, ry + e.hh, {
      flipX,
      alpha: e.alpha,
      flash: e.flash > 0 ? '#ffffff' : undefined,
    });
  }

  private drawWeapon(world: IWorld, alpha: number): void {
    const player = world.player;
    const weapon = player.weapon;
    if (!weapon || !weapon.kind) return;

    const rx = Math.round(player.px + (player.x - player.px) * alpha);
    const ry = Math.round(player.py + (player.y - player.py) * alpha);
    // 朝向：按住攻击或刚攻击完时朝瞄准方向（与实际攻击方向一致）；
    // 否则跟随人物方向——移动时上/下/左/右都会带动武器转向，站定时朝鼠标瞄准方向。
    const input = world.input;
    const holdingAttack = !!(input && input.state && input.state.attack);
    const aim = holdingAttack || player.attackPose > 0 ? player.aimAngle : player.weaponAngle;

    let rotation = aim;
    if (player.anim.name === 'attack' && !player.anim.done) {
      const def = world.sprites.animDef('player', 'attack');
      if (def && def.frames.length > 0 && def.fps > 0) {
        const duration = def.frames.length / def.fps;
        const progress = Math.max(0, Math.min(1, player.anim.t / duration));
        rotation = aim + (progress - 0.5) * ATTACK_SWING_ARC;
      }
    }

    const wx = Math.round(rx + Math.cos(aim) * 7);
    const wy = Math.round(ry + Math.sin(aim) * 7);
    const key = `wpn_${weapon.kind}`;

    // 近战挥砍时在身后留两道淡色武器残影，形成挥舞拖尾（短剑冰蓝、长剑金）
    if (player.anim.name === 'attack' && !player.anim.done && (weapon.kind === 'shortsword' || weapon.kind === 'longsword')) {
      const trailColor = weapon.kind === 'longsword' ? '#ffe9a0' : '#b9dcff';
      world.sprites.draw(this.ctx, key, wx, wy, { rotation: rotation - 0.42, alpha: 0.42, flash: trailColor });
      world.sprites.draw(this.ctx, key, wx, wy, { rotation: rotation - 0.84, alpha: 0.2, flash: trailColor });
    }

    world.sprites.draw(this.ctx, key, wx, wy, { rotation });
  }

  private drawProjectiles(world: IWorld, alpha: number): void {
    for (const p of world.projectiles) {
      const rx = Math.round(p.px + (p.x - p.px) * alpha);
      const ry = Math.round(p.py + (p.y - p.py) * alpha);
      world.sprites.draw(this.ctx, p.sprite, rx, ry, { rotation: p.facing, alpha: p.alpha, scale: Math.max(1, Math.round(p.scale)) });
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
