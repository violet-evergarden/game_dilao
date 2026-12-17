/**
 * 精灵数据校验：sprites/ 目录下每个 *Sprites.ts 都会被自动收集并检查。
 * 某个模块不存在时不会报错（并行开发期间允许缺失）；
 * 最终验收时设置环境变量 REQUIRE_ALL_SPRITES=1，要求所有模块齐全。
 */
import { describe, expect, it } from 'vitest';
import type { AnimSet, SpriteDef, SpriteSheetDef } from '../src/core/contracts';
import { CHAR_COLORS } from '../src/renderer/Palette';

type Mod = Record<string, unknown>;
const modules = import.meta.glob<Mod>('../src/renderer/sprites/*Sprites.ts', { eager: true });

// 不引入 @types/node，只声明用到的这一点
declare const process: { env: Record<string, string | undefined> } | undefined;

const range = (a: number, b: number): number[] => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const THEMES = range(1, 3);

const ITEM_IDS = [
  'whetstone', 'heart_seed', 'clockwork', 'feather_boots', 'hawk_eye', 'assassin_creed', 'magnet', 'greedy_hand', 'clover',
  'giant_soul', 'glass_cannon', 'vampire_fang', 'regen_spring', 'fire_core', 'oil_flask', 'hot_blood', 'blast_rune',
  'frost_rune', 'ice_hammer', 'frozen_heart', 'thunder_stone', 'storm_eye', 'ghost_lantern', 'bone_horn',
  'thorn_armor', 'guardian_shield', 'twin_rune', 'pierce_arrow', 'berserk_mark', 'venom_sac',
];

const EQUIP_IDS = [
  'cloth', 'leather', 'chain', 'plate', 'ring_crit', 'amulet_life', 'boots_swift', 'ring_might',
  'ring_haste', 'magnet_ring', 'lucky_coin', 'fang_ring', 'shield_charm', 'thorn_brooch', 'ember_ring', 'frost_ring',
];

const UI_KEYS = [
  'ui_heart_full', 'ui_heart_half', 'ui_heart_empty', 'ui_coin', 'ui_shield', 'ui_skull', 'ui_bag', 'ui_pause', 'ui_lock',
  'ui_sword', 'ui_bolt', 'ui_boot', 'ui_crit', 'ui_def', 'ui_heart_plus', 'ui_gold', 'ui_xp', 'ui_star', 'ui_magnet',
  'ui_fang', 'ui_heal', 'ui_gift', 'ui_atk', 'ui_dodge', 'ui_interact', 'ui_swap', 'ui_gear', 'ui_help', 'ui_play',
  'ui_back', 'ui_check', 'ui_cross', 'ui_arrow', 'ui_sound', 'ui_music', 'ui_fullscreen', 'ui_shake', 'ui_numbers',
  'ui_slot', 'ui_slot_sel',
];

/** 模块名 → 必须包含的精灵 key */
const REQUIRED: Record<string, string[]> = {
  tileSprites: [
    ...THEMES.flatMap((t) => range(0, 3).map((v) => `floor_${t}_${v}`)),
    ...THEMES.flatMap((t) => [`wall_${t}_top`, `wall_${t}_face`, `pillar_${t}`, `pit_${t}`]),
    ...THEMES.flatMap((t) => ['h', 'v'].flatMap((o) => [`door_${t}_${o}_open`, `door_${t}_${o}_locked`])),
  ],
  decorSprites: [
    'decor_crack_0', 'decor_crack_1', 'decor_bones_0', 'decor_bones_1', 'decor_moss_0', 'decor_moss_1',
    'decor_pebbles', 'decor_blood', 'decor_web', 'decor_puddle',
    'torch', 'shop_stand', 'shopkeeper', 'portal', 'pickup_coin', 'pickup_heart',
    ...range(0, 4).flatMap((r) => [`chest_${r}_closed`, `chest_${r}_open`]),
  ],
  uiSprites: UI_KEYS,
  playerSprites: ['player', 'player_front', 'player_back'],
  enemySprites: ['slime', 'skeleton', 'archer', 'ghost', 'guard', 'ally_wisp', 'ally_skeleton'],
  bossSprites: ['boss_slime', 'boss_bone', 'boss_abyss'],
  weaponSprites: [
    'wpn_shortsword', 'wpn_longsword', 'wpn_bow', 'wpn_staff', 'wpn_fire',
    'proj_arrow', 'proj_bolt', 'proj_fire', 'proj_enemy', 'proj_bone', 'proj_slime', 'proj_abyss', 'proj_wave',
  ],
  itemSprites: ITEM_IDS.map((id) => `item_${id}`),
  equipmentSprites: EQUIP_IDS.map((id) => `eq_${id}`),
  skillSprites: ['skill_attack', 'skill_dodge', 'skill_swap', 'skill_interact', 'skill_wave', 'skill_whirl', 'skill_volley', 'skill_bolt', 'skill_nova'],
  eventSprites: ['event_spring', 'event_altar', 'event_cup', 'event_forge'],
};

