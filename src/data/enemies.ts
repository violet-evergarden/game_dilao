/**
 * 怪物与 Boss 数值表（M4 平衡设计，来源：docs/ARCHITECTURE.md 第 8.3、6.4、10 章）。
 * 这里的数值是第 1 层的基础值；实际数值由 scaleEnemyStats 按层数与精英标记缩放。
 */
import type { BossDef, EnemyDef } from '../core/contracts';

export const ENEMY_DEFS: Record<string, EnemyDef> = {
  slime: {
    id: 'slime',
    name: '史莱姆',
    sprite: 'slime',
    ai: 'slime',
    hp: 30,
    attack: 1,
    defense: 0,
    speed: 36,
    hw: 5,
    hh: 5,
    aggroRange: 100,
    attackRange: 12,
    keepDistance: 0,
    attackCooldown: 0.9,
    windup: 0.3,
    contactDamage: 1,
    projectileSpeed: 0,
    projectileSprite: '',
    projectileRadius: 0,
    xp: 5,
    goldMin: 1,
    goldMax: 4,
    flying: false,
    elite: false,
    boss: false,
    knockbackResist: 0,
    desc: '一蹦一跳的黏液怪，碰到就会受伤。',
  },
  bomber: {
    id: 'bomber',
    name: '自爆虫',
    sprite: 'bomber',
    ai: 'bomber',
    hp: 16,
    attack: 5,
    defense: 0,
    speed: 58,
    hw: 5,
    hh: 4,
    aggroRange: 120,
    attackRange: 26,
    keepDistance: 0,
    attackCooldown: 2.4,
    windup: 0.7,
    contactDamage: 0,
    projectileSpeed: 0,
    projectileSprite: '',
    projectileRadius: 0,
    xp: 6,
    goldMin: 2,
    goldMax: 4,
    flying: false,
    elite: false,
    boss: false,
    knockbackResist: 0,
    desc: '鼓胀的赤红爆裂虫：贴近后停顿蓄爆，炸伤范围内的所有目标（也会误伤同伴）。',
  },
  skeleton: {
    id: 'skeleton',
    name: '骷髅兵',
    sprite: 'skeleton',
    ai: 'melee',
    hp: 40,
    attack: 3,
    defense: 0,
    speed: 54,
    hw: 5,
    hh: 6,
    aggroRange: 110,
    attackRange: 20,
    keepDistance: 0,
    attackCooldown: 1.0,
    windup: 0.32,
    contactDamage: 0,
    projectileSpeed: 0,
    projectileSprite: '',
    projectileRadius: 0,
    xp: 8,
    goldMin: 2,
    goldMax: 6,
    flying: false,
    elite: false,
    boss: false,
    knockbackResist: 0.2,
    desc: '举着锈剑的骸骨，会先蓄力再突刺。',
  },
  archer: {
    id: 'archer',
    name: '弓箭手',
    sprite: 'archer',
    ai: 'ranged',
    hp: 26,
    attack: 3,
    defense: 0,
    speed: 44,
    hw: 5,
    hh: 6,
    aggroRange: 140,
    attackRange: 160,
    keepDistance: 64,
    attackCooldown: 1.6,
    windup: 0.55,
    contactDamage: 0,
    projectileSpeed: 130,
    projectileSprite: 'proj_arrow',
    projectileRadius: 2,
    xp: 9,
    goldMin: 3,
    goldMax: 7,
    flying: false,
    elite: false,
    boss: false,
    knockbackResist: 0,
    desc: '保持距离放冷箭，瞄准线出现后记得躲开。',
  },
  ghost: {
    id: 'ghost',
    name: '幽灵',
    sprite: 'ghost',
    ai: 'ghost',
    hp: 34,
    attack: 3,
    defense: 0,
    speed: 58,
    hw: 5,
    hh: 6,
    aggroRange: 130,
    attackRange: 14,
    keepDistance: 0,
    attackCooldown: 1.0,
    windup: 0.3,
    contactDamage: 3,
    projectileSpeed: 0,
    projectileSprite: '',
    projectileRadius: 0,
    xp: 13,
    goldMin: 3,
    goldMax: 8,
    flying: true,
    elite: false,
    boss: false,
    knockbackResist: 0.5,
    desc: '飘忽不定，能越过深坑，接触即造成伤害。',
  },
  guard: {
    id: 'guard',
    name: '地牢守卫',
    sprite: 'guard',
    ai: 'guard',
    hp: 95,
    attack: 4,
    defense: 3,
    speed: 34,
    hw: 7,
    hh: 7,
    aggroRange: 110,
    attackRange: 24,
    keepDistance: 0,
    attackCooldown: 1.7,
    windup: 0.6,
    contactDamage: 0,
    projectileSpeed: 0,
    projectileSprite: '',
    projectileRadius: 0,
    xp: 20,
    goldMin: 6,
    goldMax: 12,
    flying: false,
    elite: false,
    boss: false,
    knockbackResist: 0.7,
    desc: '身披重甲，行动迟缓但挥锤范围很大。',
  },
};

/** 某一层战斗房间的刷怪配置（下标 = 层数 − 1） */
export interface FloorSpawnTable {
  /** 怪物池：id / 预算费用 / 抽取权重 */
  pool: { id: string; cost: number; weight: number }[];
  budgetMin: number;
  budgetMax: number;
}

