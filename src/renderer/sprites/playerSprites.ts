/**
 * 玩家：戴青绿兜帽、红围巾、皮甲的冒险者（32×32 高清像素，三向精灵表，体型比旧版放大 4/3）。
 *
 * - `player`        侧面朝右（向左移动时 flipX）
 * - `player_front`  正面朝下（向下移动 / 朝下瞄准攻击）
 * - `player_back`   背面朝上（向上移动 / 朝上瞄准攻击）
 *
 * 每张表 17 帧：0–1 idle（呼吸），2–7 walk（6 帧完整步态：触地 → 过渡 → 抬腿通过），
 * 8–10 attack（蓄力 → 出手 → 收招），11 hurt，12–15 death，16 dodge。
 *
 * 画法：沿用 24×24 设计稿的坐标（下文所有数字都是 24 空间），经 `Pen` 以 4/3 倍率
 * 画进 32×32 的 PixelGrid —— 椭圆/矩形等图元按新分辨率重新光栅化，细节随之变多；
 * 腿部单独按像素空间绘制，保证放大后仍是结实的 4px 宽腿和 3 行靴子。
 * 全部画完后统一描一圈深色边（0），保证轮廓完整、帧间稳定。
 */
import type { AnimSet, SpriteDef, SpriteSheetDef } from '../../core/contracts';
import { PixelGrid } from '../PixelGrid';

const SIZE = 32;
const K = SIZE / 24;
const ANCHOR_X = 16;
const ANCHOR_Y = 31;

type ArmPose = 'rest' | 'wind' | 'strike' | 'recover' | 'cast' | 'pickup' | 'cheer';

/** 24 空间 → 32 空间的画笔：位置/尺寸乘 K 后取整，线条可选加粗 */
class Pen {
  readonly g: PixelGrid;

  constructor() {
    this.g = new PixelGrid(SIZE, SIZE);
  }

  private s(v: number): number {
    return Math.round(v * K);
  }

  set(x: number, y: number, c: string): void {
    this.g.set(this.s(x), this.s(y), c);
  }

  hline(x0: number, x1: number, y: number, c: string): void {
    const a = this.s(Math.min(x0, x1));
    const b = this.s(Math.max(x0, x1));
    const yy = this.s(y);
    for (let x = a; x <= b; x++) this.g.set(x, yy, c);
  }

  vline(x: number, y0: number, y1: number, c: string): void {
    const xx = this.s(x);
    const a = this.s(Math.min(y0, y1));
    const b = this.s(Math.max(y0, y1));
    for (let y = a; y <= b; y++) this.g.set(xx, y, c);
  }

  rect(x: number, y: number, w: number, h: number, c: string): void {
    const x0 = this.s(x);
    const y0 = this.s(y);
    const x1 = Math.max(x0, this.s(x + w) - 1);
    const y1 = Math.max(y0, this.s(y + h) - 1);
    for (let yy = y0; yy <= y1; yy++) {
      for (let xx = x0; xx <= x1; xx++) this.g.set(xx, yy, c);
    }
  }

  ellipse(cx: number, cy: number, rx: number, ry: number, c: string, fill = true): void {
    this.g.ellipse(cx * K, cy * K, rx * K, ry * K, c, fill);
  }

  /** 缩放空间 1px 直线；w ≥ 2 时沿主轴垂直方向加粗（用于手臂等需要更结实的部位） */
  line(x0: number, y0: number, x1: number, y1: number, c: string, w = 1): void {
    const ax = this.s(x0);
    const ay = this.s(y0);
    const bx = this.s(x1);
    const by = this.s(y1);
    const horizontal = Math.abs(bx - ax) >= Math.abs(by - ay);
    for (let k = 0; k < w; k++) {
      if (horizontal) this.g.line(ax, ay + k, bx, by + k, c);
      else this.g.line(ax + k, ay, bx + k, by, c);
    }
  }
}

function finish(p: Pen): string[] {
  return p.g.outline('0').rows();
}

// ============================================================
// 腿部（直接在 32 像素空间绘制：腿宽 4px，靴子底部 3 行，脚尖朝右 / 朝外）
// ============================================================

