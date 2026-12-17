/**
 * 商店货架：出售装备 / 被动道具 / 红心。
 * 在货架前按交互键打开商店界面（发出 shop:open 事件），购买由商店界面调用 buy() 完成。
 */
import type { IShopStand, IWorld, ShopBuyResult, ShopEntry } from '../core/contracts';
import { ITEM_BY_ID } from '../data/items';
import { Palette } from '../renderer/Palette';
import { PixelFont } from '../renderer/PixelFont';

let nextStandId = 3_000_000;

/** 货架货物名称（用于交互提示；第 8 批 U5 起也供商店刷新后重写提示用） */
export function entryName(entry: ShopEntry): string {
  if (entry.kind === 'equipment') return entry.equipment ? entry.equipment.name : '装备';
  if (entry.kind === 'item') return entry.itemId ? (ITEM_BY_ID[entry.itemId]?.name ?? '道具') : '道具';
  return '红心';
}

/** 货架货物图标 key */
function entryIcon(entry: ShopEntry): string {
  if (entry.kind === 'equipment') return entry.equipment ? entry.equipment.sprite : 'eq_unknown';
  if (entry.kind === 'item') return `item_${entry.itemId ?? 'unknown'}`;
  return 'pickup_heart';
}

/** 商店界面的提示文案 */
export function buyResultText(result: ShopBuyResult): string {
  switch (result) {
    case 'ok':
      return '购买成功！';
    case 'poor':
      return '金币不足';
    case 'full':
      return '生命已满';
    case 'maxed':
      return '已达到持有上限';
    case 'sold':
      return '已售出';
  }
}

export class ShopStand implements IShopStand {
  readonly id: number;
  readonly uid: string;
  x: number;
  y: number;
  radius = 16;
  prompt: string;
  enabled = true;
  entry: ShopEntry;

  constructor(_world: IWorld, uid: string, x: number, y: number, entry: ShopEntry) {
    this.id = nextStandId++;
    this.uid = uid;
    this.x = x;
    this.y = y;
    this.entry = entry;
    this.prompt = `购买 ${entryName(entry)}（${entry.price}金）`;
  }

  canInteract(_world: IWorld): boolean {
    return !this.entry.sold;
  }

  render(ctx: CanvasRenderingContext2D, world: IWorld): void {
    const cx = Math.round(this.x);
    const cy = Math.round(this.y);
    world.sprites.draw(ctx, 'shop_stand', cx, cy + 8);
    if (this.entry.sold) return;

    // 台面上方的货物图标
    world.sprites.draw(ctx, entryIcon(this.entry), cx, cy - 14);

    // 下方价格：金币不足时用红色
    const affordable = world.player.gold >= this.entry.price;
    PixelFont.draw(ctx, `${this.entry.price}`, cx, cy + 10, {
      align: 'center',
      color: affordable ? Palette.gold3 : Palette.red3,
      shadow: Palette.black,
    });
  }

  /** 按交互键：打开商店界面 */
  interact(world: IWorld): void {
    world.events.emit('shop:open', { stand: this });
  }

  /** 购买这件货物。扣款、标记售出并发放货物；失败时播放拒绝音效并提示原因。 */
  buy(world: IWorld): ShopBuyResult {
    const e = this.entry;
    if (e.sold) return 'sold';
    const p = world.player;

    if (p.gold < e.price) {
      world.audio.play('deny');
      world.events.emit('ui:toast', { text: '金币不足' });
      return 'poor';
    }

    if (e.kind === 'heart' && p.hp >= p.stats.maxHp) {
      world.audio.play('deny');
      world.events.emit('ui:toast', { text: '生命已满' });
      return 'full';
    }

    if (e.kind === 'item') {
      const id = e.itemId;
      const def = id ? ITEM_BY_ID[id] : undefined;
      if (!id || !def || world.items.count(id) >= def.maxStacks) {
        world.audio.play('deny');
        world.events.emit('ui:toast', { text: '已拥有上限' });
        return 'maxed';
      }
    }

    // 扣款、标记售出并发放货物
    p.addGold(-e.price);
    e.sold = true;
    this.enabled = false;
    world.audio.play('buy');

    if (e.kind === 'equipment' && e.equipment) {
      world.dropEquipment(e.equipment, this.x, this.y + 14);
      world.events.emit('ui:toast', { text: `购买 ${e.equipment.name}，已放在货架前` });
    } else if (e.kind === 'item' && e.itemId) {
      world.items.addItem(e.itemId);
      world.events.emit('ui:toast', { text: `获得 ${ITEM_BY_ID[e.itemId]?.name ?? e.itemId}` });
    } else if (e.kind === 'heart') {
      p.heal(e.heal);
      world.events.emit('ui:toast', { text: `回复了 ${e.heal} 点生命` });
    }
    return 'ok';
  }
}
