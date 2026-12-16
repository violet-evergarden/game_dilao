/**
 * 等级系统：经验与升级、升级三选一。
 * 经验曲线与强化表见 docs/ARCHITECTURE.md 第 8.4 章（强化定义在 data/upgrades.ts）。
 */
import type { ILevelSystem, IWorld, UpgradeDef } from '../core/contracts';
import { UPGRADE_DEFS, UPGRADE_BY_ID } from '../data/upgrades';

/** 升到下一级所需经验：18 + 14 × (等级 − 1) */
export function xpToNext(level: number): number {
  return 18 + 14 * (level - 1);
}

export class LevelSystem implements ILevelSystem {
  private pendingUps = 0;

  constructor(private readonly world: IWorld) {}

  addXp(amount: number): void {
    if (amount <= 0) return;
    const p = this.world.player;
    p.xp += Math.round(amount * (1 + p.stats.xpBonus));
    while (p.xp >= p.xpToNext) {
      p.xp -= p.xpToNext;
      p.level += 1;
      p.xpToNext = xpToNext(p.level);
      this.pendingUps += 1;
      this.world.events.emit('player:levelup', { level: p.level });
    }
  }

  pending(): number {
    return this.pendingUps;
  }

  /** 抽取 count 个不重复的强化：按权重，受上限与条件限制 */
  generateChoices(count = 3): UpgradeDef[] {
    const p = this.world.player;
    const pool = UPGRADE_DEFS.filter((u) => {
      const lv = p.upgrades[u.id] ?? 0;
      if (u.maxLevel > 0 && lv >= u.maxLevel) return false;
      // 生命已满时不给"治疗"
      if (u.id === 'heal' && p.hp >= p.stats.maxHp) return false;
      return true;
    });
    const out: UpgradeDef[] = [];
    while (out.length < count && pool.length > 0) {
      const pick = this.world.rng.weighted(pool, (u) => u.weight);
      out.push(pick);
      pool.splice(pool.indexOf(pick), 1);
    }
    return out;
  }

  applyChoice(id: string): void {
    const def = UPGRADE_BY_ID[id];
    if (!def) return;
    const p = this.world.player;
    p.upgrades[id] = (p.upgrades[id] ?? 0) + 1;
    def.apply(this.world);
    // 强化直接改基础属性，这里重算最终属性
    this.world.items.recompute();
    if (this.pendingUps > 0) this.pendingUps -= 1;
  }

  levelOf(id: string): number {
    return this.world.player.upgrades[id] ?? 0;
  }
}
