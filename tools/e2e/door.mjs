/**
 * 回归测试：自然穿过门走进战斗房间时不能被锁住的门卡在门口。
 *
 * 复现方式：把玩家放到房间一侧的门洞里，按住朝房间中心的方向键走进去。
 * 房间会在玩家中心进入房间内部时立刻上锁——玩家身体此时还压着门洞瓦片，
 * 必须被推入房间且之后能继续正常移动（以前会永久卡在门口，overlapWall = true，速度归零）。
 */
import { assert, waitReady } from './helpers.mjs';

const probe = (page) =>
  page.eval(`(() => {
    const g = window.__abyss, w = g.world, p = w.player, r = w.currentRoom;
    return { room: r ? r.id + ':' + r.type + (r.cleared ? ':cleared' : ':locked') : null, x: p.x, y: p.y, overlap: w.collision.blockedAt(p.x, p.y, p.hw, p.hh) };
  })()`);

/** 找一个未清理战斗房间的门，站到门洞里往房间里走，返回测试结果 */
async function walkIntoRoom(page, seed, roomId) {
  const setup = await page.eval(`(() => {
    const g = window.__abyss, w = g.world, d = w.dungeon, TILE = 16;
    if (w.currentRoom) w.currentRoom.active = false;
    const r = d.roomById(${roomId});
    const door = r.doors[0];
    const t = door.tiles[0];
    const tx = t % d.width, ty = Math.floor(t / d.width);
    w.player.reset((tx + 0.5) * TILE, (ty + 0.5) * TILE);
    const rcx = r.x + r.w / 2, rcy = r.y + r.h / 2;
    return { vertical: door.vertical, dx: Math.sign(rcx - (tx + 0.5)), dy: Math.sign(rcy - (ty + 0.5)) };
  })()`);
  const keyX = setup.dx > 0 ? 'KeyD' : setup.dx < 0 ? 'KeyA' : null;
  const keyY = setup.dy > 0 ? 'KeyS' : setup.dy < 0 ? 'KeyW' : null;
  if (keyX) await page.keyDown(keyX);
  if (keyY) await page.keyDown(keyY);
  let locked = false;
  let lockX = 0;
  let lockY = 0;
  let sawOverlap = false;
  let moved = 0;
  // 等待到上锁并能继续走出一段距离（无头软件渲染帧率偏低时按实际位移判断，而不是固定采样次数）
  for (let i = 0; i < 40; i++) {
    await page.wait(80);
    const s = await probe(page);
    if (s.overlap) sawOverlap = true;
    if (s.room && s.room.endsWith(':locked') && !locked) {
      locked = true;
      lockX = s.x;
      lockY = s.y;
    }
    moved = Math.hypot(s.x - lockX, s.y - lockY);
    if (!locked && i >= 25) break;
    if (locked && moved > 26) break;
  }
  if (keyX) await page.keyUp(keyX);
  if (keyY) await page.keyUp(keyY);
  assert(locked, `种子 ${seed} 房间 ${roomId}：走进房间后应上锁`);
  assert(!sawOverlap, `种子 ${seed} 房间 ${roomId}：锁门后玩家不应与实心瓦片重叠`);
  assert(moved > 20, `种子 ${seed} 房间 ${roomId}：锁门后玩家应能继续移动（实际只移动了 ${moved.toFixed(1)} 像素）`);
  return setup.vertical ? 'vertical' : 'horizontal';
}

export default async (page) => {
  await page.wait(700);
  await waitReady(page);
  let horizontal = 0;
  let vertical = 0;

  // 种子 1 的全部未清理战斗房间
  const rooms = await page.eval(`(() => { const d = window.__abyss.world.dungeon; return d.rooms.filter((r) => !r.cleared && r.type !== 5).map((r) => r.id); })()`);
  for (const id of rooms) {
    const o = await walkIntoRoom(page, 1, id);
    if (o === 'vertical') vertical++;
    else horizontal++;
  }

  // 再换几个种子，确保横向与纵向门都覆盖到
  for (let seed = 2; seed <= 12 && (vertical === 0 || horizontal === 0); seed++) {
    await page.eval(`window.__abyss.newGame(${seed})`);
    await page.wait(250);
    const list = await page.eval(`(() => { const d = window.__abyss.world.dungeon; return d.rooms.filter((r) => !r.cleared && r.type !== 5).slice(0, 2).map((r) => r.id); })()`);
    for (const id of list) {
      const o = await walkIntoRoom(page, seed, id);
      if (o === 'vertical') vertical++;
      else horizontal++;
    }
  }
  assert(horizontal > 0 && vertical > 0, `应同时覆盖横向门与纵向门（横 ${horizontal} / 纵 ${vertical}）`);
  console.log(`door ok：横门 ${horizontal} 间、纵门 ${vertical} 间，均未被卡住`);
};
