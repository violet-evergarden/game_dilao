/**
 * 玩家：戴青绿兜帽、红围巾、皮甲的冒险者（24×24 高清像素，三向精灵表）。
 *
 * - `player`        侧面朝右（向左移动时 flipX）
 * - `player_front`  正面朝下（向下移动 / 朝下瞄准攻击）
 * - `player_back`   背面朝上（向上移动 / 朝上瞄准攻击）
 *
 * 每张表 17 帧：0–1 idle（呼吸），2–7 walk（6 帧完整步态：触地 → 过渡 → 抬腿通过），
 * 8–10 attack（蓄力 → 出手 → 收招），11 hurt，12–15 death，16 dodge。
 * 全部用 PixelGrid 以代码绘制后统一描一圈深色边（0），保证轮廓完整、帧间稳定。
 */
import type { AnimSet, SpriteDef, SpriteSheetDef } from '../../core/contracts';
import { PixelGrid } from '../PixelGrid';

const ANCHOR_X = 12;
const ANCHOR_Y = 23;

type ArmPose = 'rest' | 'wind' | 'strike' | 'recover';

function grid(): PixelGrid {
  return new PixelGrid(24, 24);
}

function finish(g: PixelGrid): string[] {
  return g.outline('0').rows();
}

// ============================================================
// 腿部
// ============================================================

/** 侧面的一条腿：3 像素宽，从 top 到 bottom（脚底），toe = 是否向右伸出脚尖 */
function legSide(g: PixelGrid, x: number, top: number, bottom: number, dark: boolean, lightBoot: boolean): void {
  if (bottom < top) return;
  const bootTop = Math.max(top, bottom - 1);
  for (let y = top; y < bootTop; y++) {
    g.set(x, y, dark ? 'o' : 'O');
    g.set(x + 1, y, dark ? 'o' : 'O');
    g.set(x + 2, y, dark ? 'o' : 'p');
  }
  for (let y = bootTop; y <= bottom; y++) {
    for (let xx = x; xx <= x + 2; xx++) g.set(xx, y, 'O');
    g.set(x + 1, y, lightBoot ? 'p' : 'O');
  }
  // 脚尖朝右
  g.set(x + 3, bottom, lightBoot ? 'p' : 'O');
  if (bottom - 1 >= bootTop) g.set(x + 3, bottom - 1, 'O');
  // 靴底
  g.hline(x, x + 3, bottom, 'o');
}

/** 正面 / 背面的一条腿：3 像素宽，lift 越高脚抬得越高（腿变短） */
function legFront(g: PixelGrid, x: number, top: number, bottom: number, back: boolean): void {
  if (bottom < top) return;
  const bootTop = Math.max(top, bottom - 1);
  for (let y = top; y < bootTop; y++) {
    g.set(x, y, back ? 'o' : 'O');
    g.set(x + 1, y, back ? 'O' : 'O');
    g.set(x + 2, y, back ? 'o' : 'O');
  }
  for (let y = bootTop; y <= bottom; y++) {
    g.set(x, y, 'O');
    g.set(x + 1, y, back ? 'O' : 'p');
    g.set(x + 2, y, 'O');
  }
  // 靴底
  g.hline(x, x + 2, bottom, 'o');
  // 向外微微张开的脚尖
  if (!back) {
    g.set(x + (x < 12 ? -1 : 3), bottom, 'O');
  }
}

// ============================================================
// 上半身
// ============================================================

