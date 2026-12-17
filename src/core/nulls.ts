/**
 * 空实现系统（Null Object）。
 *
 * World 组装时如果调用方没有传入存档系统，就用这里的空实现占位：
 * 不存档、不读档、设置用默认值，游戏照常运行。
 */
import type { BestRecord, ISaveSystem, SaveData, Settings } from './contracts';
import { DEFAULT_SETTINGS } from '../systems/SaveSystem';

export class NullSave implements ISaveSystem {
  hasSave(): boolean {
    return false;
  }
  write(_data: SaveData): boolean {
    return false;
  }
  read(): null {
    return null;
  }
  clearSave(): void {}
  readSettings(): Settings {
    return { ...DEFAULT_SETTINGS };
  }
  writeSettings(): void {}
  readBest(): BestRecord {
    return { floor: 0, level: 0, kills: 0, victory: false };
  }
  writeBest(): void {}
  readCodex(): { entries: string[]; achievements: string[] } {
    return { entries: [], achievements: [] };
  }
  writeCodex(): void {}
}
