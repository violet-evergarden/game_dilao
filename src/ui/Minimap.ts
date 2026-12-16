/**
 * 地牢小地图：按"房间槽位"画格子，只显示探索过的房间。
 * 左侧常驻小地图用 render()，按 Tab 打开的全屏地图用 renderFull()。
 * 统一视觉：房间用类型色块 + 深色描边 + 顶部高光，全屏地图显示类型图标、连接线与图例；
 * 当前所在房间用闪烁金框标出，玩家位置用白点（全屏地图带脉冲外圈）标出。
 */
import { LOGICAL_H, LOGICAL_W, RoomType } from '../core/contracts';
import type { IDungeon, IRoom, IWorld } from '../core/contracts';
import { Palette } from '../renderer/Palette';
import { PixelFont } from '../renderer/PixelFont';
import { PixelRenderer } from '../renderer/PixelRenderer';
import { THEME } from './theme';
import { dim, panel, text } from './UIKit';

/** 小地图每格像素（槽位），房间之间留 1 像素 */
const CELL_W = 7;
const CELL_H = 6;

const ROOM_COLORS: Record<number, string> = {
  [RoomType.Start]: Palette.green3,
  [RoomType.Normal]: '#7a7590',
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
  ['战斗', '#7a7590'],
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
    panel(ctx, x, y, w, h, { fill: '#0b0912', border: THEME.border, shadow: false, corners: false });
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
    dim(ctx, 0.56);
    panel(ctx, x, y, w, h);
    // 标题栏
    PixelRenderer.fillRect(ctx, x + 1, y + 1, w - 2, 28, THEME.panelRaised);
    PixelRenderer.fillRect(ctx, x + 2, y + 2, w - 4, 1, '#463c5c');
    PixelRenderer.fillRect(ctx, x + 2, y + 29, w - 4, 1, THEME.border);
    PixelRenderer.fillRect(ctx, x + 2, y + 30, w - 4, 1, '#0d0b14');
    PixelFont.draw(ctx, '地牢地图', x + w / 2 + 2, y + 4, { color: Palette.brown1, align: 'center', scale: 2 });
    PixelFont.draw(ctx, '地牢地图', x + w / 2, y + 2, { color: THEME.accent, align: 'center', scale: 2 });
    text(ctx, `第 ${this.world.floor} 层 · Tab 关闭`, x + w - 10, y + 9, { align: 'right', color: THEME.textMuted });

    const cw = Math.min(30, Math.floor((w - 24) / this.cols));
    const ch = Math.min(22, Math.floor((h - 76) / this.rows));
    const ox = x + Math.floor((w - this.cols * cw) / 2) - this.minSlotX * cw;
    const oy = y + 38 + Math.floor((h - 76 - this.rows * ch) / 2) - this.minSlotY * ch;
    this.drawRooms(ctx, ox, oy, cw, ch, true);

    // 图例（居中排成一行）
    let total = 0;
    for (const [name] of LEGEND) total += 8 + name.length * 12 + 10;
    let lx = x + Math.floor((w - total + 10) / 2);
    const ly = y + h - 22;
    PixelRenderer.fillRect(ctx, x + 14, ly - 6, w - 28, 1, '#2a2436');
    for (const [name, color] of LEGEND) {
      PixelRenderer.fillRect(ctx, lx, ly + 3, 7, 7, '#06050a');
      PixelRenderer.fillRect(ctx, lx + 1, ly + 4, 5, 5, color);
      text(ctx, name, lx + 10, ly, { color: THEME.textDim });
      lx += 8 + name.length * 12 + 10;
    }
  }

  private drawRooms(ctx: CanvasRenderingContext2D, ox: number, oy: number, cw: number, ch: number, detail: boolean): void {
    const d = this.dungeon;
    if (!d) return;
    const cur = this.world.currentRoom;
    const rw = cw - 1;
    const rh = ch - 1;
    const pulse = Math.floor(this.world.time.elapsed * 4) % 2 === 0;

    // 连接线：只画两端都已探索的相邻房间
    for (const room of d.rooms) {
      if (!room.visited) continue;
      for (const id of room.neighbors) {
        const n = d.roomById(id);
        if (!n || !n.visited || n.id < room.id) continue;
        const x0 = ox + room.slotX * cw + (rw >> 1);
        const y0 = oy + room.slotY * ch + (rh >> 1);
        const x1 = ox + n.slotX * cw + (rw >> 1);
        const y1 = oy + n.slotY * ch + (rh >> 1);
        PixelRenderer.line(ctx, x0, y0, x1, y1, '#06050a');
        if (detail) {
          PixelRenderer.line(ctx, x0 + 1, y0, x1 + 1, y1, '#6f6a84');
          PixelRenderer.line(ctx, x0, y0 + 1, x1, y1 + 1, '#6f6a84');
        } else {
          PixelRenderer.line(ctx, x0 + 1, y0, x1 + 1, y1, '#4a4558');
        }
      }
    }

    for (const room of d.rooms) {
      const rx = ox + room.slotX * cw;
      const ry = oy + room.slotY * ch;
      if (room.visited) {
        // 深色描边 + 类型色底 + 顶部高光
        PixelRenderer.fillRect(ctx, rx - 1, ry - 1, rw + 2, rh + 2, '#06050a');
        let color = ROOM_COLORS[room.type];
        if (room.type === RoomType.Normal && room.cleared) color = '#463f57';
        PixelRenderer.fillRect(ctx, rx, ry, rw, rh, color);
        if (detail && rh >= 12) {
          PixelRenderer.fillRect(ctx, rx + 1, ry + 1, rw - 2, 1, 'rgba(255,255,255,0.28)');
          PixelRenderer.fillRect(ctx, rx + 1, ry + rh - 2, rw - 2, 1, 'rgba(0,0,0,0.30)');
        }
        if (room === cur) {
          PixelRenderer.rect(ctx, rx - 2, ry - 2, rw + 4, rh + 4, pulse ? THEME.borderFocus : THEME.borderBright);
        }
        const icon = ROOM_ICONS[room.type];
        if (detail && icon) {
          this.world.sprites.draw(ctx, icon, rx + (rw >> 1), ry + (rh >> 1), { scale: 1 });
        } else if (!detail && !icon) {
          PixelRenderer.fillRect(ctx, rx + (rw >> 1), ry + (rh >> 1), 1, 1, '#1c1724');
        }
      } else if (this.nextToVisited(room)) {
        // 没去过但与已探索房间相邻：暗格 + 虚线感边框，提示"那边还有房间"
        PixelRenderer.fillRect(ctx, rx - 1, ry - 1, rw + 2, rh + 2, '#06050a');
        PixelRenderer.fillRect(ctx, rx, ry, rw, rh, '#181420');
        PixelRenderer.rect(ctx, rx, ry, rw, rh, '#4a4558');
        if (detail) {
          PixelRenderer.fillRect(ctx, rx + (rw >> 1) - 1, ry + (rh >> 1) - 1, 3, 3, '#4a4558');
        }
      }
    }

    // 玩家位置
    const room = cur ?? this.lastRoom;
    if (room) {
      const p = this.world.player;
      const fx = Math.max(0, Math.min(1, (p.x / 16 - room.x) / room.w));
      const fy = Math.max(0, Math.min(1, (p.y / 16 - room.y) / room.h));
      const px = ox + room.slotX * cw + Math.round(fx * (rw - 1));
      const py = oy + room.slotY * ch + Math.round(fy * (rh - 1));
      const size = detail ? 4 : 2;
      if (detail) {
        PixelRenderer.circle(ctx, px, py, pulse ? 6 : 4, THEME.borderFocus, false);
        PixelRenderer.fillRect(ctx, px - 2, py - 2, size + 1, size + 1, '#06050a');
        PixelRenderer.fillRect(ctx, px - 1, py - 1, size - 1, size - 1, Palette.white);
      } else {
        PixelRenderer.fillRect(ctx, px - 1, py - 1, size + 1, size + 1, '#06050a');
        PixelRenderer.fillRect(ctx, px, py, size, size, Palette.white);
      }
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
