/**
 * 图鉴与成就（第 8 批 F1，跨局持久）：
 *   - 图鉴条目：怪物 / 首领 / 武器 / 道具 / 装备，id 统一为 `${kind}:${id}`
 *     （kind = monster / boss / weapon / item / equipment）。
 *     遇到（怪物首次受击或击杀、Boss 登场）、装备（equipment:changed 扫描武器 / 护甲 / 饰品）、
 *     获得道具（item:acquired）时解锁。
 *   - 成就：12 项，按当前局状态判定（check(world)），监听关键事件后统一检查；
 *     新解锁时弹出提示并播放升级音效。
 *   - 数据通过 SaveSystem.readCodex / writeCodex 存到 localStorage（abyss-dungeon:codex）。
 */
import type { ICodexSystem, IWorld } from '../core/contracts';
import { BOSS_DEFS, ENEMY_DEFS } from '../data/enemies';
import { EQUIPMENT_DEFS } from '../data/equipment';
import { ITEM_DEFS } from '../data/items';
import { WEAPON_DEFS, WEAPON_KINDS } from '../data/weapons';

export type CodexKind = 'monster' | 'boss' | 'weapon' | 'item' | 'equipment';

export interface CodexEntry {
  key: string;
  kind: CodexKind;
  id: string;
  name: string;
  desc: string;
  sprite: string;
}

function buildEntries(): CodexEntry[] {
  const out: CodexEntry[] = [];
  for (const id of Object.keys(ENEMY_DEFS)) {
    const d = ENEMY_DEFS[id];
    out.push({ key: `monster:${d.id}`, kind: 'monster', id: d.id, name: d.name, desc: d.desc, sprite: d.sprite });
  }
  for (const b of BOSS_DEFS) {
    out.push({ key: `boss:${b.id}`, kind: 'boss', id: b.id, name: `${b.name} · ${b.title}`, desc: b.desc, sprite: b.sprite });
  }
  for (const k of WEAPON_KINDS) {
    const w = WEAPON_DEFS[k];
    out.push({ key: `weapon:${w.kind}`, kind: 'weapon', id: w.kind, name: w.name, desc: `${w.desc} 技能：${w.skillName}——${w.skillDesc}`, sprite: w.sprite });
  }
  for (const it of ITEM_DEFS) {
    out.push({ key: `item:${it.id}`, kind: 'item', id: it.id, name: it.name, desc: it.desc, sprite: it.sprite });
  }
  for (const eq of EQUIPMENT_DEFS) {
    out.push({ key: `equipment:${eq.baseId}`, kind: 'equipment', id: eq.baseId, name: eq.name, desc: eq.desc, sprite: eq.sprite });
  }
  return out;
}

/** 全部图鉴条目（按类别分组后按固定顺序排列） */
export const CODEX_ENTRIES: CodexEntry[] = buildEntries();
const ENTRY_BY_KEY: Record<string, CodexEntry> = Object.fromEntries(CODEX_ENTRIES.map((e) => [e.key, e]));

export interface AchievementDef {
  id: string;
  name: string;
  desc: string;
  check(world: IWorld): boolean;
}

/** 成就表（第 8 批 F1）：12 项，覆盖击杀 / 连胜 / 通关 / 探索 / 收集 / 构筑 */
export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'first_blood', name: '初战告捷', desc: '击杀第一只怪物', check: (w) => w.stats.kills >= 1 },
  { id: 'slayer_20', name: '地牢清道夫', desc: '单局击杀 20 只怪物', check: (w) => w.stats.kills >= 20 },
  { id: 'combo_20', name: '行云流水', desc: '达成 20 连击', check: (w) => w.player.maxCombo >= 20 },
  { id: 'boss_slain', name: '弑首者', desc: '击败任意首领', check: (w) => w.stats.bossKills >= 1 },
  { id: 'floor_3', name: '深入深渊', desc: '抵达第 3 层', check: (w) => w.floor >= 3 },
  { id: 'conqueror', name: '深渊征服者', desc: '通关全部 3 层', check: (w) => w.state === 'victory' },
  { id: 'rich', name: '腰缠万贯', desc: '单局持有 200 金币', check: (w) => w.player.gold >= 200 },
  { id: 'level_6', name: '久经沙场', desc: '单局升到 6 级', check: (w) => w.player.level >= 6 },
  { id: 'evolved', name: '破茧成刃', desc: '让一把武器进化', check: (w) => w.player.weapons.some((x) => !!(x && x.mods.evolved)) },
  { id: 'collector', name: '收藏家', desc: '图鉴解锁 30 条', check: (w) => w.codex.unlockedCount() >= 30 },
  { id: 'armory', name: '军械库', desc: '图鉴集齐 6 种武器', check: (w) => WEAPON_KINDS.every((k) => w.codex.isUnlocked(`weapon:${k}`)) },
  { id: 'monster_scholar', name: '怪物学者', desc: '图鉴集齐全部怪物与首领', check: (w) => CODEX_ENTRIES.filter((e) => e.kind === 'monster' || e.kind === 'boss').every((e) => w.codex.isUnlocked(e.key)) },
];

