/**
 * 世界实体单元测试（纯逻辑，不依赖 DOM）：
 * 拾取物、地面装备、宝箱、商店货架、传送门、召唤物。
 */
import { describe, expect, it } from 'vitest';
import { CombatSystem } from '../src/combat/CombatSystem';
import { DamageSystem } from '../src/combat/DamageSystem';
import { MAX_FLOORS, Rarity } from '../src/core/contracts';
import type {
  EquipmentInstance,
  IChest,
  IEnemy,
  ILootSystem,
  IShopStand,
  IWorld,
  PickupKind,
  ShopEntry,
} from '../src/core/contracts';
import { ITEM_BY_ID } from '../src/data/items';
import { Ally } from '../src/entities/Ally';
import { Pickup } from '../src/entities/Pickup';
import { GroundItem } from '../src/items/GroundItem';
import { ItemSystem } from '../src/items/ItemSystem';
import { Portal } from '../src/items/Portal';
import { ShopStand } from '../src/items/ShopStand';
import { TreasureChest } from '../src/items/TreasureChest';
import { makeEnemy, makePlayer, makeWorld, wire } from './helpers/fakeWorld';

function setup() {
  const world = makeWorld({ player: makePlayer() });
  const damage = new DamageSystem(world);
  const combat = new CombatSystem(world);
  const items = new ItemSystem(world);

  // 记录调用的掉落替身
  const lootLog = { enemies: [] as IEnemy[], chests: [] as IChest[] };
  const loot: ILootSystem = {
    dropFromEnemy(enemy) {
      lootLog.enemies.push(enemy);
    },
    dropFromChest(chest) {
      lootLog.chests.push(chest);
    },
    rollEquipment() {
      throw new Error('测试替身未实现');
    },
    rollItemId() {
      return 'whetstone';
    },
    rollShopStock() {
      return [];
    },
  };

  // 记录特效爆发
  const fxBursts: { kind: string; x: number; y: number }[] = [];
  const origBurst = world.fx.burst.bind(world.fx);
  world.fx.burst = (kind, x, y) => {
    fxBursts.push({ kind, x, y });
    origBurst(kind, x, y);
  };

  // 事件记录
  const toasts: { text: string; color?: string }[] = [];
  const collected: { kind: PickupKind; value: number }[] = [];
  const chestOpened: IChest[] = [];
  const portalEvents: { targetFloor: number }[] = [];
  world.events.on('ui:toast', (e) => toasts.push(e));
  world.events.on('pickup:collected', (e) => collected.push(e));
  world.events.on('chest:opened', (e) => chestOpened.push(e.chest));
  world.events.on('cmd:portal', (e) => portalEvents.push(e));

  wire(world, {
    damage,
    combat,
    items,
    loot,
    addInteractable(obj) {
      world.interactables.push(obj);
    },
    removeInteractable(obj) {
      const i = world.interactables.indexOf(obj);
      if (i >= 0) world.interactables.splice(i, 1);
      if (world.focus === obj) world.focus = null;
    },
  });

  return { world, damage, combat, items, loot, lootLog, fxBursts, toasts, collected, chestOpened, portalEvents };
}

let uidSeq = 0;
function eq(over: Partial<EquipmentInstance> = {}): EquipmentInstance {
  return {
    uid: `t${++uidSeq}`,
    slot: 'armor',
    kind: null,
    baseId: 'cloth',
    name: '测试护甲',
    rarity: Rarity.Common,
    level: 1,
    mods: {},
    special: null,
    desc: '',
    sprite: 'eq_cloth',
    price: 10,
    ...over,
  };
}

function shopEntry(over: Partial<ShopEntry> = {}): ShopEntry {
  return {
    kind: 'equipment',
    equipment: eq({ name: '长剑', price: 50 }),
    itemId: null,
    heal: 0,
    price: 50,
    sold: false,
    ...over,
  };
}

// ============================================================
// Pickup
// ============================================================

