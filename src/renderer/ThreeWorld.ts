/**
 * Three.js 世界渲染层（2D 俯视像素风）。
 *
 * 采用正交相机 + 逻辑坐标（640×360 单位）渲染游戏世界：
 *   - 静态地形：按 8×8 瓦片分块，用 CanvasTexture + 单个平面网格批量绘制（每块 1 次 draw call）
 *   - 门 / 交互物 / 拾取物 / 角色 / 武器 / 投射物：对象池化的 THREE.Sprite（NearestFilter 纹理）
 *   - 粒子、刀光、连锁闪电：THREE.Points 像素点云（1px / 2px 两层，顶点色）
 *   - 飘字：PixelFont 二值化位图 → CanvasTexture 精灵
 *   - 圆环、技能预警：精灵 / 面片
 *   - 动态光照与迷雾：160×90 低分辨率 CanvasTexture 面片（最近邻放大，保持像素块状衰减）
 *   - 漂浮尘埃：THREE.Points
 *
 * 坐标约定：逻辑坐标 y 向下；场景坐标 y 向上（sceneY = LOGICAL_H − logicalY），
 * 相机固定在 (camX + 320, 180, 100) 俯视 XY 平面。
 * UI 仍由独立的 2D 画布绘制（见 Renderer），这里只负责世界画面。
 */
import * as THREE from 'three';
import { Fog, LOGICAL_H, LOGICAL_W, TILE, TileType } from '../core/contracts';
import type { AnimState, IEntity, IInteractable, IProjectile, ISpriteManager, IWorld, SpriteFrame, ViewDir } from '../core/contracts';
import { FxSystem } from '../systems/FxSystem';
import type { FxSink } from '../systems/FxSystem';
import { Palette } from './Palette';
import { PixelFont } from './PixelFont';
import { playerSheet, playerViewDir } from './playerView';
import { computeWeaponPose, HAND_COLORS, HAND_PATTERN } from './weaponView';
import { ELITE_RING_COLOR, ELITE_SCALE, eliteRingRadius, eliteTint, hurtFlashColor, hurtRing, invulnBlinkAlpha, PLAYER_HURT_FLASH } from './feedback';
import { playerGearRects } from './playerGear';
import { pickFloorVariant } from './sprites/tileSprites';
import { floorTheme, sampleDust } from './floorTheme';
import { capsFor, effectiveQuality } from '../core/quality';
import type { DustSample } from './floorTheme';
import type { GlowLight } from './Renderer';

const TORCH_DECOR = 20;
const DUST_COUNT = 22;
const FogNone = Fog.None;
const FogVisible = Fog.Visible;

/** 颜色字符串 → 线性空间分量缓存（避免每帧重复解析） */
const colorCache = new Map<string, [number, number, number]>();

function linearColor(hex: string): [number, number, number] {
  let c = colorCache.get(hex);
  if (!c) {
    const col = new THREE.Color();
    col.set(hex);
    c = [col.r, col.g, col.b];
    colorCache.set(hex, c);
  }
  return c;
}

interface PoolSprite {
  sprite: THREE.Sprite;
  mat: THREE.SpriteMaterial;
  /** 上次绑定的贴图：只有贴图变化时才置 material.needsUpdate，避免每帧触发着色器重编译 */
  lastMap: THREE.Texture | null;
}

/** 像素点云批次：固定容量 Float32Array，每帧重置计数并提交 */
class PointBatch {
  readonly points: THREE.Points;
  private readonly pos: Float32Array;
  private readonly col: Float32Array;
  private readonly posAttr: THREE.BufferAttribute;
  private readonly colAttr: THREE.BufferAttribute;
  private readonly max: number;
  count = 0;

  constructor(max: number, sizePx: number, z: number) {
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    const geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.pos, 3);
    this.colAttr = new THREE.BufferAttribute(this.col, 3);
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    this.colAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.posAttr);
    geo.setAttribute('color', this.colAttr);
    geo.setDrawRange(0, 0);
    const mat = new THREE.PointsMaterial({
      size: sizePx,
      sizeAttenuation: false,
      vertexColors: true,
      depthTest: false,
      depthWrite: false,
      transparent: false,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.points.position.z = z;
    this.points.renderOrder = 0;
  }

  reset(): void {
    this.count = 0;
  }

  /** 添加一个像素点（scene 坐标） */
  push(sx: number, sy: number, color: string): void {
    if (this.count >= this.max) return;
    const i = this.count * 3;
    this.pos[i] = sx;
    this.pos[i + 1] = sy;
    this.pos[i + 2] = 0;
    const c = linearColor(color);
    this.col[i] = c[0];
    this.col[i + 1] = c[1];
    this.col[i + 2] = c[2];
    this.count++;
  }

  setSize(px: number): void {
    (this.points.material as THREE.PointsMaterial).size = px;
  }

  commit(): void {
    this.posAttr.needsUpdate = true;
    this.colAttr.needsUpdate = true;
    this.points.geometry.setDrawRange(0, this.count);
    this.points.visible = this.count > 0;
  }
}

/** 极简渲染目标：让 ThreeWorld 自己同时充当 FxSink 与精灵池调用者 */
export class ThreeWorld implements FxSink {
  readonly glCanvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.OrthographicCamera;

  /** 每个逻辑像素对应的设备像素（= UI 画布放大倍数，用于点云大小） */
  private pixelScale = 2;

  // ---- 纹理 ----
  private readonly frameTextures = new Map<string, THREE.Texture>();
  private readonly textTextures = new Map<string, THREE.Texture>();
  private whiteTex: THREE.CanvasTexture;
  private discTex: THREE.CanvasTexture;
  private ringTex: THREE.CanvasTexture;
  private trapTex: THREE.CanvasTexture[] = [];
  private handTex: THREE.CanvasTexture;
  private glowTex: THREE.CanvasTexture;
  /** 加法混合辉光池（画在光照层之上，z = 320、renderOrder = 12） */
  private readonly glowPool: PoolSprite[] = [];
  private glowUsed = 0;

  // ---- 分块地形 ----
  private readonly chunkMeshes = new Map<number, { mesh: THREE.Mesh; tex: THREE.CanvasTexture }>();
  private readonly chunkGeo = new THREE.PlaneGeometry(1, 1);
  private chunkSource: ((cx: number, cy: number) => HTMLCanvasElement) | null = null;
  private chunkPx = 128;
  private chunkTiles = 8;

  // ---- 精灵池 ----
  private readonly pool: PoolSprite[] = [];
  private used = 0;

  // ---- 点云 ----
  private readonly fxDots: PointBatch; // 特效像素（刀光、粒子、闪电）
  private readonly fxBig: PointBatch; // 2×2 特效像素
  private readonly worldDots: PointBatch; // 世界层像素（蓄力弧、弹道拖尾）
  private readonly worldBig: PointBatch;
  private dust: THREE.Points | null = null;
  private dustPos: Float32Array | null = null;
  private dustCol: Float32Array | null = null;

