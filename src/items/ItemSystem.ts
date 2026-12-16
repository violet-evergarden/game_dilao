/**
 * 物品系统：被动道具、背包与装备栏管理、最终属性重算、道具钩子与饰品特殊效果派发。
 * 数值与规则见 docs/ARCHITECTURE.md 第 8.1、9.1、9.2、9.5 章。
 */
import type {
  AttackInfo,
  DamageInfo,
  EquipSlot,
  EquipmentInstance,
  IEnemy,
  IEntity,
  IItemHookRunner,
  IItemSystem,
  IRoom,
  IWorld,
  ItemStack,
  PlayerStats,
  StatMods,
} from '../core/contracts';
import { distSq } from '../core/math';
import { ITEM_BY_ID } from '../data/items';
import { ITEM_HOOKS, attachItemEffectListeners } from './ItemEffects';

type ModSum = Record<keyof StatMods, number>;

/** 反弹伤害判定距离（像素） */
const THORNS_RANGE = 80;

export class ItemSystem implements IItemSystem {
  readonly items: ItemStack[] = [];
  readonly bag: EquipmentInstance[] = [];
  readonly bagCapacity = 8;
  readonly hooks: IItemHookRunner;

  /** 上一次记录的玩家所在房间，用于 shield_room 检测进房 */
  private lastRoom: IRoom | null = null;
  /** dealtDamage / kill 派发防递归标记 */
  private dispatching = false;

  constructor(private readonly world: IWorld) {
    attachItemEffectListeners(world);
    this.hooks = {
      attack: (info) => this.dispatchAttack(info),
      dealtDamage: (enemy, dealt, info) => this.dispatchDealtDamage(enemy, dealt, info),
      kill: (enemy) => this.dispatchKill(enemy),
      playerHurt: (from, amount) => this.dispatchPlayerHurt(from, amount),
      dodge: () => this.dispatchDodge(),
      update: (dt) => this.dispatchUpdate(dt),
    };
  }

  /** 新开一局：清空已拥有的道具与背包 */
  reset(): void {
    this.items.length = 0;
    this.bag.length = 0;
    this.lastRoom = null;
  }

  // ------------------------------------------------------------
  // 道具
  // ------------------------------------------------------------

  has(id: string): boolean {
    return this.count(id) > 0;
  }

  count(id: string): number {
    for (let i = 0; i < this.items.length; i++) {
      if (this.items[i].id === id) return this.items[i].count;
    }
    return 0;
  }

  addItem(id: string): boolean {
    const def = ITEM_BY_ID[id];
    if (!def) return false;
    let stack: ItemStack | undefined;
    for (let i = 0; i < this.items.length; i++) {
      if (this.items[i].id === id) {
        stack = this.items[i];
        break;
      }
    }
    if (stack) {
      if (stack.count >= def.maxStacks) return false;
      stack.count += 1;
    } else {
      if (def.maxStacks <= 0) return false;
      stack = { id, count: 1 };
      this.items.push(stack);
    }
    this.recompute();
    this.world.events.emit('item:acquired', { itemId: id });
    return true;
  }

  removeItem(id: string, count = 1): void {
    for (let i = 0; i < this.items.length; i++) {
      if (this.items[i].id !== id) continue;
      this.items[i].count -= count;
      if (this.items[i].count <= 0) this.items.splice(i, 1);
      this.recompute();
      return;
    }
  }

  // ------------------------------------------------------------
  // 背包与装备
  // ------------------------------------------------------------

  addToBag(inst: EquipmentInstance): boolean {
    if (this.bag.length >= this.bagCapacity) return false;
    this.bag.push(inst);
    return true;
  }

  removeFromBag(inst: EquipmentInstance): void {
    const i = this.bag.indexOf(inst);
    if (i >= 0) this.bag.splice(i, 1);
  }

