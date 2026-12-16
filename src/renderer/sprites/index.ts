/**
 * 精灵数据汇总。
 *
 * sprites/ 目录下每个 *Sprites.ts 导出：
 *   - 一个或多个数组，名字以 _SPRITES 结尾，元素是 SpriteDef 或 SpriteSheetDef
 *   - 可选：名字以 _ANIMS 结尾的对象 Record<精灵表 key, AnimSet>
 * 新增精灵文件不需要修改本文件（自动收集），也不需要手动注册。
 */
import type { AnimSet, ISpriteManager, SpriteDef, SpriteSheetDef } from '../../core/contracts';

const modules = import.meta.glob<Record<string, unknown>>('./*Sprites.ts', { eager: true });

export function collectSprites(): { sprites: (SpriteDef | SpriteSheetDef)[]; anims: Record<string, AnimSet> } {
  const sprites: (SpriteDef | SpriteSheetDef)[] = [];
  const anims: Record<string, AnimSet> = {};
  for (const mod of Object.values(modules)) {
    for (const [name, value] of Object.entries(mod)) {
      if (name.endsWith('_SPRITES') && Array.isArray(value)) {
        sprites.push(...(value as (SpriteDef | SpriteSheetDef)[]));
      } else if (name.endsWith('_ANIMS') && value && typeof value === 'object') {
        Object.assign(anims, value);
      }
    }
  }
  return { sprites, anims };
}

/** 把所有精灵与动画注册进 SpriteManager（游戏启动时调用一次） */
export function registerAllSprites(sprites: ISpriteManager): void {
  const { sprites: defs, anims } = collectSprites();
  for (const d of defs) sprites.register(d);
  for (const [key, set] of Object.entries(anims)) sprites.registerAnims(key, set);
}