/** 侧面朝右的上半身（兜帽 + 脸 + 围巾 + 皮甲 + 手臂），dy = 呼吸 / 落步下沉 */
function upperSide(g: PixelGrid, dy: number, arm: ArmPose, scarfPhase: number): void {
  // 兜帽
  g.ellipse(10.9, 6.4 + dy, 4.9, 4.2, 't');
  g.ellipse(10.7, 6.1 + dy, 4.3, 3.7, 'T');
  g.ellipse(10.0, 5.2 + dy, 2.8, 2.1, 'u');
  g.ellipse(9.5, 4.5 + dy, 1.3, 0.9, 'U');
  // 脸（右侧）
  g.ellipse(13.3, 8.0 + dy, 2.5, 2.9, 'n');
  // 额头处兜帽的阴影
  g.ellipse(13.1, 6.3 + dy, 2.3, 0.9, 'm');
  // 下巴 / 脸颊阴影
  g.rect(12, 10 + dy, 3, 1, 'M');
  // 眼睛
  g.rect(13, 7 + dy, 1, 2, '1');
  // 兜帽前沿（盖在额头上方、侧边包住脸）
  g.hline(11, 15, 5 + dy, 'T');
  g.set(15, 6 + dy, 't');
  g.set(16, 7 + dy, 't');
  g.set(16, 8 + dy, 't');
  g.set(15, 9 + dy, 't');
  // 围巾
  g.rect(7, 11 + dy, 8, 2, 'G');
  g.hline(8, 13, 11 + dy, 'h');
  // 飘带（身后随步态轻摆）
  const sw = scarfPhase % 2;
  g.hline(4, 6, 12 + dy + sw, 'h');
  g.hline(2, 4, 13 + dy + sw, 'G');
  g.set(1, 14 + dy + sw, 'g');
  // 皮甲躯干
  g.ellipse(10.8, 14.4 + dy, 4.7, 3.1, 'O');
  g.ellipse(8.5, 14.7 + dy, 1.4, 2.6, 'o');
  g.ellipse(10.3, 13.2 + dy, 2.5, 0.9, 'p');
  // 斜挎皮带
  g.line(12, 12 + dy, 9, 15 + dy, 'o');
  // 腰带 + 金扣
  g.rect(7, 16 + dy, 9, 1, 'o');
  g.rect(11, 16 + dy, 2, 1, 'F');
  g.set(12, 16 + dy, 'K');
  // 手臂
  if (arm === 'strike') {
    g.line(12, 13 + dy, 18, 14 + dy, 'O');
    g.line(12, 14 + dy, 18, 15 + dy, 'p');
    g.rect(18, 13 + dy, 2, 2, 'n');
  } else if (arm === 'wind') {
    g.line(12, 13 + dy, 9, 14 + dy, 'O');
    g.line(12, 14 + dy, 9, 15 + dy, 'p');
    g.rect(8, 13 + dy, 2, 2, 'n');
  } else if (arm === 'recover') {
    g.line(12, 13 + dy, 15, 14 + dy, 'O');
    g.line(12, 14 + dy, 15, 15 + dy, 'p');
    g.rect(15, 14 + dy, 2, 2, 'n');
  } else {
    g.line(12, 13 + dy, 13, 15 + dy, 'O');
    g.line(12, 14 + dy, 13, 16 + dy, 'p');
    g.set(13, 16 + dy, 'n');
  }
}

