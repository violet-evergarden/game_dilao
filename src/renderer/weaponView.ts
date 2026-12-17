/**
 * 手持武器的像素摆位：握柄 / 手的位置、旋转、前后层级、双手武器副手位置。
 * Canvas2D 与 Three.js 两个渲染层共用，保证武器真正"握在手里"：
 *   - 握柄在肩部基准点沿瞄准方向前伸 10px（挥砍时略微前探、蓄力时微微后收）；
 *   - 朝上（aim 的 sin < -0.35）时武器画在人物身后，不再糊在脸上；
 *   - 握柄上覆盖 4×4 的手部像素（皮肤 + 深色描边），双手武器在握柄后方再画一只副手。
 */
import type { IWorld } from '../core/contracts';

/** 挥砍时武器扫过的总弧度 */
export const ATTACK_SWING_ARC = Math.PI * 0.9;
/** 32×32 主角：肩部（持械基准点）在实体中心上方 10px */
const SHOULDER_UP = 10;
/** 握柄到肩部基准点的距离（手臂前伸量） */
const GRIP_DIST = 10;
/** 握柄在右手侧的偏移 */
const HAND_SIDE = 2;
/** 副手沿武器轴向握柄后方的距离（0 = 单手武器） */
const OFFHAND_BACK: Record<string, number> = { shortsword: 0, longsword: 6, greatsword: 6, bow: 6, staff: 6, fire: 6 };

/** 4×4 手部像素（0 深色描边，n 亮肤色，M 暗肤色） */
export const HAND_PATTERN: readonly string[] = ['.00.', '0nM0', '0Mn0', '.00.'];
export const HAND_COLORS: Record<string, string> = { '0': '#0d0b14', n: '#f5c79a', M: '#dc9a6c' };

export interface WeaponPose {
  kind: string;
  /** 世界层手持武器精灵 key（wpnw_*） */
  key: string;
  aim: number;
  /** 含挥砍弧度的最终旋转角（弧度，逻辑坐标 y 向下为正） */
  rotation: number;
  gripX: number;
  gripY: number;
  /** 主手中心 */
  handX: number;
  handY: number;
  /** 副手中心（单手武器时等于主手） */
  offX: number;
  offY: number;
  twoHanded: boolean;
  /** true = 朝上，画在人物身后 */
  behind: boolean;
  swinging: boolean;
  progress: number;
}

/** 复用的单例（只在 render 阶段使用，避免每帧分配） */
const pose: WeaponPose = {
  kind: '',
  key: '',
  aim: 0,
  rotation: 0,
  gripX: 0,
  gripY: 0,
  handX: 0,
  handY: 0,
  offX: 0,
  offY: 0,
  twoHanded: false,
  behind: false,
  swinging: false,
  progress: 0,
};

/** 计算当前帧玩家手持武器的摆位（rx/ry 为插值后的实体中心世界坐标）；没有武器返回 null */
export function computeWeaponPose(world: IWorld, rx: number, ry: number): WeaponPose | null {
  const player = world.player;
  const weapon = player.weapon;
  if (!weapon || !weapon.kind) return null;
  const kind = weapon.kind;
  const input = world.input;
  const holdingAttack = !!(input && input.state && input.state.attack);
  const aim = holdingAttack || player.attackPose > 0 ? player.aimAngle : player.weaponAngle;

  let swinging = false;
  let progress = 0;
  let rotation = aim;
  if (player.anim.name === 'attack' && !player.anim.done) {
    const def = world.sprites.animDef(player.sprite, 'attack');
    if (def && def.frames.length > 0 && def.fps > 0) {
      const duration = def.frames.length / def.fps;
      progress = Math.max(0, Math.min(1, player.anim.t / duration));
      rotation = aim + (progress - 0.5) * ATTACK_SWING_ARC;
      swinging = true;
    }
  }

  const cos = Math.cos(aim);
  const sin = Math.sin(aim);
  // 挥砍时握柄略微前探；蓄力时微微后收
  const lunge = swinging ? Math.sin(progress * Math.PI) * 3.5 : 0;
  const pull = player.charging ? -2 : 0;
  const dist = GRIP_DIST + lunge + pull;
  const sx = rx;
  const sy = ry - SHOULDER_UP;
  const gripX = sx + cos * dist - sin * HAND_SIDE;
  const gripY = sy + sin * dist + cos * HAND_SIDE;

  pose.kind = kind;
  pose.key = `wpnw_${kind}`;
  pose.aim = aim;
  pose.rotation = rotation;
  pose.gripX = gripX;
  pose.gripY = gripY;
  pose.handX = gripX;
  pose.handY = gripY;
  const back = OFFHAND_BACK[kind] ?? 0;
  pose.twoHanded = back > 0;
  pose.offX = gripX - cos * back;
  pose.offY = gripY - sin * back;
  pose.behind = sin < -0.35;
  pose.swinging = swinging;
  pose.progress = progress;
  return pose;
}

/** 在 Canvas2D 上画一只握住武器的手（4×4 像素，带深色描边） */
export function drawHand2D(ctx: CanvasRenderingContext2D, cx: number, cy: number): void {
  const x0 = Math.round(cx) - 2;
  const y0 = Math.round(cy) - 2;
  for (let r = 0; r < HAND_PATTERN.length; r++) {
    const row = HAND_PATTERN[r];
    for (let c = 0; c < row.length; c++) {
      const ch = row[c];
      if (ch === '.') continue;
      ctx.fillStyle = HAND_COLORS[ch];
      ctx.fillRect(x0 + c, y0 + r, 1, 1);
    }
  }
}
