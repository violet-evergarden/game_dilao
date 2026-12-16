/**
 * 道具特殊效果实现表：key = 道具 id，值是该道具的钩子（见 contracts.ts 的 ItemHooks）。
 * 每个钩子通过 w.items.count(id) 取层数 n，效果严格对应 docs/ARCHITECTURE.md 第 9.1 章。
 * 追加伤害一律用 kind: 'dot'（不触发命中钩子）。
 */
import type { IEnemy, IWorld, ItemHooks } from '../core/contracts';
import { distSq } from '../core/math';

/** 守护之盾：每个世界累计的计时秒数 */
const shieldTimers = new WeakMap<IWorld, number>();

/** 油瓶用：记录敌人受击时是否处于灼烧（敌人死亡时状态会被清空） */
const burningAtHurt = new WeakMap<IWorld, WeakSet<IEnemy>>();

/** 在物品系统创建时调用一次：监听受击事件，快照敌人灼烧状态 */
export function attachItemEffectListeners(w: IWorld): void {
  if (burningAtHurt.has(w)) return;
  const set = new WeakSet<IEnemy>();
  burningAtHurt.set(w, set);
  w.events.on('enemy:hurt', ({ enemy }) => {
    if (w.combat.hasStatus(enemy, 'burn')) set.add(enemy);
    else set.delete(enemy);
  });
}

/** 敌人是否可被攻击 */
function targetable(e: IEnemy): boolean {
  return e.alive && e.state !== 'dead';
}

/** 距离平方 */
function near(ax: number, ay: number, bx: number, by: number, range: number): boolean {
  return distSq(ax, ay, bx, by) <= range * range;
}