/** 侧面的一条腿：从 top 到 bottom（24 空间坐标），dark = 远侧腿（更暗），lightBoot = 近侧亮靴。左上受光、右下压暗。 */
function legSide(g: PixelGrid, x: number, top: number, bottom: number, dark: boolean, lightBoot: boolean): void {
  const x0 = Math.round(x * K);
  const x1 = Math.round((x + 3) * K) - 1;
  const y0 = Math.round(top * K);
  const y1 = Math.round(bottom * K);
  if (y1 < y0) return;
  const bootTop = Math.max(y0, y1 - 2);
  // 裤腿：左列受光，右列压暗
  for (let yy = y0; yy < bootTop; yy++) {
    g.set(x0, yy, dark ? 'o' : 'p');
    for (let xx = x0 + 1; xx < x1; xx++) g.set(xx, yy, dark ? 'o' : 'O');
    g.set(x1, yy, dark ? 'o' : 'o');
  }
  // 靴子
  for (let yy = bootTop; yy <= y1; yy++) {
    for (let xx = x0; xx < x1; xx++) g.set(xx, yy, 'O');
    g.set(x1, yy, 'o');
  }
  if (lightBoot) {
    g.set(x0, bootTop, 'p');
    g.set(x0 + 1, bootTop, 'P');
    g.set(x0 + 1, bootTop + 1, 'p');
  } else {
    g.set(x0 + 1, bootTop, 'p');
  }
  // 脚尖朝右（伸出 2px）
  for (let yy = bootTop; yy <= y1; yy++) g.set(x1 + 1, yy, lightBoot ? 'p' : 'O');
  g.set(x1 + 2, y1, lightBoot ? 'p' : 'O');
  g.set(x1 + 2, y1 - 1, 'O');
  // 靴底暗线
  for (let xx = x0; xx <= x1 + 2; xx++) {
    if (g.get(xx, y1) !== '.') g.set(xx, y1, 'o');
  }
  g.set(x0 + 1, y1, lightBoot ? 'p' : 'o');
}

/** 正面 / 背面的一条腿：lift 越高脚抬得越高（bottom 越小）；正面左列受光、右列压暗，背面整体更暗。 */
function legFront(g: PixelGrid, x: number, top: number, bottom: number, back: boolean): void {
  const x0 = Math.round(x * K);
  const x1 = Math.round((x + 3) * K) - 1;
  const y0 = Math.round(top * K);
  const y1 = Math.round(bottom * K);
  if (y1 < y0) return;
  const bootTop = Math.max(y0, y1 - 2);
  const mid = x0 + ((x1 - x0) >> 1);
  for (let yy = y0; yy < bootTop; yy++) {
    g.set(x0, yy, back ? 'o' : 'p');
    for (let xx = x0 + 1; xx < x1; xx++) g.set(xx, yy, 'O');
    g.set(x1, yy, back ? 'o' : 'o');
  }
  for (let yy = bootTop; yy <= y1; yy++) {
    g.set(x0, yy, 'O');
    for (let xx = x0 + 1; xx < x1; xx++) g.set(xx, yy, 'O');
    g.set(x1, yy, 'O');
    g.set(mid, yy, back ? 'O' : 'p');
    if (mid + 1 <= x1) g.set(mid + 1, yy, back ? 'O' : 'p');
  }
  // 靴面高光（顶部一行偏左）
  if (!back) {
    g.set(x0 + 1, bootTop, 'P');
    g.set(x0 + 1, bootTop + 1, 'p');
  }
  // 靴底
  for (let xx = x0; xx <= x1; xx++) g.set(xx, y1, 'o');
  g.set(x0 + 1, y1, back ? 'o' : 'p');
  // 向外微微张开的脚尖
  if (!back) {
    const outer = x < 12 ? x0 - 1 : x1 + 1;
    if (outer >= 0 && outer < SIZE) {
      g.set(outer, y1, 'O');
      g.set(outer, y1 - 1, 'O');
    }
  }
}

// ============================================================
// 上半身（24 空间坐标，经 Pen 放大 4/3）
// ============================================================

