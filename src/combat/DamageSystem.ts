/**
 * 伤害系统：玩家 → 敌人、敌人 → 玩家、治疗与击杀结算。
 * 随机数统一走 world.rng，保证同种子可复现；数值公式见 docs/ARCHITECTURE.md 第 7.3 章。
 *
 * 反馈分级（第 7 批）：按 DamageKind 查 FEEDBACK 表决定爆点 / 圆环 / 音效 / 顿帧 / 飘字颜色。
 * 持续伤害（dot）不再触发顿帧与打击音，只留小号彩色飘字和极小的元素粒子，避免高频跳伤把画面打碎。
 */
import { COMBO_WINDOW } from '../core/contracts';
import type {
  DamageInfo,
  DamageKind,
  FxKind,
  IEnemy,
  IEntity,
  IDamageSystem,
  IWorld,
  SfxName,
} from '../core/contracts';
import { scaleEnemyStats } from '../data/enemies';

// 与 Palette 一致的十六进制值（不额外引入渲染层依赖）
/** 伤害数字：红色 */
const COLOR_DAMAGE = '#f0705a'; // Palette.red4
/** 暴击数字：更亮的橙红色，配合大字与暴击环区分 */
const COLOR_CRIT = '#f7a83b'; // Palette.orange3
/** 灼烧飘字：橙黄 */
const COLOR_BURN = '#ff9a4a'; // Palette.orange2
/** 中毒飘字：毒绿 */
const COLOR_POISON = '#9be05a'; // Palette.green4
/** 反伤飘字：淡紫 */
const COLOR_THORNS = '#c9a6ff'; // Palette.purple4 系
/** 召唤物飘字：青绿 */
const COLOR_SUMMON = '#8ee8d0'; // Palette.teal4
/** 范围伤害飘字：亮橙 */
const COLOR_AOE = '#ffb066';

/** 各伤害类型的飘字颜色（导出供 HUD / 测试引用） */
/** 按敌人类型的命中粒子（第 8 批 V6）：黏液怪 → 绿色黏液，骷髅 / 骸骨领主 → 骨屑，幽灵 / 深渊之主 → 幽蓝鬼火，弓手 / 守卫 → 血花 */
const HIT_BURST_BY_DEF: Record<string, FxKind> = {
  slime: 'goo',
  skeleton: 'bone',
  ghost: 'wisp',
  archer: 'blood',
  guard: 'blood',
  bomber: 'blood',
  boss_slime: 'goo',
  boss_bone: 'bone',
  boss_abyss: 'wisp',
};

export const DAMAGE_TEXT_COLORS = {
  normal: COLOR_DAMAGE,
  crit: COLOR_CRIT,
  burn: COLOR_BURN,
  poison: COLOR_POISON,
  thorns: COLOR_THORNS,
  summon: COLOR_SUMMON,
  aoe: COLOR_AOE,
} as const;

/** 一种伤害类型的表现配置 */
interface Feedback {
  /** 命中爆点预设；null = 无 */
  burst: FxKind | null;
  /** 命中圆环（可选） */
  ringRadius: number;
  ringColor: string;
  ringDuration: number;
  /** 打击音；null = 静音（持续伤害等不播打击音） */
  sound: SfxName | null;
  /** 顿帧（秒）；0 = 不顿帧 */
  hitstop: number;
  /** 飘字颜色（暴击统一用 COLOR_CRIT 并放大） */
  textColor: string;
  /** 敌人受击白闪时长（秒） */
  flash: number;
}

