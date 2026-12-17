/**
 * 玩家实体：移动、闪避、瞄准、交互、装备栏与受伤/治疗。
 */
import type {
  AimMode,
  DamageKind,
  EquipmentInstance,
  IEntity,
  IPlayer,
  IWorld,
  PlayerStats,
  ViewDir,
} from '../core/contracts';
import { HIT_INVULN, SWORD_WAVE_COOLDOWN, SWORD_WAVE_MAX_CHARGE } from '../core/contracts';
import { WEAPON_DEFS } from '../data/weapons';
import { approach } from '../core/math';
import { Entity } from './Entity';

// ============================================================
// 玩家常量
// ============================================================

const SKILL_COOLDOWN = SWORD_WAVE_COOLDOWN;
const DODGE_DURATION = 0.2;
const DODGE_SPEED = 210;
const DODGE_COOLDOWN = 0.8;
/** 闪避期间 + 结束后 0.15 秒的共 0.35 秒无敌 */
const DODGE_INVULN = 0.35;
/** 闪避结束时保留的速度比例 */
const DODGE_END_FACTOR = 0.3;
/** 跳跃闪避的最大离地高度（像素）与落地余韵时长（秒） */
const JUMP_HEIGHT = 14;
const LAND_TIME = 0.12;
const HURT_FLASH = 0.15;
const ACCEL = 900;
const DECEL = 1400;
const AUTO_AIM_RANGE = 110;
const XP_TO_NEXT = 18;
/** 攻击后武器保持瞄准姿态的时间（秒） */
const ATTACK_POSE_TIME = 0.25;
/** 剑气斩蓄力粒子颜色 */
const CHARGE_COLOR = '#8ee8d0';
const CHARGE_COLOR_FULL = '#ffd24a';

/** 基础属性初始值（ARCHITECTURE 8.1） */
const BASE_STATS: PlayerStats = {
  maxHp: 12,
  attack: 10,
  moveSpeed: 78,
  attackSpeed: 1,
  critRate: 0.05,
  critDamage: 1.5,
  defense: 0,
  luck: 0,
  pickupRange: 26,
  lifesteal: 0,
  goldBonus: 0,
  xpBonus: 0,
  regen: 0,
};

export class Player extends Entity implements IPlayer {
  base: PlayerStats = { ...BASE_STATS };
  stats: PlayerStats = { ...BASE_STATS };

  hp: number;
  level = 1;
  xp = 0;
  xpToNext = XP_TO_NEXT;
  gold = 0;
  weapons: (EquipmentInstance | null)[] = [null, null];
  activeWeapon = 0;
  armor: EquipmentInstance | null = null;
  accessories: (EquipmentInstance | null)[] = [null, null];
  upgrades: Record<string, number> = {};
  invuln = 0;
  combo = 0;
  comboTimer = 0;
  maxCombo = 0;
  dodgeTime = 0;
  /** 跳跃闪避离地高度（像素） */
  jumpHeight = 0;
  /** 落地余韵计时（秒） */
  landTime = 0;
  dodgeCooldown = 0;
  dodgeDirX = 0;
  dodgeDirY = 0;
  shield = 0;
  aimAngle = 0;
  weaponAngle = 0;
  attackPose = 0;
  /** 剑气斩：是否正在蓄力 */
  charging = false;
  /** 剑气斩：已蓄力时间（秒） */
  chargeTime = 0;
  /** 武器技能：剩余冷却（秒） */
  skillCooldown = 0;
  /** 人物朝向（跟随移动方向；用于选择正面 / 背面 / 侧面精灵表） */
  viewDir: ViewDir = 'down';
  dead = false;

  private readonly world: IWorld;
  /** 生命回复累计器（每满 1 点回复 1 点生命） */
  private regenAcc = 0;
  /** 本次蓄力是否已经放过蓄满闪光（第 8 批 V6） */
  private chargeFlashed = false;