  // ---- 覆盖层 ----
  private readonly lightMesh: THREE.Mesh;
  private readonly lightTex: THREE.CanvasTexture;
  private readonly fogMesh: THREE.Mesh;
  private readonly fogTex: THREE.CanvasTexture;
  private readonly fogCanvas: HTMLCanvasElement;
  private readonly fogCtx: CanvasRenderingContext2D | null;
  private currentWorld: IWorld | null = null;
  private camX = 0;
  private camY = 0;

  constructor() {
    this.glCanvas = document.createElement('canvas');
    // 先自行探测 WebGL 上下文：THREE.WebGLRenderer 在创建失败时会向控制台输出 3 条 console.error；
    // 无 WebGL 的环境应由 Renderer 静默回退到 Canvas2D，而不是在控制台留下报错。
    let gl: WebGL2RenderingContext | WebGLRenderingContext | null = null;
    try {
      gl = this.glCanvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
      if (!gl) gl = this.glCanvas.getContext('webgl', { antialias: false, alpha: false });
    } catch {
      gl = null;
    }
    if (!gl) throw new Error('WebGL 不可用');
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.glCanvas,
      context: gl,
      antialias: false,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(1);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setClearColor(0x000000, 1);
    this.renderer.autoClear = true;

    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-LOGICAL_W / 2, LOGICAL_W / 2, LOGICAL_H / 2, -LOGICAL_H / 2, 1, 2000);
    this.camera.position.set(LOGICAL_W / 2, LOGICAL_H / 2, 100);
    this.scene.add(this.camera);

