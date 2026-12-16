#!/usr/bin/env node
/**
 * 无头浏览器驱动（开发自检 / 端到端测试用，不参与游戏运行）。
 *
 * 通过 Chrome DevTools Protocol 驱动本机 Chrome：打开页面、按键、鼠标、触摸、执行脚本、截图、
 * 收集控制台输出与未捕获异常。不依赖 puppeteer / playwright。
 *
 * 用法：
 *   node tools/shot.mjs <url> [--size 1280x720] [--out /tmp/shot.png] [--wait 500]
 *                      [--steps <步骤文件.mjs>] [--eval "<表达式>"] [--mobile] [--allow-errors]
 *
 * 步骤文件导出 `default async (page) => {}`，page 提供：
 *   page.wait(ms)            page.eval(expr)          page.screenshot(path)
 *   page.keyDown(code)       page.keyUp(code)         page.press(code, ms = 80)
 *   page.mouseMove(x, y)     page.mouseDown()         page.mouseUp()      page.click(x, y)
 *   page.touchStart(x, y)    page.touchMove(x, y)     page.touchEnd()
 *   page.logs                控制台输出与异常数组 [{ type, text }]
 * 坐标是页面 CSS 像素。code 用 KeyboardEvent.code（如 'KeyW'、'Space'、'Escape'、'ArrowUp'）。
 *
 * 结束时有未捕获异常则退出码为 1（加 --allow-errors 可忽略）。
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const argv = process.argv.slice(2);
const url = argv.find((a) => !a.startsWith('--'));
if (!url) {
  console.error('用法：node tools/shot.mjs <url> [--size 1280x720] [--out /tmp/shot.png] [--wait 500] [--steps 步骤.mjs] [--eval 表达式] [--mobile] [--allow-errors]');
  process.exit(2);
}
const args = {};
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (!a.startsWith('--')) continue;
  const next = argv[i + 1];
  if (next === undefined || next.startsWith('--')) args[a.slice(2)] = true;
  else {
    args[a.slice(2)] = next;
    i++;
  }
}
const [width, height] = (typeof args.size === 'string' ? args.size : '1280x720').split('x').map(Number);

const SPECIAL_KEYS = {
  Space: [' ', 32],
  Enter: ['Enter', 13],
  Escape: ['Escape', 27],
  Tab: ['Tab', 9],
  ArrowUp: ['ArrowUp', 38],
  ArrowDown: ['ArrowDown', 40],
  ArrowLeft: ['ArrowLeft', 37],
  ArrowRight: ['ArrowRight', 39],
  ShiftLeft: ['Shift', 16],
};
function keyInfo(code) {
  if (SPECIAL_KEYS[code]) return { key: SPECIAL_KEYS[code][0], vk: SPECIAL_KEYS[code][1] };
  const letter = /^Key([A-Z])$/.exec(code);
  if (letter) return { key: letter[1].toLowerCase(), vk: letter[1].charCodeAt(0) };
  const digit = /^Digit(\d)$/.exec(code);
  if (digit) return { key: digit[1], vk: digit[1].charCodeAt(0) };
  throw new Error(`未知按键：${code}`);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'chrome-shot-'));
const chrome = spawn(
  CHROME,
  [
    '--headless=new',
    // 无头模式默认禁用 GPU：改用 ANGLE + SwiftShader 软件渲染，让 WebGL（Three.js 渲染层）也能在自动化测试里运行
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
    '--hide-scrollbars',
    '--no-first-run',
    '--no-default-browser-check',
    '--force-device-scale-factor=1',
    '--remote-debugging-port=0',
    `--user-data-dir=${profile}`,
    `--window-size=${width},${height}`,
    'about:blank',
  ],
  { stdio: ['ignore', 'ignore', 'pipe'] }
);

let exitCode = 0;
try {
  const browserWs = await new Promise((resolve, reject) => {
    let buf = '';
    const timer = setTimeout(() => reject(new Error('等待 Chrome 启动超时')), 20000);
    chrome.stderr.on('data', (d) => {
      buf += d;
      const m = /DevTools listening on (ws:\/\/\S+)/.exec(buf);
      if (m) {
        clearTimeout(timer);
        resolve(m[1]);
      }
    });
    chrome.on('exit', (code) => reject(new Error(`Chrome 提前退出（${code}）`)));
  });
  const port = new URL(browserWs).port;
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const target = targets.find((t) => t.type === 'page');
  if (!target) throw new Error('没有找到页面 target');

  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = () => reject(new Error('无法连接 DevTools'));
  });

  let nextId = 1;
  const pending = new Map();
  const waiters = [];
  const logs = [];
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id) {
      const p = pending.get(msg.id);
      if (!p) return;
      pending.delete(msg.id);
      if (msg.error) p.reject(new Error(msg.error.message));
      else p.resolve(msg.result);
      return;
    }
    if (msg.method === 'Runtime.consoleAPICalled') {
      logs.push({ type: msg.params.type, text: msg.params.args.map((a) => a.value ?? a.description ?? '').join(' ') });
    } else if (msg.method === 'Runtime.exceptionThrown') {
      const d = msg.params.exceptionDetails;
      logs.push({ type: 'exception', text: d.exception?.description || d.text });
    } else if (msg.method === 'Log.entryAdded') {
      logs.push({ type: `log.${msg.params.entry.level}`, text: msg.params.entry.text });
    }
    for (const w of waiters.splice(0)) if (w.method === msg.method) w.resolve(msg.params);
  };
  const send = (method, params = {}) => {
    const id = nextId++;
    ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
  };
  const once = (method) => new Promise((resolve) => waiters.push({ method, resolve }));

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Log.enable');
  // 无头 Chrome 的页面过十几秒会被判定为"不可见"（触发 visibilitychange 且 rAF 停止）。
  // 模拟"已聚焦且可见"，让长时间运行的自动化测试不受影响。
  await send('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => {});
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: !!args.mobile });
  if (args.mobile) await send('Emulation.setTouchEmulationEnabled', { enabled: true });

  const page = {
    logs,
    wait: sleep,
    async eval(expression) {
      const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    },
    async screenshot(file) {
      const r = await send('Page.captureScreenshot', { format: 'png' });
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
      return file;
    },
    async keyDown(code) {
      const k = keyInfo(code);
      await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', code, key: k.key, windowsVirtualKeyCode: k.vk, nativeVirtualKeyCode: k.vk });
    },
    async keyUp(code) {
      const k = keyInfo(code);
      await send('Input.dispatchKeyEvent', { type: 'keyUp', code, key: k.key, windowsVirtualKeyCode: k.vk, nativeVirtualKeyCode: k.vk });
    },
    async press(code, ms = 80) {
      await page.keyDown(code);
      await sleep(ms);
      await page.keyUp(code);
    },
    mouseMove: (x, y) => send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }),
    mouseDown: (x, y) => send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 }),
    mouseUp: (x, y) => send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 }),
    async click(x, y) {
      await page.mouseMove(x, y);
      await page.mouseDown(x, y);
      await sleep(60);
      await page.mouseUp(x, y);
    },
    touchStart: (x, y) => send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] }),
    touchMove: (x, y) => send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y, id: 1 }] }),
    touchEnd: () => send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }),
  };

  // 等待页面加载完成：导航返回后再监听 load 事件（避免被 about:blank 的 load 事件提前消耗），
  // 同时轮询 document.readyState 兜底。
  await send('Page.navigate', { url });
  const loaded = once('Page.loadEventFired');
  for (let i = 0; i < 150; i++) {
    const ready = await page.eval('document.readyState').catch(() => 'loading');
    if (ready === 'complete') break;
    await Promise.race([loaded, sleep(100)]);
  }

  if (typeof args.steps === 'string') {
    const mod = await import(pathToFileURL(path.resolve(args.steps)).href);
    await mod.default(page);
  }
  if (typeof args.wait === 'string') await sleep(Number(args.wait));
  if (typeof args.eval === 'string') console.log('eval →', JSON.stringify(await page.eval(args.eval)));
  if (typeof args.out === 'string') console.log('截图 →', await page.screenshot(args.out));

  const problems = logs.filter((l) => l.type === 'exception' || l.type === 'error' || l.type === 'log.error');
  if (logs.length) {
    console.log(`控制台输出 ${logs.length} 条：`);
    for (const l of logs.slice(0, 40)) console.log(`  [${l.type}] ${l.text}`);
  } else {
    console.log('控制台无输出');
  }
  if (problems.length && !args['allow-errors']) exitCode = 1;

  await send('Browser.close').catch(() => {});
} catch (e) {
  console.error(`失败：${e.message}`);
  exitCode = 1;
} finally {
  chrome.kill();
  await sleep(250);
  // Chrome（尤其软件 WebGL 渲染）退出后可能还会短暂写临时目录：重试清理，失败也不影响测试结果
  for (let i = 0; i < 6; i++) {
    try {
      fs.rmSync(profile, { recursive: true, force: true, maxRetries: 2, retryDelay: 100 });
      break;
    } catch {
      await sleep(200);
    }
  }
}
process.exit(exitCode);
