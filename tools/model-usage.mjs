#!/usr/bin/env node
/**
 * 双模型调用统计工具（编排基础设施）
 *
 * 用法：node tools/model-usage.mjs [--json]
 *
 * 数据来源是 Claude Code 的会话日志（~/.claude/projects/<项目>/<会话>/），
 * 即 API 响应里实际返回的 model 字段与 usage 字段，而不是 Agent 名称或配置文件。
 * 子 Agent 的任务头（【任务ID】等）从其首条用户消息中解析。
 * 人工补充信息（主会话里由 M4 直接完成的任务、升级/失败备注）写在 docs/model-log.jsonl。
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Claude Code 把项目路径里的所有非字母数字字符（包括 / 和 _）都换成 '-' 作为会话目录名
const PROJECT_DIR = path.join(os.homedir(), '.claude/projects', ROOT.replace(/[^a-zA-Z0-9]/g, '-'));
const LEDGER_FILE = path.join(ROOT, 'docs/model-log.jsonl');
const PRICES_FILE = path.join(ROOT, 'docs/model-prices.json');
const REPORT_FILE = path.join(ROOT, 'docs/model-usage-report.md');

const wantJson = process.argv.includes('--json');

function readJsonl(file) {
  if (!fs.existsSync(file)) return [];
  return fs
    .readFileSync(file, 'utf8')
    .split('\n')
    .filter((l) => l.trim())
    .map((l) => {
      try {
        return JSON.parse(l);
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}

function textOf(content) {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content.filter((b) => b && b.type === 'text').map((b) => b.text).join('\n');
  }
  return '';
}

function header(text, name) {
  const m = text.match(new RegExp(`【${name}】([^\\n]+)`));
  return m ? m[1].trim() : '';
}

function emptyUsage() {
  return { calls: 0, input: 0, output: 0, cacheRead: 0, cacheCreate: 0 };
}

function addUsageInto(t, u) {
  t.calls += u.calls;
  t.input += u.input;
  t.output += u.output;
  t.cacheRead += u.cacheRead;
  t.cacheCreate += u.cacheCreate;
}

function durationSec(first, last) {
  if (!first || !last) return 0;
  return Math.max(0, (Date.parse(last) - Date.parse(first)) / 1000);
}

/**
 * 解析一个 transcript：按实际模型汇总调用与用量。
 *
 * 一次 API 响应在日志里可能占多行（思考块、文本块、工具调用块各一行），
 * 它们共用同一个 message.id 和同一份 usage。所以按 message.id 去重，
 * 同一 id 的 usage 取各字段最大值。seenIds 用于跨文件去重（会话续接时旧内容会出现在新文件里）。
 */
function parseTranscript(file, seenIds = new Set()) {
  const models = new Map();
  const perId = new Map();
  let first = null;
  let last = null;
  let firstUserText = '';
  for (const d of readJsonl(file)) {
    const ts = d.timestamp;
    if (ts) {
      if (!first) first = ts;
      last = ts;
    }
    const m = d.message;
    if (!m || typeof m !== 'object') continue;
    if (m.role === 'user' && !firstUserText) firstUserText = textOf(m.content);
    if (m.role !== 'assistant' || !m.model || !m.usage || m.model.startsWith('<')) continue;
    const key = m.id || `${ts}|${m.model}|${m.usage.output_tokens}`;
    if (seenIds.has(key)) continue;
    seenIds.add(key);
    const u = m.usage;
    const cur = perId.get(key) || { model: m.model, input: 0, output: 0, cacheRead: 0, cacheCreate: 0 };
    cur.input = Math.max(cur.input, u.input_tokens || 0);
    cur.output = Math.max(cur.output, u.output_tokens || 0);
    cur.cacheRead = Math.max(cur.cacheRead, u.cache_read_input_tokens || 0);
    cur.cacheCreate = Math.max(cur.cacheCreate, u.cache_creation_input_tokens || 0);
    perId.set(key, cur);
  }
  for (const u of perId.values()) {
    if (!models.has(u.model)) models.set(u.model, emptyUsage());
    addUsageInto(models.get(u.model), { calls: 1, input: u.input, output: u.output, cacheRead: u.cacheRead, cacheCreate: u.cacheCreate });
  }
  return { models, first, last, firstUserText };
}

