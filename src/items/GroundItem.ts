/**
 * 地面装备：需要按交互键拾取。对应栏位为空则直接装备，否则放入背包；背包满则留在地上。
 * 规则见 docs/ARCHITECTURE.md 第 9.5 章。
 */
import { RARITY_COLORS } from '../core/contracts';
import type { EquipmentInstance, IGroundItem, IWorld } from '../core/contracts';
import { PixelRenderer } from '../renderer/PixelRenderer';

/** 12×5 椭圆底每一行的宽度（中间宽、上下收窄） */
const ELLIPSE_ROWS = [8, 12, 12, 12, 8] as const;
const ELLIPSE_H = ELLIPSE_ROWS.length;

let nextGroundItemId = 1_000_000;

export class GroundItem implements IGroundItem {
  readonly id: number;
  x: number;
  y: number;
  radius = 14;
  prompt: string;
  enabled = true;
  equipment: EquipmentInstance;

  constructor(_world: IWorld, equipment: EquipmentInstance, x: number, y: number) {
    this.id = nextGroundItemId++;
    this.equipment = equipment;
    this.x = x;
    this.y = y;
    this.prompt = `拾取 ${equipment.name}`;
  }

  canInteract(_world: IWorld): boolean {
    return this.enabled;
  }

  render(ctx: CanvasRenderingContext2D, world: IWorld): void {
    const cx = Math.round(this.x);
    const cy = Math.round(this.y);
    const color = RARITY_COLORS[this.equipment.rarity];

    // 脚下的稀有度 12×5 椭圆底（抖动填充）
    const top = cy + 4;
    for (let i = 0; i < ELLIPSE_H; i++) {
      const w = ELLIPSE_ROWS[i];
      PixelRenderer.dither(ctx, cx - (w >> 1), top + i, w, 1, color, 'checker');
    }

    // 装备精灵：上下浮动 1 像素
    const bob = Math.sin(world.time.elapsed * 4) > 0 ? 0 : -1;
    world.sprites.draw(ctx, this.equipment.sprite, cx, cy + bob);
  }

  interact(world: IWorld): void {
    if (!this.enabled) return;
    const eq = this.equipment;
    const p = world.player;

    // 判断对应栏位是否有空
    let hasRoom: boolean;
    if (eq.slot === 'weapon') hasRoom = !p.weapons[0] || !p.weapons[1];
    else if (eq.slot === 'armor') hasRoom = !p.armor;
    else hasRoom = !p.accessories[0] || !p.accessories[1];

    if (hasRoom) {
      world.items.equip(eq);
      this.finish(world);
      world.events.emit('ui:toast', { text: `装备 ${eq.name}` });
      return;
    }

    if (world.items.addToBag(eq)) {
      this.finish(world);
      world.events.emit('ui:toast', { text: `${eq.name} 放入背包` });
      return;
    }

    // 栏位与背包都满：留在地上
    world.events.emit('ui:toast', { text: '背包已满' });
  }

  private finish(world: IWorld): void {
    this.enabled = false;
    world.audio.play('pickup');
    world.removeInteractable(this);
  }
}