/** 按伤害类型分级的反馈表（暴击在上面再覆盖四件事：爆点 crit / 圆环 / crit 音效 / 大字） */
const FEEDBACK: Record<DamageKind, Feedback> = {
  melee: { burst: 'hit', ringRadius: 0, ringColor: '', ringDuration: 0, sound: 'hit', hitstop: 0.03, textColor: COLOR_DAMAGE, flash: 0.1 },
  projectile: { burst: 'hit', ringRadius: 0, ringColor: '', ringDuration: 0, sound: 'hit', hitstop: 0.02, textColor: COLOR_DAMAGE, flash: 0.1 },
  aoe: { burst: 'spark', ringRadius: 10, ringColor: '#f7a83b', ringDuration: 0.14, sound: 'hit', hitstop: 0.05, textColor: COLOR_AOE, flash: 0.12 },
  dot: { burst: null, ringRadius: 0, ringColor: '', ringDuration: 0, sound: null, hitstop: 0, textColor: COLOR_BURN, flash: 0.05 },
  thorns: { burst: 'spark', ringRadius: 0, ringColor: '', ringDuration: 0, sound: null, hitstop: 0, textColor: COLOR_THORNS, flash: 0.06 },
  summon: { burst: 'magic', ringRadius: 0, ringColor: '', ringDuration: 0, sound: 'hit', hitstop: 0, textColor: COLOR_SUMMON, flash: 0.08 },
  contact: { burst: 'hit', ringRadius: 0, ringColor: '', ringDuration: 0, sound: 'hit', hitstop: 0.02, textColor: COLOR_DAMAGE, flash: 0.1 },
  hazard: { burst: 'hit', ringRadius: 0, ringColor: '', ringDuration: 0, sound: 'hit', hitstop: 0.02, textColor: COLOR_DAMAGE, flash: 0.1 },
};

export class DamageSystem implements IDamageSystem {
  constructor(private readonly world: IWorld) {}

  rollPlayerDamage(mult: number, critBonus = 0): { amount: number; crit: boolean } {
    const stats = this.world.player.stats;
    const rng = this.world.rng;
    const crit = rng.chance(Math.min(0.75, stats.critRate + critBonus / 100));
    const amount = stats.attack * mult * (crit ? stats.critDamage : 1) * rng.range(0.9, 1.1);
    return { amount, crit };
  }

  damageEnemy(enemy: IEnemy, amount: number, info: Partial<DamageInfo> = {}): number {
    if (!enemy.alive || enemy.state === 'dead' || enemy.invulnerable) return 0;

    const world = this.world;
    const kind: DamageKind = info.kind ?? 'projectile';
    const from: IEntity | null = info.from ?? null;
    const armorPen = info.armorPen ?? 0;
    const crit = info.crit ?? false;
    const knockX = info.knockX ?? 0;
    const knockY = info.knockY ?? 0;
    const fb = FEEDBACK[kind] ?? FEEDBACK.projectile;

    // 防御减伤：def / (def + 20)，坦克额外 +4 防御；至少造成 1 点
    const defense = (enemy.def.defense + (enemy.tank ? 4 : 0)) * (1 - armorPen);
    const final = Math.max(1, Math.round(amount * (1 - defense / (defense + 20))));

    enemy.hp -= final;
    enemy.flash = fb.flash;
    world.stats.damageDealt += final;

    // 击退：坦克与 Boss 免疫击退，其余按击退抗性衰减
    const k = enemy.tank || enemy.boss ? 0 : Math.max(0, 1 - enemy.def.knockbackResist);
    enemy.knockVx += knockX * k;
    enemy.knockVy += knockY * k;

    // 吸血：非持续伤害时按比例回复，用概率取整 floor(x) + (rng < frac ? 1 : 0)
    if (kind !== 'dot' && world.player.stats.lifesteal > 0) {
      const raw = final * world.player.stats.lifesteal;
      const whole = Math.floor(raw);
      const heal = whole + (world.rng.chance(raw - whole) ? 1 : 0);
      if (heal > 0) this.healPlayer(heal);
    }

    // 表现：按伤害类型分级（飘字颜色 / 爆点 / 圆环 / 音效 / 顿帧）
    const isDot = kind === 'dot';
    let textColor = fb.textColor;
    if (isDot && info.status === 'poison') textColor = COLOR_POISON;
    if (world.settings.damageNumbers) {
      world.fx.text(enemy.x, enemy.y - enemy.hh - 6, String(final), crit ? COLOR_CRIT : textColor, crit);
    }
    // 按敌人类型的命中粒子（第 8 批 V6）：与主爆点叠加，持续伤害不触发
    const typeBurst = isDot ? undefined : HIT_BURST_BY_DEF[enemy.def.id];
    if (crit) {
      if (typeBurst) world.fx.burst(typeBurst, enemy.x, enemy.y);
      world.fx.burst('crit', enemy.x, enemy.y);
      world.fx.ring(enemy.x, enemy.y, 11, COLOR_CRIT, 0.16);
      world.audio.play('crit');
    } else {
      if (isDot) {
        // 持续伤害只留极小的元素粒子
        if (info.status === 'poison') world.fx.burst('poison', enemy.x, enemy.y);
        else world.fx.burst('ember', enemy.x, enemy.y);
      } else {
        if (typeBurst) world.fx.burst(typeBurst, enemy.x, enemy.y);
        if (fb.burst) world.fx.burst(fb.burst, enemy.x, enemy.y);
      }
      if (fb.ringRadius > 0) world.fx.ring(enemy.x, enemy.y, fb.ringRadius, fb.ringColor, fb.ringDuration);
      if (fb.sound) world.audio.play(fb.sound);
    }
    world.events.emit('enemy:hurt', { enemy, amount: final, crit });
    if (!isDot) {
      const hitstop = crit ? 0.06 : fb.hitstop;
      if (hitstop > 0) world.events.emit('fx:hitstop', { duration: hitstop });
      // 连击：非持续伤害命中累加（不存档）
      const p = world.player;
      p.combo++;
      p.comboTimer = COMBO_WINDOW;
      if (p.combo > p.maxCombo) p.maxCombo = p.combo;
    }

    // 道具钩子：dot 不触发（防止持续伤害与道具产生递归）
    const damageInfo: DamageInfo = { amount: final, crit, kind, from, knockX, knockY, armorPen, status: info.status };
    if (kind !== 'dot') world.items.hooks.dealtDamage(enemy, final, damageInfo);

    if (enemy.hp <= 0) this.killEnemy(enemy);
    return final;
  }

