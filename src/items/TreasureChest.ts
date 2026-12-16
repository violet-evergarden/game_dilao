/**
 * 宝箱：开启后由掉落系统生成金币、装备与被动道具，只能开启一次。
 */
import type { IChest, IWorld, Rarity } from '../core/contracts';

let nextChestId = 2_000_000;

export class TreasureChest implements IChest {
  readonly id: number;
  /** 存档用的唯一 id：'${floor}-${roomId}' */
  readonly uid: string;
  x: number;
  y: number;
  radius = 14;
  prompt = '开启宝箱';
  enabled = true;
  rarity: Rarity;
  opened = false;

  constructor(_world: IWorld, uid: string, x: number, y: number, rarity: Rarity) {
    this.id = nextChestId++;
    this.uid = uid;
    this.x = x;
    this.y = y;
    this.rarity = rarity;
  }

  canInteract(_world: IWorld): boolean {
    return !this.opened;
  }

  render(ctx: CanvasRenderingContext2D, world: IWorld): void {
    const key = `chest_${this.rarity}_${this.opened ? 'open' : 'closed'}`;
    // 锚点脚底：向下偏移半个精灵高度
    world.sprites.draw(ctx, key, Math.round(this.x), Math.round(this.y + 8));
  }

  interact(world: IWorld): void {
    if (this.opened) return;
    this.opened = true;
    this.enabled = false;
    world.audio.play('chest');
    world.fx.burst('coin', this.x, this.y);
    world.stats.chestsOpened++;
    world.events.emit('chest:opened', { chest: this });
    world.loot.dropFromChest(this);
  }
}
