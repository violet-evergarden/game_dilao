/**
 * 升级强化表（M4 平衡设计，来源：docs/ARCHITECTURE.md 第 8.4 章）。
 * 每次升级从这些强化里按权重抽 3 个不重复的选项；apply 直接修改玩家基础属性。
 */
import type { IWorld, UpgradeDef } from '../core/contracts';

export const UPGRADE_DEFS: UpgradeDef[] = [
  {
    id: 'edge',
    rarity: 2,
    name: '锋刃',
    desc: '攻击力 +20%',
    icon: 'ui_sword',
    weight: 10,
    maxLevel: 8,
    apply(w) {
      w.player.base.attack *= 1.2;
    },
  },
  {
    id: 'vigor',
    rarity: 1,
    name: '强健',
    desc: '最大生命 +2，并回复 2',
    icon: 'ui_heart_plus',
    weight: 10,
    maxLevel: 10,
    apply(w) {
      w.player.base.maxHp += 2;
      w.items.recompute(); // 先让生命上限生效，再回复
      w.player.heal(2);
    },
  },
  {
    id: 'haste',
    rarity: 1,
    name: '急速',
    desc: '攻击速度 +15%',
    icon: 'ui_bolt',
    weight: 9,
    maxLevel: 6,
    apply(w) {
      w.player.base.attackSpeed *= 1.15;
    },
  },
  {
    id: 'step',
    rarity: 0,
    name: '轻步',
    desc: '移动速度 +10%',
    icon: 'ui_boot',
    weight: 8,
    maxLevel: 5,
    apply(w) {
      w.player.base.moveSpeed *= 1.1;
    },
  },
  {
    id: 'keen',
    rarity: 1,
    name: '鹰眼',
    desc: '暴击率 +5%',
    icon: 'ui_crit',
    weight: 8,
    maxLevel: 8,
    apply(w) {
      w.player.base.critRate += 0.05;
    },
  },
  {
    id: 'tough',
    rarity: 1,
    name: '坚韧',
    desc: '防御力 +2',
    icon: 'ui_def',
    weight: 7,
    maxLevel: 6,
    apply(w) {
      w.player.base.defense += 2;
    },
  },
  {
    id: 'deadly',
    rarity: 2,
    name: '致命',
    desc: '暴击伤害 +25%',
    icon: 'ui_skull',
    weight: 6,
    maxLevel: 6,
    apply(w) {
      w.player.base.critDamage += 0.25;
    },
  },
  {
    id: 'heal',
    rarity: 1,
    name: '治疗',
    desc: '立即回复 4 点生命',
    icon: 'ui_heal',
    weight: 6,
    maxLevel: 0,
    apply(w) {
      w.player.heal(4);
    },
  },
  {
    id: 'greed',
    rarity: 1,
    name: '贪婪',
    desc: '金币 +30',
    icon: 'ui_gold',
    weight: 4,
    maxLevel: 0,
    apply(w) {
      w.player.addGold(30);
    },
  },
  {
    id: 'wisdom',
    rarity: 0,
    name: '博学',
    desc: '经验获取 +15%',
    icon: 'ui_xp',
    weight: 4,
    maxLevel: 4,
    apply(w) {
      w.player.base.xpBonus += 0.15;
    },
  },
  {
    id: 'fortune',
    rarity: 0,
    name: '幸运',
    desc: '幸运 +1',
    icon: 'ui_star',
    weight: 4,
    maxLevel: 5,
    apply(w) {
      w.player.base.luck += 1;
    },
  },
  {
    id: 'reach',
    rarity: 0,
    name: '拾荒',
    desc: '拾取范围 +50%',
    icon: 'ui_magnet',
    weight: 3,
    maxLevel: 3,
    apply(w) {
      w.player.base.pickupRange *= 1.5;
    },
  },
  {
    id: 'gift',
    rarity: 2,
    name: '馈赠',
    desc: '随机获得一个被动道具',
    icon: 'ui_gift',
    weight: 2,
    maxLevel: 0,
    apply(w) {
      w.items.addItem(w.loot.rollItemId(w.floor));
    },
  },
];

export const UPGRADE_BY_ID: Record<string, UpgradeDef> = Object.fromEntries(UPGRADE_DEFS.map((d) => [d.id, d]));

/**
 * 升级选项的「属性变化预览」文案（第 8 批 U4）：按玩家当前面板给出 当前值 → 新值。
 * 纯只读计算，不调用 apply、不改动任何状态。
 */
export function upgradePreview(id: string, w: IWorld): string {
  const p = w.player;
  const st = p.stats;
  switch (id) {
    case 'edge':
      return `攻击 ${Math.round(st.attack)} → ${Math.round(st.attack * 1.2)}`;
    case 'vigor':
      return `生命上限 ${st.maxHp} → ${st.maxHp + 2}`;
    case 'haste':
      return `攻速 ${Math.round(st.attackSpeed * 100)}% → ${Math.round((st.attackSpeed + 0.15) * 100)}%`;
    case 'step':
      return `移速 ${Math.round(st.moveSpeed)} → ${Math.round(st.moveSpeed * 1.1)}`;
    case 'keen':
      return `暴击 ${Math.round(st.critRate * 100)}% → ${Math.round(st.critRate * 100) + 5}%`;
    case 'tough':
      return `防御 ${st.defense} → ${st.defense + 2}`;
    case 'deadly':
      return `暴伤 ${Math.round(st.critDamage * 100)}% → ${Math.round(st.critDamage * 100) + 25}%`;
    case 'heal':
      return `生命 ${Math.max(0, Math.ceil(p.hp))} → ${Math.min(st.maxHp, Math.ceil(p.hp) + 4)}`;
    case 'greed':
      return `金币 ${p.gold} → ${p.gold + 30}`;
    case 'wisdom':
      return `经验加成 ${Math.round(st.xpBonus * 100)}% → ${Math.round((st.xpBonus + 0.15) * 100)}%`;
    case 'fortune':
      return `幸运 ${st.luck} → ${st.luck + 1}`;
    case 'reach':
      return `拾取范围 ${Math.round(st.pickupRange)} → ${Math.round(st.pickupRange * 1.5)}`;
    case 'gift':
      return '随机获得 1 个被动道具';
    default:
      return '';
  }
}
