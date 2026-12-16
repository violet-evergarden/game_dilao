/**
 * 商店交易：出售背包里的装备与被动道具换取金币。
 * 回购价为原价的一定比例（装备 40%，道具 35%，至少 1 金币）。
 * 出售逻辑独立在这里，便于单元测试与商店界面复用。
 */
import type { EquipmentInstance, IWorld } from '../core/contracts';
import { ITEM_BY_ID } from '../data/items';

export const SELL_RATIO_EQUIPMENT = 0.4;
export const SELL_RATIO_ITEM = 0.35;

/** 一件装备的出售价 */
export function sellPriceOfEquipment(inst: EquipmentInstance): number {
  return Math.max(1, Math.round(inst.price * SELL_RATIO_EQUIPMENT));
}

/** 一层被动道具的出售价（未知道具返回 0） */
export function sellPriceOfItem(itemId: string): number {
  const def = ITEM_BY_ID[itemId];
  return def ? Math.max(1, Math.round(def.price * SELL_RATIO_ITEM)) : 0;
}

/** 出售背包里的一件装备：移出背包、获得金币、播放音效并提示。返回获得的金币数（0 = 不在背包中）。 */
export function sellEquipment(world: IWorld, inst: EquipmentInstance): number {
  if (world.items.bag.indexOf(inst) < 0) return 0;
  const price = sellPriceOfEquipment(inst);
  world.items.removeFromBag(inst);
  world.player.addGold(price);
  world.audio.play('coin');
  world.events.emit('ui:toast', { text: `出售 ${inst.name}，获得 ${price} 金币` });
  world.events.emit('equipment:changed');
  return price;
}

/** 出售 1 层被动道具（会重新计算属性与流派共鸣）。返回获得的金币数（0 = 没有该道具）。 */
export function sellItem(world: IWorld, itemId: string): number {
  const def = ITEM_BY_ID[itemId];
  if (!def || world.items.count(itemId) <= 0) return 0;
  const price = sellPriceOfItem(itemId);
  world.items.removeItem(itemId, 1);
  world.player.addGold(price);
  world.audio.play('coin');
  world.events.emit('ui:toast', { text: `出售 ${def.name}，获得 ${price} 金币` });
  world.events.emit('equipment:changed');
  return price;
}
