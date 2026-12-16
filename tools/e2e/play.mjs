/**
 * 自动通关（较慢，默认不跑）：用寻路机器人在真实碰撞规则下从第 1 层打到通关。
 *
 * 机器人用 BFS 在瓦片地图上寻路、按住方向移动、自动瞄准攻击、点升级选项、进传送门，
 * 期间不修改移动、碰撞与攻击规则（只提高生命与攻击力以缩短战斗时间）。
 * 用来检查"穿门进房被锁住""某间房清不掉"之类的卡关问题。
 *
 * 用法：node tools/e2e.mjs play        （可用环境变量 SEED=3 指定种子，ITER=420 指定轮数上限）
 */
import { assert } from './helpers.mjs';

export default async (page) => {
  const seed = Number(process.env.SEED || 1);
  await page.wait(500);
  await page.eval(`(() => {
    const g = window.__abyss, w = g.world, d = w.dungeon;
    window.__bot = { path: [], goal: '', log: [], lastGoalAt: 0, stuckT: 0, lastX: 0, lastY: 0, finished: false, ticks: 0 };
    // 提高生存与清怪速度，但移动、碰撞、寻路、攻击全是真实规则
    w.player.base.maxHp = 400; w.player.stats.maxHp = 400; w.player.hp = 400;
    w.player.base.attack = 60; w.player.stats.attack = 60;
    if (!window.__origPoll) window.__origPoll = w.input.poll.bind(w.input);
    const TILE = 16;
    const tileOf = (v) => Math.floor(v / TILE);
    function bfs(sx, sy, tx, ty, allowGoalSolid) {
      const map = w.dungeon.tileMap, W = map.width, H = map.height;
      if (tx < 0 || ty < 0 || tx >= W || ty >= H) return null;
      if (!allowGoalSolid && map.isSolid(tx, ty)) {
        // 目标不可走：找它周围最近的可走格
        let best = null, bd = 1e9;
        for (const [dx, dy] of [[0,1],[0,-1],[1,0],[-1,0],[1,1],[-1,-1],[1,-1],[-1,1]]) {
          if (map.isSolid(tx+dx, ty+dy)) continue;
          const dd = Math.abs(tx+dx-sx)+Math.abs(ty+dy-sy);
          if (dd < bd) { bd = dd; best = [tx+dx, ty+dy]; }
        }
        if (!best) return null;
        tx = best[0]; ty = best[1];
      }
      const prev = new Int32Array(W * H).fill(-1);
      const q = new Int32Array(W * H); let qh = 0, qt = 0;
      const s = sy * W + sx, t = ty * W + tx;
      q[qt++] = s; prev[s] = s;
      while (qh < qt) {
        const c = q[qh++];
        if (c === t) break;
        const cx = c % W, cy = (c - cx) / W;
        for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
          const nx = cx + dx, ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
          const ni = ny * W + nx;
          if (prev[ni] !== -1) continue;
          const solid = map.isSolid(nx, ny);
          if (solid && ni !== t) continue;
          prev[ni] = c; q[qt++] = ni;
        }
      }
      if (prev[t] === -1) return null;
      const path = []; let cur = t;
      while (cur !== s) { path.push(cur); cur = prev[cur]; }
      path.reverse();
      return path;
    }
    function setMove(nx, ny) {
      let dx = nx - w.player.x, dy = ny - w.player.y; const d = Math.hypot(dx, dy);
      if (d < 0.001) { w.input.state.moveX = 0; w.input.state.moveY = 0; return; }
      w.input.state.moveX = dx / d; w.input.state.moveY = dy / d;
    }
    w.input.poll = () => {
      window.__origPoll();
      const b = window.__bot;
      const s = w.input.state;
      w.input.isTouchFlag = true; s.aimMode = 'auto';
      b.ticks++;
      if (w.state === 'levelup') {
        const ch = w.level.generateChoices(1);
        if (ch.length) w.level.applyChoice(ch[0].id);
        if (w.level.pending() <= 0) w.state = 'playing';
        s.moveX = 0; s.moveY = 0; s.attack = false;
        return;
      }
      if (w.state !== 'playing') { s.moveX = 0; s.moveY = 0; s.attack = false; return; }
      const p = w.player;
      const curRoom = w.currentRoom;
      const roomEnemies = w.enemies.filter((e) => e.alive && e.state !== 'dead' && curRoom && e.roomId === curRoom.id);
      // 1. 当前房间有敌人：靠近最近的敌人并攻击
      if (roomEnemies.length) {
        let best = null, bd = 1e9;
        for (const e of roomEnemies) { const dd = Math.hypot(e.x - p.x, e.y - p.y); if (dd < bd) { bd = dd; best = e; } }
        b.goal = 'fight:' + best.def.id;
        const dist = bd;
        if (dist > 12) {
          // 用 BFS 走到敌人附近（应对环形坑、石柱）
          const key = b.goal;
          if (b.lastGoalKey !== key || !b.path || !b.path.length || b.ticks % 30 === 0) {
            b.lastGoalKey = key;
            b.path = bfs(tileOf(p.x), tileOf(p.y), tileOf(best.x), tileOf(best.y), false) || [];
          }
          // 如果直线距离很近且无遮挡直接走
          if (dist < 28 && w.collision.lineOfSight(p.x, p.y, best.x, best.y)) { setMove(best.x, best.y); }
          else {
            while (b.path.length && Math.hypot((b.path[0] % w.dungeon.width + 0.5) * TILE - p.x, (Math.floor(b.path[0] / w.dungeon.width) + 0.5) * TILE - p.y) < 5) b.path.shift();
            if (b.path.length) { const n = b.path[0]; setMove((n % w.dungeon.width + 0.5) * TILE, (Math.floor(n / w.dungeon.width) + 0.5) * TILE); }
            else setMove(best.x, best.y);
          }
        } else { s.moveX = 0; s.moveY = 0; }
        s.attack = true;
        return;
      }
      // 2. 有交互焦点（传送门）就交互
      if (w.focus && w.focus.prompt && (w.focus.prompt.includes('层') || w.focus.prompt.includes('深渊'))) {
        w.focus.interact(w); s.moveX = 0; s.moveY = 0; s.attack = false; return;
      }
      // 3. 选目标：最近的未清理普通 / 精英房 → 最后才是 Boss 房 → 传送门
      const rooms = w.dungeon.rooms;
      let target = null, bestD = 1e9;
      for (const r of rooms) {
        if (r.type !== 1 && r.type !== 3) continue;
        if (r.cleared) continue;
        const dd = Math.hypot(r.centerX - p.x, r.centerY - p.y);
        if (dd < bestD) { bestD = dd; target = r; }
      }
      if (!target) target = w.dungeon.bossRoom;
      let goalX, goalY, goalKey;
      if (target && !target.cleared) { goalX = target.centerX; goalY = target.centerY; goalKey = 'room:' + target.id; }
      else {
        const portal = w.interactables.find((i) => 'targetFloor' in i);
        if (portal) { goalX = portal.x; goalY = portal.y; goalKey = 'portal'; }
      }
      if (goalKey) {
        b.goal = goalKey;
        if (b.lastGoalKey !== goalKey || !b.path || !b.path.length || b.ticks % 30 === 0) {
          b.lastGoalKey = goalKey;
          b.path = bfs(tileOf(p.x), tileOf(p.y), tileOf(goalX), tileOf(goalY), true) || [];
        }
        while (b.path.length && Math.hypot((b.path[0] % w.dungeon.width + 0.5) * TILE - p.x, (Math.floor(b.path[0] / w.dungeon.width) + 0.5) * TILE - p.y) < 5) b.path.shift();
        if (goalKey === 'portal' && Math.hypot(goalX - p.x, goalY - p.y) < 20) { s.moveX = 0; s.moveY = 0; }
        else if (b.path.length) { const n = b.path[0]; setMove((n % w.dungeon.width + 0.5) * TILE, (Math.floor(n / w.dungeon.width) + 0.5) * TILE); }
        else setMove(goalX, goalY);
      }
      s.attack = false;
    };
  })()`);
  const ITER = Number(process.env.ITER || 420);
  for (let i = 0; i < ITER; i++) {
    await page.wait(500);
    const s = await page.eval(`(() => { const g = window.__abyss, w = g.world, p = w.player, b = window.__bot, r = w.currentRoom; const bad = w.collision.blockedAt(p.x, p.y, p.hw, p.hh); return { state: w.state, floor: w.floor, room: r ? r.id + ':' + r.type + (r.cleared ? 'c' : 'L') : null, goal: b.goal, x: Math.round(p.x), y: Math.round(p.y), overlap: bad, kills: w.stats.kills, lv: p.level, enemies: w.enemies.filter(e => e.alive && e.state !== 'dead').length, interact: w.interactables.length, blood: w.enemies.filter(e => e.alive && e.state !== 'dead' && r && e.roomId === r.id).length }; })()`);
    if (i % 8 === 0) console.log('t+' + (i * 0.5).toFixed(0) + 's', JSON.stringify(s));
    if (s.overlap) { console.log('!!! 玩家与实心瓦片重叠', JSON.stringify(s)); break; }
    assert(!s.overlap, '玩家不应与实心瓦片重叠：' + JSON.stringify(s));
    assert(s.state !== 'dead', '机器人不应死亡：' + JSON.stringify(s));
    if (s.state === 'victory') {
      console.log(`play ok：种子 ${seed} 通关，用时约 ${(i * 0.5).toFixed(0)} 秒，击杀 ${s.kills}，等级 ${s.lv}`);
      return;
    }
  }
  const last = await page.eval(`(() => { const g = window.__abyss, w = g.world, p = w.player, b = window.__bot, r = w.currentRoom; return { state: w.state, floor: w.floor, room: r ? r.id + ':' + r.type + (r.cleared ? 'c' : 'L') : null, goal: b.goal, kills: w.stats.kills, enemies: w.enemies.filter(e => e.alive && e.state !== 'dead').map(e => e.def.id + '@' + Math.round(e.x / 16) + ',' + Math.round(e.y / 16) + ':' + e.state), path: b.path.length }; })()`);
  assert(false, '机器人超时未通关：' + JSON.stringify(last));
};
