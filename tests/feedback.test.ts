/**
 * 战斗反馈分级（第 7 批）的单元测试：伤害类型 → 爆点 / 圆环 / 音效 / 顿帧 / 飘字颜色，连击累加，击杀反馈。
 */
import { describe, expect, it } from 'vitest';
import { CombatSystem } from '../src/combat/CombatSystem';
import { DAMAGE_TEXT_COLORS, DamageSystem } from '../src/combat/DamageSystem';
import { WeaponSystem } from '../src/combat/WeaponSystem';
import { COMBO_WINDOW, HIT_INVULN } from '../src/core/contracts';
import { hurtFlashColor, hurtRing, invulnBlinkAlpha, INVULN_BLINK_ALPHA, PLAYER_HURT_FLASH } from '../src/renderer/feedback';
import { ENEMY_DEFS } from '../src/data/enemies';
import { makeEnemy, makePlayer, makeWorld, wire } from './helpers/fakeWorld';

function setup() {
  const world = makeWorld();
  const damage = new DamageSystem(world);
  const combat = new CombatSystem(world);
  const weapons = new WeaponSystem(world);
  wire(world, { damage, combat, weapons, level: { addXp() {}, pending: () => 0, generateChoices: () => [], applyChoice() {}, levelOf: () => 0 } });
  return { world, damage };
}

describe('战斗反馈分级', () => {
  it('持续伤害不触发顿帧、不播打击音、不累加连击，飘字按元素配色', () => {
    const { world, damage } = setup();
    let hitstops = 0;
    world.events.on('fx:hitstop', () => hitstops++);
    const e = makeEnemy(1, 0, 0);
    damage.damageEnemy(e, 5, { kind: 'dot', status: 'burn' });
    expect(hitstops).toBe(0);
    expect(world.calls.audio).not.toContain('hit');
    expect(world.calls.audio).not.toContain('crit');
    expect(world.player.combo).toBe(0);
    expect(world.player.comboTimer).toBe(0);
    expect(world.logs.texts[0].color).toBe(DAMAGE_TEXT_COLORS.burn);
    expect(world.logs.texts[0].big).toBe(false);
    expect(world.logs.bursts.map((b) => b.kind)).toEqual(['ember']);
    // 中毒：绿色飘字 + poison 粒子，同样不顿帧、不加连击
    damage.damageEnemy(e, 5, { kind: 'dot', status: 'poison' });
    expect(world.logs.texts[1].color).toBe(DAMAGE_TEXT_COLORS.poison);
    expect(world.logs.bursts[1].kind).toBe('poison');
    expect(hitstops).toBe(0);
    expect(world.player.combo).toBe(0);
  });

  it('近战命中：命中爆点 + 打击音 + 30ms 顿帧 + 红色飘字，并累加连击与最高连击', () => {
    const { world, damage } = setup();
    const stops: number[] = [];
    world.events.on('fx:hitstop', (e) => stops.push(e.duration));
    const e = makeEnemy(1, 0, 0);
    damage.damageEnemy(e, 5, { kind: 'melee' });
    expect(world.calls.audio).toEqual(['hit']);
    expect(stops).toEqual([0.03]);
    // 史莱姆：先溅出绿色黏液（按敌人类型的命中粒子），再叠加通用命中爆点
    expect(world.logs.bursts).toEqual([
      { kind: 'goo', x: 0, y: 0 },
      { kind: 'hit', x: 0, y: 0 },
    ]);
    expect(world.logs.texts[0]).toMatchObject({ color: DAMAGE_TEXT_COLORS.normal, big: false });
    expect(world.player.combo).toBe(1);
    expect(world.player.comboTimer).toBe(COMBO_WINDOW);
    expect(world.player.maxCombo).toBe(1);
    // 弹道命中：顿帧更短（20ms），连击 +1
    damage.damageEnemy(e, 5, { kind: 'projectile' });
    expect(stops).toEqual([0.03, 0.02]);
    expect(world.player.combo).toBe(2);
    expect(world.player.maxCombo).toBe(2);
  });

  it('暴击覆盖为暴击反馈：crit 音效、60ms 顿帧、暴击爆点与圆环、大字橙金', () => {
    const { world, damage } = setup();
    const stops: number[] = [];
    world.events.on('fx:hitstop', (e) => stops.push(e.duration));
    const e = makeEnemy(1, 0, 0);
    damage.damageEnemy(e, 5, { kind: 'melee', crit: true });
    expect(world.calls.audio).toEqual(['crit']);
    expect(stops).toEqual([0.06]);
    expect(world.logs.bursts.map((b) => b.kind)).toEqual(['goo', 'crit']);
    expect(world.logs.rings.length).toBe(1);
    expect(world.logs.texts[0]).toMatchObject({ color: DAMAGE_TEXT_COLORS.crit, big: true });
    expect(world.player.combo).toBe(1);
  });

  it('范围 / 反伤 / 召唤：不同飘字颜色与顿帧档位', () => {
    const { world, damage } = setup();
    const stops: number[] = [];
    world.events.on('fx:hitstop', (e) => stops.push(e.duration));
    const e = makeEnemy(1, 0, 0);
    damage.damageEnemy(e, 5, { kind: 'aoe' });
    expect(world.logs.texts[0].color).toBe(DAMAGE_TEXT_COLORS.aoe);
    expect(world.logs.rings.length).toBe(1);
    expect(world.logs.bursts.map((b) => b.kind)).toEqual(['goo', 'spark']);
    expect(stops).toEqual([0.05]);
    // 反伤：淡紫飘字、不播打击音、不顿帧
    const audioBefore = world.calls.audio.length;
    damage.damageEnemy(e, 5, { kind: 'thorns' });
    expect(world.logs.texts[1].color).toBe(DAMAGE_TEXT_COLORS.thorns);
    expect(world.calls.audio.length).toBe(audioBefore);
    expect(stops).toEqual([0.05]);
    // 召唤物：青绿飘字 + magic 爆点、不顿帧
    damage.damageEnemy(e, 5, { kind: 'summon' });
    expect(world.logs.texts[2].color).toBe(DAMAGE_TEXT_COLORS.summon);
    expect(world.logs.bursts[world.logs.bursts.length - 1].kind).toBe('magic');
    expect(stops).toEqual([0.05]);
  });

  it('按敌人类型的命中粒子：黏液→goo、骷髅→bone、幽灵→wisp、弓手 / 守卫→blood；持续伤害不触发', () => {
    const { world, damage } = setup();
    const cases: [keyof typeof ENEMY_DEFS, string][] = [
      ['slime', 'goo'],
      ['skeleton', 'bone'],
      ['ghost', 'wisp'],
      ['archer', 'blood'],
      ['guard', 'blood'],
    ];
    for (const [defId, kind] of cases) {
      world.logs.bursts.length = 0;
      const e = makeEnemy(1, 0, 0, { def: ENEMY_DEFS[defId] });
      damage.damageEnemy(e, 1, { kind: 'melee' });
      expect(world.logs.bursts.map((b) => b.kind), defId).toEqual([kind, 'hit']);
    }
    // 持续伤害不触发类型粒子
    world.logs.bursts.length = 0;
    const sk = makeEnemy(2, 0, 0, { def: ENEMY_DEFS.skeleton });
    damage.damageEnemy(sk, 1, { kind: 'dot', status: 'burn' });
    expect(world.logs.bursts.map((b) => b.kind)).toEqual(['ember']);
  });

  it('精英击杀：金色大环 + 暴击爆点 + 弹提示；普通击杀不弹提示', () => {
    const { world, damage } = setup();
    const toasts: string[] = [];
    world.events.on('ui:toast', (e) => toasts.push(e.text));
    const normal = makeEnemy(1, 0, 0, { hp: 5 });
    damage.damageEnemy(normal, 10, { kind: 'melee' });
    expect(toasts).toEqual([]);
    expect(world.logs.rings[world.logs.rings.length - 1]).toMatchObject({ radius: 14, color: '#b07cf0' });
    const elite = makeEnemy(2, 0, 0, { hp: 5, elite: true });
    damage.damageEnemy(elite, 10, { kind: 'melee' });
    expect(toasts).toEqual(['精英击杀']);
    expect(world.logs.rings[world.logs.rings.length - 1]).toMatchObject({ radius: 20, color: '#ffd24a' });
    expect(world.logs.bursts.some((b) => b.kind === 'crit')).toBe(true);
  });
});