/** 侧面朝右的上半身（兜帽 + 脸 + 围巾 + 皮甲 + 手臂），dy = 呼吸 / 落步下沉 */
function upperSide(g: Pen, dy: number, arm: ArmPose, scarfPhase: number): void {
  // 兜帽
  g.ellipse(10.9, 6.4 + dy, 4.9, 4.2, 't');
  g.ellipse(10.7, 6.1 + dy, 4.3, 3.7, 'T');
  // 兜帽右下暗部（背光面）
  g.ellipse(13.4, 8.2 + dy, 2.3, 2.0, 't');
  g.ellipse(10.0, 5.2 + dy, 2.8, 2.1, 'u');
  g.ellipse(9.3, 4.4 + dy, 1.6, 1.0, 'U');
  g.set(8.3, 5.6 + dy, 'U');
  // 兜帽下沿的暗部
  g.ellipse(9.0, 9.6 + dy, 3.2, 0.9, 't');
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
  // 围巾：上缘高光、下缘暗部
  g.rect(7, 11 + dy, 8, 2, 'G');
  g.hline(8, 13, 11 + dy, 'H');
  g.hline(9, 13, 12 + dy, 'g');
  // 飘带（身后随步态轻摆）
  const sw = scarfPhase % 2;
  g.hline(4, 6, 12 + dy + sw, 'h');
  g.hline(2, 4, 13 + dy + sw, 'G');
  g.set(1, 14 + dy + sw, 'g');
  // 皮甲躯干：上缘受光、右侧与底部压暗，形成体积感
  g.ellipse(10.8, 14.4 + dy, 4.7, 3.1, 'O');
  g.ellipse(13.5, 14.9 + dy, 1.8, 2.6, 'o');
  g.ellipse(10.8, 16.3 + dy, 4.0, 0.9, 'o');
  g.ellipse(8.5, 14.4 + dy, 1.3, 2.5, 'o');
  g.ellipse(10.2, 13.2 + dy, 2.6, 0.9, 'p');
  g.ellipse(9.6, 12.9 + dy, 1.6, 0.5, 'P');
  g.ellipse(8.2, 12.7 + dy, 1.4, 0.7, 'p'); // 肩甲受光
  // 斜挎皮带
  g.line(12, 12 + dy, 9, 15 + dy, 'o');
  // 腰带 + 金扣（左侧受光）
  g.rect(7, 16 + dy, 9, 1, 'o');
  g.hline(7, 9, 16 + dy, 'O');
  g.rect(11, 16 + dy, 2, 1, 'F');
  g.set(11, 16 + dy, 'J');
  g.set(12, 16 + dy, 'K');
  // 手臂（放大后加粗到 2px）
  if (arm === 'strike') {
    g.line(12, 13 + dy, 18, 14 + dy, 'O', 2);
    g.line(12, 14 + dy, 18, 15 + dy, 'p', 2);
    g.rect(18, 13 + dy, 2, 2, 'n');
  } else if (arm === 'wind') {
    g.line(12, 13 + dy, 9, 14 + dy, 'O', 2);
    g.line(12, 14 + dy, 9, 15 + dy, 'p', 2);
    g.rect(8, 13 + dy, 2, 2, 'n');
  } else if (arm === 'recover') {
    g.line(12, 13 + dy, 15, 14 + dy, 'O', 2);
    g.line(12, 14 + dy, 15, 15 + dy, 'p', 2);
    g.rect(15, 14 + dy, 2, 2, 'n');
  } else if (arm === 'cast') {
    // 施法：前臂向前上方伸出、手掌张开（第 8 批 V4）
    g.line(12, 13 + dy, 17, 11 + dy, 'O', 2);
    g.line(12, 14 + dy, 17, 12 + dy, 'p', 2);
    g.rect(17, 10 + dy, 2, 2, 'n');
  } else if (arm === 'pickup') {
    // 拾取：俯身伸手探向地面
    g.line(12, 13 + dy, 16, 16 + dy, 'O', 2);
    g.line(12, 14 + dy, 16, 17 + dy, 'p', 2);
    g.rect(16, 17 + dy, 2, 2, 'n');
  } else if (arm === 'cheer') {
    // 胜利：手臂高举
    g.line(12, 13 + dy, 16, 9 + dy, 'O', 2);
    g.line(12, 14 + dy, 16, 10 + dy, 'p', 2);
    g.rect(16, 7 + dy, 2, 2, 'n');
  } else {
    g.line(12, 13 + dy, 13, 15 + dy, 'O', 2);
    g.line(12, 14 + dy, 13, 16 + dy, 'p', 2);
    g.set(13, 16 + dy, 'n');
    g.set(14, 16 + dy, 'n');
  }
}

