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

  // 无头软件渲染帧率波动时游戏内时间会慢于墙钟时间：改为轮询等待条件成立
  const until = async (pred, timeoutMs = 6000) => {
    const end = Date.now() + timeoutMs;
    let v = await info(page);
    while (!pred(v) && Date.now() < end) {
      await page.wait(120);
      v = await info(page);
    }
    return v;
  };
  const shopReady = (v) => v.state === 'shop';
  // 传送后要等游戏循环重新计算焦点（无头软件渲染下帧可能比墙钟慢很多），否则按 E 时还没有可交互目标
  const focusIs = (text) =>
    page.eval(`(() => { const f = window.__abyss.world.focus; return !!f && String(f.prompt || '').includes(${JSON.stringify(text)}); })()`);
  const waitFocus = async (text, timeoutMs = 4000) => {
    const end = Date.now() + timeoutMs;
    while (Date.now() < end) {
      if (await focusIs(text)) return true;
      await page.wait(100);
    }
    return false;
  };
  const pressUntil = async (key, pred, timeoutMs = 4000) => {
    const end = Date.now() + timeoutMs;
    let v = await info(page);
    while (!pred(v) && Date.now() < end) {
      await page.press(key);
      await page.wait(200);
      v = await info(page);
    }
    return v;
  };

  // 宝箱：优先选普通宝箱房（type === 2）里的箱子，避免随机选中隐藏房的宝箱
  await page.eval(
    `(() => {
      const w = window.__abyss.world;
      const room = w.dungeon.rooms.find((r) => r.type === 2);
      const want = room ? w.floor + '-' + room.id : null;
      const c = (want && w.interactables.find((i) => 'opened' in i && i.uid === want)) || w.interactables.find((i) => 'opened' in i);
      w.player.reset(c.x + 10, c.y + 4);
    })()`,
  );
  await waitFocus('开启宝箱');
  const before = await info(page);
  for (let i = 0; i < 3; i++) {
    await page.press('KeyE');
    await page.wait(200);
    if (await page.eval(`(() => window.__abyss.world.stats.chestsOpened > 0)()`)) break;
  }
  // 等待箱子打开、掉落物全部吸附拾取（金币与道具都要飞向玩家后才结算）
  for (let i = 0; i < 60; i++) {
    await page.wait(120);
    s = await info(page);
    const settled = await page.eval(`(() => { const w = window.__abyss.world; return w.pickups.length === 0 && w.stats.chestsOpened > 0; })()`);
    if (settled) {
      s = await info(page);
      if (s.gold > before.gold) break;
    }
  }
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
  await waitFocus('购买');
  s = await pressUntil('KeyE', shopReady, 4000);
  assert(s.state === 'shop', '按 E 应打开商店界面');
  await page.screenshot('/tmp/e2e-shop.png');
  await page.click(...buyBtn(0));
  await page.wait(300);
  s = await info(page);
  assert(s.gold === 0 && s.bag === 0 && s.state === 'shop', '金币不足时不应买到东西');
  await page.press('Escape');
  await until((v) => v.state === 'playing', 3000);
  assert((await info(page)).state === 'playing', 'Esc 应关闭商店界面');

  await goShop(500, 'item');
  await waitFocus('购买');
  const b2 = await info(page);
  s = await pressUntil('KeyE', shopReady, 4000);
  assert(s.state === 'shop', '按 E 应打开商店界面');
  await page.click(...buyBtn(2)); // 第 3 行是第一件被动道具
  s = await until((v) => v.gold < b2.gold && v.items !== b2.items, 3000);
  assert(s.gold < b2.gold && s.items !== b2.items, '购买道具应扣金币并获得道具');

  // 出售：切到「出售」标签（逻辑 250,50 → 屏幕 500,100），把刚买的道具卖回商店
  await page.click(500, 100);
  await page.wait(350);
  await page.screenshot('/tmp/e2e-shop-sell.png');
  const beforeSell = await info(page);
  await page.click(...buyBtn(0)); // 出售列表第一行（刚买的道具）
  s = await until((v) => v.gold > beforeSell.gold && v.items !== beforeSell.items, 3000);
  assert(s.gold > beforeSell.gold, '出售道具应获得金币');
  assert(s.items !== beforeSell.items, '出售道具应减少持有层数');
  assert(s.state === 'shop', '出售后应仍停留在商店界面');
  await page.press('Escape');
  s = await until((v) => v.state === 'playing', 3000);
  assert(s.state === 'playing', 'Esc 应关闭商店界面');
  console.log('misc ok：金币', s.gold, '道具', s.items);
};