describe('Pickup 拾取物', () => {
  it('金币：0.25 秒保护期内不吸附不拾取，之后以 150 像素/秒吸附并结算', () => {
    const { world, collected } = setup();
    const p = world.player;
    const gold = new Pickup(world, 'gold', 26, 0, 5);
    expect(gold.sprite).toBe('pickup_coin');
    expect(gold.kind).toBe('gold');
    expect(gold.value).toBe(5);
    expect(gold.magnet).toBe(false);

    // 保护期内贴脸（距离 26 在范围内）也不拾取
    gold.update(0.1);
    gold.update(0.1);
    expect(gold.age).toBeCloseTo(0.2);
    expect(gold.magnet).toBe(false);
    expect(gold.alive).toBe(true);
    expect(p.gold).toBe(0);

    // 0.2 + 0.1 = 0.3 > 0.25：进入范围开始吸附，移动 150 * 0.1 = 15 像素
    gold.update(0.1);
    expect(gold.magnet).toBe(true);
    expect(gold.alive).toBe(true);
    expect(gold.x).toBeCloseTo(11);
    expect(gold.y).toBeCloseTo(0);

    // 距离 11 > 6 尚未拾取；再更新一次飞到玩家并拾取
    gold.update(0.1);
    expect(gold.alive).toBe(false);
    expect(p.gold).toBe(5);
    expect(world.stats.goldCollected).toBe(5);
    expect(world.calls.audio).toContain('coin');
    expect(collected).toEqual([{ kind: 'gold', value: 5 }]);

    // 已拾取后再次更新不会重复结算
    gold.update(0.1);
    expect(p.gold).toBe(5);
    expect(collected.length).toBe(1);
  });

  it('金币：在 pickupRange 外不吸附', () => {
    const { world } = setup();
    const gold = new Pickup(world, 'gold', 27, 0, 3);
    gold.update(0.5);
    expect(gold.magnet).toBe(false);
    expect(gold.x).toBe(27);
    expect(gold.alive).toBe(true);
    expect(world.player.gold).toBe(0);
  });

  it('心：满血不拾取也不吸附；受伤后拾取并回血', () => {
    const { world, fxBursts, collected } = setup();
    const p = world.player;
    expect(p.hp).toBe(p.stats.maxHp);

    const heart = new Pickup(world, 'heart', 0, 0, 2);
    expect(heart.sprite).toBe('pickup_heart');
    heart.update(0.3);
    expect(heart.alive).toBe(true);
    expect(heart.magnet).toBe(false);
    expect(p.hp).toBe(p.stats.maxHp);

    // 受伤后同一位置再更新即拾取
    p.hp = 5;
    heart.update(0.01);
    expect(heart.alive).toBe(false);
    expect(p.hp).toBe(7);
    expect(world.calls.audio).toContain('heart');
    expect(fxBursts.some((b) => b.kind === 'heal')).toBe(true);
    expect(collected).toEqual([{ kind: 'heart', value: 2 }]);
  });

  it('心与道具的拾取范围比金币多 6 像素', () => {
    const { world, items } = setup();
    const p = world.player;
    p.hp = 5;
    // pickupRange = 26：26 + 6 = 32
    const heart = new Pickup(world, 'heart', 30, 0, 2);
    heart.update(0.3);
    expect(heart.magnet || !heart.alive).toBe(true);
    expect(p.hp).toBe(7);

    const item = new Pickup(world, 'item', 30, 0, 0, 'whetstone');
    item.update(0.3);
    expect(!item.alive).toBe(true);
    expect(items.count('whetstone')).toBe(1);
  });

  it('道具：拾取入道具栏并提示；已满层转化为 10 金币', () => {
    const { world, items, toasts } = setup();
    const pickup = new Pickup(world, 'item', 0, 0, 0, 'whetstone');
    expect(pickup.sprite).toBe('item_whetstone');
    pickup.update(0.3);
    expect(items.count('whetstone')).toBe(1);
    expect(pickup.alive).toBe(false);
    expect(world.calls.audio).toContain('pickup');
    expect(toasts[toasts.length - 1].text).toBe(`获得 ${ITEM_BY_ID['whetstone'].name}`);

    // 叠满 5 层
    for (let i = 0; i < 4; i++) expect(items.addItem('whetstone')).toBe(true);
    expect(items.count('whetstone')).toBe(ITEM_BY_ID['whetstone'].maxStacks);

    const p = world.player;
    const goldBefore = p.gold;
    const full = new Pickup(world, 'item', 0, 0, 0, 'whetstone');
    full.update(0.3);
    expect(items.count('whetstone')).toBe(ITEM_BY_ID['whetstone'].maxStacks);
    expect(p.gold).toBe(goldBefore + 10);
    expect(full.alive).toBe(false);
    expect(toasts[toasts.length - 1].text).toBe('已满层，转化为 10 金币');
  });
});