export class CodexSystem implements ICodexSystem {
  private readonly entries = new Set<string>();
  private readonly achievements = new Set<string>();
  private attached = false;

  constructor(private readonly world: IWorld) {
    const saved = world.save.readCodex();
    for (const k of saved.entries) this.entries.add(k);
    for (const id of saved.achievements) this.achievements.add(id);
  }

  /** 监听世界事件自动解锁图鉴 / 成就（只调用一次） */
  attach(): void {
    if (this.attached) return;
    this.attached = true;
    const ev = this.world.events;
    ev.on('enemy:hurt', ({ enemy }) => {
      this.unlock('monster', enemy.def.id);
      this.checkAchievements();
    });
    ev.on('enemy:died', ({ enemy }) => {
      this.unlock('monster', enemy.def.id);
      this.checkAchievements();
    });
    ev.on('boss:spawn', ({ boss }) => {
      const bd = (boss as unknown as { bossDef?: { id: string } }).bossDef;
      if (bd) this.unlock('boss', bd.id);
      this.checkAchievements();
    });
    ev.on('item:acquired', ({ itemId }) => {
      this.unlock('item', itemId);
      this.checkAchievements();
    });
    ev.on('equipment:changed', () => {
      this.scanEquipment();
      this.checkAchievements();
    });
    ev.on('room:cleared', () => this.checkAchievements());
    ev.on('room:entered', () => this.scanEquipment());
    ev.on('floor:enter', () => {
      this.scanEquipment();
      this.checkAchievements();
    });
    ev.on('player:levelup', () => this.checkAchievements());
    ev.on('game:over', () => this.checkAchievements());
  }

  /** 解锁一条图鉴（跨局持久；新解锁返回 true） */
  unlock(kind: CodexKind, id: string): boolean {
    const key = `${kind}:${id}`;
    if (this.entries.has(key) || !ENTRY_BY_KEY[key]) return false;
    this.entries.add(key);
    this.persist();
    return true;
  }

  isUnlocked(key: string): boolean {
    return this.entries.has(key);
  }

  isAchievementUnlocked(id: string): boolean {
    return this.achievements.has(id);
  }

  unlockedCount(): number {
    return this.entries.size;
  }

  totalCount(): number {
    return CODEX_ENTRIES.length;
  }

  achievementsUnlocked(): number {
    return this.achievements.size;
  }

  achievementsTotal(): number {
    return ACHIEVEMENTS.length;
  }

  /** 扫描当前装备：武器按 kind 解锁武器图鉴，护甲 / 饰品按 baseId 解锁装备图鉴 */
  scanEquipment(): void {
    const p = this.world.player;
    for (const w of p.weapons) {
      if (w && w.kind) this.unlock('weapon', w.kind);
    }
    for (const inst of [p.armor, p.accessories[0], p.accessories[1]]) {
      if (inst) this.unlock('equipment', inst.baseId);
    }
  }

  /** 检查全部成就；新解锁的弹出提示并播放音效 */
  checkAchievements(): void {
    for (let i = 0; i < ACHIEVEMENTS.length; i++) {
      const a = ACHIEVEMENTS[i];
      if (this.achievements.has(a.id)) continue;
      let ok = false;
      try {
        ok = a.check(this.world);
      } catch {
        ok = false;
      }
      if (!ok) continue;
      this.achievements.add(a.id);
      this.persist();
      this.world.events.emit('ui:toast', { text: `成就解锁：${a.name} — ${a.desc}`, color: '#ffd24a' });
      this.world.audio.play('levelup');
    }
  }

  private persist(): void {
    try {
      this.world.save.writeCodex({ entries: Array.from(this.entries), achievements: Array.from(this.achievements) });
    } catch {
      // 存储失败不影响游戏
    }
  }
}
