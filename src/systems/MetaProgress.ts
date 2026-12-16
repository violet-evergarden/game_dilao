/**
 * 永久成长（局外成长）：灵魂结晶与祭坛强化。
 *
 * 单局成长（等级、装备、道具、强化）每局重置；这里保存的是跨局保留的内容：
 * 每次冒险结束按到达层数、击杀数和是否通关获得「灵魂结晶」，在主菜单的「灵魂祭坛」里
 * 花费结晶购买永久强化，新开一局时自动生效。数据存放在 LocalStorage。
 */
import { STORAGE_PREFIX } from '../core/contracts';
import type { IWorld } from '../core/contracts';

export const META_KEY = `${STORAGE_PREFIX}meta`;

export interface MetaSave {
  /** 未花费的灵魂结晶 */
  souls: number;
  /** 各永久强化的已购等级 */
  levels: Record<string, number>;
}

export interface MetaUpgradeDef {
  id: string;
  name: string;
  /** 每级效果说明 */
  desc: string;
  /** 8×8 图标精灵 key */
  icon: string;
  maxLevel: number;
  /** 每级价格（下标 = 当前等级） */
  costs: number[];
}

export const META_UPGRADES: MetaUpgradeDef[] = [
  { id: 'vitality', name: '体魄', desc: '每级：初始最大生命 +2', icon: 'ui_heart_plus', maxLevel: 5, costs: [4, 8, 12, 16, 20] },
  { id: 'might', name: '力量', desc: '每级：初始攻击力 +5%', icon: 'ui_sword', maxLevel: 5, costs: [5, 10, 15, 20, 25] },
  { id: 'fortune', name: '财富', desc: '每级：初始金币 +15', icon: 'ui_coin', maxLevel: 3, costs: [4, 8, 12] },
  { id: 'luck', name: '幸运', desc: '每级：幸运 +1', icon: 'ui_star', maxLevel: 3, costs: [6, 12, 18] },
  { id: 'regen', name: '再生', desc: '每级：每秒回复生命 +0.15', icon: 'ui_heal', maxLevel: 3, costs: [6, 10, 14] },
];

export const META_BY_ID: Record<string, MetaUpgradeDef> = Object.fromEntries(META_UPGRADES.map((u) => [u.id, u]));

function safeStorage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function emptySave(): MetaSave {
  return { souls: 0, levels: {} };
}

export class MetaProgress {
  constructor(private readonly storage: Storage | null = safeStorage()) {}

  /** 一次冒险结束能获得的灵魂结晶 */
  static soulsFor(floor: number, kills: number, victory: boolean): number {
    return Math.max(1, Math.max(0, floor) * 2 + Math.floor(Math.max(0, kills) / 4) + (victory ? 12 : 0));
  }

  read(): MetaSave {
    const out = emptySave();
    if (!this.storage) return out;
    try {
      const raw = this.storage.getItem(META_KEY);
      if (!raw) return out;
      const d = JSON.parse(raw) as Partial<MetaSave>;
      if (typeof d.souls === 'number' && d.souls > 0) out.souls = Math.floor(d.souls);
      if (d.levels && typeof d.levels === 'object') {
        for (const u of META_UPGRADES) {
          const lv = d.levels[u.id];
          if (typeof lv === 'number' && lv > 0) out.levels[u.id] = Math.min(u.maxLevel, Math.floor(lv));
        }
      }
    } catch {
      // 读取出错按空存档处理
    }
    return out;
  }

  write(data: MetaSave): void {
    try {
      this.storage?.setItem(META_KEY, JSON.stringify(data));
    } catch {
      // 忽略存储失败
    }
  }

  levelOf(id: string): number {
    return this.read().levels[id] ?? 0;
  }

  /** 下一级价格；已满级返回 null */
  nextCost(id: string): number | null {
    const def = META_BY_ID[id];
    if (!def) return null;
    const lv = this.levelOf(id);
    if (lv >= def.maxLevel) return null;
    return def.costs[Math.min(lv, def.costs.length - 1)];
  }

  /** 是否买得起下一级 */
  canBuy(id: string): boolean {
    const cost = this.nextCost(id);
    if (cost === null) return false;
    return this.read().souls >= cost;
  }

  /** 购买一级；灵魂不足或已满级返回 false */
  buy(id: string): boolean {
    const def = META_BY_ID[id];
    const cost = this.nextCost(id);
    if (!def || cost === null) return false;
    const data = this.read();
    if (data.souls < cost) return false;
    data.souls -= cost;
    data.levels[id] = (data.levels[id] ?? 0) + 1;
    this.write(data);
    return true;
  }

  /** 给一次冒险结算发放灵魂结晶（返回实际发放数量） */
  award(floor: number, kills: number, victory: boolean): number {
    const gained = MetaProgress.soulsFor(floor, kills, victory);
    const data = this.read();
    data.souls += gained;
    this.write(data);
    return gained;
  }

  /**
   * 把已购买的永久强化应用到新一局的玩家身上（在新开一局、重置进度之后、重算属性之前调用）。
   * 返回本次生效的等级表，便于提示或测试。
   */
  applyTo(world: IWorld): Record<string, number> {
    const data = this.read();
    const lv = (id: string): number => data.levels[id] ?? 0;
    const p = world.player;
    const v = lv('vitality');
    if (v > 0) p.base.maxHp += 2 * v;
    const m = lv('might');
    if (m > 0) p.base.attack *= 1 + 0.05 * m;
    const f = lv('fortune');
    if (f > 0) p.addGold(15 * f);
    const l = lv('luck');
    if (l > 0) p.base.luck += l;
    const r = lv('regen');
    if (r > 0) p.base.regen += 0.15 * r;
    return { ...data.levels };
  }
}