// ============================================================
// GroundItem
// ============================================================

describe('GroundItem 地面装备', () => {
  it('对应栏位为空时直接装备并移除交互物', () => {
    const { world, items, toasts } = setup();

    const armor = eq({ name: '皮甲', slot: 'armor' });
    const gi = new GroundItem(world, armor, 10, 20);
    expect(gi.radius).toBe(14);
    expect(gi.prompt).toBe('拾取 皮甲');
    expect(gi.canInteract(world)).toBe(true);
    world.interactables.push(gi);
    gi.interact(world);
    expect(world.player.armor).toBe(armor);
    expect(items.bag.length).toBe(0);
    expect(world.interactables).not.toContain(gi);
    expect(gi.enabled).toBe(false);
    expect(world.calls.audio).toContain('pickup');
    expect(toasts[toasts.length - 1].text).toBe('装备 皮甲');

    // 武器：任一武器栏为空 → 直接装备
    const sword = eq({ name: '短剑', slot: 'weapon', kind: 'shortsword', baseId: 'shortsword', sprite: 'wpn_shortsword' });
    const giw = new GroundItem(world, sword, 0, 0);
    giw.interact(world);
    expect(world.player.weapons[0]).toBe(sword);
    expect(toasts[toasts.length - 1].text).toBe('装备 短剑');

    // 饰品：任一饰品栏为空 → 直接装备
    const ring = eq({ name: '指环', slot: 'accessory', sprite: 'eq_ring_crit' });
    const giA = new GroundItem(world, ring, 0, 0);
    giA.interact(world);
    expect(world.player.accessories[0]).toBe(ring);
  });

  it('栏位已满时放入背包', () => {
    const { world, items, toasts } = setup();
    // 护甲栏满
    const armor1 = eq({ name: '布甲' });
    items.equip(armor1);
    const armor2 = eq({ name: '皮甲' });
    const gi = new GroundItem(world, armor2, 0, 0);
    world.interactables.push(gi);
    gi.interact(world);
    expect(world.player.armor).toBe(armor1);
    expect(items.bag).toContain(armor2);
    expect(toasts[toasts.length - 1].text).toBe('皮甲 放入背包');
    expect(world.interactables).not.toContain(gi);
    expect(gi.enabled).toBe(false);

    // 两个武器栏都满 → 进背包
    const w1 = eq({ name: '剑1', slot: 'weapon', kind: 'shortsword', sprite: 'wpn_shortsword' });
    const w2 = eq({ name: '剑2', slot: 'weapon', kind: 'shortsword', sprite: 'wpn_shortsword' });
    items.equip(w1);
    items.equip(w2);
    expect(world.player.weapons[0]).not.toBeNull();
    expect(world.player.weapons[1]).not.toBeNull();
    const w3 = eq({ name: '剑3', slot: 'weapon', kind: 'shortsword', sprite: 'wpn_shortsword' });
    const giw = new GroundItem(world, w3, 0, 0);
    giw.interact(world);
    expect(items.bag).toContain(w3);
    expect(toasts[toasts.length - 1].text).toBe('剑3 放入背包');
  });

  it('栏位与背包都满时提示"背包已满"并留在地上', () => {
    const { world, items, toasts } = setup();
    const armor1 = eq({ name: '布甲' });
    items.equip(armor1);
    while (items.bag.length < items.bagCapacity) items.addToBag(eq({ name: '填充' }));

    const armor3 = eq({ name: '锁甲' });
    const gi3 = new GroundItem(world, armor3, 0, 0);
    world.interactables.push(gi3);
    gi3.interact(world);
    expect(toasts[toasts.length - 1].text).toBe('背包已满');
    expect(gi3.enabled).toBe(true);
    expect(world.interactables).toContain(gi3);
    expect(items.bag).not.toContain(armor3);
    expect(world.player.armor).toBe(armor1);
  });
});

