/**
 * 触摸操作（844×390 视口）：虚拟摇杆移动、攻击按钮、暂停按钮。需要以 --mobile --size 844x390 运行。
 */
import { assert, info, waitReady } from './helpers.mjs';

export default async (page) => {
  await page.wait(700);
  await waitReady(page);
  const start = await info(page);

  // 按住攻击按钮
  await page.eval(`(() => { window.__atk = 0; window.__abyss.world.events.on('player:attack', () => window.__atk++); })()`);
  // 画布 640×360 以 1 倍显示，在 844×390 视口里居中：偏移 (102, 15)。攻击按钮逻辑坐标 (594, 300)
  await page.touchStart(696, 315);
  await page.wait(900);
  const a = await page.eval('({ isTouch: window.__abyss.input.isTouch, attack: window.__abyss.input.state.attack, attacks: window.__atk })');
  assert(a.isTouch && a.attack && a.attacks >= 1, '攻击按钮应持续攻击');
  await page.touchEnd();
  await page.wait(100);

  // 摇杆向右推
  await page.touchStart(200, 250);
  await page.wait(100);
  await page.touchMove(250, 250);
  await page.wait(800);
  const moved = await info(page);
  assert(moved.x > start.x + 20, '摇杆向右推应让玩家向右移动');
  await page.touchEnd();
  await page.wait(100);

  // 右上角暂停
  await page.touchStart(720, 31); // 暂停按钮逻辑坐标 (618, 16)
  await page.wait(120);
  await page.touchEnd();
  await page.wait(250);
  assert((await info(page)).state === 'paused', '暂停按钮应暂停游戏');
  console.log('touch ok：移动', start.x, '→', moved.x, '攻击次数', a.attacks);
};
