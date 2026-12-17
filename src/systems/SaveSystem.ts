/**
 * 存档系统：LocalStorage 读写。读写都包在 try/catch 里，失败时静默降级（不存档但游戏照常）。
 * 存档内容见 contracts.ts 的 SaveData；读档时由 World 用种子重新生成地牢再套用标记。
 */
import { SAVE_VERSION, STORAGE_PREFIX } from '../core/contracts';
import type { BestRecord, ISaveSystem, SaveData, Settings } from '../core/contracts';

const SAVE_KEY = `${STORAGE_PREFIX}save`;
const SETTINGS_KEY = `${STORAGE_PREFIX}settings`;
const BEST_KEY = `${STORAGE_PREFIX}best`;
const CODEX_KEY = `${STORAGE_PREFIX}codex`;

export const DEFAULT_SETTINGS: Settings = {
  master: 0.8,
  sfx: 0.8,
  music: 0.5,
  shake: true,
  damageNumbers: true,
  fullscreen: false,
  quality: 'auto',
  highContrast: false,
};

/** 浏览器可能禁用 LocalStorage（隐私模式等），这里安全地取得它 */
function safeStorage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function isValidSave(d: unknown): d is SaveData {
  if (!d || typeof d !== 'object') return false;
  const s = d as Partial<SaveData>;
  if (s.v !== SAVE_VERSION) return false;
  if (typeof s.seed !== 'number' || typeof s.floor !== 'number') return false;
  if (!s.player || typeof s.player !== 'object' || typeof s.player.hp !== 'number') return false;
  if (!Array.isArray(s.player.weapons) || !Array.isArray(s.player.items)) return false;
  return Array.isArray(s.clearedRooms) && Array.isArray(s.openedChests) && Array.isArray(s.soldShop);
}

export class SaveSystem implements ISaveSystem {
  constructor(private readonly storage: Storage | null = safeStorage()) {}

  hasSave(): boolean {
    return this.read() !== null;
  }

  write(data: SaveData): boolean {
    if (!this.storage) return false;
    try {
      this.storage.setItem(SAVE_KEY, JSON.stringify(data));
      return true;
    } catch {
      return false;
    }
  }

  read(): SaveData | null {
    if (!this.storage) return null;
    try {
      const raw = this.storage.getItem(SAVE_KEY);
      if (!raw) return null;
      const d: unknown = JSON.parse(raw);
      if (!isValidSave(d)) {
        // 版本不符或数据损坏：丢弃这份存档
        this.clearSave();
        return null;
      }
      return d;
    } catch {
      return null;
    }
  }

  clearSave(): void {
    try {
      this.storage?.removeItem(SAVE_KEY);
    } catch {
      // 忽略
    }
  }

  readSettings(): Settings {
    const s: Settings = { ...DEFAULT_SETTINGS };
    if (!this.storage) return s;
    try {
      const raw = this.storage.getItem(SETTINGS_KEY);
      if (!raw) return s;
      const d = JSON.parse(raw) as Partial<Settings>;
      for (const key of ['master', 'sfx', 'music'] as const) {
        if (typeof d[key] === 'number' && d[key] >= 0 && d[key] <= 1) s[key] = d[key];
      }
      for (const key of ['shake', 'damageNumbers', 'fullscreen', 'highContrast'] as const) {
        if (typeof d[key] === 'boolean') s[key] = d[key];
      }
      if (d.quality === 'high' || d.quality === 'medium' || d.quality === 'low' || d.quality === 'auto') s.quality = d.quality;
    } catch {
      // 读取失败用默认值
    }
    return s;
  }

  writeSettings(s: Settings): void {
    try {
      this.storage?.setItem(SETTINGS_KEY, JSON.stringify(s));
    } catch {
      // 忽略
    }
  }

  readBest(): BestRecord {
    const b: BestRecord = { floor: 0, level: 0, kills: 0, victory: false };
    if (!this.storage) return b;
    try {
      const raw = this.storage.getItem(BEST_KEY);
      if (!raw) return b;
      const d = JSON.parse(raw) as Partial<BestRecord>;
      if (typeof d.floor === 'number') b.floor = d.floor;
      if (typeof d.level === 'number') b.level = d.level;
      if (typeof d.kills === 'number') b.kills = d.kills;
      if (typeof d.victory === 'boolean') b.victory = d.victory;
    } catch {
      // 读取失败用默认值
    }
    return b;
  }

  writeBest(b: BestRecord): void {
    try {
      this.storage?.setItem(BEST_KEY, JSON.stringify(b));
    } catch {
      // 忽略
    }
  }
  /** 读取图鉴与成就（第 8 批 F1）：坏数据 / 缺字段时返回空表 */
  readCodex(): { entries: string[]; achievements: string[] } {
    const empty = { entries: [] as string[], achievements: [] as string[] };
    if (!this.storage) return empty;
    try {
      const raw = this.storage.getItem(CODEX_KEY);
      if (!raw) return empty;
      const d = JSON.parse(raw) as { entries?: unknown; achievements?: unknown };
      return {
        entries: Array.isArray(d.entries) ? d.entries.filter((x): x is string => typeof x === 'string') : [],
        achievements: Array.isArray(d.achievements) ? d.achievements.filter((x): x is string => typeof x === 'string') : [],
      };
    } catch {
      return empty;
    }
  }

  writeCodex(data: { entries: string[]; achievements: string[] }): void {
    try {
      this.storage?.setItem(CODEX_KEY, JSON.stringify({ entries: data.entries, achievements: data.achievements }));
    } catch {
      // 写入失败静默降级
    }
  }

}