/** 正面（朝下）或背面（朝上）的上半身 */
function upperFront(g: PixelGrid, dy: number, arm: ArmPose, scarfPhase: number, back: boolean): void {
  if (back) {
    // 兜帽背面
    g.ellipse(11.5, 6.3 + dy, 4.9, 4.2, 't');
    g.ellipse(11.4, 6.0 + dy, 4.3, 3.7, 'T');
    g.ellipse(10.4, 5.0 + dy, 2.8, 2.1, 'u');
    g.ellipse(9.8, 4.3 + dy, 1.3, 0.9, 'U');
    // 兜帽垂下的尖角
    g.rect(11, 10 + dy, 2, 1, 'T');
    g.set(12, 11 + dy, 't');
    // 围巾（后颈打结，两条飘带垂下轻摆）
    g.rect(7, 11 + dy, 9, 2, 'G');
    g.hline(8, 14, 11 + dy, 'h');
    const sw = scarfPhase % 2;
    g.rect(9 + sw, 12 + dy, 2, 3, 'G');
    g.set(9 + sw, 15 + dy, 'h');
    g.rect(13 - sw, 12 + dy, 2, 2, 'g');
    g.set(13 - sw, 14 + dy, 'G');
  } else {
    // 兜帽
    g.ellipse(11.5, 6.2 + dy, 4.9, 4.2, 't');
    g.ellipse(11.4, 5.9 + dy, 4.3, 3.7, 'T');
    g.ellipse(10.5, 5.0 + dy, 2.8, 2.1, 'u');
    g.ellipse(9.9, 4.3 + dy, 1.3, 0.9, 'U');
    // 兜帽两侧护耳
    g.rect(6, 8 + dy, 2, 3, 'T');
    g.rect(16, 8 + dy, 2, 3, 'T');
    g.set(6, 11 + dy, 't');
    g.set(17, 11 + dy, 't');
    // 脸
    g.ellipse(11.5, 8.2 + dy, 2.9, 2.7, 'n');
    g.ellipse(11.5, 6.6 + dy, 2.4, 0.9, 'm');
    g.rect(10, 10 + dy, 3, 1, 'M');
    // 眼睛
    g.rect(9, 7 + dy, 1, 2, '1');
    g.rect(13, 7 + dy, 1, 2, '1');
    // 围巾
    g.rect(7, 11 + dy, 9, 2, 'G');
    g.hline(8, 14, 11 + dy, 'h');
    // 垂在左肩前的围巾尾
    g.rect(14, 12 + dy, 2, 2, 'g');
    g.set(15, 14 + dy, 'h');
  }
  // 皮甲躯干
  g.ellipse(11.5, 14.3 + dy, 4.8, 3.2, 'O');
  g.ellipse(11.5, 13.1 + dy, 2.8, 0.9, 'p');
  if (back) {
    // 背面：两条背带 + 腰包
    g.vline(9, 12 + dy, 16 + dy, 'o');
    g.vline(14, 12 + dy, 16 + dy, 'o');
    g.rect(15, 15 + dy, 2, 2, 'p');
    g.set(16, 15 + dy, 'P');
  } else {
    // 正面：衣襟中缝
    g.vline(11, 12 + dy, 16 + dy, 'o');
  }
  // 腰带 + 金扣
  g.rect(7, 16 + dy, 9, 1, 'o');
  g.rect(11, 16 + dy, 2, 1, 'F');
  g.set(12, 16 + dy, 'K');
  // 手臂
  if (arm === 'strike') {
    // 正面出拳：右臂向外伸出、拳头在前；左臂后收
    g.line(16, 13 + dy, 19, 14 + dy, 'O');
    g.line(16, 14 + dy, 19, 15 + dy, 'p');
    g.rect(19, 13 + dy, 2, 2, 'n');
    g.line(7, 13 + dy, 5, 14 + dy, 'o');
    g.rect(4, 14 + dy, 2, 2, 'n');
  } else if (arm === 'wind') {
    g.rect(5, 13 + dy, 2, 2, 'o');
    g.set(5, 15 + dy, 'n');
    g.rect(17, 12 + dy, 2, 2, 'O');
    g.set(17, 14 + dy, 'n');
  } else if (arm === 'recover') {
    g.rect(5, 13 + dy, 2, 3, 'o');
    g.set(5, 16 + dy, 'n');
    g.line(16, 13 + dy, 18, 14 + dy, 'O');
    g.rect(18, 14 + dy, 2, 2, 'n');
  } else {
    // 自然下垂
    g.rect(5, 13 + dy, 2, 3, 'o');
    g.set(5, 16 + dy, 'n');
    g.set(6, 16 + dy, 'n');
    g.rect(17, 13 + dy, 2, 3, 'O');
    g.set(17, 13 + dy, 'p');
    g.set(17, 16 + dy, 'n');
    g.set(18, 16 + dy, 'n');
  }
}

// ============================================================
// 各视图的单帧
// ============================================================

/** 侧面帧 */
function sideFrame(bob: number, strideA: number, strideB: number, liftA: number, liftB: number, arm: ArmPose, scarfPhase: number): string[] {
  const g = grid();
  const top = 17 + bob;
  legSide(g, 9 + strideB, top, 22 - liftB, true, false); // 远侧腿（暗）
  legSide(g, 12 + strideA, top, 22 - liftA, false, true); // 近侧腿（亮）
  upperSide(g, bob, arm, scarfPhase);
  return finish(g);
}

