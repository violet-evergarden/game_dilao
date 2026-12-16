/**
 * 地牢瓦片地图。
 *
 * 只依赖 core/contracts 与 core/math，保证预览工具可以直接用 Node 加载本目录的模块。
 */
import type { ITileMap, TileType } from '../core/contracts';
import { TILE, TileType as T } from '../core/contracts';
import { hash2D } from '../core/math';

/** 瓦片编号与瓦片边长：直接来自契约，这里只做别名导出，方便本目录内部使用。 */
export { T };
export const TILE_SIZE = TILE;

export class TileMap implements ITileMap {
  readonly width: number;
  readonly height: number;
  readonly tiles: Uint8Array;
  readonly decor: Uint8Array;
  readonly variant: Uint8Array;

  constructor(width: number, height: number, seed: number) {
    this.width = width;
    this.height = height;
    const n = width * height;
    this.tiles = new Uint8Array(n);
    this.decor = new Uint8Array(n);
    this.variant = new Uint8Array(n);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        this.variant[y * width + x] = Math.floor(hash2D(x, y, seed) * 256);
      }
    }
  }

  index(tx: number, ty: number): number {
    return ty * this.width + tx;
  }

  inBounds(tx: number, ty: number): boolean {
    return tx >= 0 && ty >= 0 && tx < this.width && ty < this.height;
  }

  get(tx: number, ty: number): TileType {
    if (!this.inBounds(tx, ty)) return T.Void as TileType;
    return this.tiles[ty * this.width + tx] as TileType;
  }

  set(tx: number, ty: number, type: TileType): void {
    if (!this.inBounds(tx, ty)) return;
    this.tiles[ty * this.width + tx] = type as number;
  }

  /** 是否阻挡移动：虚空 / 墙 / 石柱 / 深坑 / 锁门 */
  isSolid(tx: number, ty: number): boolean {
    if (!this.inBounds(tx, ty)) return true;
    const t = this.tiles[ty * this.width + tx];
    return t === T.Void || t === T.Wall || t === T.Pillar || t === T.Pit || t === T.DoorLocked;
  }

  /** 是否阻挡子弹与视线：虚空 / 墙 / 石柱 / 锁门（深坑不挡） */
  blocksShot(tx: number, ty: number): boolean {
    if (!this.inBounds(tx, ty)) return true;
    const t = this.tiles[ty * this.width + tx];
    return t === T.Void || t === T.Wall || t === T.Pillar || t === T.DoorLocked;
  }
}