  constructor(world: IWorld) {
    super();
    this.world = world;
    this.sprite = 'player';
    this.hw = 5;
    this.hh = 5;
    this.hp = this.stats.maxHp;

    // 武器攻击 / 技能释放时播放攻击动画：近战用 attack，远程（弓 / 法杖 / 火焰）用施法姿态 cast（第 8 批 V4）
    world.events.on('player:attack', (e) => {
      if (this.dead) return;
      this.attackPose = ATTACK_POSE_TIME;
      const def = e && e.weapon ? WEAPON_DEFS[e.weapon] : undefined;
      world.anim.play(this.anim, this.sprite, def && def.ranged ? 'cast' : 'attack', true);
    });
    // 拾取道具 / 心（金币不算）时俯身拾取一下（第 8 批 V4）
    world.events.on('pickup:collected', (e) => {
      if (this.dead || e.kind === 'gold') return;
      world.anim.play(this.anim, this.sprite, 'pickup', true);
    });
  }

  get weapon(): EquipmentInstance | null {
    return this.weapons[this.activeWeapon] ?? null;
  }

  get dodgeCooldownMax(): number {
    // 迅捷共鸣（第 8 批 G3）：闪避冷却 ×0.8
    return DODGE_COOLDOWN * (this.stats.dodgeCooldownMult ?? 1);
  }

  get skillCooldownMax(): number {
    const k = this.weapon?.kind;
    return k ? (WEAPON_DEFS[k]?.skillCooldown ?? SKILL_COOLDOWN) : SKILL_COOLDOWN;
  }

  /** 新开一局：属性、等级、金币、装备全部回到初始状态 */
  resetProgress(): void {
    this.base = { ...BASE_STATS };
    this.stats = { ...BASE_STATS };
    this.level = 1;
    this.xp = 0;
    this.xpToNext = XP_TO_NEXT;
    this.gold = 0;
    this.weapons = [null, null];
    this.activeWeapon = 0;
    this.armor = null;
    this.accessories = [null, null];
    this.upgrades = {};
    this.shield = 0;
    this.charging = false;
    this.chargeTime = 0;
    this.skillCooldown = 0;
    this.viewDir = 'down';
    this.jumpHeight = 0;
    this.landTime = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.maxCombo = 0;
    this.dead = false;
    this.alive = true;
    this.regenAcc = 0;
    this.hp = this.stats.maxHp;
  }

