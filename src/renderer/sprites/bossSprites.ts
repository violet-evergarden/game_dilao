/**
 * Boss 精灵（32×32 / 48×48，13 帧）。
 *
 * 帧布局与普通角色一致：0–1 idle，2–5 walk，6–7 attack，8 hurt，9–12 death。
 * 大图先画一个对称的基础形状，再用 clone + scaleY / shift / stamp / replace 生成其余帧。
 */
import type { AnimSet, SpriteDef, SpriteSheetDef } from '../../core/contracts';
import { PixelGrid } from '../PixelGrid';

function bossSheet(key: string, frames: PixelGrid[], w: number, h: number): SpriteSheetDef {
  return {
    key,
    frames: frames.map((g, i): SpriteDef => ({ key: `${key}#${i}`, rows: g.outline('0').rows(), anchorX: w / 2, anchorY: h - 1 })),
  };
}

const CHAR_ANIMS: AnimSet = {
  idle: { frames: [0, 1], fps: 3, loop: true },
  walk: { frames: [2, 3, 4, 5], fps: 10, loop: true },
  chase: { frames: [2, 3, 4, 5], fps: 15, loop: true },
  attack: { frames: [6, 7], fps: 14, loop: false },
  hurt: { frames: [8], fps: 8, loop: false },
  death: { frames: [9, 10, 11, 12], fps: 7, loop: false },
};

// ---------------------------------------------------------------------------
// boss_slime 史莱姆王：32×32，金王冠 + 愤怒眼睛 + 大嘴
// ---------------------------------------------------------------------------

function drawSlimeCrown(g: PixelGrid): void {
  // 王冠底带
  g.rect(10, 9, 12, 3, 'F');
  g.hline(10, 21, 9, 'J');
  g.hline(10, 21, 11, 'E');
  // 三根尖刺
  g.rect(15, 4, 2, 5, 'F');
  g.set(15, 4, 'J');
  g.set(15, 3, 'L');
  g.rect(11, 6, 2, 3, 'F');
  g.set(11, 6, 'J');
  g.rect(19, 6, 2, 3, 'F');
  g.set(19, 6, 'J');
  g.rect(8, 7, 2, 3, 'E');
  g.set(8, 7, 'F');
  g.rect(22, 7, 2, 3, 'E');
  g.set(22, 7, 'F');
  // 宝石与暗部
  g.set(12, 10, 'C');
  g.set(19, 10, 'C');
  g.set(15, 10, 'D');
  g.set(16, 10, 'C');
  g.set(20, 11, 'E');
  g.set(9, 11, 'E');
}

function drawSlimeEyes(g: PixelGrid, angry: boolean): void {
  // 深色眼窝 + 金色高光；愤怒时加斜眉。
  g.ellipse(10.5, 18.5, 2.5, 1.5, '0');
  g.ellipse(20.5, 18.5, 2.5, 1.5, '0');
  g.set(9, 17, 'J');
  g.set(21, 17, 'J');
  if (angry) {
    g.line(8, 16, 12, 17, '0');
    g.line(23, 16, 19, 17, '0');
  }
}

function drawSlimeMouth(g: PixelGrid, open: 'closed' | 'half' | 'wide'): void {
  if (open === 'closed') {
    g.hline(11, 20, 24, '0');
    g.set(12, 25, '0');
    g.set(15, 25, '0');
    g.set(19, 25, '0');
    g.set(12, 24, '7');
    g.set(19, 24, '7');
    return;
  }
  if (open === 'half') {
    g.ellipse(15.5, 24.5, 5, 2.5, '0');
    g.ellipse(15.5, 25, 3.5, 1.5, 'g');
    g.set(12, 24, '7');
    g.set(19, 24, '7');
    return;
  }
  g.ellipse(15.5, 24.5, 8, 4, '0');
  g.ellipse(15.5, 25.5, 6, 2.5, 'g');
  g.set(10, 23, '7');
  g.set(13, 23, '7');
  g.set(18, 23, '7');
  g.set(21, 23, '7');
  g.set(13, 26, 'H');
  g.set(14, 26, 'H');
}