/** 模块名 → 允许的 key 前缀 */
const PREFIX: Record<string, RegExp> = {
  tileSprites: /^(floor|wall|pillar|pit|door)_/,
  decorSprites: /^(decor_|torch$|chest_|shop_stand$|shopkeeper$|portal$|pickup_)/,
  uiSprites: /^ui_/,
  playerSprites: /^player(_front|_back)?$/,
  enemySprites: /^(slime|skeleton|archer|ghost|guard)$|^ally_/,
  bossSprites: /^boss_/,
  weaponSprites: /^(wpnw?|proj)_/,
  itemSprites: /^item_/,
  equipmentSprites: /^eq_/,
  skillSprites: /^skill_/,
  eventSprites: /^event_/,
};

const CHARACTERS = /^(player|slime|skeleton|archer|ghost|guard|ally_skeleton|boss_)/;
const IS_PLAYER = /^player(_front|_back)?$/;

/** 固定尺寸的精灵；返回 null 表示只限制范围 */
function expectedSize(key: string): [number, number] | null {
  if (IS_PLAYER.test(key)) return [32, 32];
  if (/^(slime|skeleton|archer|ghost|guard|ally_skeleton)$/.test(key)) return [16, 16];
  if (key === 'ally_wisp') return [8, 8];
  if (key === 'boss_slime' || key === 'boss_bone') return [32, 32];
  if (key === 'boss_abyss') return [48, 48];
  if (/^wpnw_/.test(key)) return [24, 24];
  if (/^wpn_/.test(key)) return [16, 16];
  if (/^proj_/.test(key)) return [8, 8];
  if (/^(floor|wall|pillar|pit|door)_/.test(key)) return [16, 16];
  if (/^(chest_|shop_stand$|portal$|ui_slot)/.test(key)) return [16, 16];
  if (/^(item|eq)_/.test(key)) return [12, 12];
  if (/^pickup_/.test(key)) return [8, 8];
  return null;
}

function expectedFrames(key: string): number {
  if (IS_PLAYER.test(key)) return 17;
  if (CHARACTERS.test(key)) return 13;
  if (key === 'ally_wisp' || key === 'portal' || key === 'pickup_coin') return 4;
  if (key === 'torch') return 3;
  return 1;
}

function requiredAnims(key: string): string[] {
  if (key === 'ally_wisp') return ['idle', 'walk'];
  if (IS_PLAYER.test(key)) return ['idle', 'walk', 'attack', 'hurt', 'death', 'dodge'];
  if (CHARACTERS.test(key)) return ['idle', 'walk', 'attack', 'hurt', 'death'];
  return [];
}

function isSheet(d: SpriteDef | SpriteSheetDef): d is SpriteSheetDef {
  return Array.isArray((d as SpriteSheetDef).frames);
}

function framesOf(d: SpriteDef | SpriteSheetDef): SpriteDef[] {
  return isSheet(d) ? d.frames : [d];
}

const owner = new Map<string, string>();
for (const [path, mod] of Object.entries(modules)) {
  for (const [exportName, value] of Object.entries(mod)) {
    if (!exportName.endsWith('_SPRITES') || !Array.isArray(value)) continue;
    for (const d of value as (SpriteDef | SpriteSheetDef)[]) owner.set(d.key, path);
  }
}

it.skipIf(!process?.env.REQUIRE_ALL_SPRITES)('所有精灵模块都已建立', () => {
  for (const name of Object.keys(REQUIRED)) {
    expect(Object.keys(modules).some((p) => p.endsWith(`/${name}.ts`)), name).toBe(true);
  }
});

