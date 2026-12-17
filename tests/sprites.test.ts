/**
 * 精灵数据校验：sprites/ 目录下每个 *Sprites.ts 都会被自动收集并检查。
 * 某个模块不存在时不会报错（并行开发期间允许缺失）；
 * 最终验收时设置环境变量 REQUIRE_ALL_SPRITES=1，要求所有模块齐全。
 */
import { describe, expect, it } from 'vitest';
import type { AnimSet, SpriteDef, SpriteSheetDef } from '../src/core/contracts';
import { CHAR_COLORS, Palette } from '../src/renderer/Palette';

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
  'ui_slot', 'ui_slot_sel', 'ui_crest',
];

/** 模块名 → 必须包含的精灵 key */
const REQUIRED: Record<string, string[]> = {
  tileSprites: [
    ...THEMES.flatMap((t) => range(0, 8).map((v) => `floor_${t}_${v}`)),
    ...THEMES.flatMap((t) => [`wall_${t}_top`, `wall_${t}_top_b`, `wall_${t}_face`, `wall_${t}_face_b`, `wall_${t}_face_c`, `wall_${t}_face_s`, `pillar_${t}`, `pit_${t}`]),
    ...THEMES.flatMap((t) => ['h', 'v'].flatMap((o) => [`door_${t}_${o}_open`, `door_${t}_${o}_locked`])),
    ...THEMES.flatMap((t) => [`door_${t}_arch`]),
  ],
  decorSprites: [
    'decor_crack_0', 'decor_crack_1', 'decor_bones_0', 'decor_bones_1', 'decor_moss_0', 'decor_moss_1',
    'decor_pebbles', 'decor_blood', 'decor_web', 'decor_puddle',
    'decor_candles', 'decor_rubble', 'decor_mushrooms', 'decor_skulls', 'decor_vines', 'decor_chain',
    'decor_barrel', 'decor_crate', 'decor_statue', 'decor_coffin', 'decor_broken_weapon',
    'decor_chandelier', 'decor_altar', 'decor_idol', 'decor_runes', 'decor_puddle_shine',
    'torch', 'shop_stand', 'shopkeeper', 'portal', 'pickup_coin', 'pickup_heart',
    ...range(0, 4).flatMap((r) => [`chest_${r}_closed`, `chest_${r}_open`]),
  ],
  uiSprites: UI_KEYS,
  playerSprites: ['player', 'player_front', 'player_back'],
  enemySprites: ['slime', 'skeleton', 'archer', 'ghost', 'guard', 'bomber', 'ally_wisp', 'ally_skeleton'],
  bossSprites: ['boss_slime', 'boss_bone', 'boss_abyss'],
  weaponSprites: [
    'wpn_shortsword', 'wpn_longsword', 'wpn_greatsword', 'wpn_bow', 'wpn_staff', 'wpn_fire',
    'wpnw_shortsword', 'wpnw_longsword', 'wpnw_greatsword', 'wpnw_bow', 'wpnw_staff', 'wpnw_fire',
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
  enemySprites: /^(slime|skeleton|archer|ghost|guard|bomber)$|^ally_/,
  bossSprites: /^boss_/,
  weaponSprites: /^(wpnw?|proj)_/,
  itemSprites: /^item_/,
  equipmentSprites: /^eq_/,
  skillSprites: /^skill_/,
  eventSprites: /^event_/,
};

const CHARACTERS = /^(player|slime|skeleton|archer|ghost|guard|bomber|ally_skeleton|boss_)/;
const IS_PLAYER = /^player(_front|_back)?$/;

// ============================================================
// 第 8 批（V1 美术规范审计）：调色板 / 轮廓 / 孤立像素 / 锚点规则
// 规范正文见 docs/ART_STYLE.md；阈值按当前全量素材实测留出余量。
// ============================================================

/** 调色板全部颜色（十六进制小写），用于校验 SpriteDef.colors 覆盖 */
const PALETTE_VALUES = new Set<string>(Object.values(Palette));
/** 相对亮度阈值：不高于它的调色板颜色算作"暗轮廓色"（0 黑 / 1 墨 / 各色系最暗档） */
const DARK_LUMINANCE = 0.06;
/** 需要 1px 深色轮廓的实体类精灵：道具 / 装备 / 事件 / 技能 / 武器 / 宝箱 / 拾取物 / 投射物 / 商店物件 */
const SOLID_ENTITY = /^(item_|eq_|event_|skill_|wpn_|wpnw_|chest_|pickup_|proj_|shop_stand$|shopkeeper$)/;
/** 必须使用至少 3 种颜色（有明暗层次）的精灵 */
const MULTI_COLOR = /^(item_|eq_|event_|skill_|wpn_|wpnw_|chest_|pickup_|proj_|shop_stand$|shopkeeper$)/;
/** 允许少量孤立碎屑像素（≤ 2 个）的装饰类精灵 */
const ORPHAN_ALLOWED = /^decor_/;

function relLuminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const parts = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * parts[0] + 0.7152 * parts[1] + 0.0722 * parts[2];
}

