/**
 * 楼层主题表（第 8 批 V3）：每层地牢的夜色基色、暗角强度、光环 / 火把辉光颜色与环境粒子。
 * Renderer（Canvas2D 光照画布 + 2D 尘埃）与 ThreeWorld（WebGL 尘埃点云）共用同一份数据与取样函数，
 * 保证两条渲染路径的楼层氛围完全一致。纯视觉，不影响任何玩法逻辑。
 */
import { LOGICAL_H, LOGICAL_W, RoomType } from '../core/contracts';

export interface DustConfig {
  /** 粒子数量（≤ MAX_DUST = 22） */
  count: number;
  /** 粒子颜色（按索引循环取色） */
  colors: readonly string[];
  /** 水平速度下限与跨度（像素/秒） */
  speedMin: number;
  speedSpan: number;
  /** 竖直漂移系数：正 = 缓慢下落，负 = 上浮（磷火 / 火星） */
  drift: number;
  /** 摆动幅度（像素） */
  sway: number;
  /** 闪烁角速度 */
  twinkle: number;
  /** 透明度 = alphaBase + alphaSpan × 闪烁值 */
  alphaBase: number;
  alphaSpan: number;
}

export interface FloorThemeDef {
  id: number;
  name: string;
  /** 默认夜色（rgba） */
  ambient: string;
  /** 椭圆暗角最外圈的不透明度（0..1） */
  vignette: number;
  /** 玩家光环的辉光颜色 */
  playerGlow: string;
  /** 火把辉光颜色 */
  torchGlow: string;
  /** 环境粒子（石制地牢：尘埃；腐朽墓穴：上浮磷火；熔岩深渊：上升火星） */
  dust: DustConfig;
  /** Boss 房夜色（每层 Boss 的场地氛围） */
  bossAmbient: string;
}

/** 环境粒子缓冲上限：ThreeWorld 的尘埃点云按它分配定长数组，各主题的 count 不得超过它 */
export const MAX_DUST = 22;

export const FLOOR_THEMES: Record<number, FloorThemeDef> = {
  1: {
    id: 1,
    name: '古老石制地牢',
    ambient: 'rgba(8, 6, 20, 0.46)',
    vignette: 0.62,
    playerGlow: '#ffd9a0',
    torchGlow: '#f7a83b',
    dust: {
      count: 22,
      colors: ['#b9b7c4'],
      speedMin: 3,
      speedSpan: 5,
      drift: 0.45,
      sway: 6,
      twinkle: 1.6,
      alphaBase: 0.18,
      alphaSpan: 0.2,
    },
    bossAmbient: 'rgba(12, 24, 16, 0.54)',
  },
  2: {
    id: 2,
    name: '腐朽墓穴',
    ambient: 'rgba(9, 17, 14, 0.50)',
    vignette: 0.66,
    playerGlow: '#d8f2b4',
    torchGlow: '#9fe06a',
    dust: {
      count: 16,
      colors: ['#8ee8d0', '#9be05a', '#5fd6b0'],
      speedMin: 2,
      speedSpan: 3,
      drift: -0.55,
      sway: 9,
      twinkle: 2.4,
      alphaBase: 0.22,
      alphaSpan: 0.3,
    },
    bossAmbient: 'rgba(26, 14, 20, 0.56)',
  },
  3: {
    id: 3,
    name: '熔岩深渊',
    ambient: 'rgba(22, 7, 18, 0.52)',
    vignette: 0.68,
    playerGlow: '#dcb8ff',
    torchGlow: '#c77dff',
    dust: {
      count: 20,
      colors: ['#f7a83b', '#ff8a3c', '#ffd24a'],
      speedMin: 4,
      speedSpan: 5,
      drift: -1.1,
      sway: 10,
      twinkle: 3.2,
      alphaBase: 0.22,
      alphaSpan: 0.32,
    },
    bossAmbient: 'rgba(30, 9, 28, 0.56)',
  },
};

export function floorTheme(floor: number): FloorThemeDef {
  return FLOOR_THEMES[floor] ?? FLOOR_THEMES[1];
}

/** 当前房间的氛围色：Boss 房用该层 Boss 的场地色调、商店房偏暖、精英房偏暗红、其余用楼层默认夜色 */
export function roomAmbient(theme: FloorThemeDef, roomType: number | null): string {
  if (roomType === RoomType.Boss) return theme.bossAmbient;
  if (roomType === RoomType.Shop) return 'rgba(18, 10, 12, 0.44)';
  if (roomType === RoomType.Elite) return 'rgba(22, 10, 16, 0.50)';
  return theme.ambient;
}

/** 环境粒子取样结果（复用对象，避免每帧分配） */
export interface DustSample {
  x: number;
  y: number;
  a: number;
  c: number;
}

/**
 * 取第 i 个环境粒子在时刻 t 的屏幕逻辑坐标、透明度与颜色下标。
 * 坐标在屏幕 640×360 内循环；结果写入 out 并返回 out（调用方复用一个对象）。
 */
export function sampleDust(th: FloorThemeDef, i: number, t: number, out: DustSample): DustSample {
  const d = th.dust;
  const seed = i * 127.1 + 43.7;
  const sp = d.speedMin + ((i * 37) % d.speedSpan);
  const x = (((seed * 61.3 + t * sp + Math.sin(t * 0.5 + i * 2.1) * d.sway) % LOGICAL_W) + LOGICAL_W) % LOGICAL_W;
  const y = (((seed * 23.9 + t * (sp * d.drift) + Math.sin(t * 0.7 + i) * d.sway) % LOGICAL_H) + LOGICAL_H) % LOGICAL_H;
  const tw = 0.5 + 0.5 * Math.sin(t * d.twinkle + i * 1.9);
  out.x = x;
  out.y = y;
  out.a = d.alphaBase + d.alphaSpan * tw;
  out.c = i % d.colors.length;
  return out;
}

/** 房间修饰（V3 预留，G2 接入）对应的地面染色；没有修饰返回 null */
export function motifTint(motif: string | undefined): string | null {
  switch (motif) {
    case 'cursed':
      return 'rgba(90, 24, 110, 0.10)';
    case 'challenge':
      return 'rgba(130, 40, 24, 0.09)';
    case 'rest':
      return 'rgba(150, 110, 50, 0.08)';
    case 'teleport':
      return 'rgba(50, 80, 150, 0.09)';
    case 'hidden':
      return 'rgba(20, 80, 80, 0.08)';
    default:
      return null;
  }
}
