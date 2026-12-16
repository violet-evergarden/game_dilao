#!/usr/bin/env node
/**
 * 地牢预览工具（开发自检用，不参与游戏运行）。
 *
 * 调用 DungeonGenerator.generate(seed, floor)，把整层地图画成放大的彩色网格；
 * 加 --shot 时用无头 Chrome 截图成 PNG，可以直接用 Read 工具查看。
 * 房间按类型着色并在中心标注 "类型字母+房间id"（S 起点 / N 普通 / T 宝箱 / E 精英 / $ 商店 / B Boss）。
 *
 * 用法：
 *   node tools/dungeon-preview.mjs [--seed 1] [--floor 1] [--scale 6] [--shot] [--out <png 路径>]
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

// 地牢模块用无扩展名方式 import，Node 自带的类型剥离不认识这种写法：带解析钩子重新启动自己。
if (!process.env.SPRITE_PREVIEW_HOOKED) {
  const hook = pathToFileURL(path.join(ROOT, 'tools/ts-resolve-hook.mjs')).href;
  const r = spawnSync(process.execPath, ['--no-warnings', '--import', hook, fileURLToPath(import.meta.url), ...process.argv.slice(2)], {
    stdio: 'inherit',
    env: { ...process.env, SPRITE_PREVIEW_HOOKED: '1' },
  });
  process.exit(r.status ?? 1);
}

const args = {};
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (!a.startsWith('--')) continue;
  const next = process.argv[i + 1];
  if (next === undefined || next.startsWith('--')) args[a.slice(2)] = true;
  else {
    args[a.slice(2)] = next;
    i++;
  }
}

const seed = Number(args.seed ?? 1);
const floor = Number(args.floor ?? 1);
const scale = Number(args.scale) || 6;

const genPath = path.join(ROOT, 'src/dungeon/DungeonGenerator.ts');
if (!fs.existsSync(genPath)) {
  console.error('还没有 src/dungeon/DungeonGenerator.ts');
  process.exit(1);
}
const { generate } = await import(pathToFileURL(genPath).href);
const d = generate(seed, floor);
const map = d.tileMap;

// 裁剪到非空区域
let x0 = map.width;
let y0 = map.height;
let x1 = 0;
let y1 = 0;
for (let y = 0; y < map.height; y++) {
  for (let x = 0; x < map.width; x++) {
    if (map.get(x, y) === 0) continue;
    if (x < x0) x0 = x;
    if (y < y0) y0 = y;
    if (x > x1) x1 = x;
    if (y > y1) y1 = y;
  }
}
x0 = Math.max(0, x0 - 2);
y0 = Math.max(0, y0 - 2);
x1 = Math.min(map.width - 1, x1 + 2);
y1 = Math.min(map.height - 1, y1 + 2);
const W = x1 - x0 + 1;
const H = y1 - y0 + 1;

const TILE_COLORS = ['#0d0b14', '#4a4558', '#23202e', '#b98650', '#a6a1b3', '#000000', '#d1403f'];
const ROOM_TINTS = ['#3fa34d', '#6a6580', '#d99a1e', '#d1403f', '#3f6fd1', '#b07cf0'];
const TYPE_LETTER = ['S', 'N', 'T', 'E', '$', 'B'];
const TYPE_NAME = ['起点', '普通', '宝箱', '精英', '商店', 'Boss'];

const rooms = [...d.rooms].sort((a, b) => a.id - b.id);
const lines = [];
lines.push(`seed=${seed} floor=${floor} 地图 ${map.width}×${map.height}，有效区域 ${W}×${H}，房间 ${rooms.length} 个，走廊 ${d.corridors.length} 条`);
for (const r of rooms) {
  lines.push(
    `  #${String(r.id).padStart(2)} ${TYPE_NAME[r.type].padEnd(2, '　')} 槽位(${r.slotX},${r.slotY}) 内部 ${r.w}×${r.h} @(${r.x},${r.y}) 深度 ${r.depth} 邻居 [${r.neighbors.join(',')}] 门 ${r.doors.length} 布局 ${r.layout}`
  );
}

const html = `<!doctype html><meta charset="utf-8"><title>dungeon preview</title>
<style>html,body{margin:0;background:#0d0b14}canvas{display:block}</style>
<canvas id="c" width="${W * scale}" height="${H * scale}"></canvas>
<script>
const d = ${JSON.stringify({
  W,
  H,
  x0,
  y0,
  scale,
  tiles: Array.from({ length: H }, (_, j) => Array.from({ length: W }, (_, i) => map.get(x0 + i, y0 + j))),
  rooms: rooms.map((r) => ({ x: r.x - x0, y: r.y - y0, w: r.w, h: r.h, type: r.type, id: r.id })),
  corridors: d.corridors.map((c) => c.tiles.map((idx) => ({ x: (idx % map.width) - x0, y: Math.floor(idx / map.width) - y0 }))),
  tileColors: TILE_COLORS,
  tints: ROOM_TINTS,
  letters: TYPE_LETTER,
})};
const ctx = document.getElementById('c').getContext('2d');
const s = d.scale;
for (let y = 0; y < d.H; y++) for (let x = 0; x < d.W; x++) { ctx.fillStyle = d.tileColors[d.tiles[y][x]]; ctx.fillRect(x * s, y * s, s, s); }
for (const r of d.rooms) { ctx.globalAlpha = 0.28; ctx.fillStyle = d.tints[r.type]; ctx.fillRect(r.x * s, r.y * s, r.w * s, r.h * s); ctx.globalAlpha = 1; }
for (const c of d.corridors) for (const t of c) { ctx.globalAlpha = 0.35; ctx.fillStyle = '#35b8a6'; ctx.fillRect(t.x * s, t.y * s, s, s); ctx.globalAlpha = 1; }
ctx.font = 'bold ' + Math.max(10, s * 2) + 'px ui-monospace,Menlo,monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
for (const r of d.rooms) { const t = d.letters[r.type] + r.id; ctx.fillStyle = '#0d0b14'; ctx.fillText(t, (r.x + r.w / 2) * s + 1, (r.y + r.h / 2) * s + 1); ctx.fillStyle = '#f2f0e6'; ctx.fillText(t, (r.x + r.w / 2) * s, (r.y + r.h / 2) * s); }
</script>`;

if (args.shot) {
  const htmlPath = path.join(os.tmpdir(), `dungeon-preview-${process.pid}.html`);
  fs.writeFileSync(htmlPath, html);
  const out = typeof args.out === 'string' ? args.out : path.join(os.tmpdir(), 'dungeon-preview.png');
  const profile = path.join(os.tmpdir(), `chrome-dungeon-preview-${process.pid}`);
  const r = spawnSync(
    CHROME,
    [
      '--headless=new',
      '--disable-gpu',
      '--hide-scrollbars',
      '--no-first-run',
      '--no-default-browser-check',
      '--force-device-scale-factor=1',
      `--user-data-dir=${profile}`,
      `--window-size=${Math.min(2400, W * scale)},${Math.min(6000, H * scale)}`,
      `--screenshot=${out}`,
      pathToFileURL(htmlPath).href,
    ],
    { stdio: 'ignore' }
  );
  fs.rmSync(profile, { recursive: true, force: true });
  fs.rmSync(htmlPath, { force: true });
  if (r.status !== 0 || !fs.existsSync(out)) {
    console.error(`截图失败（Chrome 退出码 ${r.status}）`);
    process.exit(1);
  }
  lines.push(`截图：${out}`);
} else {
  lines.push('（加 --shot 可生成 PNG 截图）');
}
console.log(lines.join('\n'));
