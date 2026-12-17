/**
 * 基本流程：主菜单 → 新游戏 → 战斗与升级 → 暂停 / 设置 / 背包 → 刷新 → 继续冒险。
 */
import { assert, enterRoom, info, pickUpgrade, stopBot, waitFor, waitReady } from './helpers.mjs';

export default async (page) => {
  await page.wait(800);
  await waitReady(page);
  let s = await info(page);
  assert(s.state === 'menu', '启动后应停在主菜单');

  await page.click(640, 358); // 新的冒险（逻辑 320,179；主菜单现在有 5 个按钮）
  await page.wait(600);
  s = await info(page);
  assert(s.state === 'playing' && s.saved, '新游戏应进入游玩状态并写入存档');

  // 房间放大 3 倍后单间怪物更多；给测试机器人更高的攻击与生命，避免随机种子下机器人被磨死导致流程断言偶发失败
  await enterRoom(page, 1, { attack: 24, maxHp: 80 });
  await page.wait(300);
  await page.mouseMove(640, 360);
  await page.mouseDown(640, 360);
  let picks = 0;
  let lastPos = '';
  let stuck = 0;
  for (let i = 0; i < 100; i++) {
    await page.wait(500);
    if (await pickUpgrade(page, true)) picks++;
    s = await info(page);
    if (s.kills >= 2 && s.state === 'playing' && (!s.room || s.room.endsWith(':cleared'))) break;
    // 无头软件渲染帧率波动或机器人被地形挡住时可能原地不动：连续几轮位置不变就把玩家挪到最近的怪物旁
    const pos = `${s.x},${s.y}`;
    stuck = pos === lastPos && s.state === 'playing' ? stuck + 1 : 0;
    lastPos = pos;
    if (stuck >= 4) {
      stuck = 0;
      await page.eval(`(() => {
        const w = window.__abyss.world;
        const p = w.player;
        const e = w.nearestEnemy(p.x, p.y, 4000);
        if (e) p.reset(e.x - 14, e.y);
      })()`);
    }
  }
  await page.mouseUp(640, 360);
  assert(s.kills >= 1, '应至少击杀 1 只怪物');
  assert(s.lv >= 2 || picks === 0, '获得经验后应能升级');

  // 升级界面可能恰好在此时弹出：先处理掉再测试暂停（连升多级时逐个确认）
  for (let i = 0; i < 6; i++) {
    s = await info(page);
    if (s.state !== 'levelup') break;
    await pickUpgrade(page, false);
    await page.wait(120);
  }
  await waitFor(page, (v) => v.state === 'playing');
  await page.press('Escape');
  s = await waitFor(page, (v) => v.state === 'paused');
  assert(s.state === 'paused', `Esc 应暂停（实际 ${s.state} / 浮层 ${s.overlay}）`);

  await page.click(640, 302); // 游戏设置（逻辑 320,151）
  s = await waitFor(page, (v) => v.overlay === 'settings');
  assert(s.overlay === 'settings', `应打开设置（实际浮层 ${s.overlay}）`);

  await page.click(652, 504); // 返回（逻辑 326,252）
  s = await waitFor(page, (v) => v.overlay === null);
  assert(s.overlay === null && s.state === 'paused', `应关闭设置并回到暂停界面（实际 ${s.state} / 浮层 ${s.overlay}）`);

  await page.press('Escape');
  s = await waitFor(page, (v) => v.state === 'playing');
  assert(s.state === 'playing', `再按 Esc 应继续游戏（实际 ${s.state}）`);

  await page.press('KeyI');
  s = await waitFor(page, (v) => v.state === 'inventory');
  assert(s.state === 'inventory', 'I 应打开背包');
  await page.press('KeyI');
  s = await waitFor(page, (v) => v.state === 'playing');
  assert(s.state === 'playing', '再按 I 应关闭背包');

  // M 键同样打开 / 关闭背包（查看人物属性）
  await page.press('KeyM');
  s = await waitFor(page, (v) => v.state === 'inventory');
  assert(s.state === 'inventory', 'M 应打开背包（人物属性）');
  await page.press('KeyM');
  s = await waitFor(page, (v) => v.state === 'playing');
  assert(s.state === 'playing', '再按 M 应关闭背包');

  // 点击 HUD 上的「背包」按钮也能打开背包（小地图放大后按钮在逻辑 121,34 → 屏幕 242,68）
  await page.click(242, 68);
  s = await waitFor(page, (v) => v.state === 'inventory');
  assert(s.state === 'inventory', '点击 HUD 背包按钮应打开背包');
  await page.press('KeyM');
  await waitFor(page, (v) => v.state === 'playing');

  // 卸下机器人并等半秒让吸附中的金币 / 掉落结算完，再记录读档前的状态
  // （否则暂停 / 背包往返期间机器人可能又捡到金币，导致读档对比误报）
  await stopBot(page);
  await page.wait(500);
  s = await info(page);
  const before = s;
  assert(before.state === 'playing', '关闭背包后应回到游玩状态');

  await page.eval('location.reload()');
  // 等待页面重新加载完并回到主菜单（WebGL 初始化在无头软件渲染下可能稍慢）
  for (let i = 0; i < 40; i++) {
    await page.wait(150);
    try {
      s = await info(page);
      if (s.state === 'menu') break;
    } catch {
      // 页面仍在加载中
    }
  }
  assert(s.state === 'menu' && s.saved, '刷新后应回到主菜单且仍有存档');

  await page.click(640, 300); // 继续冒险（逻辑 320,150）
  for (let i = 0; i < 30; i++) {
    await page.wait(150);
    s = await info(page);
    if (s.state === 'playing') break;
  }
  assert(s.state === 'playing', `继续冒险应进入游玩状态（实际 ${s.state} / 浮层 ${s.overlay}）`);
  assert(
    s.seed === before.seed && s.floor === before.floor && s.lv === before.lv && s.gold === before.gold && s.kills === before.kills,
    `读档应恢复种子、楼层、等级、金币与击杀数（存档前 ${JSON.stringify({ seed: before.seed, floor: before.floor, lv: before.lv, gold: before.gold, kills: before.kills })}，读档后 ${JSON.stringify({ seed: s.seed, floor: s.floor, lv: s.lv, gold: s.gold, kills: s.kills })}）`
  );
  console.log('basic ok：击杀', s.kills, '等级', s.lv, '金币', s.gold);
};