/** 正面（朝下）或背面（朝上）的上半身 */
function upperFront(g: Pen, dy: number, arm: ArmPose, scarfPhase: number, back: boolean): void {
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
    g.hline(8, 14, 11 + dy, 'H');
    g.hline(9, 14, 12 + dy, 'g');
    const sw = scarfPhase % 2;
    g.rect(9 + sw, 12 + dy, 2, 3, 'G');
    g.set(9 + sw, 15 + dy, 'h');
    g.rect(13 - sw, 12 + dy, 2, 2, 'g');
    g.set(13 - sw, 14 + dy, 'G');
  } else {
    // 兜帽：左上受光、右下压暗
    g.ellipse(11.5, 6.2 + dy, 4.9, 4.2, 't');
    g.ellipse(11.4, 5.9 + dy, 4.3, 3.7, 'T');
    g.ellipse(14.1, 8.6 + dy, 1.7, 1.9, 't');
    g.ellipse(10.5, 5.0 + dy, 2.8, 2.1, 'u');
    g.ellipse(9.8, 4.4 + dy, 1.6, 1.0, 'U');
    g.set(8.8, 5.8 + dy, 'U');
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
    // 围巾：上缘高光、下缘暗部
    g.rect(7, 11 + dy, 9, 2, 'G');
    g.hline(8, 14, 11 + dy, 'H');
    g.hline(9, 14, 12 + dy, 'g');
    // 垂在左肩前的围巾尾
    g.rect(14, 12 + dy, 2, 2, 'g');
    g.set(15, 14 + dy, 'h');
  }
  // 皮甲躯干：上缘高光、两侧与底部压暗
  g.ellipse(11.5, 14.3 + dy, 4.8, 3.2, 'O');
  g.ellipse(14.4, 14.8 + dy, 1.7, 2.5, 'o');
  g.ellipse(8.6, 14.8 + dy, 1.5, 2.5, 'o');
  g.ellipse(11.5, 16.2 + dy, 4.0, 0.9, 'o');
  g.ellipse(11.0, 13.1 + dy, 2.7, 0.9, 'p');
  g.ellipse(10.4, 12.8 + dy, 1.6, 0.5, 'P');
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
  g.hline(7, 9, 16 + dy, 'O');
  g.rect(11, 16 + dy, 2, 1, 'F');
  g.set(11, 16 + dy, 'J');
  g.set(12, 16 + dy, 'K');
  // 手臂
  if (arm === 'strike') {
    // 正面出拳：右臂向外伸出、拳头在前；左臂后收
    g.line(16, 13 + dy, 19, 14 + dy, 'O', 2);
    g.line(16, 14 + dy, 19, 15 + dy, 'p', 2);
    g.rect(19, 13 + dy, 2, 2, 'n');
    g.line(7, 13 + dy, 5, 14 + dy, 'o', 2);
    g.rect(4, 14 + dy, 2, 2, 'n');
  } else if (arm === 'wind') {
    g.rect(5, 13 + dy, 2, 2, 'o');
    g.set(5, 15 + dy, 'n');
    g.rect(17, 12 + dy, 2, 2, 'O');
    g.set(17, 14 + dy, 'n');
  } else if (arm === 'recover') {
    g.rect(5, 13 + dy, 2, 3, 'o');
    g.set(5, 16 + dy, 'n');
    g.line(16, 13 + dy, 18, 14 + dy, 'O', 2);
    g.rect(18, 14 + dy, 2, 2, 'n');
  } else if (arm === 'cast') {
    // 施法（第 8 批 V4）：右臂向斜上方抬起，左手前伸
    g.line(17, 13 + dy, 20, 10 + dy, 'O', 2);
    g.rect(20, 8 + dy, 2, 2, 'n');
    g.line(6, 13 + dy, 8, 15 + dy, 'o', 2);
    g.rect(8, 15 + dy, 2, 2, 'n');
  } else if (arm === 'pickup') {
    // 拾取：双臂向下前伸
    g.rect(6, 15 + dy, 2, 2, 'o');
    g.rect(6, 17 + dy, 2, 2, 'n');
    g.rect(17, 15 + dy, 2, 2, 'O');
    g.rect(17, 17 + dy, 2, 2, 'n');
  } else if (arm === 'cheer') {
    // 胜利：双臂高举
    g.line(6, 14 + dy, 4, 9 + dy, 'o', 2);
    g.rect(3, 7 + dy, 2, 2, 'n');
    g.line(17, 13 + dy, 19, 8 + dy, 'O', 2);
    g.rect(19, 6 + dy, 2, 2, 'n');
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
  const p = new Pen();
  const top = 17 + bob;
  legSide(p.g, 9 + strideB, top, 22 - liftB, true, false); // 远侧腿（暗）
  legSide(p.g, 12 + strideA, top, 22 - liftA, false, true); // 近侧腿（亮）
  upperSide(p, bob, arm, scarfPhase);
  return finish(p);
}

