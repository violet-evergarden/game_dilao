/**
 * 玩家：戴青绿兜帽的冒险者（16×16，朝右）。
 *
 * 帧布局：0–1 idle，2–5 walk，6–7 attack，8 hurt，9–12 death，13 dodge。
 * 所有帧都先画彩色部分，再统一描一圈深色边（0），保证轮廓完整、帧间稳定。
 */
import type { AnimSet, SpriteDef, SpriteSheetDef } from '../../core/contracts';
import { PixelGrid } from '../PixelGrid';

const W = 16;
const H = 16;
const EMPTY = '................';

/** 兜帽 + 脸（7 行）。脸在右侧，略偏侧；眼睛是 1×2 深色。 */
const HEAD = [
  '......uUUu......',
  '.....uUUuuT.....',
  '....uUuuuTTT....',
  '....uUutmmnMM...',
  '....Tuutm1n1M...',
  '....TuTtm1n1M...',
  '....TTTtmnMMn...',
];

/** 受伤用：眼睛变成斜叉。 */
const HEAD_HURT = [
  '......uUUu......',
  '.....uUUuuT.....',
  '....uUuuuTTT....',
  '....uUutmmnMM...',
  '....Tuut1nn1M...',
  '....TuTtn1nM1...',
  '....TTTtmnMMn...',
];

const SCARF = '....hGhGhGhGh...';
const ARMOR_A = '....uoOOppOoT...';
const ARMOR_B = '....uoOppOooT...';
const BELT = '....tooFEoooT...';

/** 大腿一行（跨部 + 两条腿的上半段）。 */
const HIPS = '....toO..Oot...';
const SHIN_MID = '.....oO..Oo.....';
const SHIN_WIDE = '....Oo....oO....';
const SHIN_BACK = '.....oO..Oo.....';
const SHIN_STEP = '....Oo....oO....';

const BOOT_IDLE = '....Ooo..ooO....';
const BOOT_STRIDE = '...Ooo....ooO...';
const BOOT_PASS_L = '....Ooo.........'; // 右脚抬起，只露左脚
const BOOT_PASS_R = '.........ooO....'; // 左脚抬起，只露右脚

/**
 * 把上半身和腿拼成 16 行。
 * shift = 1 时整个上半身下沉 1 像素（呼吸/落步），用缩短小腿来吸收，脚底不动。
 */
function compose(shift: 0 | 1, shin: string, boot: string, head: string[] = HEAD, armorA = ARMOR_A, armorB = ARMOR_B): string[] {
  if (shift === 1) {
    return ['................', EMPTY, ...head, SCARF, armorA, armorB, BELT, shin, boot, EMPTY];
  }
  return [EMPTY, ...head, SCARF, armorA, armorB, BELT, HIPS, shin, boot, EMPTY];
}

/** 攻击：手臂前伸（不显示武器，武器由渲染器单独叠加）。 */
const ATTACK_WIND = '....uoOOppOoM...'; // 拳头收在胸前，略上抬
const ATTACK_THRUST = '....uoOppOoMnnM.'; // 右臂向 +x 伸直，拳头到第 14 列

function outline(rows: string[]): string[] {
  return PixelGrid.from(rows).outline('0').rows();
}

/** 后仰：整体左移 1 像素，眼睛用叉眼。 */
function hurtRows(): string[] {
  const rows = compose(0, SHIN_MID, BOOT_IDLE, HEAD_HURT);
  return outline(PixelGrid.from(rows).shift(-1, 0).rows());
}

// ---- 死亡四帧：蹲下 → 跪倒 → 躺平 → 一小堆残骸 ----

const DEATH_CROUCH = outline(
  PixelGrid.from([
    EMPTY,
    EMPTY,
    ...HEAD.map((r) => r),
    SCARF,
    ARMOR_A,
    ARMOR_B,
    BELT,
    SHIN_MID,
    BOOT_IDLE,
    EMPTY,
  ])
    .replace('1', 'n')
    .rows()
);

