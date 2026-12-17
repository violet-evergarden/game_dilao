/**
 * 可疑裂缝墙（第 8 批 G2 隐藏房入口）：封住隐藏房唯一的门洞。
 * 玩家靠近按交互键「敲击」后恢复门洞瓦片、揭示隐藏房间，并移除自身。
 */
import type { IInteractable, IWorld } from '../core/contracts';

let nextSecretWallId = 4_000_000;

export class SecretWall implements IInteractable {
  readonly id: number;
  x: number;
  y: number;
  radius = 20;
  prompt = '敲击可疑的裂缝墙';
  enabled = true;

  constructor(
    _world: IWorld,
    x: number,
    y: number,
    /** 门后隐藏的房间 id */
    readonly roomId: number,
    /** 被封住的门洞瓦片（全局下标），发现后恢复为 Door */
    readonly tiles: number[],
  ) {
    this.id = nextSecretWallId++;
    this.x = x;
    this.y = y;
  }

  canInteract(): boolean {
    return this.enabled;
  }

  interact(w: IWorld): void {
    if (!this.enabled) return;
    this.enabled = false;
    w.events.emit('secret:found', { roomId: this.roomId, tiles: this.tiles.slice() });
    w.audio.play('door');
    w.fx.burst('dust', this.x, this.y);
    w.fx.ring(this.x, this.y, 14, '#8ee8d0', 0.3);
    w.removeInteractable(this);
  }

  update(): void {}

  render(ctx: CanvasRenderingContext2D, w: IWorld): void {
    // 墙缝里一闪一闪的青色微光，提示这面墙可以敲
    if (Math.floor(w.time.elapsed * 2.5) % 2 === 0) {
      ctx.fillStyle = '#8ee8d0';
      ctx.fillRect(Math.round(this.x) - 1, Math.round(this.y) - 1, 2, 2);
    }
  }
}

