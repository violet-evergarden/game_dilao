/**
 * 特效强度档位（第 8 批 F5，配合 U6 的 Settings.quality）：
 *   high   高：粒子 256、辉光 40、环境粒子 22（默认）
 *   medium 中：粒子 160、辉光 24、环境粒子 14
 *   low    低：粒子 96、辉光 12、环境粒子 6
 * 'auto' 由 Game 按平均帧率自动在 high → medium → low 之间单向降级（见 nextAutoLevel）。
 * 渲染与特效系统每次取用时现算，不做缓存失效通知。
 */
export type QualityLevel = 'high' | 'medium' | 'low';

export interface QualityCaps {
  /** FxSystem 粒子上限 */
  particles: number;
  /** 光照层辉光数量上限 */
  glows: number;
  /** 每层环境粒子（尘埃 / 磷火 / 火星）数量上限 */
  dust: number;
}

export const QUALITY_CAPS: Record<QualityLevel, QualityCaps> = {
  high: { particles: 256, glows: 40, dust: 22 },
  medium: { particles: 160, glows: 24, dust: 14 },
  low: { particles: 96, glows: 12, dust: 6 },
};

/** 低于该平均帧率时自动降一级（约 45fps） */
export const AUTO_DEGRADE_FPS = 45;

let autoLevel: QualityLevel = 'high';

/** 设置自动档位当前实际等级（Game 自动降级 / 新开局重置时调用） */
export function setAutoLevel(level: QualityLevel): void {
  autoLevel = level;
}

export function getAutoLevel(): QualityLevel {
  return autoLevel;
}

/** 当前生效的特效档位：显式档位直接返回；'auto' / 缺省返回自动降级后的等级 */
export function effectiveQuality(settings: { quality?: string }): QualityLevel {
  const q = settings.quality ?? 'auto';
  if (q === 'high' || q === 'medium' || q === 'low') return q;
  return autoLevel;
}

export function capsFor(level: QualityLevel): QualityCaps {
  return QUALITY_CAPS[level];
}

/** 自动降级状态机（纯函数）：平均帧率低于阈值时 high → medium → low，到 low 不再下降；帧率正常保持不变 */
export function nextAutoLevel(cur: QualityLevel, avgFps: number): QualityLevel {
  if (avgFps >= AUTO_DEGRADE_FPS) return cur;
  if (cur === 'high') return 'medium';
  return 'low';
}
