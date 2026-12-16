#!/usr/bin/env node
/**
 * 精灵预览工具（美术自检用，不参与游戏运行）。
 *
 * 把 src/renderer/sprites/ 下所有像素矩阵渲染成放大的 HTML 页面，
 * 加 --shot 时用无头 Chrome 截图成 PNG，可以直接用 Read 工具查看。
 *
 * 用法：
 *   node tools/sprite-preview.mjs [--filter <正则>] [--scale 8] [--cols 8] [--shot] [--out <png 路径>]
 * 例：
 *   node tools/sprite-preview.mjs --filter '^item_' --scale 10 --shot --out /tmp/items.png
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { CHAR_COLORS } from '../src/renderer/Palette.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, 'src/renderer/sprites');
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

// 精灵模块用无扩展名方式 import（例如 '../PixelGrid'），Node 自带的类型剥离不认识这种写法。
// 这里带解析钩子重新启动自己，让 Node 能直接加载这些 .ts 模块。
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
  const key = a.slice(2);
  const next = process.argv[i + 1];
  if (next === undefined || next.startsWith('--')) args[key] = true;
  else {
    args[key] = next;
    i++;
  }
}

const scale = Number(args.scale) || 8;
const cols = Number(args.cols) || 8;
const filter = new RegExp(typeof args.filter === 'string' ? args.filter : '.');

const files = fs
  .readdirSync(DIR)
  .filter((f) => f.endsWith('Sprites.ts'))
  .sort();

const items = [];
let moduleCount = 0;
for (const file of files) {
  let mod;
  try {
    mod = await import(pathToFileURL(path.join(DIR, file)).href);
  } catch (e) {
    console.error(`导入失败：${file}\n${e.message}`);
    process.exit(1);
  }
  moduleCount++;
  for (const [name, value] of Object.entries(mod)) {
    if (!name.endsWith('_SPRITES') || !Array.isArray(value)) continue;
    for (const d of value) {
      if (!filter.test(d.key)) continue;
      const frames = Array.isArray(d.frames) ? d.frames : [d];
      frames.forEach((f, i) => items.push({ label: frames.length > 1 ? `${d.key}#${i}` : d.key, frame: f }));
    }
  }
}

if (!items.length) {
  console.error(`没有匹配的精灵（filter=${filter}，已扫描 ${moduleCount} 个模块）`);
  process.exit(1);
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

let cards = '';
let maxW = 0;
let maxH = 0;
for (const { label, frame } of items) {
  const w = frame.rows[0]?.length ?? 0;
  const h = frame.rows.length;
  maxW = Math.max(maxW, w);
  maxH = Math.max(maxH, h);
  let cells = '';
  for (const row of frame.rows) {
    for (const ch of row) {
      if (ch === '.') cells += '<i class="t"></i>';
      else cells += `<i style="background:${frame.colors?.[ch] ?? CHAR_COLORS[ch] ?? '#ff00ff'}"></i>`;
    }
  }
  cards += `<div class="c"><div class="g" style="grid-template-columns:repeat(${w},${scale}px)">${cells}</div><div class="l">${esc(label)}</div></div>`;
}

const html = `<!doctype html><meta charset="utf-8"><title>sprite preview</title>
<style>
html,body{margin:0;background:#12101a;color:#b9b7c4;font:11px/1.2 ui-monospace,Menlo,monospace}
#w{display:grid;grid-template-columns:repeat(${cols},max-content);gap:10px 12px;padding:12px;align-items:end}
.c{display:flex;flex-direction:column;align-items:center;gap:3px}
.g{display:grid;outline:1px solid #3d3a4f}
.g i{display:block;width:${scale}px;height:${scale}px}
.g i.t{background-color:#2a2638;background-image:linear-gradient(45deg,#34303f 25%,transparent 25%,transparent 75%,#34303f 75%);background-size:${scale * 2}px ${scale * 2}px}
.l{max-width:${Math.max(maxW * scale, 60)}px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
</style><div id="w">${cards}</div>`;

const htmlPath = path.join(os.tmpdir(), `sprite-preview-${process.pid}.html`);
fs.writeFileSync(htmlPath, html);

// 估算截图窗口大小
let height = 24;
for (let i = 0; i < items.length; i += cols) {
  let rowH = 0;
  for (const it of items.slice(i, i + cols)) rowH = Math.max(rowH, it.frame.rows.length);
  height += rowH * scale + 18 + 10;
}
const width = Math.min(2400, Math.max(640, cols * (maxW * scale + 12) + 24));
const windowSize = `${width},${Math.min(6000, height)}`;
const url = pathToFileURL(htmlPath).href;

if (args.shot) {
  const out = typeof args.out === 'string' ? args.out : path.join(os.tmpdir(), 'sprite-preview.png');
  const profile = path.join(os.tmpdir(), `chrome-sprite-preview-${process.pid}`);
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
      `--window-size=${windowSize}`,
      `--screenshot=${out}`,
      url,
    ],
    { stdio: 'ignore' }
  );
  fs.rmSync(profile, { recursive: true, force: true });
  fs.rmSync(htmlPath, { force: true });
  if (r.status !== 0 || !fs.existsSync(out)) {
    console.error(`截图失败（Chrome 退出码 ${r.status}）。可手动打开：${url}`);
    process.exit(1);
  }
  console.log(`${items.length} 个精灵帧 → ${out}（窗口 ${windowSize}）`);
} else {
  console.log(`${items.length} 个精灵帧\nHTML：${url}\n窗口：${windowSize}`);
}
