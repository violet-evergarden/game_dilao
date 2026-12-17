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

/** 小地图每格像素（槽位），房间之间留 1 像素（放大后可容纳 10×8 的色块与 5×5 房间徽记） */
const CELL_W = 10;
const CELL_H = 8;

/** 已探索房间的填充色（按类型 / 状态） */
const FILL = {
  start: Palette.green3,
  combat: '#8b86a3',
  cleared: '#484261',
  treasure: Palette.gold3,
  elite: Palette.red3,
  shop: Palette.blue4,
  boss: Palette.purple4,
  event: Palette.teal3,
};

const INK = '#120f1a';
const LIGHT_INK = '#c9c5d6';

/** 5×5 像素房间类型标记：每种房间类型一个独一无二的图标（小地图与全屏地图共用） */
const GLYPHS = {
  start: ['X....', 'XX...', 'XXX..', 'XX...', 'X....'],
  combat: ['X...X', '.X.X.', '..X..', '.X.X.', 'X...X'],
  cleared: ['....X', '...XX', 'X.XX.', 'XXX..', '.X...'],
  treasure: ['.XXX.', 'XXXXX', 'XXXXX', '.XXX.', '..X..'],
  elite: ['..X..', 'XXXXX', '.XXX.', 'XXXXX', '..X..'],
  shop: ['.XXX.', 'X...X', 'X.X.X', 'X...X', '.XXX.'],
  boss: ['.XXX.', 'XXXXX', 'X.X.X', 'XXXXX', '.X.X.'],
  event: ['..X..', '.X.X.', 'X...X', '.X.X.', '..X..'],
  unknown: ['.XXX.', 'X...X', '..XX.', '.....', '..X..'],
};
type GlyphName = keyof typeof GLYPHS;

const LEGEND: { kind: GlyphName; name: string; fill: string; ink: string }[] = [
  { kind: 'start', name: '起点', fill: FILL.start, ink: INK },
  { kind: 'combat', name: '战斗', fill: FILL.combat, ink: INK },
  { kind: 'cleared', name: '已清', fill: FILL.cleared, ink: LIGHT_INK },
  { kind: 'treasure', name: '宝箱', fill: FILL.treasure, ink: INK },
  { kind: 'elite', name: '精英', fill: FILL.elite, ink: INK },
  { kind: 'shop', name: '商店', fill: FILL.shop, ink: INK },
  { kind: 'boss', name: '首领', fill: FILL.boss, ink: INK },
  { kind: 'event', name: '事件', fill: FILL.event, ink: INK },
];

/** 在 Canvas2D 上画一个 5×5 像素图标（scale 倍放大；带 1px 深色投影提高可读性） */
function drawGlyph(ctx: CanvasRenderingContext2D, gx: number, gy: number, kind: GlyphName, color: string, scale = 1): void {
  const rows = GLYPHS[kind];
  if (scale > 1) {
    ctx.fillStyle = '#06050a';
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 5; c++) {
        if (rows[r][c] === 'X') ctx.fillRect(gx + c * scale + 1, gy + r * scale + 1, scale, scale);
      }
    }
  }
  ctx.fillStyle = color;
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 5; c++) {
      if (rows[r][c] === 'X') ctx.fillRect(gx + c * scale, gy + r * scale, scale, scale);
    }
  }
}

interface RoomMark {
  kind: GlyphName;
  fill: string;
  ink: string;
}

