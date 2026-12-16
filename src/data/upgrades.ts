/**
 * 升级强化表（M4 平衡设计，来源：docs/ARCHITECTURE.md 第 8.4 章）。
 * 每次升级从这些强化里按权重抽 3 个不重复的选项；apply 直接修改玩家基础属性。
 */
import type { UpgradeDef } from '../core/contracts';

export const UPGRADE_DEFS: UpgradeDef[] = [
  {
    id: 'edge',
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