function costOf(u, price) {
  if (!price) return null;
  const write = price.cacheWrite ?? price.input;
  return (
    (u.input * price.input + u.output * price.output + u.cacheRead * (price.cacheRead ?? price.input) + u.cacheCreate * write) / 1e6
  );
}

function fmtInt(n) {
  return n.toLocaleString('en-US');
}

function fmtCost(c, currency) {
  if (c === null) return '—';
  return `${c.toFixed(4)} ${currency}`;
}

// ---------- 定位会话文件 ----------
// 会话 id 在上下文压缩 / 续接后会变，所以扫描项目目录下所有会话，而不是只看当前 id。
if (!fs.existsSync(PROJECT_DIR)) {
  console.error(`找不到会话目录：${PROJECT_DIR}`);
  process.exit(1);
}
const mainFiles = fs
  .readdirSync(PROJECT_DIR)
  .filter((f) => f.endsWith('.jsonl'))
  .map((f) => path.join(PROJECT_DIR, f));
const subFiles = [];
for (const d of fs.readdirSync(PROJECT_DIR)) {
  const sd = path.join(PROJECT_DIR, d, 'subagents');
  if (!fs.existsSync(sd) || !fs.statSync(sd).isDirectory()) continue;
  for (const f of fs.readdirSync(sd).filter((n) => n.endsWith('.jsonl'))) subFiles.push(path.join(sd, f));
}
const sessionName = process.env.CLAUDE_CODE_SESSION_ID || path.basename(mainFiles.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0] || '', '.jsonl');

const ledger = readJsonl(LEDGER_FILE);
const selfTasks = [];
const notes = [];
for (const e of ledger) {
  if (e.self) selfTasks.push(e);
  else if (e.taskId) notes.push(e);
}
/** 同名任务可能重派过：优先用指定了 agentId 的备注，否则用没有 agentId 的通用备注 */
function findNote(taskId, agentId) {
  return notes.find((n) => n.taskId === taskId && n.agentId === agentId) || notes.find((n) => n.taskId === taskId && !n.agentId) || {};
}

const prices = fs.existsSync(PRICES_FILE) ? JSON.parse(fs.readFileSync(PRICES_FILE, 'utf8')) : { currency: '', models: {} };
const currency = prices.currency || '';

// ---------- 子 Agent ----------
// 同一个 agentId 可能出现在多个会话目录里（续接时复制），只保留最新的一份。
const latestByAgent = new Map();
for (const file of subFiles) {
  const agentId = path.basename(file).replace(/^agent-/, '').replace(/\.jsonl$/, '');
  const prev = latestByAgent.get(agentId);
  if (!prev || fs.statSync(file).mtimeMs > fs.statSync(prev).mtimeMs) latestByAgent.set(agentId, file);
}
const subagents = [];
{
  for (const [agentId, file] of latestByAgent) {
    const t = parseTranscript(file);
    const text = t.firstUserText;
    const taskId = header(text, '任务ID');
    const note = taskId ? findNote(taskId, agentId) : {};
    subagents.push({
      taskId: taskId || '(无任务头)',
      task: header(text, '任务名') || agentId,
      type: header(text, '类型') || 'probe',
      expected: header(text, '执行模型') || '',
      actual: [...t.models.keys()],
      usage: t.models,
      duration: durationSec(t.first, t.last),
      status: note.status || 'ok',
      escalated: !!note.escalated,
      note: note.note || '',
      agentId,
      isTask: !!taskId,
    });
  }
}
subagents.sort((a, b) => a.taskId.localeCompare(b.taskId, 'zh-CN'));
const tasks = subagents.filter((t) => t.isTask);
const probes = subagents.filter((t) => !t.isTask);

