/**
 * 事件房的神龛 / 装置（每层随机一个普通房间作为事件房，不刷怪）。
 * 四种事件：
 * - spring 治愈泉水：回复 40% 最大生命（生命已满时不消耗）
 * - altar  恶魔祭坛：献祭 3 点生命，换取一个随机被动道具
 * - cup    命运圣杯：花 20 金币赌一把（道具 / 装备 / 金币 / 落空）
 * - forge  锻造台：花 30 金币强化当前武器（攻击力词条 +10%）
 * 每种只能使用一次；是否已使用会写进存档（借用 openedChests 列表保存 uid）。
 */
import type { IInteractable, IWorld } from '../core/contracts';
import { ITEM_BY_ID } from '../data/items';
import { Palette } from '../renderer/Palette';
import { canEvolveWeapon, evolveWeapon } from './WeaponEvolution';

export type EventKind = 'spring' | 'altar' | 'cup' | 'forge';

export const EVENT_KINDS: EventKind[] = ['spring', 'altar', 'cup', 'forge'];

const PROMPTS: Record<EventKind, string> = {
  spring: '饮下泉水（回复 40% 生命）',
  altar: '献祭 3 点生命，换取随机道具',
  cup: '下注 20 金币，试试手气',
  forge: '锻造强化当前武器（30 金）',
};

const CUP_COST = 20;
const FORGE_COST = 30;
const ALTAR_HP_COST = 3;

let nextShrineId = 7_000_000;

export class EventShrine implements IInteractable {
  readonly id: number;
  /** 存档唯一 id：'${floor}-${roomId}-ev' */
  readonly uid: string;
  readonly kind: EventKind;
  x: number;
  y: number;
  radius = 18;
  prompt: string;
  enabled = true;
  /** 是否已经使用过 */
  used = false;

  constructor(_world: IWorld, uid: string, x: number, y: number, kind: EventKind) {
    this.id = nextShrineId++;
    this.uid = uid;
    this.kind = kind;
    this.x = x;
    this.y = y;
    this.prompt = PROMPTS[kind];
  }

  canInteract(): boolean {
    return !this.used;
  }

  render(ctx: CanvasRenderingContext2D, world: IWorld): void {
    const bob = Math.sin(world.time.elapsed * 2.2 + this.x * 0.05) > 0 ? 0 : -1;
    const cx = Math.round(this.x);
    const cy = Math.round(this.y + 8 + bob);
    ctx.globalAlpha = this.used ? 0.32 : 1;
    world.sprites.draw(ctx, `event_${this.kind}`, cx, cy);
    ctx.globalAlpha = 1;
    // 未使用时的微弱光点提示
    if (!this.used && Math.floor(world.time.elapsed * 3 + this.x) % 4 === 0) {
      const color = this.kind === 'altar' ? '#e85aa8' : this.kind === 'cup' || this.kind === 'forge' ? '#ffd24a' : '#8ee8d0';
      ctx.fillStyle = color;
      ctx.fillRect(cx + 5, cy - 16, 1, 1);
    }
  }

  interact(world: IWorld): void {
    if (this.used) return;
    switch (this.kind) {
      case 'spring':
        this.useSpring(world);
        break;
      case 'altar':
        this.useAltar(world);
        break;
      case 'cup':
        this.useCup(world);
        break;
      case 'forge':
        this.useForge(world);
        break;
    }
  }

  private finish(world: IWorld, sound: 'heal' | 'chest' | 'levelup' | 'summon'): void {
    this.used = true;
    this.enabled = false;
    world.audio.play(sound);
  }

  private useSpring(world: IWorld): void {
    const p = world.player;
    if (p.hp >= p.stats.maxHp) {
      world.events.emit('ui:toast', { text: '生命已满，泉水先留着吧' });
      return;
    }
    const amount = Math.max(1, Math.ceil(p.stats.maxHp * 0.4));
    const healed = p.heal(amount);
    world.fx.burst('heal', p.x, p.y);
    this.finish(world, 'heal');
    world.events.emit('ui:toast', { text: `泉水治愈了你：回复 ${healed} 点生命` });
  }