/** 正面 / 背面帧 */
function frontFrame(back: boolean, bob: number, liftA: number, liftB: number, arm: ArmPose, scarfPhase: number): string[] {
  const p = new Pen();
  const top = 17 + bob;
  legFront(p.g, 13, top, 22 - liftB, back);
  legFront(p.g, 8, top, 22 - liftA, back);
  upperFront(p, bob, arm, scarfPhase, back);
  return finish(p);
}

// ============================================================
// 死亡四帧与翻滚（三张表共用）
// ============================================================

const DEATH_CROUCH = ((): string[] => {
  const p = new Pen();
  legSide(p.g, 9, 19, 22, true, false);
  legSide(p.g, 12, 19, 22, false, true);
  upperSide(p, 2, 'rest', 0);
  return finish(p);
})();

const DEATH_KNEEL = ((): string[] => {
  const p = new Pen();
  const g = p;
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
  return finish(p);
})();

const DEATH_LIE = ((): string[] => {
  const p = new Pen();
  // 躺平：兜帽在左，身体向右横躺
  p.ellipse(7, 17.5, 4.2, 3.6, 't');
  p.ellipse(6.8, 17.2, 3.6, 3.0, 'T');
  p.ellipse(6.2, 16.4, 2.2, 1.6, 'u');
  p.ellipse(10, 18, 2, 2.2, 'n');
  p.rect(10, 17, 1, 1, '1');
  p.rect(11, 16, 7, 4, 'O');
  p.hline(12, 16, 16, 'p');
  p.rect(12, 18, 6, 2, 'G');
  p.hline(13, 16, 18, 'h');
  p.rect(17, 17, 2, 3, 'o');
  p.rect(18, 19, 4, 2, 'o');
  p.rect(19, 20, 3, 1, 'O');
  return finish(p);
})();

const DEATH_REMAINS = ((): string[] => {
  const p = new Pen();
  // 一小堆残骸：兜帽、围巾与皮甲碎片
  p.ellipse(10, 19.5, 5.2, 2.5, 'o');
  p.ellipse(12, 18.5, 3.6, 1.8, 'O');
  p.ellipse(8, 17.8, 2.8, 2.0, 'T');
  p.ellipse(7.6, 17.4, 1.8, 1.2, 'u');
  p.hline(10, 15, 19, 'G');
  p.hline(11, 14, 18, 'h');
  p.set(9, 20, 'F');
  p.set(14, 20, 'F');
  p.set(11, 16, 't');
  p.ellipse(11, 20.4, 4.6, 1.5, 'o');
  p.hline(7, 10, 20, 'O');
  p.set(6, 19, 'o');
  p.set(15, 19, 'o');
  return finish(p);
})();

