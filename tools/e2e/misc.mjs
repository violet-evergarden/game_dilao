/**
 * 死亡重开、开宝箱、商店购买。
 */
import { assert, enterRoom, info, stopBot, waitReady } from './helpers.mjs';

export default async (page) => {
  await page.wait(600);
  await waitReady(page);

  // 死亡 → 结算 → 再来一局
  await enterRoom(page, 1);
  await page.eval('window.__abyss.world.player.hp = 1');
  let s;
  for (let i = 0; i < 40; i++) {
    await page.wait(500);
    s = await info(page);
    if (s.state === 'dead') break;
  }
  assert(s.state === 'dead' && !s.saved, '生命归零应进入失败界面并清除存档');
  const oldSeed = s.seed;
  await page.click(640, 478); // 再来一局（逻辑 320,239）
  await page.wait(500);
  s = await info(page);
  assert(s.state === 'playing' && s.seed !== oldSeed && s.hp === '12/12', '再来一局应开一局新游戏');
  await stopBot(page);

  // 宝箱
  await page.eval(`(() => { const w = window.__abyss.world; const c = w.interactables.find((i) => 'opened' in i); w.player.reset(c.x + 10, c.y + 4); })()`);
  await page.wait(250);
  const before = await info(page);
  await page.press('KeyE');
  await page.wait(1500);
  s = await info(page);
  assert(s.gold > before.gold, '开宝箱应获得金币');
  assert(s.items !== '' || s.weapons !== before.weapons || s.bag > before.bag, '开宝箱应获得道具或装备');

  // 商店：按 E 打开商店界面；金币不足时买不了；金币足够时买道具
  const goShop = (gold, kind) =>
    page.eval(`(() => {
      const w = window.__abyss.world;
      w.items.items.length = 0; // 清空道具，避免货架上的道具已经满层
      w.player.gold = ${gold};
      const st = w.interactables.find((i) => 'entry' in i && i.entry.kind === '${kind}');
      w.player.reset(st.x, st.y + 12);
    })()`);
  // 商店界面里第 row 行"购买"按钮的屏幕坐标（逻辑 (481, 101 + 42*row)，2 倍显示）
  const buyBtn = (row) => [962, (101 + 42 * row) * 2];

  await goShop(0, 'equipment');
  await page.wait(250);
  await page.press('KeyE');
  await page.wait(350);
  s = await info(page);
  assert(s.state === 'shop', '按 E 应打开商店界面');
  await page.screenshot('/tmp/e2e-shop.png');
  await page.click(...buyBtn(0));
  await page.wait(300);
  s = await info(page);
  assert(s.gold === 0 && s.bag === 0 && s.state === 'shop', '金币不足时不应买到东西');
  await page.press('Escape');
  await page.wait(250);
  assert((await info(page)).state === 'playing', 'Esc 应关闭商店界面');

  await goShop(500, 'item');
  await page.wait(250);
  const b2 = await info(page);
  await page.press('KeyE');
  await page.wait(350);
  assert((await info(page)).state === 'shop', '按 E 应打开商店界面');
  await page.click(...buyBtn(2)); // 第 3 行是第一件被动道具
  await page.wait(400);
  s = await info(page);
  assert(s.gold < b2.gold && s.items !== b2.items, '购买道具应扣金币并获得道具');

  // 出售：切到「出售」标签（逻辑 250,50 → 屏幕 500,100），把刚买的道具卖回商店
  await page.click(500, 100);
  await page.wait(350);
  await page.screenshot('/tmp/e2e-shop-sell.png');
  const beforeSell = await info(page);
  await page.click(...buyBtn(0)); // 出售列表第一行（刚买的道具）
  await page.wait(400);
  s = await info(page);
  assert(s.gold > beforeSell.gold, '出售道具应获得金币');
  assert(s.items !== beforeSell.items, '出售道具应减少持有层数');
  assert(s.state === 'shop', '出售后应仍停留在商店界面');
  await page.press('Escape');
  await page.wait(250);
  assert((await info(page)).state === 'playing', 'Esc 应关闭商店界面');
  console.log('misc ok：金币', s.gold, '道具', s.items);
};