/** 正面 / 背面帧 */
function frontFrame(back: boolean, bob: number, liftA: number, liftB: number, arm: ArmPose, scarfPhase: number): string[] {
  const g = grid();
  const top = 17 + bob;
  legFront(g, 13, top, 22 - liftB, back);
  legFront(g, 8, top, 22 - liftA, back);
  upperFront(g, bob, arm, scarfPhase, back);
  return finish(g);
}

// ============================================================
// 死亡四帧与翻滚（三张表共用）
// ============================================================

const DEATH_CROUCH = ((): string[] => {
  const g = grid();
  legSide(g, 9, 19, 22, true, false);
  legSide(g, 12, 19, 22, false, true);
  upperSide(g, 2, 'rest', 0);
  return finish(g);
})();

const DEATH_KNEEL = ((): string[] => {
  const g = grid();
  // 跪倒：上半身前倾，双腿折叠在身下
  g.rect(8, 19, 8, 3, 'o');
  g.rect(7, 21, 10, 1, 'O');
  g.rect(13, 19, 3, 2, 'O');
  g.set(16, 21, 'p');
  // 兜帽与脸
  g.ellipse(11, 11.5, 4.4, 3.8, 't');
  g.ellipse(10.9, 11.2, 3.8, 3.3, 'T');
  g.ellipse(10.2, 10.4, 2.4, 1.8, 'u');
  g.ellipse(13, 12.6, 2.2, 2.4, 'n');
  g.rect(13, 12, 1, 1, '1');
  g.rect(13, 13, 1, 1, '1');
  g.rect(7, 15, 8, 2, 'G');
  g.hline(8, 13, 15, 'h');
  g.rect(8, 16, 8, 2, 'O');
  g.rect(11, 17, 2, 1, 'F');
  return finish(g);
})();

const DEATH_LIE = ((): string[] => {
  const g = grid();
  // 躺平：兜帽在左，身体向右横躺
  g.ellipse(7, 17.5, 4.2, 3.6, 't');
  g.ellipse(6.8, 17.2, 3.6, 3.0, 'T');
  g.ellipse(6.2, 16.4, 2.2, 1.6, 'u');
  g.ellipse(10, 18, 2, 2.2, 'n');
  g.rect(10, 17, 1, 1, '1');
  g.rect(11, 16, 7, 4, 'O');
  g.hline(12, 16, 16, 'p');
  g.rect(12, 18, 6, 2, 'G');
  g.hline(13, 16, 18, 'h');
  g.rect(17, 17, 2, 3, 'o');
  g.rect(18, 19, 4, 2, 'o');
  g.rect(19, 20, 3, 1, 'O');
  return finish(g);
})();

const DEATH_REMAINS = ((): string[] => {
  const g = grid();
  // 一小堆残骸：兜帽、围巾与皮甲碎片
  g.ellipse(10, 19.5, 5.2, 2.5, 'o');
  g.ellipse(12, 18.5, 3.6, 1.8, 'O');
  g.ellipse(8, 17.8, 2.8, 2.0, 'T');
  g.ellipse(7.6, 17.4, 1.8, 1.2, 'u');
  g.hline(10, 15, 19, 'G');
  g.hline(11, 14, 18, 'h');
  g.set(9, 20, 'F');
  g.set(14, 20, 'F');
  g.set(11, 16, 't');
  return finish(g);
})();

const DODGE = ((): string[] => {
  const g = grid();
  // 翻滚：团成球，兜帽朝右露一只眼
  g.ellipse(11.5, 13.5, 6.2, 5.4, 't');
  g.ellipse(11.2, 13.2, 5.6, 4.8, 'T');
  g.ellipse(9.4, 11.2, 3.0, 2.2, 'u');
  g.ellipse(8.6, 10.4, 1.4, 1.0, 'U');
  g.ellipse(13.6, 12.6, 2.8, 2.8, 'n');
  g.rect(14, 11, 2, 2, '1');
  g.ellipse(9.0, 15.6, 2.2, 1.8, 'o');
  // 围巾缠在球身
  for (let x = 5; x <= 18; x++) {
    const t = (x - 11.5) / 6.4;
    const y = Math.round(15.5 - t * t * 1.2);
    g.set(x, y, 'G');
    g.set(x, y + 1, x % 2 === 0 ? 'h' : 'G');
  }
  return finish(g);
})();

