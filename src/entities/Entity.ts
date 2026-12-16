/**
 * 实体基类：所有角色/怪物共享的位置、碰撞盒、动画与渲染状态。
 */
import type { AnimState, IEntity } from '../core/contracts';

let nextEntityId = 1;

export abstract class Entity implements IEntity {
  readonly id: number;

  x = 0;
  y = 0;
  /** 上一个逻辑步的位置（渲染插值用） */
  px = 0;
  py = 0;
  vx = 0;
  vy = 0;
  hw = 5;
  hh = 5;
  /** 朝向角度（弧度） */
  facing = 0;
  sprite = '';
  anim: AnimState = { name: 'idle', frame: 0, t: 0, done: false };
  /** 受击闪白剩余时间（秒） */
  flash = 0;
  alive = true;
  alpha = 1;

  constructor() {
    this.id = nextEntityId++;
  }

  abstract update(dt: number): void;
}
