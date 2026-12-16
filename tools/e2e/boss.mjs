/**
 * Boss 与通关流程：三层 Boss 战 → 宝箱与传送门 → 换层 → 第三层传送门 → 胜利界面。
 */
import { assert, enterRoom, info, pickUpgrade, stopBot, waitReady } from './helpers.mjs';

export default async (page) => {
  await page.wait(600);
  await waitReady(page);
  for (let floor = 1; floor <= 3; floor++) {
    await enterRoom(page, 5, { maxHp: 500, attack: 60 });
    await page.wait(400);
    let s = await info(page);
    assert(s.room && s.room.endsWith(':locked') && s.boss, `第 ${floor} 层应进入上锁的 Boss 房`);
    assert(s.boss.name === ['史莱姆王', '骸骨领主', '深渊之主'][floor - 1], 'Boss 名称应与楼层对应');

    await page.mouseMove(640, 360);
    await page.mouseDown(640, 360);
    for (let i = 0; i < 80; i++) {
      await page.wait(500);
      await pickUpgrade(page, true);
      s = await info(page);
      if (s.defeated) break;
    }
    await page.mouseUp(640, 360);
    await stopBot(page); // 卸下自动追击机器人，避免它把玩家从传送门上带走
    assert(s.defeated, `第 ${floor} 层 Boss 应被击败`);
    assert(s.interact.includes(floor < 3 ? `前往第 ${floor + 1} 层` : '离开深渊'), '应出现传送门');

    await page.eval(`(() => { const w = window.__abyss.world; const portal = w.interactables.find((i) => 'targetFloor' in i); w.player.reset(portal.x, portal.y); })()`);
    await page.wait(200);
    await page.press('KeyE');
    // 换层有淡出淡入，并在首帧构建新楼层分块纹理（无头软件渲染下首帧略慢）：轮询等待目标状态
    const targetFloor = floor + 1;
    for (let i = 0; i < 40; i++) {
      await page.wait(250);
      s = await info(page);
      if (floor < 3 ? s.state === 'playing' && s.floor === targetFloor : s.state === 'victory') break;
    }
    if (floor < 3) assert(s.state === 'playing' && s.floor === floor + 1, `应进入第 ${floor + 1} 层（实际 ${s.state} / 第 ${s.floor} 层）`);
    else assert(s.state === 'victory', `第三层传送门应通向胜利界面（实际 ${s.state}）`);
  }
  const best = await page.eval('localStorage.getItem("abyss-dungeon:best")');
  const save = await page.eval('localStorage.getItem("abyss-dungeon:save")');
  assert(best && JSON.parse(best).victory === true, '应写入通关的最佳纪录');
  assert(save === null, '通关后应清除存档');
  console.log('boss ok：三层通关，最佳纪录', best);
};