/** 无描边的史莱姆王基础形。withMouth=false 供攻击帧重新画嘴。 */
function slimeKing(withMouth: 'closed' | 'half' | 'wide' | null): PixelGrid {
  const g = new PixelGrid(32, 32);
  // 身体（底部第 30 行，31 行留描边）
  g.ellipse(15.5, 20.5, 13.5, 9.5, 'r');
  g.mirrorX();
  // 底部阴影
  g.ellipse(15.5, 25.5, 12, 4.5, 'Q');
  g.mirrorX();
  g.ellipse(15.5, 28.5, 9.5, 2, 'q');
  g.mirrorX();
  // 左上高光（不对称）
  g.ellipse(9, 15.5, 5, 3, 'R');
  g.ellipse(7.5, 14.5, 2, 1.5, 's');
  g.set(19, 14, 'R');
  g.set(20, 14, 's');
  // 身体上的小气泡
  g.set(25, 21, 'R');
  g.set(26, 22, 's');
  g.set(6, 22, 'Q');
  g.set(5, 23, 'q');
  drawSlimeCrown(g);
  drawSlimeEyes(g, true);
  if (withMouth) drawSlimeMouth(g, withMouth);
  return g;
}

function slimeKingFrames(): PixelGrid[] {
  const base = slimeKing('closed');
  const frames: PixelGrid[] = [];
  frames[0] = base.clone();
  frames[1] = base.clone().scaleY(0.93);
  frames[2] = base.clone().scaleY(1.03);
  frames[3] = base.clone();
  frames[4] = base.clone().scaleY(0.9);
  frames[5] = base.clone().scaleY(0.97);

  // attack：头冠前倾、张嘴前扑
  const half = slimeKing('closed');
  drawSlimeMouth(half, 'half');
  frames[6] = half.scaleY(0.98);
  const wide = slimeKing(null);
  drawSlimeMouth(wide, 'wide');
  frames[7] = wide.shift(1, 0).scaleY(0.95);

  // hurt：整体压扁 + 闭眼
  const hurt = base.clone().scaleY(0.86);
  hurt.ellipse(10.5, 16, 2.5, 1, '0');
  hurt.ellipse(20.5, 16, 2.5, 1, '0');
  frames[8] = hurt;

  // death：逐帧摊平
  frames[9] = base.clone().scaleY(0.62);
  frames[10] = base.clone().scaleY(0.38);
  frames[11] = base.clone().scaleY(0.22);
  const puddle = new PixelGrid(32, 32);
  puddle.ellipse(15.5, 28.5, 13, 2.5, 'r');
  puddle.ellipse(15.5, 29, 10.5, 1.5, 'Q');
  puddle.ellipse(12, 28, 3, 1, 'R');
  // 倒下的王冠
  puddle.rect(4, 27, 3, 1, 'F');
  puddle.set(4, 28, 'J');
  puddle.set(5, 26, 'J');
  puddle.set(6, 27, 'E');
  puddle.set(7, 28, 'C');
  puddle.set(24, 29, 'q');
  puddle.set(26, 28, 's');
  frames[12] = puddle;
  return frames;
}

// ---------------------------------------------------------------------------
// boss_bone 骸骨领主：32×32，破烂紫袍 + 骨头王冠 + 红光眼窝 + 骨杖
// ---------------------------------------------------------------------------

function drawBoneStaff(g: PixelGrid, mode: 'idle' | 'up' | 'swing'): void {
  // 先擦掉旧杖（只擦杖本身，别伤到袍子）
  for (let y = 8; y <= 30; y++) {
    g.set(29, y, '.');
    g.set(30, y, '.');
  }
  g.rect(26, 2, 5, 6, '.');
  g.set(27, 8, '.');
  g.set(28, 8, '.');
  if (mode === 'idle') {
    g.vline(29, 8, 30, '7');
    g.vline(30, 8, 30, '6');
    // 杖头的骨骷髅
    g.ellipse(28, 5, 2.5, 2.5, '6');
    g.set(27, 4, '7');
    g.set(28, 3, '7');
    g.set(27, 5, '0');
    g.set(29, 5, '0');
    g.set(28, 7, '0');
    g.set(29, 2, '7');
    g.set(27, 2, 'f');
    g.set(26, 6, 'f');
  } else if (mode === 'up') {
    g.vline(29, 5, 30, '7');
    g.vline(30, 5, 30, '6');
    g.ellipse(28, 3, 2.5, 2.2, '6');
    g.set(27, 2, '7');
    g.set(28, 1, '7');
    g.set(27, 3, '0');
    g.set(29, 3, '0');
    g.set(26, 4, 'f');
  } else {
    // 斜劈：杖头压向右侧
    g.line(27, 21, 30, 13, '7');
    g.line(26, 22, 29, 14, '6');
    g.ellipse(30, 12, 2.5, 2.5, '6');
    g.set(30, 11, '0');
    g.set(29, 12, '7');
    g.set(30, 13, 'f');
  }
}