// ============================================================
// TreasureChest
// ============================================================

describe('TreasureChest 宝箱', () => {
  it('交互开启：音效、特效、统计、事件与掉落，且只能开一次', () => {
    const { world, lootLog, fxBursts, chestOpened } = setup();
    const chest = new TreasureChest(world, '1-3', 50, 60, Rarity.Rare);
    expect(chest.uid).toBe('1-3');
    expect(chest.rarity).toBe(Rarity.Rare);
    expect(chest.radius).toBe(14);
    expect(chest.prompt).toBe('开启宝箱');
    expect(chest.opened).toBe(false);
    expect(chest.canInteract(world)).toBe(true);

    chest.interact(world);
    expect(chest.opened).toBe(true);
    expect(chest.enabled).toBe(false);
    expect(chest.canInteract(world)).toBe(false);
    expect(world.calls.audio).toContain('chest');
    expect(fxBursts).toContainEqual({ kind: 'coin', x: 50, y: 60 });
    expect(world.stats.chestsOpened).toBe(1);
    expect(chestOpened).toEqual([chest]);
    expect(lootLog.chests).toEqual([chest]);

    // 再次交互没有任何效果
    chest.interact(world);
    expect(world.stats.chestsOpened).toBe(1);
    expect(lootLog.chests.length).toBe(1);
    expect(chestOpened.length).toBe(1);
  });
});

// ============================================================
// ShopStand
// ============================================================

