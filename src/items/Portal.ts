/**
 * 传送门：交互后发出前往目标层的指令（由游戏层决定换层或通关）。
 */
import { MAX_FLOORS } from '../core/contracts';
import type { IPortal, IWorld } from '../core/contracts';

let nextPortalId = 4_000_000;

export class Portal implements IPortal {
  readonly id: number;
  x: number;
  y: number;
  radius = 18;
  prompt: string;
  enabled = true;
  targetFloor: number;

  constructor(_world: IWorld, x: number, y: number, targetFloor: number) {
    this.id = nextPortalId++;
    this.x = x;
    this.y = y;
    this.targetFloor = targetFloor;
    this.prompt = targetFloor > MAX_FLOORS ? '离开深渊' : `前往第 ${targetFloor} 层`;
  }

  canInteract(_world: IWorld): boolean {
    return true;
  }

  render(ctx: CanvasRenderingContext2D, world: IWorld): void {
    // 4 帧循环，8 帧/秒
    const frame = Math.floor(world.time.elapsed * 8) % 4;
    world.sprites.draw(ctx, `portal#${frame}`, Math.round(this.x), Math.round(this.y));
  }

  interact(world: IWorld): void {
    world.events.emit('cmd:portal', { targetFloor: this.targetFloor });
  }
}