/** 无描边的骸骨领主。staff 模式参与攻击帧。 */
function boneLord(staff: 'idle' | 'up' | 'swing' | null, openEyes = false): PixelGrid {
  const g = new PixelGrid(32, 32);
  // 紫袍：上窄下宽
  const edges: [number, number][] = [
    [11, 20],
    [9, 22],
    [8, 23],
    [7, 24],
    [7, 24],
    [6, 25],
    [6, 25],
    [6, 25],
    [5, 26],
    [5, 26],
    [5, 26],
    [5, 26],
    [4, 27],
    [4, 27],
    [4, 27],
    [4, 27],
    [3, 28],
    [3, 28],
    [3, 28],
  ];
  edges.forEach(([x0, x1], i) => {
    const y = 12 + i;
    g.hline(x0, x1, y, 'Y');
    g.set(x0, y, 'z');
    g.set(x1, y, 'y');
  });
  // 袖子
  g.ellipse(6, 17, 3.5, 3, 'Y');
  g.ellipse(25, 17, 3.5, 3, 'Y');
  g.ellipse(6, 17, 2.5, 2, 'z');
  // 袍子的褶皱和阴影
  g.vline(10, 20, 29, 'y');
  g.vline(15, 21, 29, 'y');
  g.vline(21, 20, 29, 'y');
  g.vline(5, 24, 29, 'z');
  g.vline(27, 24, 29, 'y');
  g.rect(4, 28, 25, 3, 'y');
  g.hline(5, 26, 28, 'Y');
  g.hline(6, 25, 29, 'y');
  // 破烂下摆
  g.set(7, 30, '.');
  g.set(8, 30, '.');
  g.set(12, 30, '.');
  g.set(13, 30, '.');
  g.set(18, 30, '.');
  g.set(19, 30, '.');
  g.set(23, 30, '.');
  g.set(24, 30, '.');
  g.set(10, 29, '.');
  g.set(21, 29, '.');
  // 骷髅头
  g.ellipse(15.5, 9, 6.5, 5.5, '6');
  g.ellipse(13.5, 7.5, 3.5, 2.5, '7');
  g.set(20, 12, 'f');
  g.set(21, 11, 'f');
  // 眼窝与红光
  g.ellipse(12, 9, 2, 1.5, '0');
  g.ellipse(19, 9, 2, 1.5, '0');
  g.set(12, 9, 'h');
  g.set(19, 9, 'h');
  if (openEyes) {
    g.set(11, 8, 'h');
    g.set(18, 8, 'h');
    g.set(13, 10, 'g');
    g.set(20, 10, 'g');
  }
  // 鼻腔与牙
  g.set(15, 11, '0');
  g.set(16, 11, '0');
  g.set(15, 12, '0');
  g.set(16, 12, '0');
  g.hline(11, 20, 13, '6');
  g.set(12, 13, '0');
  g.set(14, 13, '0');
  g.set(16, 13, '0');
  g.set(18, 13, '0');
  g.hline(12, 19, 14, 'f');
  // 骨头王冠
  g.rect(9, 4, 14, 2, '6');
  g.hline(9, 22, 4, '7');
  g.hline(10, 21, 5, 'f');
  g.rect(10, 1, 2, 3, '6');
  g.set(10, 1, '7');
  g.rect(15, 1, 2, 3, '6');
  g.set(15, 1, '7');
  g.rect(20, 1, 2, 3, '6');
  g.set(20, 1, '7');
  // 骨手 + 骨杖
  g.ellipse(26, 21, 1.5, 2, '6');
  g.set(26, 20, '7');
  g.set(25, 22, 'f');
  g.hline(27, 28, 21, '6');
  g.set(27, 20, '7');
  if (staff) drawBoneStaff(g, staff);
  return g;
}

