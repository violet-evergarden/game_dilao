# 双模型调用统计报告

- 生成时间：2026-12-16T16:04:56.986Z
- 会话：`55870546-6026-4540-a206-c903b7389e8b`（已持续 198360 秒）
- 数据来源：Claude Code 会话日志中 API 响应返回的 `model` 与 `usage` 字段（实际调用记录）。
- 费用：按 `docs/model-prices.json` 的刊例单价估算（第三方汇总的官方刊例价（2026-12 上旬），未从官方页面直接核验；DeepSeek-Flash 按高峰价计，缓存写按输入价计），不是实际账单。

## 任务明细

| 任务ID | 任务名 | 类型 | 预期模型 | 实际模型 | 调用 | 输入 | 输出 | 缓存读 | 耗时(s) | 升级 | 状态 |
|---|---|---|---|---|---:|---:|---:|---:|---:|:---:|:---:|
| P1-A | 项目脚手架 | standard | DeepSeek-Flash | DeepSeek-Flash | 9 | 20,450 | 7,806 | 183,168 | 69.9 |  | ok |
| P2-A | 渲染核心：逻辑画布、精灵、动画、像素文字、预览页 | standard | DeepSeek-Flash | DeepSeek-Flash | 96 | 418,584 | 135,889 | 13,267,712 | 1047.2 |  | ok |
| P2-B | 场景与 UI 像素精灵 | standard | DeepSeek-Flash | DeepSeek-Flash | 42 | 48,867 | 122,195 | 4,121,088 | 817.8 |  | ok |
| P2-C | 角色、怪物、Boss 与武器像素精灵 | standard | DeepSeek-Flash | DeepSeek-Flash | 57 | 66,049 | 172,768 | 7,384,576 | 1416.3 |  | ok |
| P2-D | 道具与装备像素图标 | standard | DeepSeek-Flash | DeepSeek-Flash | 6 | 38,675 | 90,548 | 151,168 | 774.0 |  | ok |
| P2-E | 装备像素图标 | standard | DeepSeek-Flash | DeepSeek-Flash | 40 | 64,729 | 203,338 | 5,559,424 | 1057.5 |  | ok |
| P3-A | 地牢生成、房间布局与迷雾 | standard | DeepSeek-Flash | DeepSeek-Flash | 7 | 33,224 | 32,706 | 154,752 | 447.3 |  | failed |
| P3-A | 地牢生成、房间布局与迷雾 | standard | DeepSeek-Flash | DeepSeek-Flash | 47 | 177,558 | 230,022 | 4,973,312 | 1288.7 |  | ok |
| P4-A | 玩家移动、碰撞、相机、输入、事件与主循环 | standard | DeepSeek-Flash | DeepSeek-Flash | 11 | 41,934 | 45,815 | 358,784 | 439.6 |  | failed |
| P4-A | 玩家移动、碰撞、相机、输入、事件与主循环 | standard | DeepSeek-Flash | DeepSeek-Flash | 18 | 43,982 | 66,295 | 1,182,592 | 337.0 |  | ok |
| P5-A | 怪物 AI、投射物与刷怪 | standard | DeepSeek-Flash | DeepSeek-Flash | 19 | 58,578 | 104,234 | 1,398,528 | 608.7 |  | ok |
| P5-B | 伤害、武器、战斗与特效系统 | standard | DeepSeek-Flash | DeepSeek-Flash | 21 | 85,801 | 112,606 | 1,104,384 | 832.5 |  | ok |
| P6-A | 道具、装备、属性重算与掉落系统 | standard | DeepSeek-Flash | DeepSeek-Flash | 17 | 64,762 | 79,964 | 1,203,328 | 613.4 |  | ok |
| P6-B | 拾取物、地面装备、宝箱、商店货架、传送门、召唤物 | standard | DeepSeek-Flash | DeepSeek-Flash | 22 | 75,738 | 56,169 | 1,723,264 | 461.5 |  | ok |
| P7-A | Boss：多阶段、攻击模式、技能预警、死亡演出 | standard | DeepSeek-Flash | DeepSeek-Flash | 19 | 101,639 | 96,199 | 1,575,424 | 31476.1 |  | ok |
| M4-ENV | 检查项目目录与双模型编排环境（含路由探测） | architecture | MiniMax-M4 | MiniMax-M4（主会话） | — | — | — | — | — |  | ok |
| M4-ARCH | 架构设计：跨模块契约、架构与设计规范、调色板、数学与随机数工具 | architecture | MiniMax-M4 | MiniMax-M4（主会话） | — | — | — | — | — |  | ok |
| M4-TOOLS | 双模型调用统计脚本与单价表 | infra | MiniMax-M4 | MiniMax-M4（主会话） | — | — | — | — | — |  | ok |
| M4-DATA | 数值表：怪物/Boss、武器、护甲饰品、被动道具、升级强化 | balance | MiniMax-M4 | MiniMax-M4（主会话） | — | — | — | — | — |  | ok |
| M4-INT | 首次整合：World / Game / 入口，空实现系统，并在浏览器实测移动、碰撞、迷雾、闪避、暂停 | architecture | MiniMax-M4 | MiniMax-M4（主会话） | — | — | — | — | — |  | ok |
| M4-P5B | 战斗与特效系统剩余部分：CombatSystem、FxSystem 及其单元测试 | standard | MiniMax-M4 | MiniMax-M4（主会话） | — | — | — | — | — |  | ok |
| M4-REFACTOR | 契约枚举改为常量对象、战斗契约补充、测试替身修正、无头浏览器驱动改进 | architecture | MiniMax-M4 | MiniMax-M4（主会话） | — | — | — | — | — |  | ok |
| M4-AUDIO | 音频系统：36 种程序化音效与步进音序器背景音乐，冒烟测试 | standard | MiniMax-M4 | MiniMax-M4（主会话） | — | — | — | — | — |  | ok |
| M4-LEVEL | 等级系统与升级界面 | standard | MiniMax-M4 | MiniMax-M4（主会话） | — | — | — | — | — |  | ok |
| M4-UI | 界面：HUD、小地图、触摸控件、菜单、暂停、设置、操作说明、背包、结算 | standard | MiniMax-M4 | MiniMax-M4（主会话） | — | — | — | — | — |  | ok |
| M4-SAVE | 存档系统与读写、读档恢复、主循环容错 | standard | MiniMax-M4 | MiniMax-M4（主会话） | — | — | — | — | — |  | ok |
| M4-INT2 | 第六、九阶段整合（拾取、宝箱、商店、召唤物、存档恢复、完整流程实测） | architecture | MiniMax-M4 | MiniMax-M4（主会话） | — | — | — | — | — |  | ok |
| M4-BOSS-INT | Boss 接入：Boss 房生成、击败奖励（金色宝箱与传送门）、Boss 音乐、界面重叠修正 | architecture | MiniMax-M4 | MiniMax-M4（主会话） | — | — | — | — | — |  | ok |
| M4-E2E | 端到端测试（basic / boss / misc / touch）、高刷新率丢按键修复、端到端脚本与文档 | standard | MiniMax-M4 | MiniMax-M4（主会话） | — | — | — | — | — |  | ok |
| FIN-E2E-FIX | 端到端测试机器人卸载、骷髅友军视线判定、读档 Boss 房落点、打包产物验证 | standard | DeepSeek-Flash | DeepSeek-Flash（主会话） | — | — | — | — | — |  | ok |
| FIX-DOOR-STUCK | 修复第一关卡住：进入战斗房间时锁门把玩家卡在门口 | bugfix | DeepSeek-Flash | DeepSeek-Flash（主会话） | — | — | — | — | — |  | ok |
| FEAT-HIRES-FACING | 逻辑画布 320×180 提升到 640×360（UI 按新分辨率重排）；人物朝向改为跟随移动方向翻转；修复 Boss 血条全程显示与浮层点击穿透 | standard | DeepSeek-Flash | DeepSeek-Flash（主会话） | — | — | — | — | — |  | ok |
| FEAT-PANEL-FX-ENEMY-SHOP | 人物属性面板完善、攻击特效、怪物增强、商店界面与店主 | standard | DeepSeek-Flash | DeepSeek-Flash（主会话） | — | — | — | — | — |  | ok |
| FEAT-D2-HUD-SKILLS | 主角攻击特效增强；暗黑2式装备栏/技能图标布局；技能图标完善（skillSprites 16×16）；升级三选一改为两步确认防误触 | standard | DeepSeek-Flash | DeepSeek-Flash（主会话） | — | — | — | — | — |  | ok |
| FEAT-WEAPON-FACING | 武器朝向跟随人物方向：移动时随上下左右转向，站定随瞄准，攻击时朝瞄准方向 | standard | DeepSeek-Flash | DeepSeek-Flash（主会话） | — | — | — | — | — |  | ok |
| FIX-FX-INVENTORY | 修复伤害数字不消失（World 未调用 fx.update）、伤害数字改红色、人物背包完善（装备对比/秒伤对比/流派标签/容量与层数/回车快捷装备） | standard | DeepSeek-Flash | DeepSeek-Flash（主会话） | — | — | — | — | — |  | ok |
| FEAT-SWORD-WAVE | Q 技能「剑气斩」：按住蓄力（最多 3 秒）松开沿攻击方向发出剑气，蓄力越久距离越远伤害越高；蓄力指示与 HUD 技能格；切换武器改键 R；触摸端新增月牙按钮 | standard | DeepSeek-Flash | DeepSeek-Flash（主会话） | — | — | — | — | — |  | ok |
| FIX-BAG-RMB | 新增 HUD 可点击背包按钮（PC/触摸通用，触摸不触发摇杆）、剑气斩改为鼠标右键蓄力释放、补充蓄力中移动测试 | standard | DeepSeek-Flash | DeepSeek-Flash（主会话） | — | — | — | — | — |  | ok |
| UPGRADE-BATCH | 全面优化批次：动态光照与漂浮尘埃、Boss 血条阶段刻度、wave 音效与环境音床、地刺陷阱、事件房神龛（泉水/祭坛/圣杯/锻造台）、永久成长（灵魂结晶+灵魂祭坛）、流派共鸣 | standard | DeepSeek-Flash | DeepSeek-Flash（主会话） | — | — | — | — | — |  | ok |

