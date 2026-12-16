/**
 * 店主：站在商店房间里的 NPC，和它交谈会给出购物提示。
 */
import type { IInteractable, IWorld } from '../core/contracts';

const LINES = [
  '欢迎光临！站到货架前按交互键就能打开商店。',
  '金币不够的话，去多清几个房间吧。',
  '好货不等人，售完为止！',
  '受伤了？我这儿有红心，管用。',
  '听说道具凑成一套，打起架来会有奇效。',
];

let nextKeeperId = 5_000_000;

export class Shopkeeper implements IInteractable {
  readonly id: number;
  x: number;
  y: number;
  radius = 18;
  prompt = '和店主交谈';
  enabled = true;
  private line = 0;

  constructor(_world: IWorld, x: number, y: number) {
    this.id = nextKeeperId++;
    this.x = x;
    this.y = y;
  }

  canInteract(_world: IWorld): boolean {
    return true;
  }

  interact(world: IWorld): void {
    world.events.emit('ui:toast', { text: LINES[this.line % LINES.length], color: '#ffd24a' });
    this.line++;
    world.audio.play('uiOk');
  }

  render(ctx: CanvasRenderingContext2D, world: IWorld): void {
    const bob = Math.sin(world.time.elapsed * 2.5) > 0 ? 0 : -1;
    world.sprites.draw(ctx, 'shopkeeper', Math.round(this.x), Math.round(this.y + 8 + bob));
  }
}