export const FLOOR_SPAWN: FloorSpawnTable[] = [
  {
    pool: [
      { id: 'slime', cost: 1, weight: 5 },
      { id: 'skeleton', cost: 2, weight: 3 },
      { id: 'archer', cost: 2, weight: 2 },
    ],
    budgetMin: 10,
    budgetMax: 15,
  },
  {
    pool: [
      { id: 'slime', cost: 1, weight: 2 },
      { id: 'skeleton', cost: 2, weight: 4 },
      { id: 'archer', cost: 2, weight: 3 },
      { id: 'ghost', cost: 3, weight: 3 },
      { id: 'guard', cost: 4, weight: 1 },
      { id: 'bomber', cost: 2, weight: 2 },
    ],
    budgetMin: 16,
    budgetMax: 22,
  },
  {
    pool: [
      { id: 'skeleton', cost: 2, weight: 4 },
      { id: 'archer', cost: 2, weight: 3 },
      { id: 'ghost', cost: 3, weight: 3 },
      { id: 'guard', cost: 4, weight: 2 },
      { id: 'bomber', cost: 2, weight: 3 },
    ],
    budgetMin: 24,
    budgetMax: 32,
  },
];

export const BOSS_DEFS: BossDef[] = [
  {
    id: 'boss_slime',
    name: '史莱姆王',
    title: '第一层之主',
    sprite: 'boss_slime',
    hp: 420,
    attack: 2,
    defense: 0,
    speed: 36,
    hw: 13,
    hh: 12,
    phases: [
      { hpThreshold: 1, patterns: ['hopSlam', 'ringSpit'], interval: 1.6 },
      { hpThreshold: 0.6, patterns: ['hopSlam', 'ringSpit', 'summon'], interval: 1.3 },
      { hpThreshold: 0.3, patterns: ['hopSlam', 'ringSpit', 'summon'], interval: 1.0 },
    ],
    xp: 60,
    gold: 40,
    desc: '戴着王冠的巨型史莱姆，跃起砸地并喷吐黏液弹。',
  },
  {
    id: 'boss_bone',
    name: '骸骨领主',
    title: '第二层之主',
    sprite: 'boss_bone',
    hp: 760,
    attack: 2,
    defense: 2,
    speed: 40,
    hw: 12,
    hh: 14,
    phases: [
      { hpThreshold: 1, patterns: ['aimedVolley', 'dashCharge', 'summon'], interval: 1.5 },
      { hpThreshold: 0.6, patterns: ['aimedVolley', 'dashCharge', 'spiral', 'summon'], interval: 1.2 },
      { hpThreshold: 0.3, patterns: ['spiral', 'spikeRain', 'dashCharge'], interval: 0.9 },
    ],
    xp: 120,
    gold: 70,
    desc: '统领亡者的君主，冲锋、齐射并召唤骸骨。',
  },
  {
    id: 'boss_abyss',
    name: '深渊之主',
    title: '第三层之主',
    sprite: 'boss_abyss',
    hp: 1200,
    attack: 3,
    defense: 3,
    speed: 44,
    hw: 16,
    hh: 20,
    phases: [
      { hpThreshold: 1, patterns: ['meteor', 'fan', 'blink'], interval: 1.4 },
      { hpThreshold: 0.66, patterns: ['ringBurst', 'abyssRay', 'blink', 'summon'], interval: 1.1 },
      { hpThreshold: 0.33, patterns: ['meteor', 'fan', 'abyssRay', 'ringBurst'], interval: 0.8 },
    ],
    xp: 200,
    gold: 120,
    desc: '盘踞在深渊尽头的存在，弹幕与射线交织。',
  },
];

/** 缩放后的怪物数值 */
export interface ScaledEnemyStats {
  hp: number;
  attack: number;
  contactDamage: number;
  hw: number;
  hh: number;
  xp: number;
  goldMin: number;
  goldMax: number;
}

/**
 * 按层数与精英标记缩放怪物数值。
 * 层数：生命 × (1 + 0.5 × (层数 − 1))，攻击与接触伤害 + (层数 − 1)。
 * 精英：生命 ×3.5，攻击与接触伤害 ×1.5（向上取整），碰撞盒 ×1.5，经验 ×3.5，金币 ×3。
 */
export function scaleEnemyStats(def: EnemyDef, floor: number, elite: boolean): ScaledEnemyStats {
  const f = Math.max(1, floor) - 1;
  const hp = Math.round(def.hp * (1 + 0.5 * f) * (elite ? 3.5 : 1));
  const attack = elite ? Math.ceil((def.attack + f) * 1.5) : def.attack + f;
  const contactDamage = def.contactDamage > 0 ? (elite ? Math.ceil((def.contactDamage + f) * 1.5) : def.contactDamage + f) : 0;
  const size = elite ? 1.5 : 1;
  return {
    hp,
    attack,
    contactDamage,
    hw: Math.round(def.hw * size),
    hh: Math.round(def.hh * size),
    xp: Math.round(def.xp * (elite ? 3.5 : 1)),
    goldMin: def.goldMin * (elite ? 3 : 1),
    goldMax: def.goldMax * (elite ? 3 : 1),
  };
}