function boneLordFrames(): PixelGrid[] {
  const base = boneLord('idle');
  const frames: PixelGrid[] = [];
  frames[0] = base.clone();
  frames[1] = base.clone().scaleY(0.97);
  frames[2] = base.clone().scaleY(1.015);
  frames[3] = base.clone();
  frames[4] = base.clone().scaleY(0.98);
  frames[5] = base.clone().scaleY(0.995);
  frames[6] = boneLord('up', true);
  frames[7] = boneLord('swing', true);
  // hurt：后仰、红光变暗
  frames[8] = base.clone().shift(-1, 0).scaleY(0.96).replace('h', 'g');
  // death：袍子塌下去，最后只剩王冠和骨堆
  frames[9] = base.clone().scaleY(0.68);
  frames[10] = base.clone().scaleY(0.42);
  frames[11] = base.clone().scaleY(0.24);
  const pile = new PixelGrid(32, 32);
  pile.ellipse(15.5, 28.5, 13, 2.5, 'Y');
  pile.ellipse(15.5, 29, 10, 1.5, 'y');
  pile.ellipse(9, 27, 3, 1, 'z');
  pile.ellipse(14, 24, 4, 2.5, '6');
  pile.ellipse(13.5, 23.5, 2.5, 1.5, '7');
  pile.set(13, 24, '0');
  pile.set(16, 24, '0');
  pile.hline(12, 17, 26, 'f');
  pile.set(12, 26, '0');
  pile.set(15, 26, '0');
  // 掉在骨堆旁的王冠
  pile.rect(20, 25, 6, 2, '6');
  pile.hline(20, 25, 25, '7');
  pile.set(20, 24, '7');
  pile.set(22, 23, '6');
  pile.set(25, 23, '6');
  pile.set(21, 26, 'f');
  pile.set(24, 26, 'f');
  // 斜躺的骨杖
  pile.line(24, 29, 29, 26, '6');
  pile.set(24, 29, '7');
  pile.set(29, 26, 'f');
  frames[12] = pile;
  return frames;
}

// ---------------------------------------------------------------------------
// boss_abyss 深渊之主：48×48，暗紫兜帽、品红多眼、触手下摆、青色符文
// ---------------------------------------------------------------------------

/** 在袍子上画一只发光的小眼睛。 */
function abyssEye(g: PixelGrid, x: number, y: number, big = false): void {
  if (big) {
    g.rect(x - 2, y - 1, 5, 3, '1');
    g.set(x - 1, y, 'C');
    g.set(x, y, 'D');
    g.set(x + 1, y, 'C');
    g.set(x, y - 1, 'D');
    g.set(x, y + 1, 'C');
  } else {
    g.rect(x - 1, y - 1, 3, 2, '1');
    g.set(x, y - 1, 'C');
    g.set(x, y, 'D');
    g.set(x - 1, y, 'C');
  }
}

function drawAbyssRunes(g: PixelGrid): void {
  const rune = (x: number, y: number): void => {
    g.set(x, y, 'U');
    g.set(x + 1, y, 'u');
    g.set(x, y + 1, 'u');
    g.set(x + 1, y + 1, 'U');
  };
  rune(4, 9);
  rune(42, 7);
  rune(2, 19);
  rune(44, 23);
  rune(2, 33);
  rune(44, 36);
  // 零星的单像素符文尘
  g.set(8, 4, 'u');
  g.set(39, 3, 'U');
  g.set(1, 27, 'u');
  g.set(46, 15, 'u');
}

