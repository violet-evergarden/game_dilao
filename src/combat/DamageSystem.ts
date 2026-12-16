/**
 * 伤害系统：玩家 → 敌人、敌人 → 玩家、治疗与击杀结算。
 * 随机数统一走 world.rng，保证同种子可复现；数值公式见 docs/ARCHITECTURE.md 第 7.3 章。
 */
import type {
  DamageInfo,
  DamageKind,
  IEnemy,
  IEntity,
  IDamageSystem,
  IWorld,
} from '../core/contracts';
import { scaleEnemyStats } from '../data/enemies';

// 与 Palette 一致的十六进制值（不额外引入渲染层依赖）
/** 伤害数字：红色 */
const COLOR_DAMAGE = '#f0705a'; // Palette.red4
/** 暴击数字：更亮的橙红色，配合大字与暴击环区分 */
const COLOR_CRIT = '#f7a83b'; // Palette.orange3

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

    // 防御减伤：def / (def + 20)，坦克额外 +4 防御；至少造成 1 点
    const defense = (enemy.def.defense + (enemy.tank ? 4 : 0)) * (1 - armorPen);
    const final = Math.max(1, Math.round(amount * (1 - defense / (defense + 20))));

    enemy.hp -= final;
    enemy.flash = 0.1;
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

    // 表现：飘字、粒子、音效、命中事件与顿帧
    if (world.settings.damageNumbers) {
      world.fx.text(enemy.x, enemy.y - enemy.hh - 6, String(final), crit ? COLOR_CRIT : COLOR_DAMAGE, crit);
    }
    world.fx.burst(crit ? 'crit' : 'hit', enemy.x, enemy.y);
    if (crit) world.fx.ring(enemy.x, enemy.y, 11, COLOR_CRIT, 0.16);
    world.audio.play(crit ? 'crit' : 'hit');
    world.events.emit('enemy:hurt', { enemy, amount: final, crit });
    world.events.emit('fx:hitstop', { duration: crit ? 0.06 : 0.03 });

    // 道具钩子：dot 不触发（防止持续伤害与道具产生递归）
    const damageInfo: DamageInfo = { amount: final, crit, kind, from, knockX, knockY, armorPen };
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

  /** 击杀流程：进入死亡状态、结算奖励与掉落 */
  private killEnemy(enemy: IEnemy): void {
    const world = this.world;
    enemy.hp = 0;
    enemy.die();
    world.stats.kills++;
    world.audio.play('kill');
    world.fx.burst('death', enemy.x, enemy.y);
    world.fx.ring(enemy.x, enemy.y, 14, '#b07cf0', 0.2);
    world.events.emit('enemy:died', { enemy });
    world.level.addXp(enemy.boss && 'bossDef' in enemy ? (enemy as unknown as { bossDef: { xp: number } }).bossDef.xp : scaleEnemyStats(enemy.def, world.floor, enemy.elite).xp);
    world.loot.dropFromEnemy(enemy);
    world.items.hooks.kill(enemy);
  }
}