  equip(inst: EquipmentInstance, slot?: EquipSlot): EquipmentInstance | null {
    const p = this.world.player;
    let target: EquipSlot;
    if (inst.slot === 'weapon') {
      if (slot === 'weapon0' || slot === 'weapon1') {
        target = slot;
      } else if (!p.weapons[0]) {
        target = 'weapon0';
      } else if (!p.weapons[1]) {
        target = 'weapon1';
      } else {
        target = p.activeWeapon === 1 ? 'weapon1' : 'weapon0';
      }
    } else if (inst.slot === 'armor') {
      target = 'armor';
    } else {
      if (slot === 'accessory0' || slot === 'accessory1') {
        target = slot;
      } else if (!p.accessories[0]) {
        target = 'accessory0';
      } else if (!p.accessories[1]) {
        target = 'accessory1';
      } else {
        target = 'accessory0';
      }
    }

    this.removeFromBag(inst);
    const old = this.getSlot(target);
    if (old === inst) return null;
    this.setSlot(target, inst);
    if (old) this.addToBag(old);
    this.recompute();
    this.world.events.emit('equipment:changed');
    return old;
  }

  unequip(slot: EquipSlot): boolean {
    const inst = this.getSlot(slot);
    if (!inst) return false;
    if (this.bag.length >= this.bagCapacity) return false;
    this.setSlot(slot, null);
    this.bag.push(inst);
    this.recompute();
    this.world.events.emit('equipment:changed');
    return true;
  }

  private getSlot(slot: EquipSlot): EquipmentInstance | null {
    const p = this.world.player;
    switch (slot) {
      case 'weapon0':
        return p.weapons[0] ?? null;
      case 'weapon1':
        return p.weapons[1] ?? null;
      case 'armor':
        return p.armor;
      case 'accessory0':
        return p.accessories[0] ?? null;
      case 'accessory1':
        return p.accessories[1] ?? null;
    }
    return null;
  }

  private setSlot(slot: EquipSlot, inst: EquipmentInstance | null): void {
    const p = this.world.player;
    switch (slot) {
      case 'weapon0':
        p.weapons[0] = inst;
        break;
      case 'weapon1':
        p.weapons[1] = inst;
        break;
      case 'armor':
        p.armor = inst;
        break;
      case 'accessory0':
        p.accessories[0] = inst;
        break;
      case 'accessory1':
        p.accessories[1] = inst;
        break;
    }
  }

  // ------------------------------------------------------------
  // 属性重算
  // ------------------------------------------------------------

  recompute(): void {
    const player = this.world.player;
    const base = player.base;
    const sum: ModSum = {
      maxHp: 0,
      attack: 0,
      attackPct: 0,
      moveSpeedPct: 0,
      attackSpeedPct: 0,
      critRate: 0,
      critDamage: 0,
      defense: 0,
      luck: 0,
      pickupRange: 0,
      lifesteal: 0,
      goldBonus: 0,
      regen: 0,
    };
    const keys = Object.keys(sum) as (keyof StatMods)[];
    const addMods = (mods: StatMods | undefined, mult: number): void => {
      if (!mods) return;
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        const v = mods[k];
        if (v) sum[k] += v * mult;
      }
    };

    this.forEachEquipped((inst) => addMods(inst.mods, 1));
    for (let i = 0; i < this.items.length; i++) {
      const stack = this.items[i];
      const def = ITEM_BY_ID[stack.id];
      if (def?.mods) addMods(def.mods, stack.count);
    }

