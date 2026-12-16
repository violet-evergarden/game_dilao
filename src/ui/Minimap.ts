/**
 * 地牢小地图：按"房间槽位"画格子，只显示探索过的房间。
 * 左侧常驻小地图用 render()，按 Tab 打开的全屏地图用 renderFull()。
 */
import { LOGICAL_H, LOGICAL_W, RoomType } from '../core/contracts';
import type { IDungeon, IRoom, IWorld } from '../core/contracts';
import { Palette, UI_COLORS } from '../renderer/Palette';
import { PixelRenderer } from '../renderer/PixelRenderer';
import { dim, panel, text } from './UIKit';

/** 小地图每格像素（槽位），房间之间留 1 像素 */
const CELL_W = 7;
const CELL_H = 6;

const ROOM_COLORS: Record<number, string> = {
  [RoomType.Start]: Palette.green3,
  [RoomType.Normal]: Palette.gray3,
  [RoomType.Treasure]: Palette.gold3,
  [RoomType.Elite]: Palette.red3,
  [RoomType.Shop]: Palette.blue4,
  [RoomType.Boss]: Palette.purple4,
};

const ROOM_ICONS: Record<number, string> = {
  [RoomType.Start]: 'ui_play',
  [RoomType.Normal]: '',
  [RoomType.Treasure]: 'ui_gift',
  [RoomType.Elite]: 'ui_crit',
  [RoomType.Shop]: 'ui_coin',
  [RoomType.Boss]: 'ui_skull',
};

const LEGEND: [string, string][] = [
  ['起点', Palette.green3],
  ['战斗', Palette.gray3],
  ['宝箱', Palette.gold3],
  ['精英', Palette.red3],
  ['商店', Palette.blue4],
  ['首领', Palette.purple4],
];

export class Minimap {
  private dungeon: IDungeon | null = null;
  private minSlotX = 0;
  private minSlotY = 0;
  private cols = 1;
  private rows = 1;
  /** 玩家最近所在的房间（走进走廊时玩家点停在最后一个房间） */
  private lastRoom: IRoom | null = null;

  constructor(private readonly world: IWorld) {}

  /** 地牢换层后重新计算范围 */
  update(): void {
    const d = this.world.dungeon;
    if (!d || d === this.dungeon) {
      if (this.world.currentRoom) this.lastRoom = this.world.currentRoom;
      return;
    }
    this.dungeon = d;
    this.lastRoom = null;
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const r of d.rooms) {
      if (r.slotX < x0) x0 = r.slotX;
      if (r.slotY < y0) y0 = r.slotY;
      if (r.slotX > x1) x1 = r.slotX;
      if (r.slotY > y1) y1 = r.slotY;
    }
    this.minSlotX = x0;
    this.minSlotY = y0;
    this.cols = x1 - x0 + 1;
    this.rows = y1 - y0 + 1;
  }

  /** 常驻小地图 */
  render(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
    this.update();
    panel(ctx, x, y, w, h, { fill: Palette.black, border: Palette.gray1, innerLine: false });
    const ox = x + Math.floor((w - this.cols * CELL_W) / 2) - this.minSlotX * CELL_W;
    const oy = y + Math.floor((h - this.rows * CELL_H) / 2) - this.minSlotY * CELL_H;
    this.drawRooms(ctx, ox, oy, CELL_W, CELL_H, false);
  }

  /** 全屏地图（Tab） */
  renderFull(ctx: CanvasRenderingContext2D): void {
    this.update();
    const w = 380;
    const h = 264;
    const x = Math.floor((LOGICAL_W - w) / 2);
    const y = Math.floor((LOGICAL_H - h) / 2);
    dim(ctx, 0.55);
    panel(ctx, x, y, w, h);
    text(ctx, '地牢地图', x + w / 2, y + 8, { align: 'center', color: UI_COLORS.accent, scale: 2 });

    const cw = Math.min(30, Math.floor((w - 24) / this.cols));
    const ch = Math.min(22, Math.floor((h - 76) / this.rows));
    const ox = x + Math.floor((w - this.cols * cw) / 2) - this.minSlotX * cw;
    const oy = y + 38 + Math.floor((h - 76 - this.rows * ch) / 2) - this.minSlotY * ch;
    this.drawRooms(ctx, ox, oy, cw, ch, true);

    // 图例（居中排成一行）
    let total = 0;
    for (const [name] of LEGEND) total += 7 + name.length * 12 + 8;
    let lx = x + Math.floor((w - total + 8) / 2);
    const ly = y + h - 22;
    for (const [name, color] of LEGEND) {
      PixelRenderer.fillRect(ctx, lx, ly + 3, 6, 6, color);
      text(ctx, name, lx + 9, ly, { color: UI_COLORS.textDim });
      lx += 7 + name.length * 12 + 8;
    }
  }

  private drawRooms(ctx: CanvasRenderingContext2D, ox: number, oy: number, cw: number, ch: number, detail: boolean): void {
    const d = this.dungeon;
    if (!d) return;
    const cur = this.world.currentRoom;
    const rw = cw - 1;
    const rh = ch - 1;

    // 已探索房间之间的连接线
    for (const room of d.rooms) {
      if (!room.visited) continue;
      for (const id of room.neighbors) {
        const n = d.roomById(id);
        if (!n || !n.visited || n.id < room.id) continue;
        const x0 = ox + room.slotX * cw + (rw >> 1);
        const y0 = oy + room.slotY * ch + (rh >> 1);
        const x1 = ox + n.slotX * cw + (rw >> 1);
        const y1 = oy + n.slotY * ch + (rh >> 1);
        PixelRenderer.line(ctx, x0, y0, x1, y1, Palette.gray2);
      }
    }

    for (const room of d.rooms) {
      const rx = ox + room.slotX * cw;
      const ry = oy + room.slotY * ch;
      if (room.visited) {
        let color = ROOM_COLORS[room.type];
        if (room.type === RoomType.Normal && room.cleared) color = Palette.gray2;
        PixelRenderer.fillRect(ctx, rx, ry, rw, rh, color);
        if (room === cur) PixelRenderer.rect(ctx, rx - 1, ry - 1, rw + 2, rh + 2, Palette.white);
        const icon = ROOM_ICONS[room.type];
        if (detail && icon) this.world.sprites.draw(ctx, icon, rx + (rw >> 1), ry + (rh >> 1));
      } else if (this.nextToVisited(room)) {
        // 没去过但与已探索房间相邻：只画轮廓，提示"那边还有房间"
        PixelRenderer.rect(ctx, rx, ry, rw, rh, Palette.gray1);
      }
    }

    // 玩家
    const room = cur ?? this.lastRoom;
    if (room) {
      const p = this.world.player;
      const fx = Math.max(0, Math.min(1, (p.x / 16 - room.x) / room.w));
      const fy = Math.max(0, Math.min(1, (p.y / 16 - room.y) / room.h));
      const px = ox + room.slotX * cw + Math.round(fx * (rw - 1));
      const py = oy + room.slotY * ch + Math.round(fy * (rh - 1));
      const size = detail ? 4 : 2;
      PixelRenderer.fillRect(ctx, px, py, size, size, Palette.white);
      if (detail) PixelRenderer.rect(ctx, px - 1, py - 1, size + 2, size + 2, Palette.black);
    }
  }

  private nextToVisited(room: IRoom): boolean {
    const d = this.dungeon!;
    for (const id of room.neighbors) {
      const n = d.roomById(id);
      if (n && n.visited) return true;
    }
    return false;
  }
}
