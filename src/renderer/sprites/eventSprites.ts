/**
 * 事件房神龛 / 装置的像素精灵（16×16，锚点脚底中心 (8, 15)）：
 * - event_spring 治愈泉水（石盆 + 蓝色泉水）
 * - event_altar  恶魔祭坛（紫色祭坛 + 红色魔纹）
 * - event_cup    命运圣杯（金色高脚杯，赌徒事件）
 * - event_forge  锻造台（铁砧）
 */
import type { SpriteDef } from '../../core/contracts';

const def = (key: string, rows: string[]): SpriteDef => ({ key, rows, anchorX: 8, anchorY: 15 });

const EVENT_SPRING = [
  '................',
  '....00000000....',
  '...0cccccccc0...',
  '..0c66666666c0..',
  '..0c00000000c0..',
  '..0c0wwWWww0c0..',
  '..0c0wWWWWw0c0..',
  '..0c0wWWWWw0c0..',
  '..0c0wWwwWw0c0..',
  '..0c0wwWWww0c0..',
  '..0c00000000c0..',
  '..0cccccccccc0..',
  '..0cddddddddc0..',
  '..0c00000000c0..',
  '...0cccccccc0...',
  '....00000000....',
];

const EVENT_ALTAR = [
  '................',
  '.......00.......',
  '......0BB0......',
  '.....0BCCB0.....',
  '....0BCDDCB0....',
  '.....0BCCB0.....',
  '......0BB0......',
  '....00000000....',
  '...0dddddddd0...',
  '...0d444444d0...',
  '...0d4hGGh4d0...',
  '...0d4GhhG4d0...',
  '..0c0d4444d0c0..',
  '..0cddddddddc0..',
  '..0c00000000c0..',
  '...0cccccccc0...',
];

const EVENT_CUP = [
  '................',
  '................',
  '....00000000....',
  '...0FFFFFJFF0...',
  '...0FJJJJJJF0...',
  '...0FFJJJJFF0...',
  '....0FFJJFF0....',
  '.....0FJJF0.....',
  '......0FF0......',
  '......0FF0......',
  '......0FF0......',
  '.....0FJJF0.....',
  '....0FJJJJF0....',
  '...0FJJJJJJF0...',
  '...0000000000...',
  '................',
];

const EVENT_FORGE = [
  '................',
  '................',
  '................',
  '..000000000.....',
  '.06666666660....',
  '.06777777660....',
  '.06666666660....',
  '..0000660000....',
  '.....0660.......',
  '.....0660.......',
  '....066660......',
  '...06666660.....',
  '...066666660....',
  '..00000000000...',
  '..0cccccccccc0..',
  '...0000000000...',
];

export const EVENT_SPRITES: SpriteDef[] = [
  def('event_spring', EVENT_SPRING),
  def('event_altar', EVENT_ALTAR),
  def('event_cup', EVENT_CUP),
  def('event_forge', EVENT_FORGE),
];