    // 基础纹理
    this.whiteTex = this.makeCanvasTexture(2, 2, (g) => {
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, 2, 2);
    });
    this.discTex = this.makeCanvasTexture(48, 48, (g) => {
      g.fillStyle = '#ffffff';
      for (let dy = -22; dy <= 22; dy++) {
        const half = Math.round(Math.sqrt(Math.max(0, 22 * 22 - dy * dy)));
        g.fillRect(24 - half, 24 + dy, half * 2 + 1, 1);
      }
    });
    this.ringTex = this.makeCanvasTexture(64, 64, (g) => {
      g.fillStyle = '#ffffff';
      // 像素圆环：半径 28，2px 厚（精灵缩小时 1px 环会被最近邻采样大量丢弃，2px 才能保持清晰可见）
      for (let dy = -28; dy <= 28; dy++) {
        const half = Math.round(Math.sqrt(Math.max(0, 28 * 28 - dy * dy)));
        g.fillRect(32 - half, 32 + dy, 2, 1);
        g.fillRect(32 + half - 1, 32 + dy, 2, 1);
      }
    });
    // 地刺陷阱三种外观（常态 / 预警闪烁 / 出刺），16×16 居中
    this.trapTex = [0, 1, 2].map((phase) =>
      this.makeCanvasTexture(16, 16, (g) => {
        const cx = 8;
        const cy = 8;
        g.fillStyle = Palette.gray1;
        g.fillRect(cx - 7, cy - 5, 14, 10);
        g.fillStyle = Palette.gray2;
        g.fillRect(cx - 6, cy - 4, 12, 1);
        const hole = phase === 2 ? Palette.ink : phase === 1 ? Palette.red3 : Palette.ink;
        const xs = [-4, 0, 4];
        const ys = [-2, 2];
        for (const x of xs) {
          for (const y of ys) {
            const hx = cx + x - 1;
            const hy = cy + y - 1;
            if (phase === 2) {
              g.fillStyle = Palette.white;
              g.fillRect(hx, hy - 1, 2, 1);
              g.fillStyle = Palette.gray4;
              g.fillRect(hx, hy, 2, 1);
              g.fillStyle = Palette.gray2;
              g.fillRect(hx, hy + 1, 2, 1);
            } else {
              g.fillStyle = hole;
              g.fillRect(hx, hy, 2, 2);
            }
          }
        }
      }),
    );

    // 握住武器的手（4×4 像素：皮肤 + 深色描边）
    this.handTex = this.makeCanvasTexture(4, 4, (g) => {
      for (let r = 0; r < HAND_PATTERN.length; r++) {
        for (let c = 0; c < HAND_PATTERN[r].length; c++) {
          const ch = HAND_PATTERN[r][c];
          if (ch === '.') continue;
          g.fillStyle = HAND_COLORS[ch];
          g.fillRect(c, r, 1, 1);
        }
      }
    });
    // 辉光贴图：中心白、向外衰减的柔和光晕（加法混合后成为暖色 / 魔法光）
    this.glowTex = this.makeCanvasTexture(64, 64, (g) => {
      const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      grad.addColorStop(0, 'rgba(255,255,255,1)');
      grad.addColorStop(0.4, 'rgba(255,255,255,0.5)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, 64, 64);
    });

    // 光照覆盖层（160×90 CanvasTexture 每帧更新）
    this.lightTex = new THREE.CanvasTexture(document.createElement('canvas'));
    this.lightTex.magFilter = THREE.NearestFilter;
    this.lightTex.minFilter = THREE.NearestFilter;
    this.lightTex.generateMipmaps = false;
    this.lightTex.colorSpace = THREE.SRGBColorSpace;
    this.lightMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(LOGICAL_W, LOGICAL_H),
      new THREE.MeshBasicMaterial({ map: this.lightTex, transparent: true, depthTest: false, depthWrite: false }),
    );
    this.lightMesh.position.set(0, 0, 200);
    this.lightMesh.renderOrder = 10;
    this.scene.add(this.lightMesh);

    // 迷雾覆盖层（160×90，按瓦片填充）
    this.fogCanvas = document.createElement('canvas');
    this.fogCanvas.width = LOGICAL_W / 4;
    this.fogCanvas.height = LOGICAL_H / 4;
    this.fogCtx = this.fogCanvas.getContext('2d');
    this.fogTex = new THREE.CanvasTexture(this.fogCanvas);
    this.fogTex.magFilter = THREE.NearestFilter;
    this.fogTex.minFilter = THREE.NearestFilter;
    this.fogTex.generateMipmaps = false;
    this.fogTex.colorSpace = THREE.SRGBColorSpace;
    this.fogMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(LOGICAL_W, LOGICAL_H),
      new THREE.MeshBasicMaterial({ map: this.fogTex, transparent: true, depthTest: false, depthWrite: false }),
    );
    this.fogMesh.position.set(0, 0, 150);
    this.fogMesh.renderOrder = 9;
    this.scene.add(this.fogMesh);

    // 点云
    this.fxDots = new PointBatch(3600, 2, 80);
    this.fxBig = new PointBatch(2200, 4, 81);
    this.worldDots = new PointBatch(900, 2, 65);
    this.worldBig = new PointBatch(600, 4, 66);
    this.scene.add(this.worldDots.points, this.worldBig.points);
    this.scene.add(this.fxDots.points, this.fxBig.points);
    // 屏幕空间覆盖层（光照 / 迷雾）挂在相机下，使用相对相机中心的局部坐标（尘埃在 initDust 中挂入）
    this.camera.add(this.lightMesh, this.fogMesh);

    // 漂浮尘埃（屏幕空间）
    this.initDust();
  }

  private makeCanvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d');
    if (g) {
      g.imageSmoothingEnabled = false;
      draw(g);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private initDust(): void {
    const geo = new THREE.BufferGeometry();
    this.dustPos = new Float32Array(DUST_COUNT * 3);
    this.dustCol = new Float32Array(DUST_COUNT * 3);
    const pa = new THREE.BufferAttribute(this.dustPos, 3);
    const ca = new THREE.BufferAttribute(this.dustCol, 3);
    pa.setUsage(THREE.DynamicDrawUsage);
    ca.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', pa);
    geo.setAttribute('color', ca);
    const mat = new THREE.PointsMaterial({ size: 2, sizeAttenuation: false, vertexColors: true, depthTest: false, depthWrite: false, transparent: true });
    this.dust = new THREE.Points(geo, mat);
    this.dust.frustumCulled = false;
    this.dust.position.set(0, 0, 210);
    this.camera.add(this.dust);
  }

  // ============================================================
  // 尺寸 / 分块
  // ============================================================

  setPixelScale(scale: number): void {
    this.pixelScale = Math.max(1, scale);
    this.fxDots.setSize(this.pixelScale);
    this.fxBig.setSize(this.pixelScale * 2);
    this.worldDots.setSize(this.pixelScale);
    this.worldBig.setSize(this.pixelScale * 2);
    if (this.dust) (this.dust.material as THREE.PointsMaterial).size = this.pixelScale;
  }

  setSize(w: number, h: number): void {
    this.renderer.setSize(w, h, false);
  }

  setChunkSource(fn: (cx: number, cy: number) => HTMLCanvasElement, chunkPx: number, chunkTiles: number): void {
    this.chunkSource = fn;
    this.chunkPx = chunkPx;
    this.chunkTiles = chunkTiles;
  }

  /** 释放单个分块（Renderer 的 LRU 淘汰时调用） */
  dropChunk(key: number): void {
    const entry = this.chunkMeshes.get(key);
    if (!entry) return;
    this.scene.remove(entry.mesh);
    (entry.mesh.material as THREE.MeshBasicMaterial).dispose();
    entry.tex.dispose();
    this.chunkMeshes.delete(key);
  }

  clearChunks(): void {
    for (const entry of this.chunkMeshes.values()) {
      this.scene.remove(entry.mesh);
      (entry.mesh.material as THREE.MeshBasicMaterial).dispose();
      entry.tex.dispose();
    }
    this.chunkMeshes.clear();
  }

  private syncChunks(world: IWorld, camX: number, camY: number): void {
    if (!this.chunkSource) return;
    const map = world.dungeon.tileMap;
    const cx0 = Math.floor(Math.max(0, camX) / this.chunkPx);
    const cy0 = Math.floor(Math.max(0, camY) / this.chunkPx);
    const cx1 = Math.floor(Math.min((camX + LOGICAL_W - 1) / TILE, map.width - 1) / this.chunkTiles);
    const cy1 = Math.floor(Math.min((camY + LOGICAL_H - 1) / TILE, map.height - 1) / this.chunkTiles);
    const visible = new Set<number>();
    for (let cy = cy0; cy <= cy1; cy++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        const key = cy * 1024 + cx;
        visible.add(key);
        let entry = this.chunkMeshes.get(key);
        if (!entry) {
          const canvas = this.chunkSource(cx, cy);
          const tex = new THREE.CanvasTexture(canvas);
          tex.magFilter = THREE.NearestFilter;
          tex.minFilter = THREE.NearestFilter;
          tex.generateMipmaps = false;
          tex.colorSpace = THREE.SRGBColorSpace;
          const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: false, depthTest: false, depthWrite: false });
          const mesh = new THREE.Mesh(this.chunkGeo, mat);
          mesh.position.set(cx * this.chunkPx + this.chunkPx / 2, LOGICAL_H - (cy * this.chunkPx + this.chunkPx / 2), -1000);
          mesh.scale.set(this.chunkPx, this.chunkPx, 1);
          mesh.renderOrder = -10;
          this.scene.add(mesh);
          entry = { mesh, tex };
          this.chunkMeshes.set(key, entry);
        }
        entry.mesh.visible = true;
      }
    }
    for (const [key, entry] of this.chunkMeshes) {
      if (!visible.has(key)) entry.mesh.visible = false;
    }
  }

  // ============================================================
  // 精灵池
  // ============================================================

  private acquire(): PoolSprite {
    let ps = this.pool[this.used];
    if (!ps) {
      const mat = new THREE.SpriteMaterial({ transparent: true, depthTest: false, depthWrite: false, color: 0xffffff });
      const sprite = new THREE.Sprite(mat);
      sprite.frustumCulled = false;
      ps = { sprite, mat, lastMap: null };
      this.pool.push(ps);
      this.scene.add(sprite);
    }
    this.used++;
    ps.sprite.visible = true;
    return ps;
  }

  private acquireGlow(): PoolSprite {
    let ps = this.glowPool[this.glowUsed];
    if (!ps) {
      const mat = new THREE.SpriteMaterial({
        map: this.glowTex,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        color: 0xffffff,
        opacity: 1,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.frustumCulled = false;
      sprite.renderOrder = 12; // 画在光照覆盖层（renderOrder 10）之上
      ps = { sprite, mat, lastMap: this.glowTex };
      this.glowPool.push(ps);
      this.scene.add(sprite);
    }
    this.glowUsed++;
    ps.sprite.visible = true;
    return ps;
  }

  /** 画一个屏幕逻辑坐标的辉光（由 Renderer 的光照计算收集） */
  private drawGlowSprite(x: number, y: number, r: number, color: string, alpha: number): void {
    const ps = this.acquireGlow();
    ps.mat.color.set(color);
    ps.mat.opacity = alpha;
    ps.sprite.scale.set(r * 2, r * 2, 1);
    ps.sprite.position.set(this.camX + x, LOGICAL_H - this.camY - y, 320);
  }

  private bindMap(ps: PoolSprite, tex: THREE.Texture): void {
    if (ps.lastMap === tex) return;
    ps.lastMap = tex;
    ps.mat.map = tex;
    ps.mat.needsUpdate = true; // 贴图种类变化时重建着色器程序（同一贴图复用时不触发）
  }

  /** 原始精灵绘制：x/y 为逻辑世界坐标（锚点位置），返回精灵以便继续微调 */
  drawSprite(
    key: string,
    x: number,
    y: number,
    o?: { flipX?: boolean; rotation?: number; alpha?: number; scale?: number; flash?: string; z?: number },
  ): void {
    const sp = this.sprites;
    if (!sp) return;
    const frame = sp.get(key);
    const tex = this.frameTexture(key, frame, o?.flash, o?.flipX === true);
    const ps = this.acquire();
    this.bindMap(ps, tex);
    ps.mat.color.setRGB(1, 1, 1);
    ps.mat.opacity = o?.alpha ?? 1;
    ps.mat.rotation = -(o?.rotation ?? 0);
    ps.sprite.center.set(frame.ax / frame.w, 1 - frame.ay / frame.h);
    const sc = o?.scale ?? 1;
    ps.sprite.scale.set(frame.w * sc, frame.h * sc, 1);
    ps.sprite.position.set(x, LOGICAL_H - y, o?.z ?? 10);
  }

  /**
   * 以中心点绘制一张已生成的画布纹理（用于陷阱、圆环、影子、面片等）。
   * cx / cyScene 均为场景坐标（y 向上，sceneY = LOGICAL_H − 逻辑 y），与 quadFill 一致；
   * 所有调用点传入的已经是换算好的场景 y（`LOGICAL_H - y`），这里不能再取反一次，
   * 否则在 WebGL 路径下影子 / 光环 / 预警圈会被画到屏幕外（第 7 批修复）。
   */
  private drawCanvasSprite(
    tex: THREE.Texture,
    cx: number,
    cyScene: number,
    w: number,
    h: number,
    o: { z?: number; alpha?: number; color?: string; rotation?: number; centerX?: number; centerY?: number },
  ): void {
    const ps = this.acquire();
    this.bindMap(ps, tex);
    if (o.color) ps.mat.color.set(o.color);
    else ps.mat.color.setRGB(1, 1, 1);
    ps.mat.opacity = o.alpha ?? 1;
    ps.mat.rotation = o.rotation ?? 0;
    ps.sprite.center.set(o.centerX ?? 0.5, o.centerY ?? 0.5);
    ps.sprite.scale.set(w, h, 1);
    ps.sprite.position.set(cx, cyScene, o.z ?? 10);
  }

  private frameTexture(key: string, frame: SpriteFrame, flash: string | undefined, flipX: boolean): THREE.Texture {
    const cacheKey = `${key}|${flash ?? ''}|${flipX ? 'f' : ''}`;
    let tex = this.frameTextures.get(cacheKey);
    if (tex) return tex;
    if (this.frameTextures.size > 900) {
      for (const t of this.frameTextures.values()) t.dispose();
      this.frameTextures.clear();
    }
    let src: HTMLCanvasElement = frame.canvas;
    if (flash || flipX) {
      const c = document.createElement('canvas');
      c.width = src.width;
      c.height = src.height;
      const g = c.getContext('2d');
      if (g) {
        g.imageSmoothingEnabled = false;
        if (flipX) {
          g.translate(c.width, 0);
          g.scale(-1, 1);
          g.drawImage(src, 0, 0);
          g.setTransform(1, 0, 0, 1, 0, 0);
        } else {
          g.drawImage(src, 0, 0);
        }
        if (flash) {
          g.globalCompositeOperation = 'source-in';
          g.fillStyle = flash;
          g.fillRect(0, 0, c.width, c.height);
        }
      }
      src = c;
    }
    tex = new THREE.CanvasTexture(src);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    this.frameTextures.set(cacheKey, tex);
    return tex;
  }

  private frameKeyOf(sheet: string, anim: AnimState): string {
    const sp = this.sprites;
    if (!sp) return sheet;
    const def = sp.animDef(sheet, anim.name);
    if (!def || def.frames.length === 0) return sheet;
    const idx = anim.frame >= 0 && anim.frame < def.frames.length ? anim.frame : def.frames.length - 1;
    return `${sheet}#${def.frames[idx]}`;
  }

  drawAnim(
    sheet: string,
    anim: AnimState,
    x: number,
    y: number,
    o?: { flipX?: boolean; alpha?: number; scale?: number; flash?: string; z?: number },
  ): void {
    this.drawSprite(this.frameKeyOf(sheet, anim), x, y, o);
  }

  /** 屏幕空间文字精灵（PixelFont 二值化位图，锚点左上角）。x 为文字中心，y 为顶边 */
  private drawScreenText(text: string, x: number, y: number, color: string, z: number, center: boolean, shadow = true): void {
    if (!text) return;
    const w = PixelFont.measure(text);
    const left = center ? Math.round(x - w / 2) - 1 : Math.round(x) - 1;
    if (shadow) this.blitTextBitmap(text, left + 1, y + 1, Palette.black, z - 0.01);
    this.blitTextBitmap(text, left, y, color, z);
  }

  private blitTextBitmap(text: string, left: number, top: number, color: string, z: number): void {
    const ck = `${text}|${color}`;
    let tex = this.textTextures.get(ck);
    if (!tex) {
      if (this.textTextures.size > 420) {
        for (const t of this.textTextures.values()) t.dispose();
        this.textTextures.clear();
      }
      const canvas = PixelFont.getCanvas(text, color);
      tex = new THREE.CanvasTexture(canvas);
      tex.magFilter = THREE.NearestFilter;
      tex.minFilter = THREE.NearestFilter;
      tex.generateMipmaps = false;
      tex.colorSpace = THREE.SRGBColorSpace;
      this.textTextures.set(ck, tex);
    }
    const img = tex.image as HTMLCanvasElement;
    const ps = this.acquire();
    this.bindMap(ps, tex);
    ps.mat.color.setRGB(1, 1, 1);
    ps.mat.opacity = 1;
    ps.mat.rotation = 0;
    ps.sprite.center.set(0, 1);
    ps.sprite.scale.set(img.width, img.height, 1);
    // 屏幕逻辑坐标 → 场景坐标（相机覆盖 world 的 [camX, camX+640] × [camY, camY+360]）
    ps.sprite.position.set(this.camX + left, LOGICAL_H - this.camY - top, z);
  }

  // ============================================================
  // 每帧渲染
  // ============================================================

  private sprites: ISpriteManager | null = null;

  /** 准备一帧世界画面（由 Renderer 在 UI 绘制之前调用） */
  build(world: IWorld, alpha: number, camX: number, camY: number, lightCanvas: HTMLCanvasElement | null, glows?: readonly GlowLight[]): void {
    this.currentWorld = world;
    this.camX = camX;
    this.camY = camY;
    this.sprites = world.sprites;
    this.used = 0;
    this.glowUsed = 0;
    this.worldDots.reset();
    this.worldBig.reset();
    this.fxDots.reset();
    this.fxBig.reset();

    this.camera.position.set(camX + LOGICAL_W / 2, LOGICAL_H / 2 - camY, 100);

    this.syncChunks(world, camX, camY);
    this.drawDoors(world, camX, camY);
    this.drawTorches(world, camX, camY);
    this.drawInteractables(world);
    this.drawPickups(world, alpha);
    this.drawEntities(world, alpha);
    this.drawWeapon(world, alpha);
    this.drawProjectiles(world, alpha);

    // 提交世界层像素，然后让特效系统写入特效层像素 / 精灵
    this.worldDots.commit();
    this.worldBig.commit();

    const fx = world.fx;
    if (fx instanceof FxSystem) fx.renderWith(this, camX, camY);
    this.fxDots.commit();
    this.fxBig.commit();

    // 覆盖层（迷雾 / 光照）
    this.updateFog(world, camX, camY);
    if (lightCanvas) {
      const img = this.lightTex.image as HTMLCanvasElement;
      if (img.width !== lightCanvas.width || img.height !== lightCanvas.height) {
        img.width = lightCanvas.width;
        img.height = lightCanvas.height;
      }
      const g = img.getContext('2d');
      if (g) {
        g.imageSmoothingEnabled = false;
        g.clearRect(0, 0, img.width, img.height);
        g.drawImage(lightCanvas, 0, 0);
      }
      this.lightTex.needsUpdate = true;
    }
    this.updateDust(world.time.elapsed, world.floor, capsFor(effectiveQuality(world.settings)).dust);

    // 暖色 / 魔法辉光（画在光照层之上）
    if (glows) {
      for (let i = 0; i < glows.length; i++) {
        const gl = glows[i];
        this.drawGlowSprite(gl.x, gl.y, gl.r, gl.color, gl.alpha);
      }
    }
    for (let i = this.glowUsed; i < this.glowPool.length; i++) this.glowPool[i].sprite.visible = false;

    // 池中本帧未用到的精灵隐藏
    for (let i = this.used; i < this.pool.length; i++) this.pool[i].sprite.visible = false;
  }

  present(): void {
    if (this.currentWorld) this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.clearChunks();
    this.renderer.dispose();
  }

  // ------------------------------------------------------------
  // 地形附属：门、火把
  // ------------------------------------------------------------

  private drawDoors(world: IWorld, camX: number, camY: number): void {
    const map = world.dungeon.tileMap;
    const theme = world.floor;
    const sp = world.sprites;
    const tx0 = Math.max(0, Math.floor(camX / TILE));
    const ty0 = Math.max(0, Math.floor(camY / TILE));
    const tx1 = Math.min(map.width - 1, Math.floor((camX + LOGICAL_W - 1) / TILE));
    const ty1 = Math.min(map.height - 1, Math.floor((camY + LOGICAL_H - 1) / TILE));
    for (const room of world.dungeon.rooms) {
      for (const door of room.doors) {
        const key = `door_${theme}_${door.vertical ? 'v' : 'h'}_${door.locked ? 'locked' : 'open'}`;
        const f = sp.get(key);
        for (let k = 0; k < door.tiles.length; k++) {
          const index = door.tiles[k];
          const tx = index % map.width;
          const ty = Math.floor(index / map.width);
          if (tx < tx0 || tx > tx1 || ty < ty0 || ty > ty1) continue;
          this.drawSprite(key, tx * TILE + f.ax, ty * TILE + f.ay, { z: -20 + ty * 0.01 });
        }
      }
    }
  }

  private drawTorches(world: IWorld, camX: number, camY: number): void {
    const map = world.dungeon.tileMap;
    const sp = world.sprites;
    const tx0 = Math.max(0, Math.floor(camX / TILE));
    const ty0 = Math.max(0, Math.floor(camY / TILE));
    const tx1 = Math.min(map.width - 1, Math.floor((camX + LOGICAL_W - 1) / TILE));
    const ty1 = Math.min(map.height - 1, Math.floor((camY + LOGICAL_H - 1) / TILE));
    const frame = Math.floor(world.time.elapsed * 6) % 3;
    const key = `torch#${frame}`;
    const f = sp.get(key);
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        const i = map.index(tx, ty);
        if (map.decor[i] !== TORCH_DECOR) continue;
        if (map.get(tx, ty) !== TileType.Wall) continue;
        const px = tx * TILE + ((TILE - f.w) >> 1) + f.ax;
        const py = ty * TILE + TILE - 1 - f.h + f.ay;
        this.drawSprite(key, px, py, { z: -18 + py * 0.01 });
      }
    }
    // 水洼 / 积水微光：两帧交替的呼吸反光（与 Renderer 2D 动态层同一套规则）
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
        const px = tx * TILE + 8;
        const py = ty * TILE + (puddleTile === 1 ? 8 : 6);
        this.drawSprite(shineKey, px, py, { z: -18.4 + py * 0.01, alpha: puddleTile === 1 ? 0.9 : 0.65 });
      }
    }
  }

  // ------------------------------------------------------------
  // 交互物 / 拾取物
  // ------------------------------------------------------------

  private drawInteractables(world: IWorld): void {
    for (const it of world.interactables) {
      if (!world.fog.isVisibleAt(it.x, it.y)) continue;
      this.drawInteractable(it, world);
    }
  }

  private drawInteractable(it: IInteractable, world: IWorld): void {
    const sp = world.sprites;
    const t = world.time.elapsed;
    const x = it.x;
    const y = it.y;
    const z = 12 + y * 0.01;

    if ('targetFloor' in it) {
      // 传送门
      const frame = Math.floor(t * 8) % 4;
      this.drawSprite(`portal#${frame}`, Math.round(x), Math.round(y), { z });
      return;
    }
    if ('entry' in it) {
      // 商店货架
      const stand = it as IInteractable & { entry: { kind: string; sold: boolean; price: number; equipment: { sprite: string } | null; itemId: string | null } };
      const cx = Math.round(x);
      const cy = Math.round(y);
      this.drawSprite('shop_stand', cx, cy + 8, { z });
      if (stand.entry.sold) return;
      const e = stand.entry;
      let icon: string;
      if (e.kind === 'equipment') icon = e.equipment ? e.equipment.sprite : 'eq_unknown';
      else if (e.kind === 'item') icon = `item_${e.itemId ?? 'unknown'}`;
      else icon = 'pickup_heart';
      this.drawSprite(icon, cx, cy - 14, { z: z + 0.5 });
      const affordable = world.player.gold >= e.price;
      this.drawScreenText(String(e.price), cx - world.camera.x, cy + 10 - world.camera.y, affordable ? Palette.gold3 : Palette.red3, 92, true);
      return;
    }
    if ('line' in it) {
      // 店主
      const bob = Math.sin(t * 2.5) > 0 ? 0 : -1;
      this.drawSprite('shopkeeper', Math.round(x), Math.round(y + 8 + bob), { z });
      return;
    }
    if ('opened' in it && 'rarity' in it) {
      // 宝箱
      const chest = it as IInteractable & { opened: boolean; rarity: number };
      const key = `chest_${chest.rarity}_${chest.opened ? 'open' : 'closed'}`;
      this.drawSprite(key, Math.round(x), Math.round(y + 8), { z });
      return;
    }
    if ('used' in it && 'kind' in it) {
      // 事件神龛
      const shrine = it as IInteractable & { used: boolean; kind: string };
      const bob = Math.sin(t * 2.2 + x * 0.05) > 0 ? 0 : -1;
      const cx = Math.round(x);
      const cy = Math.round(y + 8 + bob);
      this.drawSprite(`event_${shrine.kind}`, cx, cy, { z, alpha: shrine.used ? 0.32 : 1 });
      if (!shrine.used && Math.floor(t * 3 + x) % 4 === 0) {
        const color = shrine.kind === 'altar' ? '#e85aa8' : shrine.kind === 'cup' || shrine.kind === 'forge' ? '#ffd24a' : '#8ee8d0';
        this.worldDots.push(cx + 5, LOGICAL_H - (cy - 16), color);
      }
      return;
    }
    if ('currentPhase' in it) {
      // 地刺陷阱
      const trap = it as IInteractable & { currentPhase: number };
      const phase = trap.currentPhase;
      const blink = phase === 1 && Math.floor(t * 16) % 2 === 0;
      const idx = phase === 2 ? 2 : blink ? 1 : 0;
      this.drawCanvasSprite(this.trapTex[idx], Math.round(x), LOGICAL_H - Math.round(y), 16, 16, { z: 8 + y * 0.01, centerY: 0.5 });
      return;
    }
    if ('equipment' in it) {
      // 地面装备：稀有度底光 + 浮动图标
      const gi = it as IInteractable & { equipment: { sprite: string; rarity: number } };
      const rarity = gi.equipment.rarity;
      const glowIdx = [0, 1, 2, 3, 4].indexOf(rarity);
      const colors = ['#b9b7c4', '#8fd65a', '#73a9f2', '#b07cf0', '#ffd24a'];
      const col = colors[glowIdx >= 0 ? glowIdx : 0];
      this.drawCanvasSprite(this.discTex, Math.round(x), LOGICAL_H - (Math.round(y) + 4), 14, 6, { z: 7 + y * 0.01, alpha: 0.32, color: col });
      const bob = Math.sin(t * 4) > 0 ? 0 : -1;
      this.drawSprite(gi.equipment.sprite, Math.round(x), Math.round(y) + bob, { z: z + 0.5 });
      return;
    }
    // 兜底：走旧的 Canvas2D render 不便时直接跳过（目前所有交互物均已覆盖）
    void sp;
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
      this.drawSprite(key, rx, ry + bob, { alpha: p.alpha, z: 11 + ry * 0.01 });
    }
  }

  // ------------------------------------------------------------
  // 角色、武器、投射物
  // ------------------------------------------------------------

  private drawEntities(world: IWorld, alpha: number): void {
    const list: IEntity[] = this.entityScratch;
    list.length = 0;
    list.push(world.player);
    const room = world.currentRoom;
    for (const e of world.enemies) {
      if (world.fog.isVisibleAt(e.x, e.y) || (room !== null && e.roomId === room.id)) list.push(e);
    }
    for (const a of world.allies) list.push(a);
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
    for (let i = 0; i < list.length; i++) this.drawEntity(world, list[i], alpha);
  }

  private readonly entityScratch: IEntity[] = [];

  private drawEntity(world: IWorld, e: IEntity, alpha: number): void {
    const rx = Math.round(e.px + (e.x - e.px) * alpha);
    const ry = Math.round(e.py + (e.y - e.py) * alpha);
    const z = 20 + ry * 0.01;

    // 脚下阴影（主角体型更大，影子也更宽）；跳跃闪避时影子留在地面并随离地高度缩小、变淡
    const isPlayer = e === world.player;
    const jump = isPlayer ? world.player.jumpHeight : 0;
    const jr = Math.min(1, jump / 14);
    const sw = (isPlayer ? 18 : Math.max(6, e.hw * 2 + 2)) * (1 - 0.3 * jr);
    const ry2 = Math.max(2, Math.round(sw / 5));
    if (isPlayer) {
      const outer = Math.max(3, Math.round(sw * 1.45));
      this.drawCanvasSprite(this.discTex, rx, LOGICAL_H - (ry + e.hh), outer, Math.max(3, Math.round(outer / 5)) * 2 + 1, {
        z: z - 0.03,
        alpha: 0.14 * (1 - 0.4 * jr),
        color: '#000000',
      });
      this.drawCanvasSprite(this.discTex, rx, LOGICAL_H - (ry + e.hh), sw, ry2 * 2 + 1, {
        z: z - 0.02,
        alpha: 0.34 * (1 - 0.35 * jr),
        color: '#000000',
      });
    } else {
      this.drawCanvasSprite(this.discTex, rx, LOGICAL_H - (ry + e.hh), sw, ry2 * 2 + 1, { z: z - 0.02, alpha: 0.35, color: '#000000' });
    }

    if (e === world.player) {
      const p = world.player;
      // 剑气斩蓄力指示：光环 + 顺时针进度弧（像素点）
      if (p.charging) {
        const t = Math.max(0, Math.min(1, p.chargeTime / 3));
        const col = t >= 1 ? '#ffd24a' : t >= 0.6 ? '#ffe9a0' : '#8ee8d0';
        const cr = 12 + Math.round(t * 8);
        this.drawCanvasSprite(this.ringTex, rx, LOGICAL_H - ry, (cr * 2 + 2) * (64 / 56), (cr * 2 + 2) * (64 / 56), { z: 19.9, color: col });
        const a0 = -Math.PI / 2;
        const a1 = a0 + Math.PI * 2 * Math.max(0.03, t);
        const steps = Math.max(4, Math.ceil((a1 - a0) * (cr + 2)));
        for (let s = 0; s <= steps; s++) {
          const a = a0 + ((a1 - a0) * s) / steps;
          this.worldBig.push(rx + Math.cos(a) * (cr + 2), LOGICAL_H - (ry + Math.sin(a) * (cr + 2)), col);
        }
        if (t >= 1) {
          this.drawCanvasSprite(this.ringTex, rx, LOGICAL_H - ry, (cr + 4) * 2 * (64 / 56), (cr + 4) * 2 * (64 / 56), { z: 19.9, color: '#fff0a0' });
        }
      }
    }

    // 受击无敌反馈：无敌期间 8Hz 闪烁；刚受伤的 0.3 秒脚下红色脉冲环
    const blink = isPlayer ? invulnBlinkAlpha(world.player, world.time.elapsed) : 1;
    if (isPlayer) {
      const hr = hurtRing(world.player);
      if (hr) {
        const r = Math.round(hr.radius);
        const size = (r * 2 + 2) * (64 / 56);
        this.drawCanvasSprite(this.ringTex, rx, LOGICAL_H - (ry + e.hh - 2), size, size, { z: z - 0.015, color: PLAYER_HURT_FLASH, alpha: hr.alpha });
      }
      // 能量护盾罩（第 8 批 V6）：有护盾层数时人物周围浮现青色脉动光环（与 2D 路径一致）
      if (world.player.shield > 0 && !world.player.dead) {
        const pulse = Math.sin(world.time.elapsed * 5);
        const sr = Math.round(17 + pulse * 1.5);
        const ssize = (sr * 2 + 2) * (64 / 56);
        this.drawCanvasSprite(this.ringTex, rx, LOGICAL_H - (ry - jump), ssize, ssize, { z: z - 0.012, color: '#73a9f2', alpha: 0.55 + 0.2 * pulse });
      }
    }

    // 精英怪（第 8 批 V5，与 2D 路径 Enemy.drawElite 一致）：脚下金色脉动圆环 + 1.5 倍精灵 + 词条色调覆层
    const elite = !isPlayer && !!(e as { elite?: boolean }).elite && !(e as { boss?: boolean }).boss;
    const es = elite ? (e as unknown as { berserk: boolean; tank: boolean; hw: number; hh: number }) : null;
    if (es) {
      const r = eliteRingRadius(es, world.time.elapsed);
      const size = (r * 2 + 2) * (64 / 56);
      this.drawCanvasSprite(this.ringTex, rx, LOGICAL_H - (ry + e.hh), size, size, { z: z - 0.015, color: ELITE_RING_COLOR, alpha: 0.95 });
    }

    // 朝向 / 精灵表（攻击 / 施法 / 攻击姿态时朝瞄准方向）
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
    const flash = hurtFlashColor(isPlayer, e.flash);

    // 玩家闪避残影（高度略低于当前腾空高度，形成上跃的轨迹）
    if (e === world.player && world.player.dodgeTime > 0) {
      const dx = world.player.dodgeDirX;
      const dy = world.player.dodgeDirY;
      for (let k = 2; k >= 1; k--) {
        this.drawAnim(sheet, e.anim, Math.round(rx - dx * k * 9), Math.round(ry - jump * 0.5 - dy * k * 9 + e.hh), {
          flipX,
          alpha: k === 1 ? 0.35 : 0.18,
          z: z - 0.01 * k,
        });
      }
    }

    const gy = Math.round(ry - jump) + e.hh;
    const spriteScale = elite ? ELITE_SCALE : undefined;
    this.drawAnim(sheet, e.anim, rx, gy, { flipX, alpha: e.alpha * blink, flash, z, scale: spriteScale });
    // 精英词条色调覆层（狂战赤红 / 铁甲钢蓝 / 普通精英文金；受击白闪期间不叠）
    if (es && e.flash <= 0) {
      this.drawAnim(sheet, e.anim, rx, gy, { flipX, alpha: e.alpha * 0.32, flash: eliteTint(es), z: z + 0.02, scale: spriteScale });
    }
    // 装备外观（第 8 批 V4）：用 2×2 白色贴图精灵在人物之上叠画肩甲 / 胸口宝石 / 靴口 / 坠饰
    if (isPlayer) {
      const gear = playerGearRects(world.player, pDir);
      for (let k = 0; k < gear.count; k++) {
        const r = gear.rects[k];
        this.drawCanvasSprite(this.whiteTex, rx + r.dx + r.w / 2, LOGICAL_H - (gy + r.dy + r.h / 2), r.w, r.h, {
          z: z + 0.06,
          color: r.color,
          alpha: e.alpha * blink,
        });
      }
    }
  }

  private drawWeapon(world: IWorld, alpha: number): void {
    const player = world.player;
    const rx = Math.round(player.px + (player.x - player.px) * alpha);
    const ry = Math.round(player.py + (player.y - player.py) * alpha);
    const pose = computeWeaponPose(world, rx, ry - (player.jumpHeight || 0));
    if (!pose) return;
    const baseZ = 20 + ry * 0.01;
    // 朝上时画在人物身后（不再糊在脸上），其余时候在人物身前
    const z = pose.behind ? baseZ - 0.25 : baseZ + 0.5;
    if (pose.swinging && (pose.kind === 'shortsword' || pose.kind === 'longsword' || pose.kind === 'greatsword')) {
      const trailColor = pose.kind === 'longsword' || pose.kind === 'greatsword' ? '#ffe9a0' : '#b9dcff';
      this.drawSprite(pose.key, pose.gripX, pose.gripY, { rotation: pose.rotation - 0.5, alpha: 0.45, flash: trailColor, z: z - 0.01 });
      this.drawSprite(pose.key, pose.gripX, pose.gripY, { rotation: pose.rotation - 1.0, alpha: 0.22, flash: trailColor, z: z - 0.02 });
    }
    // 武器与手随无敌闪烁一起变淡
    const wAlpha = player.alpha * invulnBlinkAlpha(player, world.time.elapsed);
    this.drawSprite(pose.key, pose.gripX, pose.gripY, { rotation: pose.rotation, alpha: wAlpha, z });
    // 握在握柄上的手（4×4 手套/皮肤像素，画在武器之上）
    this.drawCanvasSprite(this.handTex, pose.handX, LOGICAL_H - pose.handY, 4, 4, { z: z + 0.03, alpha: wAlpha });
    if (pose.twoHanded) this.drawCanvasSprite(this.handTex, pose.offX, LOGICAL_H - pose.offY, 4, 4, { z: z + 0.03, alpha: wAlpha });
  }

  private drawProjectiles(world: IWorld, alpha: number): void {
    for (const p of world.projectiles) {
      this.drawProjectile(p, alpha);
    }
  }

  private drawProjectile(p: IProjectile, alpha: number): void {
    const rx = Math.round(p.px + (p.x - p.px) * alpha);
    const ry = Math.round(p.py + (p.y - p.py) * alpha);
    const scale = Math.max(1, Math.round(p.scale));
    const streak = STREAK_LEN[p.sprite] ?? 0;
    if (streak > 0) {
      const col = STREAK_COLORS[p.sprite] ?? '#ffffff';
      const c = Math.cos(p.facing);
      const sn = Math.sin(p.facing);
      const batch = scale > 1 ? this.worldBig : this.worldDots;
      for (let k = 1; k <= streak; k++) {
        const d = p.radius + (scale - 1) * 2 + k;
        const px = rx - c * d;
        const py = ry - sn * d;
        batch.push(px, LOGICAL_H - py, k === 1 ? '#ffffff' : col);
        if (scale > 1 && k <= 3) {
          const side = (k & 1) === 0 ? 1 : -1;
          batch.push(px - sn * p.radius * side * 0.8, LOGICAL_H - (py + c * p.radius * side * 0.8), col);
        }
      }
    }
    this.drawSprite(p.sprite, rx, ry, { rotation: p.facing, alpha: p.alpha, scale, z: 60 + ry * 0.01 });
  }

  // ------------------------------------------------------------
  // 迷雾 / 尘埃
  // ------------------------------------------------------------

  private updateFog(world: IWorld, camX: number, camY: number): void {
    const g = this.fogCtx;
    if (!g) return;
    const fog = world.fog;
    const state = fog.state;
    const fw = fog.width;
    const fh = fog.height;
    const s = 1 / 4;
    g.clearRect(0, 0, this.fogCanvas.width, this.fogCanvas.height);
    g.fillStyle = '#000000';
    const tx0 = Math.floor(camX / TILE);
    const ty0 = Math.floor(camY / TILE);
    const tx1 = Math.floor((camX + LOGICAL_W - 1) / TILE);
    const ty1 = Math.floor((camY + LOGICAL_H - 1) / TILE);
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        let st: number = FogNone;
        if (tx >= 0 && ty >= 0 && tx < fw && ty < fh) st = state[ty * fw + tx];
        if (st === FogVisible) continue;
        g.globalAlpha = st === FogNone ? 1 : 0.55;
        g.fillRect(Math.round((tx * TILE - camX) * s), Math.round((ty * TILE - camY) * s), TILE * s, TILE * s);
      }
    }
    g.globalAlpha = 1;
    this.fogTex.needsUpdate = true;
  }

  /** 环境粒子（第 8 批 V3）：按楼层主题取色与运动（与 Renderer.drawDust 共用 floorTheme.sampleDust） */
  private readonly dustScratch: DustSample = { x: 0, y: 0, a: 0, c: 0 };

  private updateDust(t: number, floor: number, dustCap = 22): void {
    const dust = this.dust;
    const pos = this.dustPos;
    const col = this.dustCol;
    if (!dust || !pos || !col) return;
    const th = floorTheme(floor);
    const d = th.dust;
    const s = this.dustScratch;
    // 先把缓冲清零：各主题粒子数不同（16～22），未用到的顶点保持透明
    for (let i = 0; i < DUST_COUNT * 3; i++) col[i] = 0;
    const n = Math.min(d.count, dustCap, DUST_COUNT);
    for (let i = 0; i < n; i++) {
      sampleDust(th, i, t, s);
      const c = linearColor(d.colors[s.c]);
      pos[i * 3] = s.x - LOGICAL_W / 2;
      pos[i * 3 + 1] = LOGICAL_H / 2 - s.y;
      pos[i * 3 + 2] = 0;
      col[i * 3] = c[0] * s.a;
      col[i * 3 + 1] = c[1] * s.a;
      col[i * 3 + 2] = c[2] * s.a;
    }
    const geo = dust.geometry;
    (geo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (geo.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
  }

  // ------------------------------------------------------------
  // FxSink 实现（特效层）
  // ------------------------------------------------------------

  dot(x: number, y: number, color: string, big = false): void {
    const batch = big ? this.fxBig : this.fxDots;
    batch.push(this.camX + x, LOGICAL_H - this.camY - y, color);
  }

  text(x: number, y: number, text: string, color: string, big: boolean): void {
    this.drawScreenText(text, x, y, color, 90, true);
    if (big) this.drawScreenText(text, x + 1, y, color, 90.01, true, false);
  }

  ring(x: number, y: number, r: number, color: string): void {
    const size = (r * 2 + 2) * (64 / 56);
    this.drawCanvasSprite(this.ringTex, this.camX + x, LOGICAL_H - this.camY - y, size, size, { z: 70, color });
  }

  line(x0: number, y0: number, x1: number, y1: number, color: string): void {
    let ix0 = Math.round(x0);
    let iy0 = Math.round(y0);
    const ix1 = Math.round(x1);
    const iy1 = Math.round(y1);
    const dx = Math.abs(ix1 - ix0);
    const dy = -Math.abs(iy1 - iy0);
    const sx = ix0 < ix1 ? 1 : -1;
    const sy = iy0 < iy1 ? 1 : -1;
    let err = dx + dy;
    let guard = 0;
    for (;;) {
      this.fxDots.push(this.camX + ix0, LOGICAL_H - this.camY - iy0, color);
      if ((ix0 === ix1 && iy0 === iy1) || guard++ > 200) break;
      const e2 = err * 2;
      if (e2 >= dy) {
        err += dy;
        ix0 += sx;
      }
      if (e2 <= dx) {
        err += dx;
        iy0 += sy;
      }
    }
  }

  circleFill(x: number, y: number, r: number, color: string, alpha: number): void {
    const size = (2 * r + 1) * (48 / 44);
    this.drawCanvasSprite(this.discTex, this.camX + x, LOGICAL_H - this.camY - y, size, size, { z: 50, color, alpha });
  }

  telegraphLine(x0: number, y0: number, x1: number, y1: number, hw: number, fill: string, alpha: number, progress: number, edge: string): void {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.sqrt(dx * dx + dy * dy);
    if (len < 1) return;
    const ang = Math.atan2(dy, dx); // 逻辑坐标（y 向下，顺时针为正）
    const nx = -dy / len;
    const ny = dx / len;
    const sy = (v: number): number => LOGICAL_H - this.camY - v;
    // 半透明底
    this.quadFill(this.camX + (x0 + x1) / 2, sy((y0 + y1) / 2), len, hw * 2, ang, fill, alpha, 50);
    // 进度边线（两条从起点长到 progress）
    if (progress > 0.01) {
      const pl = len * progress;
      for (const side of [-1, 1]) {
        const ox = nx * hw * side;
        const oy = ny * hw * side;
        this.quadFill(this.camX + x0 + (dx * progress) / 2 + ox, sy(y0 + (dy * progress) / 2 + oy), pl, 1, ang, Palette.red4, 1, 52);
      }
    }
    // 外框边线
    for (const side of [-1, 1]) {
      const ox = nx * hw * side;
      const oy = ny * hw * side;
      this.quadFill(this.camX + (x0 + x1) / 2 + ox, sy((y0 + y1) / 2 + oy), len, 1, ang, edge, 1, 53);
    }
    // 终点横线
    this.quadFill(this.camX + x1, sy(y1), 1, hw * 2, ang, edge, 1, 53);
  }

  private quadFill(cx: number, cyScene: number, len: number, thick: number, logicalAngle: number, color: string, alpha: number, z: number): void {
    // 使用 2×2 白色贴图的平面网格，通过精灵（不旋转 center 0.5）画出任意旋转的矩形
    const ps = this.acquire();
    this.bindMap(ps, this.whiteTex);
    ps.mat.color.set(color);
    ps.mat.opacity = alpha;
    ps.mat.rotation = -logicalAngle;
    ps.sprite.center.set(0.5, 0.5);
    ps.sprite.scale.set(len, thick, 1);
    ps.sprite.position.set(cx, cyScene, z);
  }
}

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
