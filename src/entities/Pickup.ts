/**
 * 拾取物：金币、心与被动道具。进入拾取范围后吸附飞向玩家并结算。
 * 规则见 docs/ARCHITECTURE.md 第 9.3、9.5 章。
 */
import type { IPickup, IWorld, PickupKind } from '../core/contracts';
import { ITEM_BY_ID } from '../data/items';
import { Entity } from './Entity';

/** 刚掉落时的保护时间：期间不吸附也不拾取 */
const PICKUP_GRACE = 0.25;
/** 吸附飞行速度（像素/秒） */
const MAGNET_SPEED = 150;
/** 拾取判定距离（像素） */
const COLLECT_DIST = 6;
const COLLECT_DIST_SQ = COLLECT_DIST * COLLECT_DIST;
/** 道具与心的额外拾取范围 */
const EXTRA_RANGE = 6;
/** 已满层道具转化成的金币数 */
const FULL_STACK_GOLD = 10;

export class Pickup extends Entity implements IPickup {
  kind: PickupKind;
  /** 金币数 / 恢复生命值 */
  value: number;
  /** 被动道具 id（kind = item） */
  itemId: string | null;
  magnet = false;
  age = 0;

  private readonly world: IWorld;

  constructor(
    world: IWorld,
    kind: PickupKind,
    x: number,
    y: number,
    value: number,
    itemId: string | null = null,
  ) {
    super();
    this.world = world;
    this.kind = kind;
    this.value = value;
    this.itemId = itemId;
    this.x = x;
    this.y = y;
    this.px = x;
    this.py = y;
    this.hw = 3;
    this.hh = 3;
    this.sprite =
      kind === 'gold' ? 'pickup_coin' : kind === 'heart' ? 'pickup_heart' : `item_${itemId ?? 'unknown'}`;
  }

  update(dt: number): void {
    if (!this.alive) return;
    const world = this.world;
    const player = world.player;

    this.px = this.x;
    this.py = this.y;
    this.age += dt;

    // 保护期内不吸附也不拾取
    if (this.age < PICKUP_GRACE) return;

    const dx = player.x - this.x;
    const dy = player.y - this.y;
    const d2 = dx * dx + dy * dy;

    // 满血时不吃心：保持不吸附
    if (this.kind === 'heart' && player.hp >= player.stats.maxHp) {
      this.magnet = false;
      return;
    }

    if (!this.magnet) {
      const range = player.stats.pickupRange + (this.kind === 'gold' ? 0 : EXTRA_RANGE);
      if (d2 <= range * range) this.magnet = true;
    }
    if (!this.magnet) return;

    if (d2 <= COLLECT_DIST_SQ) {
      this.collect();
      return;
    }

    // 以 150 像素/秒飞向玩家（不越过玩家）
    const d = Math.sqrt(d2);
    const step = Math.min(MAGNET_SPEED * dt, d);
    this.x += (dx / d) * step;
    this.y += (dy / d) * step;

    const ndx = player.x - this.x;
    const ndy = player.y - this.y;
    if (ndx * ndx + ndy * ndy <= COLLECT_DIST_SQ) this.collect();
  }

  /** 结算拾取效果并标记为已拾取 */
  private collect(): void {
    const world = this.world;
    const player = world.player;
    this.magnet = false;
    this.alive = false;

    if (this.kind === 'gold') {
      player.addGold(this.value);
      world.stats.goldCollected += this.value;
      world.audio.play('coin');
      world.events.emit('pickup:collected', { kind: 'gold', value: this.value });
      return;
    }

    if (this.kind === 'heart') {
      player.heal(this.value);
      world.audio.play('heart');
      world.fx.burst('heal', this.x, this.y);
      world.events.emit('pickup:collected', { kind: 'heart', value: this.value });
      return;
    }

    // 被动道具：未满层则获得，已满层转化为金币
    const itemId = this.itemId;
    const def = itemId ? ITEM_BY_ID[itemId] : undefined;
    if (itemId && world.items.addItem(itemId)) {
      world.audio.play('pickup');
      world.events.emit('ui:toast', { text: `获得 ${def?.name ?? itemId}` });
    } else {
      player.addGold(FULL_STACK_GOLD);
      world.stats.goldCollected += FULL_STACK_GOLD;
      world.audio.play('coin');
      world.events.emit('ui:toast', { text: `已满层，转化为 ${FULL_STACK_GOLD} 金币` });
    }
  }
}