const DEATH_KNEEL = outline([
  EMPTY,
  EMPTY,
  EMPTY,
  EMPTY,
  EMPTY,
  '......uUUu......',
  '.....uUUuuT.....',
  '....uUuuuTTT....',
  '....uUutmmnMM...',
  '....TuutnnnMM...',
  '....TTTtmnMMn...',
  SCARF,
  '....uoOOppOoT...',
  '.....oO..Oo.....',
  '...Ooo....ooO...',
  EMPTY,
]);

const DEATH_LIE = outline([
  EMPTY,
  EMPTY,
  EMPTY,
  EMPTY,
  EMPTY,
  EMPTY,
  EMPTY,
  EMPTY,
  EMPTY,
  EMPTY,
  '...uUuuu........',
  '..uUuuTTToOOO...',
  '..TttmmMopoOOo..',
  '..hGTTToOOOOo...',
  '...tTT.ttooo....',
  EMPTY,
]);

const DEATH_REMAINS = outline([
  EMPTY,
  EMPTY,
  EMPTY,
  EMPTY,
  EMPTY,
  EMPTY,
  EMPTY,
  EMPTY,
  EMPTY,
  EMPTY,
  EMPTY,
  '....tt..........',
  '..tTTTuu..h.....',
  '.tTTuuTTToOhh...',
  '..tTTTTTTooGGh..',
  EMPTY,
]);

/** 翻滚：团成球，兜帽朝右露一只眼。 */
function dodgeRows(): string[] {
  const g = new PixelGrid(W, H);
  g.ellipse(7.5, 9.5, 5.5, 4.5, 'T');
  g.ellipse(5.5, 7.5, 2, 1.5, 'u');
  g.ellipse(4.5, 11, 1.5, 1.5, 't');
  g.rect(9, 8, 3, 3, 'm');
  g.set(11, 8, '1');
  g.set(11, 9, '1');
  g.hline(5, 9, 12, 'h');
  g.hline(6, 10, 13, 'G');
  return g.outline('0').rows();
}

const FRAMES: string[][] = [
  // 0–1 idle（呼吸）
  outline(compose(0, SHIN_MID, BOOT_IDLE)),
  outline(compose(1, SHIN_MID, BOOT_IDLE)),
  // 2–5 walk（两步 + 两次落步）
  outline(compose(0, SHIN_STEP, BOOT_STRIDE)),
  outline(compose(1, SHIN_BACK, BOOT_PASS_R)),
  outline(compose(0, SHIN_WIDE, BOOT_STRIDE)),
  outline(compose(1, SHIN_MID, BOOT_PASS_L)),
  // 6–7 attack（蓄力 → 出拳）
  outline(compose(0, SHIN_MID, BOOT_IDLE, HEAD, ARMOR_A, ATTACK_WIND)),
  outline(compose(0, SHIN_WIDE, BOOT_IDLE, HEAD, ARMOR_A, ATTACK_THRUST)),
  // 8 hurt
  hurtRows(),
  // 9–12 death
  DEATH_CROUCH,
  DEATH_KNEEL,
  DEATH_LIE,
  DEATH_REMAINS,
  // 13 dodge
  dodgeRows(),
];

const playerFrames: SpriteDef[] = FRAMES.map((rows, i) => ({
  key: `player#${i}`,
  rows,
  anchorX: W / 2,
  anchorY: H - 1,
}));

export const PLAYER_SPRITES: SpriteSheetDef[] = [{ key: 'player', frames: playerFrames }];

export const PLAYER_ANIMS: Record<string, AnimSet> = {
  player: {
    idle: { frames: [0, 1], fps: 3, loop: true },
    walk: { frames: [2, 3, 4, 5], fps: 10, loop: true },
    attack: { frames: [6, 7], fps: 14, loop: false },
    hurt: { frames: [8], fps: 8, loop: false },
    death: { frames: [9, 10, 11, 12], fps: 7, loop: false },
    dodge: { frames: [13], fps: 8, loop: false },
  },
};
