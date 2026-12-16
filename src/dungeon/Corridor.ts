/**
 * 连接两个房间的走廊。tiles 只包含走廊地板，不含门瓦片。
 */
import type { ICorridor } from '../core/contracts';

export class Corridor implements ICorridor {
  readonly id: number;
  readonly fromRoom: number;
  readonly toRoom: number;
  readonly tiles: number[];

  constructor(id: number, fromRoom: number, toRoom: number, tiles: number[]) {
    this.id = id;
    this.fromRoom = fromRoom;
    this.toRoom = toRoom;
    this.tiles = tiles;
  }
}