  update(dt: number): void {
    if (this.dead) {
      // 死亡后只更新动画
      this.px = this.x;
      this.py = this.y;
      this.world.anim.update(this.anim, dt);
      return;
    }

    // 1. 记录上一位置并递减计时器
    this.px = this.x;
    this.py = this.y;
    if (this.invuln > 0) this.invuln = Math.max(0, this.invuln - dt);
    if (this.comboTimer > 0) {
      this.comboTimer = Math.max(0, this.comboTimer - dt);
      if (this.comboTimer === 0) this.combo = 0;
    }
    if (this.dodgeCooldown > 0) this.dodgeCooldown = Math.max(0, this.dodgeCooldown - dt);
    if (this.flash > 0) this.flash = Math.max(0, this.flash - dt);
    if (this.attackPose > 0) this.attackPose = Math.max(0, this.attackPose - dt);
    if (this.skillCooldown > 0) this.skillCooldown = Math.max(0, this.skillCooldown - dt);

    // 2. 输入移动向量（长度 > 1 时归一化）
    const state = this.world.input.state;
    let moveX = state.moveX;
    let moveY = state.moveY;
    const moveLen = Math.sqrt(moveX * moveX + moveY * moveY);
    if (moveLen > 1) {
      moveX /= moveLen;
      moveY /= moveLen;
    }

    // 瞄准（放在移动之前计算，静止闪避时可直接使用朝向）
    this.updateAim(state.aimMode, state.aimX, state.aimY, moveX, moveY, moveLen);

    // 3. 闪避与速度
    let dodgingThisFrame = false;
    let dodgeJustEnded = false;

    if (this.dodgeTime <= 0 && state.dodge && this.dodgeCooldown <= 0) {
      // 起闪避：方向 = 移动方向，静止时用瞄准方向
      let dirX: number;
      let dirY: number;
      if (moveLen > 1e-6) {
        dirX = moveX / moveLen;
        dirY = moveY / moveLen;
      } else {
        dirX = Math.cos(this.aimAngle);
        dirY = Math.sin(this.aimAngle);
      }
      this.dodgeDirX = dirX;
      this.dodgeDirY = dirY;
      this.dodgeTime = DODGE_DURATION;
      this.dodgeCooldown = DODGE_COOLDOWN;
      this.invuln = Math.max(this.invuln, DODGE_INVULN);
      this.landTime = 0;
      // 起跳：脚底扬起尘土与一圈气浪
      this.world.fx.burst('dust', this.x, this.y + this.hh);
      this.world.fx.ring(this.x, this.y + this.hh, 8, '#b9b7c4', 0.14);
      this.world.events.emit('player:dodge');
    }

    if (this.dodgeTime > 0) {
      dodgingThisFrame = true;
      this.vx = this.dodgeDirX * DODGE_SPEED;
      this.vy = this.dodgeDirY * DODGE_SPEED;
      this.dodgeTime -= dt;
      if (this.dodgeTime <= 1e-9) {
        this.dodgeTime = 0;
        dodgeJustEnded = true;
      }
      // 腾空弧线：sin 曲线先升后落（起跳 0 → 最高 JUMP_HEIGHT → 落地 0）
      const progress = Math.min(1, Math.max(0, 1 - this.dodgeTime / DODGE_DURATION));
      this.jumpHeight = Math.sin(progress * Math.PI) * JUMP_HEIGHT;
    } else {
      if (this.jumpHeight > 0) this.jumpHeight = 0;
      const targetVx = moveX * this.stats.moveSpeed;
      const targetVy = moveY * this.stats.moveSpeed;
      const rate = moveX === 0 && moveY === 0 ? DECEL : ACCEL;
      this.vx = approach(this.vx, targetVx, rate * dt);
      this.vy = approach(this.vy, targetVy, rate * dt);
    }

    // 4. 碰撞移动
    this.world.collision.move(this, this.vx * dt, this.vy * dt);

    // 闪避结束：速度降到 30%（在本次位移之后生效）；落地扬起尘土并进入短暂落地姿态
    if (dodgeJustEnded) {
      this.vx = this.dodgeDirX * DODGE_SPEED * DODGE_END_FACTOR;
      this.vy = this.dodgeDirY * DODGE_SPEED * DODGE_END_FACTOR;
      this.jumpHeight = 0;
      this.landTime = LAND_TIME;
      this.world.fx.burst('dust', this.x, this.y + this.hh);
      this.world.fx.ring(this.x, this.y + this.hh, 11, '#cfcbd8', 0.18);
    }
    if (this.landTime > 0) this.landTime = Math.max(0, this.landTime - dt);

    // 5. 朝向：移动时人物转向跟随移动方向（正面 / 背面 / 侧面四向精灵）；站定时朝瞄准方向
    if (moveLen > 0.1) {
      if (Math.abs(moveX) >= Math.abs(moveY)) this.viewDir = moveX >= 0 ? 'right' : 'left';
      else this.viewDir = moveY >= 0 ? 'down' : 'up';
      if (moveX > 0.15) this.facing = 0;
      else if (moveX < -0.15) this.facing = Math.PI;
      // 行走脚步扬起的细小尘土
      if (!dodgingThisFrame && this.world.time.frame % 7 === 0) {
        this.world.fx.trail(this.x - Math.cos(this.weaponAngle) * 4, this.y + this.hh, '#5a5870');
      }
    } else {
      this.facing = this.aimAngle;
    }
    // 5b. 武器显示朝向：移动时跟随移动方向（上、下、左、右都会转），站定时跟随瞄准方向
    if (moveLen > 0.1) this.weaponAngle = Math.atan2(moveY, moveX);
    else this.weaponAngle = this.aimAngle;

    // 6. 攻击（闪避中不能攻击）
    if (state.attack && !dodgingThisFrame) {
      this.world.weapons.tryAttack();
    }

    // 6b. 剑气斩（Q）：按住蓄力，松开沿攻击方向释放；最多蓄力 3 秒，蓄得越久打得越远、伤害越高
    if (!this.charging && state.skillDown && this.skillCooldown <= 0) {
      this.charging = true;
      this.chargeTime = 0;
      this.chargeFlashed = false;
    }
    if (this.charging) {
      if (state.skillHeld) {
        this.chargeTime = Math.min(SWORD_WAVE_MAX_CHARGE, this.chargeTime + dt);
        const t = this.chargeTime / SWORD_WAVE_MAX_CHARGE;
        // 蓄力粒子汇聚（第 8 批 V6）：两粒对称光点沿相反方向旋转、半径由外向内收拢（26 → 14），蓄满变金
        if (this.world.time.frame % 4 === 0) {
          const a = this.chargeTime * 6.5 + this.y * 0.02;
          const rr = 26 - t * 12;
          const col = t >= 1 ? CHARGE_COLOR_FULL : CHARGE_COLOR;
          this.world.fx.trail(this.x + Math.cos(a) * rr, this.y + Math.sin(a) * rr, col);
          this.world.fx.trail(this.x + Math.cos(a + Math.PI) * rr, this.y + Math.sin(a + Math.PI) * rr, col);
        }
        // 蓄满瞬间一次金色闪光（每次蓄力只触发一次）
        if (t >= 1 && !this.chargeFlashed) {
          this.chargeFlashed = true;
          this.world.fx.ring(this.x, this.y, 18, '#fff0a0', 0.25);
          this.world.fx.burst('crit', this.x, this.y);
        }
      }
      if (state.skillUp || !state.skillHeld) {
        const charge = this.chargeTime;
        this.charging = false;
        this.chargeTime = 0;
        this.chargeFlashed = false;
        this.skillCooldown = this.skillCooldownMax;
        this.world.weapons.castWeaponSkill(charge);
      }
    }

    // 7. 交互与切换武器
    if (state.interact && this.world.focus) {
      this.world.focus.interact(this.world);
    }
    if (state.swap) {
      const tmp = this.weapons[0];
      this.weapons[0] = this.weapons[1];
      this.weapons[1] = tmp;
      this.world.events.emit('equipment:changed');
    }

    // 8. 动画优先级：闪避 > 受伤 > 行走 > 待机
    let animName: string;
    if (dodgingThisFrame) animName = 'dodge';
    else if (this.flash > 0) animName = 'hurt';
    else if (moveLen > 1e-6) animName = 'walk';
    else animName = 'idle';
    // 攻击 / 施法 / 拾取动画（非循环）播放期间不被 idle/walk 覆盖；闪避/受伤仍可打断
    const oneShot = (this.anim.name === 'attack' || this.anim.name === 'cast' || this.anim.name === 'pickup') && !this.anim.done;
    if ((animName === 'idle' || animName === 'walk') && oneShot) {
      // 保持当前的一次性动作动画
    } else {
      this.world.anim.play(this.anim, this.sprite, animName);
    }
    this.world.anim.update(this.anim, dt);

    // 9. 生命回复
    const regen = this.stats.regen;
    if (regen > 0) {
      this.regenAcc += regen * dt;
      if (this.regenAcc >= 1) {
        const whole = Math.floor(this.regenAcc);
        this.regenAcc -= whole;
        this.heal(whole);
      }
    }
  }

