/**
 * 房间与门。
 */
import type { IDoor, IRoom, RoomType } from '../core/contracts';
import { RoomType as ROOM_TYPE } from '../core/contracts';
import { TILE_SIZE } from './TileMap';

/** 房间类型编号：直接来自契约，这里只做别名导出。 */
export { ROOM_TYPE };

/** 一扇门占两个相邻瓦片；两个端点各有一个 Door 对象。 */
export class Door implements IDoor {
  readonly id: number;
  readonly tiles: number[];
  /** true = 房间上 / 下两侧的门（南北向通行） */
  readonly vertical: boolean;
  readonly roomId: number;
  readonly targetRoomId: number;
  locked: boolean;

  constructor(
    id: number,
    tiles: number[],
    vertical: boolean,
    roomId: number,
    targetRoomId: number,
    locked = false
  ) {
    this.id = id;
    this.tiles = tiles.slice();
    this.vertical = vertical;
    this.roomId = roomId;
    this.targetRoomId = targetRoomId;
    this.locked = locked;
  }
}

export class Room implements IRoom {
  readonly id: number;
  readonly type: RoomType;
  /** 内部地板矩形（不含墙） */
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly slotX: number;
  readonly slotY: number;
  readonly depth: number;
  readonly neighbors: number[];
  readonly doors: Door[];
  readonly centerX: number;
  readonly centerY: number;
  readonly seed: number;

  cleared: boolean;
  visited: boolean;
  active: boolean;
  /** 特殊房间修饰（G2：诅咒房 / 挑战房；由生成器按种子确定性分配） */
  motif?: IRoom['motif'];

  private _layout: string;

  constructor(
    id: number,
    type: RoomType,
    x: number,
    y: number,
    w: number,
    h: number,
    slotX: number,
    slotY: number,
    depth: number,
    seed: number
  ) {
    this.id = id;
    this.type = type;
    this.x = x;
    this.y = y;
    this.w = w;
    this.h = h;
    this.slotX = slotX;
    this.slotY = slotY;
    this.depth = depth;
    this.seed = seed;
    this.neighbors = [];
    this.doors = [];
    this._layout = 'open';
    this.visited = false;
    this.active = false;

    const t = type as number;
    // 起点、宝箱、商店没有战斗，初始即视为已清理
    this.cleared = t === ROOM_TYPE.Start || t === ROOM_TYPE.Treasure || t === ROOM_TYPE.Shop;

    // 房间中心（内部矩形的几何中心，世界像素坐标）
    this.centerX = (x + w / 2) * TILE_SIZE;
    this.centerY = (y + h / 2) * TILE_SIZE;
  }

  get layout(): string {
    return this._layout;
  }

  /** 只由地牢生成器在布置完障碍后调用一次。 */
  setLayout(name: string): void {
    this._layout = name;
  }

  /** 是否在房间内部地板矩形内（不含墙、门、走廊）。 */
  contains(tx: number, ty: number): boolean {
    return tx >= this.x && tx < this.x + this.w && ty >= this.y && ty < this.y + this.h;
  }
}
