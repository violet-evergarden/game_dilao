/**
 * 掉落系统：装备 / 道具 / 商店货架随机生成，敌人与宝箱掉落。
 * 规则见 docs/ARCHITECTURE.md 第 9.2、9.3、9.4 章。
 */
import { Rarity } from '../core/contracts';
import type {
  EquipmentInstance,
  IChest,
  IEnemy,
  ILootSystem,
  IWorld,
  ShopEntry,
} from '../core/contracts';
import { EQUIPMENT_DEFS } from '../data/equipment';
import { ITEM_DEFS, ITEM_BY_ID } from '../data/items';
import { WEAPON_KINDS } from '../data/weapons';
import { scaleEnemyStats } from '../data/enemies';
import { RARITY_WEIGHT, createEquipment, createWeapon, rollRarity } from '../items/Equipment';

/** 金币散落半径（像素） */
const GOLD_SPREAD = 8;

export class LootSystem implements ILootSystem {
  private uidSeq = 0;

  constructor(private readonly world: IWorld) {}

  private nextUid(): string {
    this.uidSeq += 1;
    return `e${this.uidSeq}`;
  }

  // ------------------------------------------------------------
  // 随机生成
  // ------------------------------------------------------------

  rollEquipment(floor: number, minRarity: Rarity = Rarity.Common): EquipmentInstance {
    const w = this.world;
    const rng = w.rng;
    const rarity = rollRarity(rng, w.player.stats.luck, minRarity);
    if (rng.chance(0.45)) {
      const kind = rng.pick(WEAPON_KINDS);
      return createWeapon(kind, rarity, floor, rng, this.nextUid());
    }
    const def = rng.weighted(EQUIPMENT_DEFS, (d) => d.weight);
    return createEquipment(def, rarity, floor, rng, this.nextUid());
  }

  rollItemId(_floor: number, minRarity: Rarity = Rarity.Common): string {
    const rng = this.world.rng;
    let candidates = ITEM_DEFS.filter(
      (d) => d.rarity >= minRarity && this.world.items.count(d.id) < d.maxStacks
    );
    // 兜底：若该稀有度以上全部满层，仍返回一个可选道具（拾取时按规则转为金币）
    if (candidates.length === 0) candidates = ITEM_DEFS.filter((d) => d.rarity >= minRarity);
    if (candidates.length === 0) return ITEM_DEFS[0].id;
    return rng.weighted(candidates, (d) => RARITY_WEIGHT[d.rarity]).id;
  }

  rollShopStock(floor: number): ShopEntry[] {
    const w = this.world;
    const rng = w.rng;
    const luck = w.player.stats.luck;
    const priceMult = 1 + 0.1 * (floor - 1);

    // 1. 武器（至少优秀）
    const wRarity = rollRarity(rng, luck, Rarity.Uncommon);
    const wKind = rng.pick(WEAPON_KINDS);
    const weapon = createWeapon(wKind, wRarity, floor, rng, this.nextUid());

    // 2. 护甲或饰品
    const aRarity = rollRarity(rng, luck, Rarity.Common);
    const def = rng.weighted(EQUIPMENT_DEFS, (d) => d.weight);
    const armor = createEquipment(def, aRarity, floor, rng, this.nextUid());

    // 3. 两个被动道具（尽量不重复）
    const itemId = this.rollItemId(floor);
    const itemDef = ITEM_BY_ID[itemId];
    let itemId2 = this.rollItemId(floor);
    for (let tries = 0; tries < 5 && itemId2 === itemId; tries++) itemId2 = this.rollItemId(floor);
    const itemDef2 = ITEM_BY_ID[itemId2];

    return [
      {
        kind: 'equipment',
        equipment: weapon,
        itemId: null,
        heal: 0,
        price: Math.round(weapon.price * priceMult),
        sold: false,
      },
      {
        kind: 'equipment',
        equipment: armor,
        itemId: null,
        heal: 0,
        price: Math.round(armor.price * priceMult),
        sold: false,
      },
      {
        kind: 'item',
        equipment: null,
        itemId,
        heal: 0,
        price: Math.round((itemDef?.price ?? 0) * priceMult),
        sold: false,
      },
      {
        kind: 'item',
        equipment: null,
        itemId: itemId2,
        heal: 0,
        price: Math.round((itemDef2?.price ?? 0) * priceMult),
        sold: false,
      },
      {
        kind: 'heart',
        equipment: null,
        itemId: null,
        heal: 4,
        price: 15 + 5 * floor,
        sold: false,
      },
    ];
  }