interface FrameStats {
  opaque: number;
  colors: Set<string>;
  /** 8 邻域里没有任何不透明像素的"孤立单像素"数 */
  orphans: number;
  /** 紧贴透明区域（8 邻域）的轮廓像素数 */
  boundary: number;
  /** 轮廓像素中属于"暗轮廓色"的数量 */
  boundaryDark: number;
  /** 所有不透明像素中属于"暗轮廓色"的数量 */
  dark: number;
}

const frameStatsCache = new Map<string, FrameStats>();
function frameStats(d: SpriteDef | SpriteSheetDef, f: SpriteDef, fi: number): FrameStats {
  const cacheKey = `${d.key}#${fi}`;
  const hit = frameStatsCache.get(cacheKey);
  if (hit) return hit;
  const h = f.rows.length;
  const w = f.rows[0]?.length ?? 0;
  const opaqueAt = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < w && y < h && f.rows[y][x] !== '.';
  const stats: FrameStats = { opaque: 0, colors: new Set<string>(), orphans: 0, boundary: 0, boundaryDark: 0, dark: 0 };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const ch = f.rows[y][x];
      if (ch === '.') continue;
      stats.opaque++;
      stats.colors.add(ch);
      const hex = f.colors?.[ch] ?? CHAR_COLORS[ch];
      const isDark = hex !== undefined && relLuminance(hex) <= DARK_LUMINANCE;
      if (isDark) stats.dark++;
      let hasNeighbor = false;
      let touchesTransparent = false;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          if (opaqueAt(x + dx, y + dy)) hasNeighbor = true;
          else touchesTransparent = true;
        }
      }
      if (!hasNeighbor) stats.orphans++;
      if (touchesTransparent) {
        stats.boundary++;
        if (isDark) stats.boundaryDark++;
      }
    }
  }
  frameStatsCache.set(cacheKey, stats);
  return stats;
}

/** 固定尺寸的精灵；返回 null 表示只限制范围 */
function expectedSize(key: string): [number, number] | null {
  if (IS_PLAYER.test(key)) return [32, 32];
  if (/^(slime|skeleton|archer|ghost|guard|bomber|ally_skeleton)$/.test(key)) return [16, 16];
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
  if (key === 'decor_puddle_shine') return [12, 6];
  return null;
}

function expectedFrames(key: string): number {
  if (IS_PLAYER.test(key)) return 20;
  if (CHARACTERS.test(key)) return 13;
  if (key === 'ally_wisp' || key === 'portal' || key === 'pickup_coin') return 4;
  if (key === 'torch') return 3;
  if (key === 'decor_puddle_shine') return 2;
  return 1;
}