// ---------- 主会话（合并该项目下所有主 transcript） ----------
const main = { models: new Map(), first: null, last: null };
const seenMainIds = new Set();
for (const file of mainFiles) {
  const t = parseTranscript(file, seenMainIds);
  for (const [model, u] of t.models) {
    if (!main.models.has(model)) main.models.set(model, emptyUsage());
    addUsageInto(main.models.get(model), u);
  }
  if (t.first && (!main.first || t.first < main.first)) main.first = t.first;
  if (t.last && (!main.last || t.last > main.last)) main.last = t.last;
}

// ---------- 汇总 ----------
const taskCount = new Map();
function bumpTask(model) {
  taskCount.set(model, (taskCount.get(model) || 0) + 1);
}
for (const t of tasks) bumpTask(t.actual[0] || '(未知)');
for (const s of selfTasks) bumpTask(s.model);
const totalTasks = tasks.length + selfTasks.length;

const tokenTable = new Map();
function tokenRow(model) {
  if (!tokenTable.has(model)) tokenTable.set(model, { sub: emptyUsage(), main: emptyUsage() });
  return tokenTable.get(model);
}
for (const t of subagents) for (const [model, u] of t.usage) addUsageInto(tokenRow(model).sub, u);
for (const [model, u] of main.models) addUsageInto(tokenRow(model).main, u);

const escalations = tasks.filter((t) => t.escalated).length + selfTasks.filter((s) => s.escalated).length;
const failed = tasks.filter((t) => t.status === 'failed').length + selfTasks.filter((s) => s.status === 'failed').length;

const report = {
  generatedAt: new Date().toISOString(),
  session: sessionName,
  totalTasks,
  taskCount: [...taskCount].map(([model, count]) => ({ model, count, share: totalTasks ? count / totalTasks : 0 })),
  escalations,
  failed,
  successRate: totalTasks ? (totalTasks - failed) / totalTasks : null,
  currency,
  tasks: tasks.map((t) => ({ ...t, usage: [...t.usage].map(([model, u]) => ({ model, ...u })) })),
  probes: probes.map((t) => ({ ...t, usage: [...t.usage].map(([model, u]) => ({ model, ...u })) })),
  selfTasks,
  tokens: [...tokenTable].map(([model, r]) => {
    const total = { ...r.sub };
    addUsageInto(total, r.main);
    return { model, sub: r.sub, main: r.main, total, costSub: costOf(r.sub, prices.models?.[model]), costMain: costOf(r.main, prices.models?.[model]), costTotal: costOf(total, prices.models?.[model]) };
  }),
  mainDuration: durationSec(main.first, main.last),
};

if (wantJson) {
  console.log(JSON.stringify(report, null, 2));
  process.exit(0);
}

// ---------- Markdown ----------
const lines = [];
lines.push('# 双模型调用统计报告', '');
lines.push(`- 生成时间：${report.generatedAt}`);
lines.push(`- 会话：\`${report.session}\`（已持续 ${report.mainDuration.toFixed(0)} 秒）`);
lines.push('- 数据来源：Claude Code 会话日志中 API 响应返回的 `model` 与 `usage` 字段（实际调用记录）。');
lines.push(`- 费用：按 \`docs/model-prices.json\` 的刊例单价估算${prices.note ? `（${prices.note}）` : ''}，不是实际账单。`, '');