describe('ShopStand 商店货架', () => {
  it('按交互键发出 shop:open 事件（打开商店界面），不直接扣款', () => {
    const { world } = setup();
    const opened: IShopStand[] = [];
    world.events.on('shop:open', (e) => opened.push(e.stand));
    const entry = shopEntry({ price: 50 });
    const stand = new ShopStand(world, 's1', 10, 20, entry);
    world.player.gold = 100;
    stand.interact(world);
    expect(opened).toHaveLength(1);
    expect(opened[0]).toBe(stand);
    expect(world.player.gold).toBe(100);
    expect(entry.sold).toBe(false);
  });

  it('提示文字按货物类型生成', () => {
    const { world } = setup();
    const s1 = new ShopStand(world, 's-w', 10, 20, shopEntry());
    expect(s1.radius).toBe(16);
    expect(s1.prompt).toBe('购买 长剑（50金）');
    const s2 = new ShopStand(world, 's-i', 10, 20, shopEntry({ kind: 'item', equipment: null, itemId: 'whetstone', price: 30 }));
    expect(s2.prompt).toBe('购买 磨刀石（30金）');
    const s3 = new ShopStand(world, 's-h', 10, 20, shopEntry({ kind: 'heart', equipment: null, heal: 4, price: 20 }));
    expect(s3.prompt).toBe('购买 红心（20金）');
  });

  it('金币不足：播放拒绝音效并提示，不扣款', () => {
    const { world, toasts } = setup();
    const entry = shopEntry({ price: 50 });
    const stand = new ShopStand(world, 's1', 10, 20, entry);
    world.player.gold = 10;
    expect(stand.buy(world)).toBe('poor');
    expect(world.calls.audio).toContain('deny');
    expect(world.calls.audio).not.toContain('buy');
    expect(toasts[toasts.length - 1].text).toBe('金币不足');
    expect(entry.sold).toBe(false);
    expect(stand.enabled).toBe(true);
    expect(world.player.gold).toBe(10);
  });

  it('购买装备：扣款、标记售出并在货架前掉落装备', () => {
    const { world, toasts } = setup();
    const entry = shopEntry({ price: 50 });
    const stand = new ShopStand(world, 's1', 10, 20, entry);
    world.player.gold = 100;
    expect(stand.buy(world)).toBe('ok');
    expect(world.player.gold).toBe(50);
    expect(entry.sold).toBe(true);
    expect(stand.enabled).toBe(false);
    expect(stand.canInteract(world)).toBe(false);
    expect(world.calls.audio).toContain('buy');
    expect(world.droppedEquipment.length).toBe(1);
    expect(world.droppedEquipment[0].equipment).toBe(entry.equipment);
    expect(world.droppedEquipment[0].x).toBe(10);
    expect(world.droppedEquipment[0].y).toBe(34);
    expect(toasts[toasts.length - 1].text).toContain('已放在货架前');

    // 已售出后再次购买无效
    expect(stand.buy(world)).toBe('sold');
    expect(world.player.gold).toBe(50);
    expect(world.droppedEquipment.length).toBe(1);
  });

  it('红心：满血拒绝；受伤时扣款回血', () => {
    const { world, toasts } = setup();
    const p = world.player;
    const entry = shopEntry({ kind: 'heart', equipment: null, heal: 4, price: 20 });
    const stand = new ShopStand(world, 's-h', 10, 20, entry);
    p.gold = 100;
    p.hp = p.stats.maxHp;
    expect(stand.buy(world)).toBe('full');
    expect(toasts[toasts.length - 1].text).toBe('生命已满');
    expect(p.gold).toBe(100);
    expect(entry.sold).toBe(false);
    expect(world.calls.audio).not.toContain('buy');

    p.hp = 4;
    expect(stand.buy(world)).toBe('ok');
    expect(p.hp).toBe(8);
    expect(p.gold).toBe(80);
    expect(entry.sold).toBe(true);
    expect(stand.enabled).toBe(false);
    expect(world.calls.audio).toContain('buy');
  });

  it('道具：已满层拒绝；未满层扣款并获得道具', () => {
    // 满层分支
    {
      const { world, items, toasts } = setup();
      for (let i = 0; i < ITEM_BY_ID['whetstone'].maxStacks; i++) items.addItem('whetstone');
      const entry = shopEntry({ kind: 'item', equipment: null, itemId: 'whetstone', price: 30 });
      const stand = new ShopStand(world, 's-i', 10, 20, entry);
      world.player.gold = 100;
      expect(stand.buy(world)).toBe('maxed');
      expect(toasts[toasts.length - 1].text).toBe('已拥有上限');
      expect(world.player.gold).toBe(100);
      expect(entry.sold).toBe(false);
      expect(stand.enabled).toBe(true);
      expect(world.calls.audio).not.toContain('buy');
    }
    // 正常购买分支
    {
      const { world, items } = setup();
      const entry = shopEntry({ kind: 'item', equipment: null, itemId: 'whetstone', price: 30 });
      const stand = new ShopStand(world, 's-i', 10, 20, entry);
      world.player.gold = 100;
      expect(stand.buy(world)).toBe('ok');
      expect(world.player.gold).toBe(70);
      expect(items.count('whetstone')).toBe(1);
      expect(entry.sold).toBe(true);
      expect(stand.enabled).toBe(false);
      expect(world.calls.audio).toContain('buy');
    }
  });
});

// ============================================================
// Portal
// ============================================================