function requiredAnims(key: string): string[] {
  if (key === 'ally_wisp') return ['idle', 'walk'];
  if (IS_PLAYER.test(key)) return ['idle', 'walk', 'attack', 'hurt', 'death', 'dodge', 'cast', 'pickup', 'victory'];
  if (CHARACTERS.test(key)) return ['idle', 'walk', 'chase', 'attack', 'hurt', 'death'];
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
            // 颜色覆盖只允许调色板里的颜色（禁止临时十六进制色值）
            for (const [ch, hex] of Object.entries(f.colors ?? {})) {
              expect(PALETTE_VALUES.has(hex), `${d.key}#${i} 覆盖色 "${ch}"=${hex} 不在调色板中`).toBe(true);
            }
          });

          it(`第 ${i} 帧：不是洋红占位 / 单色占位块`, () => {
            const st = frameStats(d, f, i);
            const w = f.rows[0]?.length ?? 0;
            const h = f.rows.length;
            if (st.colors.size === 1) {
              const only = [...st.colors][0];
              // SpriteManager 找不到精灵时会画 #e85aa8（调色板字符 C）占位：任何正式素材都不得整帧只有占位色
              expect(only, `${d.key}#${i} 整帧只有洋红占位色`).not.toBe('C');
              // 单色帧只允许是细线 / 简笔图标，不能是大面积实心块（占位方块特征）
              expect(st.opaque / (w * h), `${d.key}#${i} 单色且覆盖率过高`).toBeLessThan(0.5);
            }
          });

          it(`第 ${i} 帧：没有孤立单像素`, () => {
            const st = frameStats(d, f, i);
            if (ORPHAN_ALLOWED.test(d.key)) expect(st.orphans, `${d.key}#${i} 孤立像素`).toBeLessThanOrEqual(2);
            else expect(st.orphans, `${d.key}#${i} 孤立像素`).toBe(0);
          });
        });

        // ---- 实体类素材：1px 深色轮廓 + 明暗层次 ----
        if (CHARACTERS.test(d.key) && d.key !== 'ally_wisp') {
          it('深色轮廓覆盖与明暗占比（角色）', () => {
            frames.forEach((f, i) => {
              const st = frameStats(d, f, i);
              expect(st.boundary, `${d.key}#${i} 没有轮廓`).toBeGreaterThan(0);
              expect(st.boundaryDark / st.boundary, `${d.key}#${i} 深色轮廓覆盖率`).toBeGreaterThanOrEqual(0.6);
              const darkFrac = st.dark / st.opaque;
              expect(darkFrac, `${d.key}#${i} 暗部像素占比`).toBeGreaterThanOrEqual(0.2);
              expect(darkFrac, `${d.key}#${i} 暗部像素占比`).toBeLessThanOrEqual(0.9);
            });
          });
        }
        if (SOLID_ENTITY.test(d.key)) {
          it('深色轮廓覆盖与明暗占比（道具 / 装备 / 交互物）', () => {
            frames.forEach((f, i) => {
              const st = frameStats(d, f, i);
              expect(st.boundaryDark / st.boundary, `${d.key}#${i} 深色轮廓覆盖率`).toBeGreaterThanOrEqual(0.4);
              expect(st.dark / st.opaque, `${d.key}#${i} 暗部像素占比`).toBeGreaterThanOrEqual(0.25);
            });
          });
        }
        if (MULTI_COLOR.test(d.key)) {
          it('至少使用 3 种颜色（有明暗层次）', () => {
            frames.forEach((f, i) => {
              expect(frameStats(d, f, i).colors.size, `${d.key}#${i} 颜色太少`).toBeGreaterThanOrEqual(3);
            });
          });
        }

        // ---- 锚点像素对齐 ----
        it('锚点为整数且在画布内；角色锚点底部居中', () => {
          let sheetAnchor: string | null = null;
          for (const f of frames) {
            const h = f.rows.length;
            const w = f.rows[0]?.length ?? 0;
            const ax = f.anchorX ?? Math.floor(w / 2);
            const ay = f.anchorY ?? Math.floor(h / 2);
            expect(Number.isInteger(ax) && Number.isInteger(ay), `${d.key} 锚点不是整数`).toBe(true);
            expect(ax, `${d.key} 锚点 x 越界`).toBeGreaterThanOrEqual(0);
            expect(ax, `${d.key} 锚点 x 越界`).toBeLessThan(w);
            expect(ay, `${d.key} 锚点 y 越界`).toBeGreaterThanOrEqual(0);
            expect(ay, `${d.key} 锚点 y 越界`).toBeLessThan(h);
            sheetAnchor ??= `${ax},${ay}`;
            expect(`${ax},${ay}`, `${d.key} 同一张精灵表的锚点应一致`).toBe(sheetAnchor);
            if (CHARACTERS.test(d.key)) {
              expect(ax, `${d.key} 角色锚点应在水平中点`).toBe(Math.floor(w / 2));
              if (d.key === 'ally_wisp') expect(ay, 'ally_wisp 是悬浮光体，锚点居中').toBe(Math.floor(h / 2));
              else expect(ay, `${d.key} 角色锚点应在脚底`).toBe(h - 1);
            }
          }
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