// ============================================================
// 生成三张精灵表
// ============================================================

/** 6 帧步态参数：side 用 strideA/B，front/back 用 liftA/B；bob 为上半身下沉 */
const WALK_BOB = [1, 0, 0, 1, 0, 0];
const SIDE_STRIDE_A = [2, 1, 0, -2, -1, 0];
const SIDE_LIFT_A = [0, 0, 0, 0, 0, 1];
const SIDE_LIFT_B = [0, 0, 1, 0, 0, 0];
const FRONT_LIFT_A = [0, 0, 0, 0, 1, 2];
const FRONT_LIFT_B = [0, 1, 2, 0, 0, 0];

function sideFrames(): string[][] {
  const frames: string[][] = [];
  // 0–1 idle
  frames.push(sideFrame(0, 0, 0, 0, 0, 'rest', 0));
  frames.push(sideFrame(1, 0, 0, 0, 0, 'rest', 0));
  // 2–7 walk
  for (let i = 0; i < 6; i++) {
    const sa = SIDE_STRIDE_A[i];
    frames.push(sideFrame(WALK_BOB[i], sa, -sa, SIDE_LIFT_A[i], SIDE_LIFT_B[i], 'rest', i));
  }
  // 8–10 attack
  frames.push(sideFrame(1, 0, 0, 0, 0, 'wind', 0));
  frames.push(sideFrame(0, 1, -1, 0, 0, 'strike', 1));
  frames.push(sideFrame(0, 0, 0, 0, 0, 'recover', 0));
  // 11 hurt
  frames.push(sideFrame(1, -1, -1, 0, 0, 'wind', 1));
  return frames;
}

function frontFrames(back: boolean): string[][] {
  const frames: string[][] = [];
  frames.push(frontFrame(back, 0, 0, 0, 'rest', 0));
  frames.push(frontFrame(back, 1, 0, 0, 'rest', 0));
  for (let i = 0; i < 6; i++) {
    frames.push(frontFrame(back, WALK_BOB[i], FRONT_LIFT_A[i], FRONT_LIFT_B[i], 'rest', i));
  }
  frames.push(frontFrame(back, 1, 0, 0, 'wind', 0));
  frames.push(frontFrame(back, 0, 0, 0, 'strike', 1));
  frames.push(frontFrame(back, 0, 0, 0, 'recover', 0));
  frames.push(frontFrame(back, 1, 0, 0, 'wind', 1));
  return frames;
}

const ANIMS: AnimSet = {
  idle: { frames: [0, 1], fps: 2.5, loop: true },
  walk: { frames: [2, 3, 4, 5, 6, 7], fps: 12, loop: true },
  attack: { frames: [8, 9, 10], fps: 18, loop: false },
  hurt: { frames: [11], fps: 8, loop: false },
  death: { frames: [12, 13, 14, 15], fps: 7, loop: false },
  dodge: { frames: [16], fps: 8, loop: false },
};

/** 把 12 帧身体动作 + 4 帧死亡 + 1 帧翻滚拼成一张完整精灵表（17 帧） */
function makeSheet(key: string, body: string[][]): SpriteSheetDef {
  const rows = [...body, DEATH_CROUCH, DEATH_KNEEL, DEATH_LIE, DEATH_REMAINS, DODGE];
  const frames: SpriteDef[] = rows.map((r, i) => ({
    key: `${key}#${i}`,
    rows: r,
    anchorX: ANCHOR_X,
    anchorY: ANCHOR_Y,
  }));
  return { key, frames };
}

export const PLAYER_SPRITES: SpriteSheetDef[] = [
  makeSheet('player', sideFrames()),
  makeSheet('player_front', frontFrames(false)),
  makeSheet('player_back', frontFrames(true)),
];

export const PLAYER_ANIMS: Record<string, AnimSet> = {
  player: ANIMS,
  player_front: ANIMS,
  player_back: ANIMS,
};
