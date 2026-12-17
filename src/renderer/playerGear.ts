/**
 * 主角装备外观（第 8 批 V4）：
 * 按已装备的护甲 / 饰品算出叠画在人物精灵上的若干小像素块——
 * 肩甲（布 / 皮 / 锁 / 板四档配色）、胸口稀有度宝石、迅捷靴的靴口染色、饰品的手部坠饰色点。
 * 规则由 Renderer（Canvas2D）与 ThreeWorld（Three.js）共用；返回定长复用数组，不在每帧分配对象。
 * 偏移以人物脚底锚点 (rx, ryBottom) 为原点、按 32×32 精灵帧的像素坐标换算而来（y 向下）。
 */
import type { IPlayer, ViewDir } from '../core/contracts';
import { RARITY_COLORS } from '../core/contracts';

export interface GearRect {
  /** 相对脚底锚点的偏移（逻辑像素）与尺寸 */
  dx: number;
  dy: number;
  w: number;
  h: number;
  color: string;
}

export interface GearRects {
  /** 复用的定长数组，只读前 count 项；调用方不要保存引用 */
  rects: GearRect[];
  count: number;
}

const MAX_GEAR = 10;
const pool: GearRect[] = Array.from({ length: MAX_GEAR }, () => ({ dx: 0, dy: 0, w: 0, h: 0, color: '#ffffff' }));
const result: GearRects = { rects: pool, count: 0 };

/** 护甲档位外观：肩甲主色与受光高光（取自统一调色板） */
const ARMOR_LOOK: Record<string, { base: string; hi: string }> = {
  cloth: { base: '#b9b7c4', hi: '#f2f0e6' }, // gray4 / white：亚麻布甲
  leather: { base: '#8a5a36', hi: '#b98650' }, // brown3 / brown4：皮甲
  chain: { base: '#8a8899', hi: '#b9b7c4' }, // gray3 / gray4：锁甲
  plate: { base: '#b9b7c4', hi: '#f2f0e6' }, // gray4 / white：板甲
};

/** 饰品在人物身上的小色点（戒面 / 坠饰）；未列出的饰品不改变外观 */
const CHARM_COLORS: Record<string, string> = {
  ring_might: '#d1403f',
  ring_crit: '#ffd24a',
  ring_haste: '#8ee8d0',
  fang_ring: '#d1403f',
  ember_ring: '#f7a83b',
  frost_ring: '#73a9f2',
  lucky_coin: '#ffd24a',
  amulet_life: '#d1403f',
  shield_charm: '#73a9f2',
  thorn_brooch: '#3fa34d',
  magnet_ring: '#73a9f2',
};

/** 迅捷靴的靴口染色 */
const BOOTS_SWIFT_COLOR = '#8ee8d0';

/**
 * 计算当前帧要叠画的装备像素块。
 * view：人物当前使用的精灵表朝向（front / back 共用对称布局，left / right 共用侧面布局）。
 */
export function playerGearRects(player: IPlayer, view: ViewDir): GearRects {
  let n = 0;
  const push = (dx: number, dy: number, w: number, h: number, color: string): void => {
    if (n >= MAX_GEAR) return;
    const r = pool[n++];
    r.dx = dx;
    r.dy = dy;
    r.w = w;
    r.h = h;
    r.color = color;
  };
  const side = view === 'left' || view === 'right';

  // 护甲：双肩甲块（受光高光在左上）+ 胸口稀有度宝石
  const armor = player.armor;
  if (armor) {
    const look = ARMOR_LOOK[armor.baseId];
    if (look) {
      if (side) {
        push(-3, -16, 4, 3, look.base);
        push(-3, -16, 2, 1, look.hi);
        push(-1, -14, 2, 2, RARITY_COLORS[armor.rarity] ?? '#b9b7c4');
      } else {
        push(-10, -16, 4, 3, look.base);
        push(6, -16, 4, 3, look.base);
        push(-10, -16, 2, 1, look.hi);
        push(6, -16, 2, 1, look.hi);
        push(-1, -15, 2, 2, RARITY_COLORS[armor.rarity] ?? '#b9b7c4');
      }
    }
  }

  // 饰品：迅捷靴染靴口；其余有颜色的饰品在双手位置画 2×2 坠饰
  for (let i = 0; i < 2; i++) {
    const acc = player.accessories[i];
    if (!acc) continue;
    if (acc.baseId === 'boots_swift') {
      if (side) push(-3, -3, 4, 2, BOOTS_SWIFT_COLOR);
      else {
        push(-6, -3, 4, 2, BOOTS_SWIFT_COLOR);
        push(2, -3, 4, 2, BOOTS_SWIFT_COLOR);
      }
      continue;
    }
    const col = CHARM_COLORS[acc.baseId];
    if (!col) continue;
    if (side) {
      if (i === 0) push(0, -11, 2, 2, col);
      else push(2, -9, 2, 2, col);
    } else {
      push(i === 0 ? -9 : 7, -11, 2, 2, col);
    }
  }

  result.count = n;
  return result;
}