lines.push('## 任务明细', '');
lines.push('| 任务ID | 任务名 | 类型 | 预期模型 | 实际模型 | 调用 | 输入 | 输出 | 缓存读 | 耗时(s) | 升级 | 状态 |');
lines.push('|---|---|---|---|---|---:|---:|---:|---:|---:|:---:|:---:|');
for (const t of tasks) {
  const u = [...t.usage.values()].reduce(
    (a, v) => ({ calls: a.calls + v.calls, input: a.input + v.input, output: a.output + v.output, cacheRead: a.cacheRead + v.cacheRead }),
    { calls: 0, input: 0, output: 0, cacheRead: 0 }
  );
  const mismatch = t.expected && !t.actual.includes(t.expected) ? ' ⚠' : '';
  lines.push(
    `| ${t.taskId} | ${t.task} | ${t.type} | ${t.expected || '—'} | ${t.actual.join('+')}${mismatch} | ${u.calls} | ${fmtInt(u.input)} | ${fmtInt(u.output)} | ${fmtInt(u.cacheRead)} | ${t.duration.toFixed(1)} | ${t.escalated ? '是' : ''} | ${t.status} |`
  );
}
for (const s of selfTasks) {
  lines.push(
    `| ${s.taskId} | ${s.task} | ${s.type} | ${s.model} | ${s.model}（主会话） | — | — | — | — | ${s.duration ? s.duration.toFixed(1) : '—'} | ${s.escalated ? '是' : ''} | ${s.status || 'ok'} |`
  );
}
lines.push('');

lines.push('## 任务占比（按任务数）', '');
lines.push('| 模型 | 任务数 | 占比 |');
lines.push('|---|---:|---:|');
for (const r of report.taskCount) lines.push(`| ${r.model} | ${r.count} | ${(r.share * 100).toFixed(1)}% |`);
lines.push(`| 合计 | ${totalTasks} | 100% |`, '');

lines.push('## Token 与费用（全部实际调用）', '');
lines.push('| 模型 | 来源 | 调用 | 输入 | 输出 | 缓存读 | 缓存写 | 估算费用 |');
lines.push('|---|---|---:|---:|---:|---:|---:|---:|');
for (const r of report.tokens) {
  lines.push(`| ${r.model} | 子 Agent | ${r.sub.calls} | ${fmtInt(r.sub.input)} | ${fmtInt(r.sub.output)} | ${fmtInt(r.sub.cacheRead)} | ${fmtInt(r.sub.cacheCreate)} | ${fmtCost(r.costSub, currency)} |`);
  lines.push(`| ${r.model} | 主会话 | ${r.main.calls} | ${fmtInt(r.main.input)} | ${fmtInt(r.main.output)} | ${fmtInt(r.main.cacheRead)} | ${fmtInt(r.main.cacheCreate)} | ${fmtCost(r.costMain, currency)} |`);
  lines.push(`| ${r.model} | **合计** | ${r.total.calls} | ${fmtInt(r.total.input)} | ${fmtInt(r.total.output)} | ${fmtInt(r.total.cacheRead)} | ${fmtInt(r.total.cacheCreate)} | **${fmtCost(r.costTotal, currency)}** |`);
}
lines.push('');

lines.push('## 指标', '');
lines.push(`- 任务总数：${totalTasks}`);
for (const r of report.taskCount) lines.push(`- ${r.model} 任务占比：${(r.share * 100).toFixed(1)}%`);
lines.push(`- 模型升级次数：${escalations}`);
lines.push(`- 失败任务数：${failed}`);
lines.push(`- 任务成功率：${report.successRate === null ? '—' : `${(report.successRate * 100).toFixed(1)}%`}`);
lines.push('');

if (probes.length) {
  lines.push('## 其他调用（探测等无任务头的子 Agent，不计入任务数）', '');
  lines.push('| 实际模型 | 调用 | 输入 | 输出 | 缓存读 | 耗时(s) |');
  lines.push('|---|---:|---:|---:|---:|---:|');
  for (const t of probes) {
    const u = [...t.usage.values()].reduce(
      (a, v) => ({ calls: a.calls + v.calls, input: a.input + v.input, output: a.output + v.output, cacheRead: a.cacheRead + v.cacheRead }),
      { calls: 0, input: 0, output: 0, cacheRead: 0 }
    );
    lines.push(`| ${t.actual.join('+')} | ${u.calls} | ${fmtInt(u.input)} | ${fmtInt(u.output)} | ${fmtInt(u.cacheRead)} | ${t.duration.toFixed(1)} |`);
  }
  lines.push('');
}

const md = lines.join('\n');
fs.mkdirSync(path.dirname(REPORT_FILE), { recursive: true });
fs.writeFileSync(REPORT_FILE, md);
console.log(md);
