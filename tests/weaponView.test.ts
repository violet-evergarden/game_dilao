/**
 * 手持武器摆位（weaponView.computeWeaponPose）：握柄位置跟随瞄准方向、朝上画在身后、
 * 双手武器带副手、蓄力后收、挥砍前探并叠加挥砍弧度。
 */
import { describe, expect, it } from 'vitest';
import { Rarity } from '../src/core/contracts';
import type { EquipmentInstance, IPlayer, IWorld, WeaponKind } from '../src/core/contracts';
import { computeWeaponPose } from '../src/renderer/weaponView';
import { makePlayer, makeWorld } from './helpers/fakeWorld';

const wpn = (kind: WeaponKind): EquipmentInstance => ({
  uid: 'w',
  slot: 'weapon',
  kind,
  baseId: kind,
  name: kind,
  rarity: Rarity.Common,
  level: 1,
  mods: {},
  special: null,
  desc: '',
  sprite: '',
  price: 0,
});

const attackAnim = { frames: [8, 9, 10], fps: 18, loop: false };

function setup(over: Partial<IPlayer> = {}, inputAttack = false): IWorld {
  const sprites = {
    animDef: (_sheet: string, name: string) => (name === 'attack' ? attackAnim : undefined),
  };
  const player = makePlayer({ weapons: [wpn('shortsword'), null], activeWeapon: 0, aimAngle: 0, weaponAngle: 0, ...over });
  return makeWorld({ player, input: { state: { attack: inputAttack } } as unknown as IWorld['input'], sprites: sprites as unknown as IWorld['sprites'] });
}

/** computeWeaponPose 返回复用单例：断言前先拷贝一份快照 */
function snap(over: Partial<IPlayer> = {}, inputAttack = false, rx = 100, ry = 100) {
  const p = computeWeaponPose(setup(over, inputAttack), rx, ry);
  return p ? { ...p } : null;
}

describe('computeWeaponPose 手持武器摆位', () => {
  it('没有武器时返回 null', () => {
    expect(snap({ weapons: [null, null] })).toBeNull();
  });

  it('握柄从肩部沿瞄准方向前伸，朝上时画在人物身后（不再挡脸）', () => {
    // 朝右：握柄在人物右侧、肩部高度略偏下（右手侧偏移）
    const right = snap({ aimAngle: 0, weaponAngle: 0 })!;
    expect(right.key).toBe('wpnw_shortsword');
    expect(right.gripX).toBeCloseTo(110, 5);
    expect(right.gripY).toBeCloseTo(92, 5); // 100 - 10（肩部）+ 2（右手侧）
    expect(right.behind).toBe(false);
    expect(right.twoHanded).toBe(false);
    expect(right.offX).toBe(right.gripX);
    expect(right.offY).toBe(right.gripY);

    // 朝上：画在身后，握柄在头顶前上方
    const up = snap({ aimAngle: -Math.PI / 2, weaponAngle: -Math.PI / 2 })!;
    expect(up.behind).toBe(true);
    expect(up.gripY).toBeCloseTo(80, 5);
    expect(up.gripX).toBeCloseTo(102, 5);

    // 朝下：在身前，握柄落在人物下前方
    const down = snap({ aimAngle: Math.PI / 2, weaponAngle: Math.PI / 2 })!;
    expect(down.behind).toBe(false);
    expect(down.gripY).toBeCloseTo(100, 5);
    expect(down.gripX).toBeCloseTo(98, 5);
  });

  it('未处于攻击姿态时优先用 weaponAngle（移动朝向），按住攻击时用 aimAngle', () => {
    const p = snap({ aimAngle: 0, weaponAngle: Math.PI })!;
    expect(p.behind).toBe(false);
    expect(p.gripX).toBeCloseTo(90, 5);
    const holding = snap({ aimAngle: -Math.PI / 2, weaponAngle: 0 }, true)!;
    expect(holding.behind).toBe(true);
    expect(holding.aim).toBeCloseTo(-Math.PI / 2, 5);
  });

  it('双手武器在握柄后方有副手；蓄力时握柄后收', () => {
    const bow = snap({ weapons: [wpn('bow'), null], aimAngle: 0 })!;
    expect(bow.twoHanded).toBe(true);
    expect(bow.key).toBe('wpnw_bow');
    expect(bow.gripX).toBeCloseTo(110, 5);
    expect(bow.offX).toBeCloseTo(104, 5);
    expect(bow.offY).toBeCloseTo(bow.gripY, 5);

    const normal = snap({ aimAngle: 0, charging: false })!;
    const charged = snap({ aimAngle: 0, charging: true })!;
    expect(charged.gripX).toBeCloseTo(normal.gripX - 2, 5);
  });

  it('挥砍动画中叠加挥砍弧度并让握柄前探', () => {
    const idle = snap({ aimAngle: 0, anim: { name: 'idle', frame: 0, t: 0, done: false } })!;
    expect(idle.swinging).toBe(false);
    expect(idle.rotation).toBeCloseTo(0, 5);
    const early = snap({ aimAngle: 0, anim: { name: 'attack', frame: 0, t: 0.02, done: false } })!;
    expect(early.swinging).toBe(true);
    expect(early.rotation).toBeLessThan(0); // progress 0.12 → 负向偏移
    const mid = snap({ aimAngle: 0, anim: { name: 'attack', frame: 1, t: 0.15, done: false } })!;
    expect(mid.swinging).toBe(true);
    expect(mid.rotation).toBeGreaterThan(0); // progress 0.9 → 正向偏移
    expect(mid.gripX).toBeGreaterThan(idle.gripX); // 前探
  });
});