  takeDamage(amount: number, _from: IEntity | null, _kind: DamageKind): number {
    if (this.dead || this.invuln > 0) return 0;
    if (!(amount > 0)) return 0;

    let remaining = amount;

    // 护盾：1 层抵消 1 点伤害；吸收时迸出蓝色护盾环与碎光（第 8 批 V6）
    if (this.shield > 0) {
      const absorbed = Math.min(this.shield, remaining);
      this.shield -= absorbed;
      remaining -= absorbed;
      if (absorbed > 0) {
        this.world.fx.burst('shield', this.x, this.y);
        this.world.fx.ring(this.x, this.y, 14, '#73a9f2', 0.25);
      }
    }

    // 受伤打断连击
    this.combo = 0;
    this.comboTimer = 0;

    let dealt = 0;
    if (remaining > 0) {
      const before = this.hp;
      this.hp = Math.max(0, this.hp - remaining);
      dealt = before - this.hp;
      this.flash = HURT_FLASH;
      this.world.events.emit('player:hurt', { amount: dealt });
    }

    this.invuln = HIT_INVULN;

    if (this.hp <= 0) {
      this.hp = 0;
      this.dead = true;
      this.vx = 0;
      this.vy = 0;
      this.dodgeTime = 0;
      this.jumpHeight = 0;
      this.landTime = 0;
      this.combo = 0;
      this.comboTimer = 0;
      this.world.anim.play(this.anim, this.sprite, 'death', true);
      this.world.events.emit('player:died');
    }
    return dealt;
  }

