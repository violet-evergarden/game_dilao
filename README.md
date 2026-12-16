# 深渊地牢

**在线试玩（GitHub Pages）：<https://violet-evergarden.github.io/game_dilao/>**

纯前端 H5 像素 Roguelike 地牢游戏。TypeScript + Vite + HTML5 Canvas 2D，**没有任何外部图片、音频或字体文件**：所有美术、音效与背景音乐都由代码生成。

- 640×360 逻辑画布，整数倍放大，`imageSmoothingEnabled = false`
- 统一调色板，302 帧像素矩阵精灵（玩家、怪物、Boss、武器、瓦片、道具、UI）
- 房间式随机地牢：每层 8～15 个房间，起点 / 战斗 / 宝箱 / 精英 / 商店 / Boss
- 实时战斗：5 种武器、5 种怪物 + 精英、3 个多阶段 Boss（带技能预警）
- 成长：30 个被动道具、16 种护甲与饰品、13 项升级强化（每次升级三选一）
- 迷雾探索、小地图与全屏地图、存档与读档、设置
- PC 键鼠与手机触摸两套操作

## 运行

```bash
npm install
npm run dev       # 开发：http://localhost:5173
npm run build     # 类型检查 + 打包到 dist/
npm run preview   # 预览打包结果：http://localhost:4173
npm test          # 单元测试（Vitest）
npm run e2e       # 端到端测试：无头 Chrome 里跑主流程（需要本机装有 Chrome）
```

推送到 `master` 分支后，`.github/workflows/deploy.yml` 会自动在 GitHub Actions 里运行测试、构建并部署到 GitHub Pages。

手机：与电脑在同一局域网，用手机浏览器打开 `http://<电脑 IP>:5173`，**横屏**游玩。

> `dist/` 需要通过 HTTP 服务访问（`npm run preview` 或任意静态服务器）。直接双击 `index.html` 打不开，因为浏览器禁止 `file://` 加载 ES 模块。

## 操作

| 操作 | 电脑 | 手机 |
|---|---|---|
| 移动 | WASD / 方向键 | 左半屏虚拟摇杆 |
| 瞄准 | 鼠标 | 自动瞄准最近的敌人 |
| 攻击 | 鼠标左键（按住连发） | 右下角大圆钮 |
| 闪避 | 空格 | 靴子按钮 |
| 剑气斩 | 鼠标右键 / Q（按住蓄力期间可正常移动，松开释放，最多蓄力 3 秒） | 月牙按钮（按住蓄力，松开释放） |
| 交互 | E | 手形按钮 |
| 切换武器 | R | 双箭头按钮 |
| 地图 | Tab | — |
| 背包 | I / B，或点击小地图旁的「背包」按钮 | 小地图旁的「背包」按钮 |
| 暂停 | Esc / P | 右上角按钮 |

菜单支持鼠标 / 触摸点击，也支持方向键移动 + 回车确认、Esc 返回。

## 玩法

1. 从起点房间出发，清空战斗房间里的怪物后门才会打开。
2. 打怪获得经验、金币和掉落；升级时从三个强化里选一个。
3. 宝箱房里有宝箱；商店房里有 5 个货架和店主；精英房里的精英怪必掉好东西。
4. 每层有一间**事件房**（治愈泉水 / 恶魔祭坛 / 命运圣杯 / 锻造台，各只能用一次），普通房间里还藏着会周期出刺的**地刺陷阱**。
5. 凑齐同流派标签的道具会激活**流派共鸣**（烈焰 / 寒冰 / 疾风 / 守护 / 锐眼）；背包里可以对比装备、查看属性和已激活共鸣。
6. 冒险结束（无论胜负）会获得**灵魂结晶**，在主菜单「灵魂祭坛」里购买跨局保留的永久强化。
7. 每层尽头是 Boss。Boss 有多个阶段（血条上有刻度），出招前会有红色预警（圆圈 = 范围伤害，直线 = 冲撞或射线）。
8. 击败 Boss 后出现宝箱和传送门，进入下一层。打通第 3 层即胜利。
9. 死亡后本局结束，可以立即再来一局。