    const next: PlayerStats = {
      ...base,
      maxHp: Math.max(2, base.maxHp + sum.maxHp),
      attack: (base.attack + sum.attack) * (1 + sum.attackPct / 100),
      moveSpeed: Math.max(30, base.moveSpeed * (1 + sum.moveSpeedPct / 100)),
      attackSpeed: Math.min(3, base.attackSpeed * (1 + sum.attackSpeedPct / 100)),
      critRate: Math.min(0.75, base.critRate + sum.critRate / 100),
      critDamage: base.critDamage + sum.critDamage / 100,
      defense: Math.min(30, base.defense + sum.defense),
      luck: base.luck + sum.luck,
      pickupRange: base.pickupRange + sum.pickupRange,
      lifesteal: base.lifesteal + sum.lifesteal / 100,
      goldBonus: base.goldBonus + sum.goldBonus / 100,
      regen: base.regen + sum.regen,
    };
    Object.assign(player.stats, next);
    if (player.hp > next.maxHp) player.hp = next.maxHp;
  }

  // ------------------------------------------------------------
  // 钩子与饰品特殊效果
  // ------------------------------------------------------------

  private forEachEquipped(fn: (inst: EquipmentInstance) => void): void {
    const p = this.world.player;
    for (let i = 0; i < p.weapons.length; i++) {
      const w = p.weapons[i];
      if (w) fn(w);
    }
    if (p.armor) fn(p.armor);
    for (let i = 0; i < p.accessories.length; i++) {
      const a = p.accessories[i];
      if (a) fn(a);
    }
  }

  private hasSpecial(special: string): boolean {
    let found = false;
    this.forEachEquipped((inst) => {
      if (inst.special === special) found = true;
    });
    return found;
  }

  /** 把 IEntity 识别为敌人（护甲/饰品反弹类效果使用） */
  private enemyFrom(from: IEntity | null): IEnemy | null {
    if (!from) return null;
    const e = from as Partial<IEnemy>;
    if (e.def && Array.isArray(e.statuses)) return from as IEnemy;
    return null;
  }

  private dispatchAttack(info: AttackInfo): void {
    // 饰品特殊效果：余烬（灼烧）/ 霜冻（减速）
    this.forEachEquipped((inst) => {
      if (inst.special === 'ember') {
        info.burnDps = Math.max(info.burnDps, 1.5);
        info.burnTime = Math.max(info.burnTime, 2);
      } else if (inst.special === 'chill') {
        info.slowPct = Math.max(info.slowPct, 0.2);
        info.slowTime = Math.max(info.slowTime, 1.5);
      }
    });
    // 按获得顺序遍历所有已拥有道具
    for (let i = 0; i < this.items.length; i++) {
      const stack = this.items[i];
      if (stack.count <= 0) continue;
      const hook = ITEM_HOOKS[stack.id];
      if (hook?.attack) hook.attack(this.world, info);
    }
  }

  private dispatchDealtDamage(enemy: IEnemy, dealt: number, info: DamageInfo): void {
    if (this.dispatching) return;
    this.dispatching = true;
    try {
      for (let i = 0; i < this.items.length; i++) {
        const stack = this.items[i];
        if (stack.count <= 0) continue;
        const hook = ITEM_HOOKS[stack.id];
        if (hook?.dealtDamage) hook.dealtDamage(this.world, enemy, dealt, info);
      }
    } finally {
      this.dispatching = false;
    }
  }

  private dispatchKill(enemy: IEnemy): void {
    if (this.dispatching) return;
    this.dispatching = true;
    try {
      for (let i = 0; i < this.items.length; i++) {
        const stack = this.items[i];
        if (stack.count <= 0) continue;
        const hook = ITEM_HOOKS[stack.id];
        if (hook?.kill) hook.kill(this.world, enemy);
      }
    } finally {
      this.dispatching = false;
    }
  }

  private dispatchPlayerHurt(from: IEntity | null, amount: number): void {
    for (let i = 0; i < this.items.length; i++) {
      const stack = this.items[i];
      if (stack.count <= 0) continue;
      const hook = ITEM_HOOKS[stack.id];
      if (hook?.playerHurt) hook.playerHurt(this.world, from, amount);
    }
    const enemy = this.enemyFrom(from);
    if (!enemy || !enemy.alive || enemy.state === 'dead') return;
    const p = this.world.player;
    if (distSq(enemy.x, enemy.y, p.x, p.y) > THORNS_RANGE * THORNS_RANGE) return;
    this.forEachEquipped((inst) => {
      if (inst.special === 'thorns') {
        this.world.damage.damageEnemy(enemy, amount, { kind: 'dot', from: p });
      }
    });
  }

  private dispatchDodge(): void {
    for (let i = 0; i < this.items.length; i++) {
      const stack = this.items[i];
      if (stack.count <= 0) continue;
      const hook = ITEM_HOOKS[stack.id];
      if (hook?.dodge) hook.dodge(this.world);
    }
  }

  private dispatchUpdate(dt: number): void {
    for (let i = 0; i < this.items.length; i++) {
      const stack = this.items[i];
      if (stack.count <= 0) continue;
      const hook = ITEM_HOOKS[stack.id];
      if (hook?.update) hook.update(this.world, dt);
    }
    // 护盾护符：进入新房间时至少获得 1 层护盾
    const room = this.world.currentRoom;
    if (room !== this.lastRoom) {
      this.lastRoom = room;
      if (room && this.hasSpecial('shield_room')) {
        const p = this.world.player;
        p.shield = Math.max(p.shield, 1);
      }
    }
  }
}