  heal(amount: number): number {
    if (this.dead) return 0;
    if (!(amount > 0)) return 0;
    const before = this.hp;
    this.hp = Math.min(this.stats.maxHp, this.hp + amount);
    const healed = this.hp - before;
    if (healed > 0) {
      // 治疗光环（第 8 批 V6）：一次回复 ≥ 2 点生命时脚下扩散一圈绿色治疗环（1 点的再生跳字不刷屏）
      if (healed >= 2) this.world.fx.ring(this.x, this.y, 15, '#8fd65a', 0.35);
      this.world.events.emit('player:heal', { amount: healed });
    }
    return healed;
  }

  addGold(amount: number): void {
    this.gold = Math.round(this.gold + amount);
  }

  /** 放到指定位置并清空速度、闪避、无敌、闪白（不改变属性与生命） */
  reset(x: number, y: number): void {
    this.x = x;
    this.y = y;
    this.px = x;
    this.py = y;
    this.vx = 0;
    this.vy = 0;
    this.dodgeTime = 0;
    this.jumpHeight = 0;
    this.landTime = 0;
    this.dodgeCooldown = 0;
    this.dodgeDirX = 0;
    this.dodgeDirY = 0;
    this.invuln = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.flash = 0;
    this.attackPose = 0;
    this.charging = false;
    this.chargeTime = 0;
    this.chargeFlashed = false;
    this.skillCooldown = 0;
    this.viewDir = 'down';
  }

  /** 根据瞄准模式计算 aimAngle */
  private updateAim(
    aimMode: AimMode,
    aimX: number,
    aimY: number,
    moveX: number,
    moveY: number,
    moveLen: number,
  ): void {
    if (aimMode === 'mouse') {
      // 直接用相机左上角换算，不调用 screenToWorld（它每次返回新对象）
      const cam = this.world.camera;
      this.aimAngle = Math.atan2(aimY + cam.y - this.y, aimX + cam.x - this.x);
    } else {
      const enemy = this.world.nearestEnemy(this.x, this.y, AUTO_AIM_RANGE, true);
      if (enemy) {
        this.aimAngle = Math.atan2(enemy.y - this.y, enemy.x - this.x);
      } else if (moveLen > 1e-6) {
        this.aimAngle = Math.atan2(moveY, moveX);
      } else {
        this.aimAngle = this.facing;
      }
    }
  }
}