export const ITEM_HOOKS: Record<string, ItemHooks> = {
  // ---- 火焰 ----
  fire_core: {
    attack(w, info) {
      const n = w.items.count('fire_core');
      if (n <= 0) return;
      info.burnDps += 2 * n;
      info.burnTime = Math.max(info.burnTime, 3);
    },
  },

  hot_blood: {
    attack(w, info) {
      const n = w.items.count('hot_blood');
      if (n <= 0) return;
      if (info.burnDps > 0) info.burnDps *= 2;
    },
  },

  oil_flask: {
    kill(w, enemy) {
      const n = w.items.count('oil_flask');
      if (n <= 0) return;
      const burning = w.combat.hasStatus(enemy, 'burn') || (burningAtHurt.get(w)?.has(enemy) ?? false);
      if (!burning) return;
      const radius = 22;
      const damage = w.player.stats.attack * (0.75 + 0.25 * n);
      w.combat.explode(enemy.x, enemy.y, radius, damage, w.player);
    },
  },

  blast_rune: {
    dealtDamage(w, enemy, _dealt, info) {
      const n = w.items.count('blast_rune');
      if (n <= 0) return;
      if (!info.crit) return;
      const damage = w.player.stats.attack * 0.8;
      w.combat.explode(enemy.x, enemy.y, 18, damage, w.player);
    },
  },

  // ---- 冰霜 ----
  frost_rune: {
    attack(w, info) {
      const n = w.items.count('frost_rune');
      if (n <= 0) return;
      info.slowPct = Math.max(info.slowPct, n >= 2 ? 0.45 : 0.3);
      info.slowTime = Math.max(info.slowTime, 2);
    },
  },

  ice_hammer: {
    dealtDamage(w, enemy, dealt) {
      const n = w.items.count('ice_hammer');
      if (n <= 0 || !targetable(enemy)) return;
      if (!w.combat.hasStatus(enemy, 'slow') && !w.combat.hasStatus(enemy, 'stun')) return;
      const mult = n >= 2 ? 0.6 : 0.4;
      w.damage.damageEnemy(enemy, dealt * mult, { kind: 'dot', from: w.player });
    },
  },

  frozen_heart: {
    dealtDamage(w, enemy) {
      const n = w.items.count('frozen_heart');
      if (n <= 0 || !targetable(enemy)) return;
      if (!w.combat.hasStatus(enemy, 'slow')) return;
      if (w.combat.hasStatus(enemy, 'stun')) return;
      if (enemy.freezeImmune > 0) return;
      w.combat.applyStatus(enemy, 'stun', 1, 1);
    },
  },

  // ---- 雷电 ----
  thunder_stone: {
    dealtDamage(w, enemy) {
      const n = w.items.count('thunder_stone');
      if (n <= 0) return;
      if (!w.rng.chance(0.25)) return;
      const maxTargets = 2 + n;
      const range = 60;
      const candidates: { e: IEnemy; d: number }[] = [];
      for (let i = 0; i < w.enemies.length; i++) {
        const e = w.enemies[i];
        if (e === enemy || e.id === enemy.id || !targetable(e)) continue;
        const dx = e.x - enemy.x;
        const dy = e.y - enemy.y;
        const d = dx * dx + dy * dy;
        if (d > range * range) continue;
        candidates.push({ e, d });
      }
      candidates.sort((a, b) => a.d - b.d);
      const damage = w.player.stats.attack * 0.6;
      const count = Math.min(candidates.length, maxTargets);
      const fromX = enemy.x;
      const fromY = enemy.y;
      for (let i = 0; i < count; i++) {
        const t = candidates[i].e;
        w.fx.bolt(fromX, fromY, t.x, t.y, '#ffd24a');
        w.damage.damageEnemy(t, damage, { kind: 'dot', from: w.player });
        w.fx.burst('zap', t.x, t.y);
      }
    },
  },

  storm_eye: {
    dodge(w) {
      const n = w.items.count('storm_eye');
      if (n <= 0) return;
      const p = w.player;
      const damage = p.stats.attack * 1.2;
      const range = 48;
      for (let i = 0; i < w.enemies.length; i++) {
        const e = w.enemies[i];
        if (!targetable(e)) continue;
        if (!near(e.x, e.y, p.x, p.y, range)) continue;
        w.damage.damageEnemy(e, damage, { kind: 'dot', from: p });
        w.combat.applyStatus(e, 'stun', 1, 0.4);
      }
    },
  },

  // ---- 召唤 ----
  ghost_lantern: {
    update(w) {
      const n = w.items.count('ghost_lantern');
      if (n <= 0) return;
      const want = Math.min(n, 3);
      let count = 0;
      for (let i = 0; i < w.allies.length; i++) {
        if (w.allies[i].kind === 'wisp') count++;
      }
      if (count < want) {
        for (let i = count; i < want; i++) {
          w.spawnAlly('wisp', w.player.x, w.player.y, Infinity);
        }
      } else if (count > want) {
        let extra = count - want;
        for (let i = w.allies.length - 1; i >= 0 && extra > 0; i--) {
          if (w.allies[i].kind !== 'wisp') continue;
          w.allies[i].alive = false;
          w.allies.splice(i, 1);
          extra--;
        }
      }
    },
  },

  bone_horn: {
    kill(w, enemy) {
      const n = w.items.count('bone_horn');
      if (n <= 0) return;
      const chance = n >= 2 ? 0.3 : 0.2;
      if (!w.rng.chance(chance)) return;
      w.spawnAlly('skeleton', enemy.x, enemy.y, 12);
    },
  },

  // ---- 守护 ----
  thorn_armor: {
    playerHurt(w, from, amount) {
      const n = w.items.count('thorn_armor');
      if (n <= 0 || !from) return;
      const enemy = from as IEnemy;
      if (!enemy.def || !Array.isArray(enemy.statuses)) return;
      if (!targetable(enemy)) return;
      const p = w.player;
      if (!near(enemy.x, enemy.y, p.x, p.y, 80)) return;
      const mult = n >= 2 ? 3 : 2;
      w.damage.damageEnemy(enemy, amount * mult, { kind: 'dot', from: p });
    },
  },

  guardian_shield: {
    update(w, dt) {
      const n = w.items.count('guardian_shield');
      if (n <= 0) return;
      let t = (shieldTimers.get(w) ?? 0) + dt;
      const EPS = 1e-9;
      while (t >= 8 - EPS) {
        t -= 8;
        if (t < 0) t = 0;
        const p = w.player;
        if (p.shield < 2) p.shield += 1;
      }
      shieldTimers.set(w, t);
    },
  },

  // ---- 急速 / 暴击 / 毒素 ----
  twin_rune: {
    attack(w, info) {
      const n = w.items.count('twin_rune');
      if (n <= 0) return;
      if (!info.ranged) return;
      const chance = n >= 2 ? 0.5 : 0.3;
      if (w.rng.chance(chance)) info.extraProjectiles += 1;
    },
  },

  pierce_arrow: {
    attack(w, info) {
      const n = w.items.count('pierce_arrow');
      if (n <= 0) return;
      if (info.ranged) info.pierce += n;
    },
  },

  berserk_mark: {
    attack(w, info) {
      const n = w.items.count('berserk_mark');
      if (n <= 0) return;
      const p = w.player;
      if (p.hp < p.stats.maxHp * 0.3) info.damageMult *= 1.5;
    },
  },

  venom_sac: {
    attack(w, info) {
      const n = w.items.count('venom_sac');
      if (n <= 0) return;
      info.poisonDps += 1.5 * n;
      info.poisonTime = Math.max(info.poisonTime, 4);
    },
  },
};