/** 无描边的深渊之主。attack 模式画举起的手臂。 */
function abyssLord(attack: 0 | 1 | null): PixelGrid {
  const g = new PixelGrid(48, 48);
  for (let y = 1; y <= 42; y++) {
    let half: number;
    if (y <= 8) half = y;
    else if (y <= 18) half = 8 + Math.floor((y - 8) / 2);
    else if (y <= 28) half = 13 + Math.floor((y - 18) / 3);
    else if (y <= 38) half = 16 + Math.floor((y - 28) / 4);
    else half = 18 + Math.floor((y - 38) / 2);
    const x0 = 23 - half;
    const x1 = 24 + half;
    g.hline(x0, x1, y, 'Y');
    g.set(x0, y, 'z');
    g.set(x1, y, 'y');
    if (y > 30) {
      g.set(x0 + 1, y, 'Y');
      g.set(x1 - 1, y, 'y');
    }
  }
  // 左上的兜帽高光
  g.ellipse(17, 8, 4, 4, 'z');
  g.ellipse(15, 6, 2, 2, 'Z');
  g.ellipse(30, 20, 3, 5, 'z');
  // 斗篷纵向褶皱
  g.vline(13, 22, 42, 'y');
  g.vline(19, 24, 42, 'y');
  g.vline(29, 24, 42, 'y');
  g.vline(34, 22, 42, 'y');
  g.vline(8, 30, 42, 'z');
  g.vline(39, 30, 42, 'y');
  // 下摆的触手
  const tentacles: [number, number, number][] = [
    [6, 45, 0],
    [12, 46, 1],
    [19, 45, 0],
    [27, 46, 1],
    [34, 45, 0],
    [40, 46, 1],
  ];
  for (const [x, bottom, highlight] of tentacles) {
    g.rect(x, 43, 3, bottom - 43 + 1, 'Y');
    g.set(x, 43, 'z');
    g.set(x + 2, 43, 'y');
    g.set(x + (highlight ? 1 : 0), bottom, 'z');
  }
  // 兜帽里的虚空
  g.ellipse(23.5, 12.5, 7.5, 7.5, '0');
  g.ellipse(23.5, 12.5, 6, 6, '1');
  // 发光的品红双眼
  g.set(19, 11, 'C');
  g.set(20, 11, 'D');
  g.set(21, 11, 'C');
  g.set(19, 12, 'D');
  g.set(20, 12, 'D');
  g.set(21, 12, 'D');
  g.set(20, 13, 'C');
  g.set(26, 11, 'C');
  g.set(27, 11, 'D');
  g.set(28, 11, 'C');
  g.set(26, 12, 'D');
  g.set(27, 12, 'D');
  g.set(28, 12, 'D');
  g.set(27, 13, 'C');
  // 额头上的第三只眼
  g.rect(22, 6, 3, 2, '1');
  g.set(22, 6, 'C');
  g.set(23, 6, 'D');
  g.set(24, 6, 'C');
  // 身上多只眼睛
  abyssEye(g, 14, 26);
  abyssEye(g, 33, 29);
  abyssEye(g, 23, 35, true);
  abyssEye(g, 10, 37);
  abyssEye(g, 37, 21);
  // 下摆的暗影
  g.hline(6, 41, 42, 'y');
  // 双手举起（攻击）
  if (attack !== null) {
    const top = attack === 1 ? 8 : 15;
    g.line(9, 30, 5, top, 'Y');
    g.line(10, 30, 6, top, 'z');
    g.line(11, 30, 7, top, 'Y');
    g.line(38, 30, 42, top, 'Y');
    g.line(37, 30, 41, top, 'y');
    g.line(36, 30, 40, top, 'Y');
    g.ellipse(5, top - 2, 2.5, 2.5, 'C');
    g.set(4, top - 2, 'D');
    g.set(6, top - 3, 'D');
    g.ellipse(42, top - 2, 2.5, 2.5, 'C');
    g.set(43, top - 2, 'D');
    g.set(41, top - 3, 'D');
  }
  drawAbyssRunes(g);
  return g;
}

function abyssLordFrames(): PixelGrid[] {
  const base = abyssLord(null);
  const frames: PixelGrid[] = [];
  frames[0] = base.clone();
  frames[1] = base.clone().shift(0, -1);
  frames[2] = base.clone().shift(0, -1);
  frames[3] = base.clone();
  frames[4] = base.clone().scaleY(0.985);
  frames[5] = base.clone().shift(0, -1);
  frames[6] = abyssLord(0);
  frames[7] = abyssLord(1);
  // hurt：后仰，眼睛红光一滞
  frames[8] = base.clone().shift(-2, 0).scaleY(0.97).replace('D', 'C').replace('C', 'B');
  // death：斗篷垮塌，光芒散尽
  frames[9] = base.clone().scaleY(0.66);
  frames[10] = base.clone().scaleY(0.4);
  frames[11] = base.clone().scaleY(0.24);
  const puddle = new PixelGrid(48, 48);
  puddle.ellipse(23.5, 43, 21, 2.5, 'Y');
  puddle.ellipse(23.5, 44, 17, 1.5, 'y');
  puddle.ellipse(18, 41, 10, 4, 'Y');
  puddle.ellipse(16, 40, 4, 2.5, 'z');
  puddle.ellipse(30, 42, 6, 2.5, 'y');
  // 残余的眼睛与符文
  puddle.rect(20, 41, 3, 2, '1');
  puddle.set(21, 41, 'C');
  puddle.set(21, 42, 'B');
  puddle.set(34, 42, 'u');
  puddle.set(35, 42, 'U');
  puddle.set(12, 42, 'u');
  puddle.set(38, 41, 'U');
  puddle.set(7, 44, 'Y');
  puddle.set(40, 43, 'y');
  frames[12] = puddle;
  return frames;
}

// __MORE_BOSS_FRAMES__

export const BOSS_SPRITES: SpriteSheetDef[] = [
  bossSheet('boss_slime', slimeKingFrames(), 32, 32),
  bossSheet('boss_bone', boneLordFrames(), 32, 32),
  bossSheet('boss_abyss', abyssLordFrames(), 48, 48),
];

export const BOSS_ANIMS: Record<string, AnimSet> = {
  boss_slime: CHAR_ANIMS,
  boss_bone: CHAR_ANIMS,
  boss_abyss: CHAR_ANIMS,
};