describe('无敌 / 受击表现规则（renderer/feedback.ts）', () => {
  it('无敌闪烁：每 1/16 秒切换一次，无敌人与闪避中保持不透明', () => {
    const p = makePlayer({ invuln: 0.5 });
    expect(invulnBlinkAlpha(p, 0)).toBe(INVULN_BLINK_ALPHA);
    expect(invulnBlinkAlpha(p, 0.07)).toBe(1);
    expect(invulnBlinkAlpha(p, 0.13)).toBe(INVULN_BLINK_ALPHA);
    p.invuln = 0;
    expect(invulnBlinkAlpha(p, 0)).toBe(1);
    p.invuln = 0.3;
    p.dodgeTime = 0.1;
    expect(invulnBlinkAlpha(p, 0)).toBe(1);
  });

  it('刚受伤的 0.3 秒内出现脉冲环并渐隐，之后消失；闪避无敌不算刚受伤', () => {
    const p = makePlayer({ invuln: HIT_INVULN });
    const first = hurtRing(p);
    expect(first).not.toBeNull();
    const rad0 = first!.radius;
    const a0 = first!.alpha;
    expect(rad0).toBeCloseTo(9, 5);
    expect(a0).toBeCloseTo(0.7, 5);
    p.invuln = HIT_INVULN - 0.15;
    const mid = hurtRing(p);
    expect(mid).not.toBeNull();
    expect(mid!.radius).toBeGreaterThan(rad0);
    expect(mid!.alpha).toBeLessThan(a0 * 0.6);
    p.invuln = HIT_INVULN - 0.3;
    expect(hurtRing(p)).toBeNull();
    p.invuln = 0.35;
    p.dodgeTime = 0.1;
    expect(hurtRing(p)).toBeNull();
    p.invuln = 0;
    p.dodgeTime = 0;
    expect(hurtRing(p)).toBeNull();
  });

  it('受击剪影：玩家红色，其他实体白色，未闪白时无色', () => {
    expect(hurtFlashColor(true, 0.1)).toBe(PLAYER_HURT_FLASH);
    expect(hurtFlashColor(false, 0.1)).toBe('#ffffff');
    expect(hurtFlashColor(true, 0)).toBeUndefined();
    expect(hurtFlashColor(false, 0)).toBeUndefined();
  });
});