  private useAltar(world: IWorld): void {
    const p = world.player;
    if (p.hp <= ALTAR_HP_COST) {
      world.events.emit('ui:toast', { text: '生命不足，无法献祭' });
      world.audio.play('deny');
      return;
    }
    p.invuln = 0;
    world.damage.damagePlayer(ALTAR_HP_COST, null, 'hazard');
    const itemId = world.loot.rollItemId(world.floor);
    world.items.addItem(itemId);
    world.fx.burst('magic', this.x, this.y);
    this.finish(world, 'summon');
    world.events.emit('ui:toast', { text: `祭坛赐予你：${ITEM_BY_ID[itemId]?.name ?? itemId}` });
  }

  private useCup(world: IWorld): void {
    const p = world.player;
    if (p.gold < CUP_COST) {
      world.events.emit('ui:toast', { text: `金币不足（需要 ${CUP_COST}）` });
      world.audio.play('deny');
      return;
    }
    p.addGold(-CUP_COST);
    this.used = true;
    this.enabled = false;
    const r = world.rng.next();
    if (r < 0.35) {
      const itemId = world.loot.rollItemId(world.floor);
      world.items.addItem(itemId);
      world.fx.burst('levelup', this.x, this.y);
      world.audio.play('chest');
      world.events.emit('ui:toast', { text: `命运女神微笑：获得 ${ITEM_BY_ID[itemId]?.name ?? itemId}` });
    } else if (r < 0.6) {
      const eq = world.loot.rollEquipment(world.floor);
      world.dropEquipment(eq, this.x, this.y + 18);
      world.fx.burst('coin', this.x, this.y);
      world.audio.play('chest');
      world.events.emit('ui:toast', { text: `获得装备：${eq.name}` });
    } else if (r < 0.8) {
      p.addGold(45);
      world.fx.burst('coin', this.x, this.y);
      world.audio.play('coin');
      world.events.emit('ui:toast', { text: '中了小奖：+45 金币' });
    } else {
      world.audio.play('deny');
      world.events.emit('ui:toast', { text: '什么也没有……圣杯空了' });
    }
  }

  private useForge(world: IWorld): void {
    const p = world.player;
    const weapon = p.weapon;
    if (!weapon) {
      world.events.emit('ui:toast', { text: '没有可强化的武器' });
      world.audio.play('deny');
      return;
    }
    if (p.gold < FORGE_COST) {
      world.events.emit('ui:toast', { text: `金币不足（需要 ${FORGE_COST}）` });
      world.audio.play('deny');
      return;
    }
    // 武器进化（第 8 批 B2）：已强化过 +10% 且等级 ≥ 4 时，再次锻造触发进化而非继续 +10%
    if (canEvolveWeapon(world, weapon)) {
      p.addGold(-FORGE_COST);
      evolveWeapon(world, weapon);
      world.fx.burst('levelup', this.x, this.y);
      world.fx.ring(this.x, this.y, 18, Palette.yellow3, 0.3);
      this.finish(world, 'levelup');
      world.events.emit('ui:toast', { text: `武器进化：${weapon.name}！`, color: '#ffd24a' });
      return;
    }
    p.addGold(-FORGE_COST);
    weapon.mods.attackPct = (weapon.mods.attackPct ?? 0) + 10;
    world.items.recompute();
    world.events.emit('equipment:changed');
    world.fx.burst('fire', this.x, this.y);
    world.fx.ring(this.x, this.y, 14, Palette.yellow3, 0.25);
    this.finish(world, 'levelup');
    world.events.emit('ui:toast', { text: `锻造成功：${weapon.name} 攻击力 +10%` });
  }
}