describe('Portal 传送门', () => {
  it('提示文字按目标层区分，交互发出 cmd:portal 事件', () => {
    const { world, portalEvents } = setup();
    const next = new Portal(world, 100, 100, 2);
    expect(next.radius).toBe(18);
    expect(next.prompt).toBe('前往第 2 层');
    expect(next.canInteract(world)).toBe(true);
    next.interact(world);

    const exit = new Portal(world, 100, 100, MAX_FLOORS + 1);
    expect(exit.prompt).toBe('离开深渊');
    exit.interact(world);

    expect(portalEvents).toEqual([{ targetFloor: 2 }, { targetFloor: MAX_FLOORS + 1 }]);
  });
});

// ============================================================
// Ally
// ============================================================

describe('Ally 召唤物', () => {
  it('鬼火：绕玩家 14 像素旋转，角速度 2rad/s，按 allies 序号错开相位', () => {
    const { world } = setup();
    const w1 = new Ally(world, 'wisp', 0, 0, Infinity);
    const w2 = new Ally(world, 'wisp', 0, 0, Infinity);
    world.allies.push(w1, w2);
    expect(w1.sprite).toBe('ally_wisp');

    w1.update(0.5);
    w2.update(0.5);
    expect(Math.hypot(w1.x, w1.y)).toBeCloseTo(14, 5);
    expect(Math.hypot(w2.x, w2.y)).toBeCloseTo(14, 5);
    // 0.5 秒转 1 弧度
    expect(Math.atan2(w1.y, w1.x)).toBeCloseTo(1, 5);
    expect(Math.atan2(w2.y, w2.x)).toBeCloseTo(1 + (2 * Math.PI) / 3, 5);

    // 再更新 0.25 秒 → 再转 0.5 弧度
    w1.update(0.25);
    expect(Math.atan2(w1.y, w1.x)).toBeCloseTo(1.5, 5);
    expect(world.logs.animPlay.some((a) => a.name === 'walk')).toBe(true);
  });

  it('鬼火：每 1.2 秒向 90 像素内有视线的最近敌人发射子弹', () => {
    const { world, damage } = setup();
    const ally = new Ally(world, 'wisp', 0, 0, Infinity);
    world.allies.push(ally);
    world.enemies.push(makeEnemy(1, 60, 0));

    // 观察伤害倍率与索敌参数
    let rolledMult = -1;
    const origRoll = damage.rollPlayerDamage.bind(damage);
    damage.rollPlayerDamage = (mult: number, critBonus?: number) => {
      rolledMult = mult;
      return origRoll(mult, critBonus);
    };
    let nearestArgs: { maxDist: number; requireLos: boolean } | null = null;
    const origNearest = world.nearestEnemy.bind(world);
    world.nearestEnemy = (x: number, y: number, maxDist: number, requireLos?: boolean) => {
      nearestArgs = { maxDist, requireLos: requireLos === true };
      return origNearest(x, y, maxDist, requireLos);
    };

    ally.update(0.01);
    expect(world.projectiles.length).toBe(1);
    const proj = world.projectiles[0];
    expect(proj.owner).toBe('player');
    expect(proj.sprite).toBe('proj_bolt');
    expect(proj.radius).toBe(2);
    expect(proj.life).toBeCloseTo(0.8);
    expect(proj.from).toBe(ally);
    expect(Math.hypot(proj.vx, proj.vy)).toBeCloseTo(160, 5);
    expect(proj.damage).toBeGreaterThan(0);
    expect(rolledMult).toBeCloseTo(0.5);
    expect(ally.attackTimer).toBeCloseTo(1.2);
    expect(nearestArgs).toEqual({ maxDist: 90, requireLos: true });
    expect(proj.x).toBeCloseTo(ally.x);
    expect(proj.y).toBeCloseTo(ally.y);
    // 子弹指向敌人（敌人在正右方，角度接近 0）
    expect(Math.abs(proj.facing)).toBeLessThan(0.6);

    // 冷却期间不再发射
    ally.update(0.5);
    expect(world.projectiles.length).toBe(1);
    // 累计超过 1.2 秒后再次发射
    ally.update(0.71);
    expect(world.projectiles.length).toBe(2);

    // 敌人超出 90 像素不再发射
    world.enemies[0].x = 200;
    ally.attackTimer = 0;
    ally.update(0.01);
    expect(world.projectiles.length).toBe(2);
  });

  it('骷髅友军：以 60 像素/秒追击 120 像素内最近的敌人，近身按 0.8 秒间隔攻击', () => {
    const { world, damage } = setup();
    const ally = new Ally(world, 'skeleton', 0, 0, 12);
    world.allies.push(ally);
    expect(ally.sprite).toBe('ally_skeleton');
    const enemy = makeEnemy(1, 100, 0);
    world.enemies.push(enemy);

    let lastInfo: { kind?: string; from?: unknown } | null = null;
    const origDamage = damage.damageEnemy.bind(damage);
    damage.damageEnemy = (target, amount, info = {}) => {
      lastInfo = { kind: info.kind, from: info.from };
      return origDamage(target, amount, info);
    };

    // 远处追击：0.5 秒移动 60 * 0.5 = 30 像素
    ally.update(0.5);
    expect(ally.x).toBeCloseTo(30, 5);
    expect(ally.y).toBeCloseTo(0, 5);
    expect(world.logs.animPlay[world.logs.animPlay.length - 1].name).toBe('walk');

    // 贴到敌人 12 像素内：停止移动并攻击
    ally.x = 88;
    ally.y = 0;
    ally.px = 88;
    ally.py = 0;
    const hpBefore = enemy.hp;
    ally.update(0.1);
    expect(ally.x).toBe(88);
    expect(enemy.hp).toBeLessThan(hpBefore);
    expect(lastInfo).not.toBeNull();
    expect(lastInfo!.kind).toBe('summon');
    expect(lastInfo!.from).toBe(ally);
    expect(ally.attackTimer).toBeCloseTo(0.8);
    expect(world.calls.audio).toContain('hit');
    expect(world.logs.animPlay[world.logs.animPlay.length - 1].name).toBe('idle');

    // 冷却期间不攻击
    const hpAfterFirst = enemy.hp;
    ally.update(0.1);
    expect(enemy.hp).toBe(hpAfterFirst);
    expect(ally.attackTimer).toBeCloseTo(0.7);

    // 冷却结束后再次攻击
    ally.update(0.75);
    expect(enemy.hp).toBeLessThan(hpAfterFirst);
  });

  it('骷髅友军：没有目标时跟随玩家并保持 16 像素', () => {
    const { world } = setup();
    const ally = new Ally(world, 'skeleton', 50, 0, 12);
    world.allies.push(ally);
    // 120 像素外的敌人不算目标
    world.enemies.push(makeEnemy(1, 300, 0));

    ally.update(0.2);
    expect(ally.x).toBeCloseTo(38, 5);
    expect(ally.y).toBeCloseTo(0, 5);

    // 靠近玩家时停在 16 像素处
    ally.x = 40;
    ally.y = 0;
    ally.update(1);
    expect(ally.x).toBeCloseTo(16, 5);
    ally.update(0.5);
    expect(ally.x).toBeCloseTo(16, 5);
  });

  it('寿命到期：烟雾消散并死亡', () => {
    const { world, fxBursts } = setup();
    const ally = new Ally(world, 'skeleton', 30, 40, 0.3);
    world.allies.push(ally);
    ally.update(0.2);
    expect(ally.alive).toBe(true);
    expect(fxBursts.length).toBe(0);

    ally.update(0.15);
    expect(ally.alive).toBe(false);
    expect(fxBursts.length).toBe(1);
    expect(fxBursts[0].kind).toBe('smoke');

    const wisp = new Ally(world, 'wisp', 0, 0, 0.1);
    world.allies.push(wisp);
    wisp.update(0.2);
    expect(wisp.alive).toBe(false);
    expect(fxBursts[fxBursts.length - 1].kind).toBe('smoke');
  });
});