## 任务占比（按任务数）

| 模型 | 任务数 | 占比 |
|---|---:|---:|
| DeepSeek-Flash | 25 | 64.1% |
| MiniMax-M4 | 14 | 35.9% |
| 合计 | 39 | 100% |

## Token 与费用（全部实际调用）

| 模型 | 来源 | 调用 | 输入 | 输出 | 缓存读 | 缓存写 | 估算费用 |
|---|---|---:|---:|---:|---:|---:|---:|
| DeepSeek-Flash | 子 Agent | 434 | 1,385,333 | 1,556,880 | 44,341,504 | 0 | 16.9994 CNY |
| DeepSeek-Flash | 主会话 | 348 | 2,860,775 | 418,779 | 228,860,032 | 0 | 18.2262 CNY |
| DeepSeek-Flash | **合计** | 782 | 4,246,108 | 1,975,659 | 273,201,536 | 0 | **35.2255 CNY** |
| MiniMax-M3.1-Flash | 子 Agent | 1 | 14,672 | 5 | 128 | 0 | — |
| MiniMax-M3.1-Flash | 主会话 | 0 | 0 | 0 | 0 | 0 | — |
| MiniMax-M3.1-Flash | **合计** | 1 | 14,672 | 5 | 128 | 0 | **—** |
| MiniMax-M4 | 子 Agent | 1 | 13,710 | 6 | 196 | 0 | 0.0687 CNY |
| MiniMax-M4 | 主会话 | 167 | 4,299,888 | 485,653 | 59,549,616 | 0 | 49.0774 CNY |
| MiniMax-M4 | **合计** | 168 | 4,313,598 | 485,659 | 59,549,812 | 0 | **49.1461 CNY** |

## 指标

- 任务总数：39
- DeepSeek-Flash 任务占比：64.1%
- MiniMax-M4 任务占比：35.9%
- 模型升级次数：0
- 失败任务数：2
- 任务成功率：94.9%

## 其他调用（探测等无任务头的子 Agent，不计入任务数）

| 实际模型 | 调用 | 输入 | 输出 | 缓存读 | 耗时(s) |
|---|---:|---:|---:|---:|---:|
| DeepSeek-Flash | 1 | 14,291 | 187 | 0 | 2.4 |
| MiniMax-M3.1-Flash | 1 | 14,672 | 5 | 128 | 1.5 |
| DeepSeek-Flash | 1 | 15,236 | 49 | 0 | 1.3 |
| MiniMax-M4 | 1 | 13,710 | 6 | 196 | 1.6 |
| DeepSeek-Flash | 1 | 15,236 | 90 | 0 | 1.3 |