  damagePlayer(amount: number, from: IEntity | null, kind: DamageKind): number {
    const world = this.world;
    const player = world.player;
    if (player.dead) return 0;

    const defense = player.stats.defense;
    const final = Math.max(1, Math.round(amount * (1 - defense / (defense + 20))));
    // takeDamage 负责无敌帧、护盾、扣血与死亡事件
    const dealt = player.takeDamage(final, from, kind);
    if (dealt > 0) {
      world.stats.damageTaken += dealt;
      world.events.emit('fx:shake', { amount: 3, duration: 0.2 });
      world.audio.play('hurt');
      world.items.hooks.playerHurt(from, dealt);
    }
    return dealt;
  }

  healPlayer(amount: number): number {
    return this.world.player.heal(amount);
  }

  /** 击杀流程：进入死亡状态、结算奖励与掉落；精英 / Boss 的击杀反馈更重并弹提示 */
  private killEnemy(enemy: IEnemy): void {
    const world = this.world;
    enemy.hp = 0;
    enemy.die();
    world.stats.kills++;
    if (enemy.boss) world.stats.bossKills++;
    world.audio.play('kill');
    world.fx.burst('death', enemy.x, enemy.y);
    if (enemy.boss) {
      world.fx.burst('explosion', enemy.x, enemy.y);
      world.fx.ring(enemy.x, enemy.y, 26, '#f7a83b', 0.45);
    } else if (enemy.elite) {
      world.fx.burst('crit', enemy.x, enemy.y);
      world.fx.ring(enemy.x, enemy.y, 20, '#ffd24a', 0.3);
      world.events.emit('ui:toast', { text: '精英击杀', color: '#ffd24a' });
    } else {
      world.fx.ring(enemy.x, enemy.y, 14, '#b07cf0', 0.2);
    }
    world.events.emit('enemy:died', { enemy });
    world.level.addXp(enemy.boss && 'bossDef' in enemy ? (enemy as unknown as { bossDef: { xp: number } }).bossDef.xp : scaleEnemyStats(enemy.def, world.floor, enemy.elite).xp);
    world.loot.dropFromEnemy(enemy);
    world.items.hooks.kill(enemy);
  }
}