自动存档：进入新楼层、打开宝箱、购买、暂停、关闭页面时，以及不在战斗中的每 15 秒。刷新页面后在主菜单点"继续冒险"即可恢复。

## 项目结构

```
src/
  main.ts                 入口
  core/                   契约、主循环、状态机、世界组装、输入、相机、事件
  renderer/               调色板、像素绘制工具、像素文字、精灵与动画、渲染器
  renderer/sprites/       像素矩阵精灵数据（纯数据）
  dungeon/                地牢生成、房间布局、瓦片地图、迷雾、刷怪
  entities/               玩家、怪物、Boss、投射物、拾取物、召唤物
  combat/                 伤害、武器、子弹与状态效果
  systems/                碰撞、掉落、等级、存档、音频、特效
  items/                  道具与装备、物品系统、道具效果、宝箱、商店、传送门
  ui/                     HUD、小地图、菜单、升级、背包、设置、触摸控件
  data/                   怪物 / Boss / 武器 / 道具 / 装备 / 强化的数值表
  styles/game.css
tests/                    单元测试（纯逻辑，不依赖 DOM）
docs/ARCHITECTURE.md      架构与设计规范（算法、数值表、UI 布局）
docs/model-usage-report.md  双模型调用统计（由脚本从会话日志生成）
tools/                    开发工具与端到端测试（e2e/，见下）
```

架构要点：

- 所有系统只依赖 `src/core/contracts.ts` 里的 `IWorld` 接口，不依赖彼此的具体实现；`World.ts` 是唯一的组装根。
- 主循环是 `requestAnimationFrame` + 60Hz 固定步长；渲染用插值系数，逻辑与渲染分离。
- 地牢生成是纯函数：同一 `(种子, 层数)` 永远生成同一层，读档靠它重建地图。
- 玩法随机数走可复现的 `RNG`，纯视觉随机数用 `Math.random`。
- 子弹、粒子、飘字、预警都用对象池。

## 开发工具

| 命令 | 作用 |
|---|---|
| `node tools/model-usage.mjs` | 统计双模型实际调用（模型、Token、耗时、任务占比），生成 `docs/model-usage-report.md` |
| `npm run e2e`（`node tools/e2e.mjs [basic\|boss\|misc\|door\|touch\|play]`） | 端到端测试：菜单 / 战斗 / 升级 / 存档、三层 Boss 通关、死亡重开与宝箱商店、穿门进房、触摸操作；`play` 是较慢的自动通关 |
| `node tools/shot.mjs <url> --steps <步骤.mjs>` | 用无头 Chrome 打开页面，支持按键、鼠标、触摸、截图、收集控制台错误 |
| `node tools/sprite-preview.mjs --filter '^item_' --shot` | 把精灵矩阵渲染成 PNG 预览 |
| `node tools/dungeon-preview.mjs --seed 1 --floor 1 --shot` | 把生成的地牢渲染成 PNG 预览 |
| `preview.html?page=sprites\|text\|scene` | 开发服务器下的渲染预览页 |

调试：开发模式下 `window.__abyss` 是 `Game` 实例，可以在控制台里读写世界状态。`?autostart&seed=123` 跳过主菜单直接开局。

## 双模型协作

本项目按"DeepSeek Flash 负责常规开发、MiniMax M4 负责架构设计与审查"的分工完成。实际调用记录见 `docs/model-usage-report.md`，任务台账见 `docs/model-log.jsonl`。

## 已知限制

- 中文像素文字是把系统字体二值化得到的，不同操作系统上字形会略有差异。
- 只支持横屏；竖屏时会提示旋转设备。
- 流程共 3 层，没有无尽模式。
- 音效与音乐需要先有一次点击或按键才会发声（浏览器的自动播放限制）。