/** 跳跃闪避：腾空跃起的姿态——围巾被气流扬起，双臂张开保持平衡，双腿蜷起、靴子离地 */
const DODGE = ((): string[] => {
  const p = new Pen();
  const g = p;
  // 兜帽与脸（正面，稍向前倾）
  g.ellipse(11.5, 6.0, 4.9, 4.2, 't');
  g.ellipse(11.4, 5.7, 4.3, 3.7, 'T');
  g.ellipse(14.1, 8.4, 1.7, 1.9, 't');
  g.ellipse(10.5, 4.8, 2.8, 2.1, 'u');
  g.ellipse(9.8, 4.2, 1.6, 1.0, 'U');
  // 脸
  g.ellipse(11.5, 8.2, 2.9, 2.7, 'n');
  g.ellipse(11.5, 6.6, 2.4, 0.9, 'm');
  g.rect(10, 10, 3, 1, 'M');
  g.rect(9, 7, 1, 2, '1');
  g.rect(13, 7, 1, 2, '1');
  // 围巾：向斜上方被气流扬起
  g.rect(7, 11, 9, 2, 'G');
  g.hline(8, 14, 11, 'H');
  g.hline(9, 14, 12, 'g');
  g.line(6, 12, 3, 9, 'h', 2);
  g.line(4, 10, 2, 7, 'G', 2);
  // 躯干
  g.ellipse(11.5, 14.8, 4.8, 3.1, 'O');
  g.ellipse(14.4, 15.2, 1.7, 2.4, 'o');
  g.ellipse(8.6, 15.2, 1.5, 2.4, 'o');
  g.ellipse(11.5, 16.6, 4.0, 0.9, 'o');
  g.ellipse(11.0, 13.6, 2.7, 0.9, 'p');
  g.ellipse(10.4, 13.3, 1.6, 0.5, 'P');
  g.rect(7, 16, 9, 1, 'o');
  g.rect(11, 16, 2, 1, 'F');
  g.set(12, 16, 'K');
  // 双臂张开保持平衡（左臂向后，右臂向前）
  g.line(16, 13, 19, 11, 'O', 2);
  g.line(16, 14, 19, 12, 'p', 2);
  g.rect(19, 10, 2, 2, 'n');
  g.line(7, 13, 4, 14, 'o', 2);
  g.rect(2, 13, 2, 2, 'n');
  // 蜷起的双腿：膝盖朝前，靴子离地收起
  g.ellipse(9.2, 18.3, 2.5, 1.5, 'O');
  g.rect(7, 19, 4, 2, 'O');
  g.set(8, 20, 'P');
  g.ellipse(14.2, 18.5, 2.4, 1.5, 'o');
  g.rect(14, 19, 4, 2, 'O');
  g.set(15, 20, 'p');
  return finish(p);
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
  // 12 cast（施法）/ 13 pickup（拾取）/ 14 cheer（胜利）
  frames.push(sideFrame(0, 0, 0, 0, 0, 'cast', 0));
  frames.push(sideFrame(1, 0, 0, 0, 0, 'pickup', 0));
  frames.push(sideFrame(0, 0, 0, 0, 0, 'cheer', 1));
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
  // 12 cast / 13 pickup / 14 cheer
  frames.push(frontFrame(back, 0, 0, 0, 'cast', 0));
  frames.push(frontFrame(back, 1, 0, 0, 'pickup', 0));
  frames.push(frontFrame(back, 0, 0, 0, 'cheer', 1));
  return frames;
}

const ANIMS: AnimSet = {
  idle: { frames: [0, 1], fps: 2.5, loop: true },
  walk: { frames: [2, 3, 4, 5, 6, 7], fps: 12, loop: true },
  attack: { frames: [8, 9, 10], fps: 18, loop: false },
  hurt: { frames: [11], fps: 8, loop: false },
  cast: { frames: [12], fps: 10, loop: false },
  pickup: { frames: [13], fps: 7, loop: false },
  victory: { frames: [14], fps: 5, loop: true },
  death: { frames: [15, 16, 17, 18], fps: 7, loop: false },
  dodge: { frames: [19], fps: 8, loop: false },
};

/** 把 15 帧身体动作（含施法 / 拾取 / 胜利姿态）+ 4 帧死亡 + 1 帧翻滚拼成一张完整精灵表（20 帧） */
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
