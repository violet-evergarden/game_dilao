/**
 * 端到端测试的公共部分：通过 window.__abyss 读取游戏状态，安装自动瞄准与追击的测试机器人。
 */
export const assert = (cond, msg) => {
  if (!cond) throw new Error(`断言失败：${msg}`);
};

/** 等待页面加载完成（Game 已创建并挂到 window.__abyss）；无头软件渲染下首屏初始化可能较慢 */
export const waitReady = async (page) => {
  for (let i = 0; i < 80; i++) {
    const ok = await page.eval(`(() => !!(window.__abyss && window.__abyss.world && window.__abyss.renderer))()`).catch(() => false);
    if (ok) return;
    await page.wait(150);
  }
  throw new Error('页面未就绪：window.__abyss 不存在');
};

export const info = (page) =>
  page.eval(`(() => { const g = window.__abyss, w = g.world, p = w.player, r = w.currentRoom; const b = w.enemies.find((e) => e.boss); return { state: w.state, overlay: g.overlay, seed: w.seed, floor: w.floor, room: r ? r.id + ':' + r.type + (r.cleared ? ':cleared' : ':locked') : null, hp: p.hp + '/' + p.stats.maxHp, lv: p.level, xp: p.xp + '/' + p.xpToNext, gold: p.gold, kills: w.stats.kills, weapons: p.weapons.map((x) => (x ? x.name : '-')).join('/'), items: w.items.items.map((i) => i.id + 'x' + i.count).join(','), bag: w.items.bag.length, interact: w.interactables.map((i) => i.prompt).join(' | '), saved: !!localStorage.getItem('abyss-dungeon:save'), boss: b ? { name: b.bossDef.name, hp: Math.round(b.hp) + '/' + b.maxHp, phase: b.phase } : null, defeated: w.bossDefeated, x: Math.round(p.x), y: Math.round(p.y) }; })()`);

/** 轮询 state 直到条件满足或超时（无头软件渲染帧率波动时，替代固定等待；断言仍由调用方执行） */
export const waitFor = async (page, pred, timeoutMs = 3000, stepMs = 80) => {
  const end = Date.now() + timeoutMs;
  let v = await info(page);
  while (!pred(v) && Date.now() < end) {
    await page.wait(stepMs);
    v = await info(page);
  }
  return v;
};

/** 进入指定类型的房间，并让玩家自动瞄准、追击最近的敌人（机器人只在当前层有效，重开新局后要 stopBot）
 *  搜索半径 1200 像素：房间放大 3 倍后对角线接近 900 像素，仍用旧的 400 会看不到远处的怪而原地发呆 */
export const enterRoom = (page, type, boost = {}) =>
  page.eval(`(() => {
    const w = window.__abyss.world;
    // 优先选还没清理的战斗房间（事件房也是普通类型，但 cleared = true 且没有怪物）
    const r = w.dungeon.rooms.find((r) => r.type === ${type} && !r.cleared) || w.dungeon.rooms.find((r) => r.type === ${type});
    const pt = w.dungeon.randomFloorPoint(r, w.rng, 4) || { x: r.centerX, y: r.centerY };
    w.player.reset(pt.x, pt.y);
    ${boost.maxHp ? `w.player.base.maxHp = ${boost.maxHp}; w.player.stats.maxHp = ${boost.maxHp}; w.player.hp = ${boost.maxHp};` : ''}
    ${boost.attack ? `w.player.base.attack = ${boost.attack}; w.player.stats.attack = ${boost.attack};` : ''}
    if (!window.__origPoll) window.__origPoll = w.input.poll.bind(w.input);
    w.input.poll = () => {
      window.__origPoll();
      w.input.isTouchFlag = true; w.input.state.aimMode = 'auto';
      const p = w.player; const e = w.nearestEnemy(p.x, p.y, 1200); const s = w.input.state;
      if (e) { const dx = e.x - p.x, dy = e.y - p.y, d = Math.hypot(dx, dy); s.moveX = d > 18 ? dx / d : 0; s.moveY = d > 18 ? dy / d : 0; }
      else { s.moveX = 0; s.moveY = 0; }
    };
  })()`);

/** 卸下测试机器人，恢复原始输入处理（开新局后必须调用，否则上一局装的机器人会继续驱动玩家） */
export const stopBot = (page) =>
  page.eval(`(() => { const w = window.__abyss.world; if (window.__origPoll) { w.input.poll = window.__origPoll; window.__origPoll = null; } })()`);

/** 升级界面出现时点中间那张卡；返回是否点过 */
/**
 * 升级三选一：先点中间的卡片选中，再点「确认选择」按钮（两步确认，防止误触）。
 * 卡片中心逻辑 (320, 161) → 屏幕 (640, 322)；确认按钮中心逻辑 (320, 265) → 屏幕 (640, 530)。
 */
export const pickUpgrade = async (page, down) => {
  const s = await info(page);
  if (s.state !== 'levelup') return false;
  if (down) await page.mouseUp(640, 360);
  await page.click(640, 322);
  await page.wait(120);
  await page.click(640, 530);
  await page.wait(150);
  if (down) await page.mouseDown(640, 360);
  return true;
};