  // ------------------------------------------------------------
  // 掉落
  // ------------------------------------------------------------

  dropFromEnemy(enemy: IEnemy): void {
    const w = this.world;
    const rng = w.rng;
    const stats = w.player.stats;
    const x = enemy.x;
    const y = enemy.y;

    // 金币：精英数值已由 scaleEnemyStats 放大
    const scaled = scaleEnemyStats(enemy.def, w.floor, enemy.elite);
    const total = Math.max(0, Math.round(rng.int(scaled.goldMin, scaled.goldMax) * (1 + stats.goldBonus)));
    this.spawnGoldSpread(x, y, total, rng.int(1, 3));

    // 心
    const heartChance = enemy.elite ? 0.4 : 0.06;
    if (rng.chance(heartChance)) {
      w.spawnPickup('heart', x, y, 2);
    }

    // 装备
    const equipChance = enemy.elite ? 0.7 : Math.min(1, 0.04 * (1 + 0.1 * stats.luck));
    if (rng.chance(equipChance)) {
      const minRarity = enemy.elite ? Rarity.Uncommon : Rarity.Common;
      const inst = this.rollEquipment(w.floor, minRarity);
      w.dropEquipment(inst, x, y);
    }

    // 被动道具
    const itemChance = enemy.elite ? 0.25 : Math.min(1, 0.015 * (1 + 0.1 * stats.luck));
    if (rng.chance(itemChance)) {
      const itemId = this.rollItemId(w.floor);
      w.spawnPickup('item', x, y, 0, itemId);
    }
  }

  dropFromChest(chest: IChest): void {
    const w = this.world;
    const rng = w.rng;
    const x = chest.x;
    const y = chest.y;
    const boss = chest.rarity >= Rarity.Legendary || (chest as IChest & { boss?: boolean }).boss === true;

    // 金币 3 枚
    const total = boss ? rng.int(30, 45) : rng.int(10, 18);
    this.spawnGoldSpread(x, y, total, 3);

    // 1 件装备
    const minRarity = chest.rarity >= Rarity.Rare ? Rarity.Rare : Rarity.Uncommon;
    const inst = this.rollEquipment(w.floor, minRarity);
    w.dropEquipment(inst, x, y);

    // 1 个被动道具
    const itemId = this.rollItemId(w.floor);
    w.spawnPickup('item', x, y, 0, itemId);
  }

  /** 把 total 金币分成至多 maxCount 枚、散落在 (x,y) 周围 ±8 像素内 */
  private spawnGoldSpread(x: number, y: number, total: number, maxCount: number): void {
    if (total <= 0) return;
    const w = this.world;
    const rng = w.rng;
    let n = Math.max(1, Math.min(maxCount, total));
    if (n > maxCount) n = maxCount;
    const base = Math.floor(total / n);
    let rem = total - base * n;
    for (let i = 0; i < n; i++) {
      const value = base + (rem > 0 ? 1 : 0);
      if (rem > 0) rem--;
      const px = x + rng.range(-GOLD_SPREAD, GOLD_SPREAD);
      const py = y + rng.range(-GOLD_SPREAD, GOLD_SPREAD);
      w.spawnPickup('gold', px, py, value);
    }
  }
}
