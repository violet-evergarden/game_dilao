#!/usr/bin/env node
/**
 * 端到端测试：在无头 Chrome 里把游戏的主要流程跑一遍（需要本机已安装 Chrome）。
 *
 * 用法：node tools/e2e.mjs [basic|boss|misc|door|touch|play ...]
 *       不带参数运行前 5 个；play（自动通关，约 2～4 分钟）需要单独指定。
 * 依赖开发服务器（脚本会自己启动一个临时端口的 vite）。
 */
import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 5199;
const BASE = `http://localhost:${PORT}/`;

const CASES = {
  basic: { url: `${BASE}`, args: ['--size', '1280x720'] },
  boss: { url: `${BASE}?autostart&seed=1`, args: ['--size', '1280x720'] },
  misc: { url: `${BASE}?autostart&seed=1`, args: ['--size', '1280x720'] },
  door: { url: `${BASE}?autostart&seed=1`, args: ['--size', '1280x720'] },
  touch: { url: `${BASE}?autostart&seed=1`, args: ['--size', '844x390', '--mobile'] },
  // 自动通关较慢（约 2～4 分钟），默认不跑；用 `node tools/e2e.mjs play` 单独运行
  play: { url: `${BASE}?autostart&seed=1`, args: ['--size', '1280x720'] },
};
const DEFAULT_CASES = ['basic', 'boss', 'misc', 'door', 'touch'];
const names = process.argv.slice(2).length ? process.argv.slice(2) : DEFAULT_CASES;

const server = spawn('npx', ['vite', '--port', String(PORT), '--strictPort'], { cwd: ROOT, stdio: 'ignore' });
let failed = 0;
try {
  let up = false;
  for (let i = 0; i < 50 && !up; i++) {
    await new Promise((r) => setTimeout(r, 200));
    up = await fetch(BASE).then((r) => r.ok).catch(() => false);
  }
  if (!up) throw new Error('开发服务器没有启动');

  for (const name of names) {
    const c = CASES[name];
    if (!c) {
      console.error(`未知用例：${name}`);
      failed++;
      continue;
    }
    console.log(`\n=== ${name} ===`);
    const r = spawnSync(process.execPath, ['tools/shot.mjs', c.url, '--steps', `tools/e2e/${name}.mjs`, ...c.args], { cwd: ROOT, encoding: 'utf8' });
    process.stdout.write(r.stdout);
    if (r.stderr) process.stderr.write(r.stderr);
    if (r.status !== 0) failed++;
  }
} catch (e) {
  console.error(`失败：${e.message}`);
  failed++;
} finally {
  server.kill();
}
console.log(failed ? `\n${failed} 个用例失败` : '\n全部通过');
process.exit(failed ? 1 : 0);