/** 已探索房间的类型标记（事件房优先于普通房间；普通/精英按是否已清理区分图标与底色） */
function markOf(room: IRoom, eventRoomId: number): RoomMark {
  if (room.id === eventRoomId) return { kind: 'event', fill: FILL.event, ink: INK };
  // 特殊房间修饰（第 8 批 G2）：诅咒房（紫底骷髅）/ 挑战房（橙红底星爆），颜色与普通战斗 / 精英区分
  if (room.motif === 'cursed') return { kind: 'boss', fill: '#5b1d6e', ink: LIGHT_INK };
  if (room.motif === 'challenge') return { kind: 'elite', fill: '#a14a1f', ink: INK };
  if (room.motif === 'rest') return { kind: 'event', fill: '#8a5a14', ink: INK };
  if (room.motif === 'hidden') return { kind: 'event', fill: '#23666b', ink: LIGHT_INK };
  switch (room.type) {
    case RoomType.Start:
      return { kind: 'start', fill: FILL.start, ink: INK };
    case RoomType.Treasure:
      return { kind: 'treasure', fill: FILL.treasure, ink: INK };
    case RoomType.Elite:
      return room.cleared
        ? { kind: 'elite', fill: '#7e2a3a', ink: LIGHT_INK }
        : { kind: 'elite', fill: FILL.elite, ink: INK };
    case RoomType.Shop:
      return { kind: 'shop', fill: FILL.shop, ink: INK };
    case RoomType.Boss:
      return room.cleared
        ? { kind: 'boss', fill: '#5b3d8c', ink: LIGHT_INK }
        : { kind: 'boss', fill: FILL.boss, ink: INK };
    default:
      return room.cleared ? { kind: 'cleared', fill: FILL.cleared, ink: LIGHT_INK } : { kind: 'combat', fill: FILL.combat, ink: INK };
  }
}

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
    this.drawRooms(ctx, ox, oy, CELL_W, CELL_H, false, this.eventRoomId());
  }

  /** 事件房是普通房间里放了神龛的那一间：从神龛位置反查房间 id（没有则为 -1） */
  private eventRoomId(): number {
    const list = this.world.interactables;
    for (let i = 0; i < list.length; i++) {
      const it = list[i] as unknown as { used?: boolean; kind?: string; x: number; y: number };
      if (typeof it.kind !== 'string' || typeof it.used !== 'boolean') continue;
      const r = this.world.roomAt(it.x, it.y);
      if (r) return r.id;
    }
    return -1;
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
    this.drawRooms(ctx, ox, oy, cw, ch, true, this.eventRoomId());

    // 图例（类型标记 + 名称，居中排成一行：8 项 × 39px = 312px，面板内宽 352px）
    let total = 0;
    for (const item of LEGEND) total += 9 + item.name.length * 12 + 6;
    let lx = x + Math.floor((w - total) / 2);
    const ly = y + h - 22;
    PixelRenderer.fillRect(ctx, x + 14, ly - 6, w - 28, 1, '#2a2436');
    for (const item of LEGEND) {
      PixelRenderer.fillRect(ctx, lx, ly + 2, 9, 9, '#06050a');
      PixelRenderer.fillRect(ctx, lx + 1, ly + 3, 7, 7, item.fill);
      drawGlyph(ctx, lx + 2, ly + 4, item.kind, item.ink, 1);
      text(ctx, item.name, lx + 11, ly, { color: THEME.textDim });
      lx += 9 + item.name.length * 12 + 6;
    }
  }

  private drawRooms(ctx: CanvasRenderingContext2D, ox: number, oy: number, cw: number, ch: number, detail: boolean, eventRoomId: number): void {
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
        // 深色描边 + 类型底色 + 顶部高光 + 房间类型图标（小地图 / 全屏地图都画）
        const mark = markOf(room, eventRoomId);
        PixelRenderer.fillRect(ctx, rx - 1, ry - 1, rw + 2, rh + 2, '#06050a');
        PixelRenderer.fillRect(ctx, rx, ry, rw, rh, mark.fill);
        if (detail && rh >= 12) {
          PixelRenderer.fillRect(ctx, rx + 1, ry + 1, rw - 2, 1, 'rgba(255,255,255,0.28)');
          PixelRenderer.fillRect(ctx, rx + 1, ry + rh - 2, rw - 2, 1, 'rgba(0,0,0,0.30)');
        }
        if (room === cur) {
          PixelRenderer.rect(ctx, rx - 2, ry - 2, rw + 4, rh + 4, pulse ? THEME.borderFocus : THEME.borderBright);
        }
        if (detail) {
          const gs = 2;
          drawGlyph(ctx, rx + ((rw - gs * 5) >> 1), ry + ((rh - gs * 5) >> 1), mark.kind, mark.ink, gs);
        } else {
          drawGlyph(ctx, rx + Math.max(0, (rw - 5) >> 1), ry + Math.max(0, (rh - 5) >> 1), mark.kind, mark.ink, 1);
        }
      } else if (this.nextToVisited(room)) {
        // 没去过但与已探索房间相邻：暗格 + 轮廓 + 问号，提示"那边还有房间"
        PixelRenderer.fillRect(ctx, rx - 1, ry - 1, rw + 2, rh + 2, '#06050a');
        PixelRenderer.fillRect(ctx, rx, ry, rw, rh, '#1a1624');
        PixelRenderer.rect(ctx, rx, ry, rw, rh, '#4f4a62');
        if (detail) {
          const gs = 2;
          drawGlyph(ctx, rx + ((rw - gs * 5) >> 1), ry + ((rh - gs * 5) >> 1), 'unknown', '#5c5670', gs);
        } else {
          drawGlyph(ctx, rx + Math.max(0, (rw - 5) >> 1), ry + Math.max(0, (rh - 5) >> 1), 'unknown', '#5c5670', 1);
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