for (const [path, mod] of Object.entries(modules)) {
  const name = path.split('/').pop()!.replace(/\.ts$/, '');
  describe(name, () => {
    const defs: (SpriteDef | SpriteSheetDef)[] = [];
    const anims: Record<string, AnimSet> = {};
    for (const [exportName, value] of Object.entries(mod)) {
      if (exportName.endsWith('_SPRITES') && Array.isArray(value)) defs.push(...(value as (SpriteDef | SpriteSheetDef)[]));
      else if (exportName.endsWith('_ANIMS') && value && typeof value === 'object') Object.assign(anims, value);
    }

    it('导出至少一个 _SPRITES 数组', () => {
      expect(defs.length).toBeGreaterThan(0);
    });

    it('必需的 key 都齐全', () => {
      for (const key of REQUIRED[name] ?? []) expect(defs.some((d) => d.key === key), key).toBe(true);
    });

    it('key 命名前缀正确且全局唯一', () => {
      for (const d of defs) {
        expect(PREFIX[name]?.test(d.key), d.key).toBe(true);
        expect(owner.get(d.key), d.key).toBe(path);
      }
    });

    for (const d of defs) {
      describe(d.key, () => {
        const frames = framesOf(d);

        it('帧数正确', () => {
          expect(frames.length, d.key).toBe(expectedFrames(d.key));
        });

        it('尺寸正确', () => {
          const size = expectedSize(d.key);
          for (const f of frames) {
            const h = f.rows.length;
            const w = f.rows[0]?.length ?? 0;
            if (size) expect([w, h], d.key).toEqual(size);
            else {
              expect(w, d.key).toBeGreaterThanOrEqual(6);
              expect(h, d.key).toBeGreaterThanOrEqual(6);
              expect(w, d.key).toBeLessThanOrEqual(16);
              expect(h, d.key).toBeLessThanOrEqual(16);
            }
          }
        });

        frames.forEach((f, i) => {
          it(`第 ${i} 帧：行等长、只用调色板字符`, () => {
            const w = f.rows[0]?.length ?? 0;
            let opaque = 0;
            for (const row of f.rows) {
              expect(row.length, `${d.key}#${i}`).toBe(w);
              for (const ch of row) {
                if (ch === '.') continue;
                opaque++;
                expect(CHAR_COLORS[ch] !== undefined || f.colors?.[ch] !== undefined, `${d.key}#${i} 字符 "${ch}"`).toBe(true);
              }
            }
            expect(opaque, `${d.key}#${i} 不透明像素太少`).toBeGreaterThanOrEqual(Math.max(8, Math.floor(w * f.rows.length * 0.15)));
          });
        });

        if (CHARACTERS.test(d.key)) {
          it('非死亡帧有深色描边和至少 3 种颜色', () => {
            const limit = 9;
            for (let i = 0; i < limit && i < frames.length; i++) {
              const colors = new Set<string>();
              let outline = 0;
              for (const row of frames[i].rows) {
                for (const ch of row) {
                  if (ch === '.') continue;
                  colors.add(ch);
                  if (ch === '0' || ch === '1') outline++;
                }
              }
              expect(colors.size, `${d.key}#${i} 颜色太少`).toBeGreaterThanOrEqual(3);
              expect(outline, `${d.key}#${i} 缺少深色描边`).toBeGreaterThanOrEqual(8);
            }
          });
        }

        const need = requiredAnims(d.key);
        if (need.length) {
          it('动画集齐全且帧索引有效', () => {
            const set = anims[d.key];
            expect(set, `${d.key} 缺少动画集`).toBeDefined();
            for (const a of need) {
              const def = set[a];
              expect(def, `${d.key} 缺少动画 ${a}`).toBeDefined();
              expect(def.fps, `${d.key}.${a}`).toBeGreaterThan(0);
              for (const idx of def.frames) {
                expect(idx, `${d.key}.${a} 帧索引越界`).toBeGreaterThanOrEqual(0);
                expect(idx, `${d.key}.${a} 帧索引越界`).toBeLessThan(frames.length);
              }
            }
            expect(new Set(set.walk.frames).size, `${d.key}.walk`).toBeGreaterThanOrEqual(2);
            expect(new Set(set.death?.frames ?? []).size, `${d.key}.death`).toBeGreaterThanOrEqual(3);
            expect(set.attack.loop, `${d.key}.attack`).toBe(false);
            expect(set.death?.loop, `${d.key}.death`).toBe(false);
          });
        }
      });
    }
  });
}
