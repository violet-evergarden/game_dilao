# 双模型调用统计报告

- 生成时间：2026-12-17T14:44:33.870Z
- 会话：`55870546-6026-4540-a206-c903b7389e8b`（已持续 279937 秒）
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
| FEAT-WEAPON-SKILLS | 每把武器独立蓄力技能（剑气斩/旋风斩/箭雨/追踪魔弹/烈焰新星）、技能图标、短剑/长剑攻击距离提升、远程弹道扫掠碰撞与追踪预判优化 | standard | DeepSeek-Flash | DeepSeek-Flash（主会话） | — | — | — | — | — |  | ok |
| FEAT-PLAYER-HD-TILES | 主角升级为 24×24 三向 17 帧高清精灵（正/背/侧，6 帧步态），朝向跟随移动方向；地图瓦片对比度重做 + 贴墙投影/墙沿高光 | standard | DeepSeek-Flash | DeepSeek-Flash（主会话） | — | — | — | — | — |  | ok |
| FEAT-SHOP-SELL-HUD | 商店出售功能（装备四成/道具三成半，双标签页 UI）、HUD 右侧人物属性面板、道具品质格与悬停提示、背包悬停预览/共鸣进度/重排；Boss 奖励安全落点修复 | standard | DeepSeek-Flash | DeepSeek-Flash（主会话） | — | — | — | — | — |  | ok |
| UI-UX-UPGRADE | UI/UX 视觉升级：统一设计规范 theme/UIKit（石质面板、暗金边框、金饰、按钮、品质格、提示框、进度条、按键帽），主菜单/HUD/背包/升级三选一/商店/地图/暂停/结算/设置/说明/祭坛全部界面重做；修复 PixelFont 缩放居中偏移 | standard | DeepSeek-Flash | DeepSeek-Flash（主会话） | — | — | — | — | — |  | ok |
| THREE-RENDERER | Three.js 世界渲染层：正交相机 2D 像素渲染（分块地形 CanvasTexture 网格、精灵池、像素点云粒子/刀光/闪电、飘字/圆环/预警精灵、动态光照与迷雾覆盖层），WebGL 失败自动回退 Canvas2D；逻辑分辨率渲染 + CSS pixelated 放大 | architecture | DeepSeek-Flash | DeepSeek-Flash（主会话） | — | — | — | — | — |  | ok |
| POLISH-HERO-SCENE | 主角 32×32 放大与背包/主菜单适配；手持武器重构（24×24 世界武器 wpnw_*、握柄手部像素、双手副手、朝上画在身后、weaponView 共享摆位）；场景细节（地板/墙面变体、房间地面纹章、蜡烛/碎石/蘑菇/骷髅/藤蔓/铁链、暖色辉光与技能闪光照明、暗角） | standard | DeepSeek-Flash | DeepSeek-Flash（主会话） | — | — | — | — | — |  | ok |
| BIGROOMS-MAP-JUMP | 房间放大 3 倍（地图 384×300、槽位 54×42、ROOM_SCALE=3，布局模板/刷怪预算/纹章/装饰密度同步缩放，兜底链同步）；全屏与小地图按房间类型绘制 5×5 像素徽记（起点/战斗/已清/宝箱/精英/商店/首领/事件/未知 + 8 项图例 + 相邻未探索问号）；主角三向精灵重做受光/背光立体光影与腾空跃姿 DODGE 帧；跳跃闪避（jumpHeight 正弦弧线最高 14px、landTime 余韵、起跳落地尘土与圆环、双层分离影子、武器随人物抬升、残影弧线，2D 与 Three 双路径） | standard | DeepSeek-Flash | DeepSeek-Flash（主会话） | — | — | — | — | — |  | ok |
| UPGRADE-P1-FEEDBACK | 品质升级 P0+P1：文档参数同步（ARCHITECTURE 5.3/6.1/6.4）；战斗反馈分级表（按伤害类型区分爆点/圆环/音效/顿帧/飘字颜色，DoT 不再顿帧与播打击音、按元素配色）；连击系统（combo/comboTimer/maxCombo + HUD 连击牌）；无敌帧 8Hz 闪烁、刚受伤 0.3 秒红色脉冲环、玩家红色受击剪影（renderer/feedback.ts 双路径共享）；精英/Boss 击杀反馈；修复 ThreeWorld.drawCanvasSprite 场景 Y 二次取反导致影子/扩散环/预警圈/陷阱在 WebGL 下不可见，ringTex 加粗至 2px；新增 tests/feedback.test.ts 与玩家连击测试；e2e 机器人搜索半径 400→1200 像素、basic 用例机器人加生命与攻击（消除 3 倍房间 + 随机种子导致的偶发死亡）；触摸模式连击牌右移避开道具格 | standard | DeepSeek-Flash | DeepSeek-Flash（主会话） | — | — | — | — | — |  | ok |
| UI-MINIMAP-BAGKEY | 隐藏 HUD 右侧常驻属性面板（属性在背包界面查看）；新增 M 键开/关背包（与 I/B 一致，帮助与 README 同步）；放大小地图 60×48→90×70（格子 10×8），背包按钮右移、触摸道具格与连击牌下移避让；e2e basic 增加 M 键断言并更新背包按钮点击坐标 | standard | DeepSeek-Flash | DeepSeek-Flash（主会话） | — | — | — | — | — |  | ok |
| UPGRADE-V1-ART-STYLE | IMPLEMENTATION_PLAN 第一批 V1 美术规范与素材审计：新增 docs/ART_STYLE.md（调色板/轮廓/光照明暗/尺寸锚点/透明边缘/帧布局/审计规则/新增素材流程）；tests/sprites.test.ts 新增调色板覆盖值校验、洋红/单色占位防护、孤立单像素（非装饰 0 / 装饰 ≤2）、深色轮廓覆盖率（角色 ≥60% / 实体道具 ≥40%）、暗部占比、≥3 色层次、锚点对齐等审计（865→2032 项）；修复 PixelGrid.outline 左右边缘下标绕回 bug（boss_bone 9 帧孤立描边像素），新增 tests/pixelGrid.test.ts；生成角色/道具精灵对照表复核画风一致 | standard | DeepSeek-Flash | DeepSeek-Flash（主会话） | — | — | — | — | — |  | ok |
| UPGRADE-V2-FLOOR-WALL | IMPLEMENTATION_PLAN 第一批 V2 地牢地面与墙壁：地板变体 6→9（破损/苔藓/积水）+ pickFloorVariant 主题权重 + floorTone 明暗分区；水洼/积水 2 帧呼吸微光叠层（双路径）；墙体可疑裂缝墙 wall_*_face_s（SECRET_WALL_DECOR=21 预留 G2）、房间外角倒角与凹角压暗、侧门拱门门楣 door_*_arch；新增 9 种装饰精灵（木桶/木箱/石像/棺材/破损武器/吊灯/小祭坛/小神像/墙面符文）按哈希点缀；测试扩充与 floorVariant 单测；修复 e2e basic 读档金币偶发误报 | standard | DeepSeek-Flash | DeepSeek-Flash（主会话） | — | — | — | — | — |  | ok |
| UPGRADE-V3-FLOOR-THEME | IMPLEMENTATION_PLAN 第一批 V3 房间场景与楼层主题：新增 floorTheme.ts 楼层主题表（夜色/暗角/玩家与火把辉光/Boss 场地色/环境粒子），Renderer 光照画布与 2D 尘埃、ThreeWorld 尘埃点云共用 sampleDust（1 层尘埃 / 2 层磷火 / 3 层火星）；装饰点缀按主题倾向加权；三 Boss 法阵按层分化（毒绿三滴 / 暗红菱阵骨十字 / 紫色六芒魔眼）+ 各自 Boss 房夜色；IRoom.motif 预留五种特殊房间纹章与地面染色；RoomLayouts 新增中央平台房 platform 布局；新增 floorTheme 单测、更新地牢布局白名单 | standard | DeepSeek-Flash | DeepSeek-Flash（主会话） | — | — | — | — | — |  | ok |
| UPGRADE-V4-PLAYER-ANIM | IMPLEMENTATION_PLAN 第一批 V4 主角动画完善：玩家三向精灵表 17→20 帧（新增 cast 施法 / pickup 拾取 / victory 胜利欢呼姿态，死亡帧顺延 15–18、闪避 19）；Player 按武器类型选择 attack/cast，拾取非金币物品触发 pickup，一次性动作不被 idle/walk 覆盖；Game 胜利时切 victory 姿态；两条渲染路径攻击朝向判定纳入 cast；新增 renderer/playerGear.ts 实现装备外观（四档护甲肩甲 + 胸口稀有度宝石 + 迅捷靴靴口染色 + 11 种饰品手部坠饰，零分配复用，Renderer 与 ThreeWorld 同步叠画）；新增 playerGear 单测与玩家施法/拾取动画测试；文档与精灵审计同步 | standard | DeepSeek-Flash | DeepSeek-Flash（主会话） | — | — | — | — | — |  | ok |
| UPGRADE-V5-ENEMY-ELITE | IMPLEMENTATION_PLAN 第一批 V5 怪物动画与精英表现：怪物/Boss 动画集新增 chase（15fps）；史莱姆扑击与骷髅突进前摇发出直线预警带；修复 WebGL 路径精英怪缺金色光环与体型缩放；两条路径统一 1.5 倍精英体型 + 金色脉动环 + 词条色调覆层（狂战赤红/铁甲钢蓝/普通精英文金，受击不叠）；精英房锁门入场金环/碎光/横幅/震屏；更新并新增怪物测试 | standard | DeepSeek-Flash | DeepSeek-Flash（主会话） | — | — | — | — | — |  | ok |
| UPGRADE-V6-PARTICLE-LIGHT | IMPLEMENTATION_PLAN 第一批 V6 粒子与光照扩展：FxKind 新增 goo/bone/wisp 按敌人类型命中粒子；预警最后 30% 进度环闪白 + 触发瞬间白金色扩散爆闪环；蓄力光点双螺旋汇聚 + 蓄满一次金色光环；护盾罩双路径青色脉动环 + 护盾吸收碎光蓝环；治疗光环（≥2 点）；召唤阵法；光源补蜡烛/未开宝箱/神龛挖亮 + 精英房氛围色；测试与文档同步（第一批视觉基础完成） | standard | DeepSeek-Flash | DeepSeek-Flash（主会话） | — | — | — | — | — |  | ok |
| UPGRADE-UI-BATCH | IMPLEMENTATION_PLAN 第二批 UI（U1–U7）：主菜单纹章徽记/入场动画/流光/制作人员浮层；HUD 房间状态、本局用时、精英血条；背包道具排序/筛选与丢弃二次确认；升级卡稀有度（稀有色框/史诗金框光晕）与属性变化预览 upgradePreview；商店稀有度色条/购买闪光/15 金刷新商品；暂停查看角色浮层；设置特效强度档位（quality 入存档）；结算 2×5 网格扩展统计（最高连击/Boss 击败/伤害/武器/道具）与 RunStats.bossKills；测试与文档同步 | standard | DeepSeek-Flash | DeepSeek-Flash（主会话） | — | — | — | — | — |  | ok |
| UPGRADE-COMBAT-GAMEPLAY-F | IMPLEMENTATION_PLAN 第三~五批（可落地范围）：B1 大剑（震地斩技能 + 24×24/16×16 精灵）；B2 六把武器进化（锻造台二次强化触发，+15% 与各技能质变，mods.evolved 存档）；B3 Boss 登场/阶段演出、血条称号与蓄势无敌提示；B5 自爆虫（13 帧程序化精灵 + 蓄爆 AI + 范围引爆 + 分层刷怪池）；B6 精英/商店音乐曲目与切换；G2 诅咒房（预算×1.4、怪物强化、清场双倍奖励）与挑战房（三波车轮战 + 精英波 + 奖励）及小地图配色；G3 共鸣 5→10、6 组道具组合、3 套装备套装与背包装备套装进度；F5 特效强度档位（高/中/低/自动）与基于平均帧率的自动降级；测试、文档、部署同步 | standard | DeepSeek-Flash | DeepSeek-Flash（主会话） | — | — | — | — | — |  | ok |
| UPGRADE-F1-CODEX-HIDDEN-REST | IMPLEMENTATION_PLAN F1 图鉴与成就（CodexSystem 61 条图鉴 + 12 项成就、事件驱动解锁、abyss-dungeon:codex 持久化、主菜单图鉴/成就浮层六页签）；G2 补充：隐藏房（普通叶子房封门为可疑裂缝墙 + SecretWall 交互 + 稀有宝箱 + 发现后恢复门洞并揭示 + 存档记录）与休息房（首次进入恢复 30% 生命）；小地图修饰配色、存档合并、测试与文档同步 | standard | DeepSeek-Flash | DeepSeek-Flash（主会话） | — | — | — | — | — |  | ok |

## 任务占比（按任务数）

| 模型 | 任务数 | 占比 |
|---|---:|---:|
| DeepSeek-Flash | 43 | 75.4% |
| MiniMax-M4 | 14 | 24.6% |
| 合计 | 57 | 100% |

## Token 与费用（全部实际调用）

| 模型 | 来源 | 调用 | 输入 | 输出 | 缓存读 | 缓存写 | 估算费用 |
|---|---|---:|---:|---:|---:|---:|---:|
| DeepSeek-Flash | 子 Agent | 434 | 1,385,333 | 1,556,880 | 44,341,504 | 0 | 16.9994 CNY |
| DeepSeek-Flash | 主会话 | 1418 | 6,941,724 | 1,608,361 | 766,081,148 | 0 | 57.3936 CNY |
| DeepSeek-Flash | **合计** | 1852 | 8,327,057 | 3,165,241 | 810,422,652 | 0 | **74.3929 CNY** |
| MiniMax-M3.1-Flash | 子 Agent | 1 | 14,672 | 5 | 128 | 0 | — |
| MiniMax-M3.1-Flash | 主会话 | 0 | 0 | 0 | 0 | 0 | — |
| MiniMax-M3.1-Flash | **合计** | 1 | 14,672 | 5 | 128 | 0 | **—** |
| MiniMax-M4 | 子 Agent | 1 | 13,710 | 6 | 196 | 0 | 0.0687 CNY |
| MiniMax-M4 | 主会话 | 167 | 4,299,888 | 485,653 | 59,549,616 | 0 | 49.0774 CNY |
| MiniMax-M4 | **合计** | 168 | 4,313,598 | 485,659 | 59,549,812 | 0 | **49.1461 CNY** |

## 指标

- 任务总数：57
- DeepSeek-Flash 任务占比：75.4%
- MiniMax-M4 任务占比：24.6%
- 模型升级次数：0
- 失败任务数：2
- 任务成功率：96.5%

## 其他调用（探测等无任务头的子 Agent，不计入任务数）

| 实际模型 | 调用 | 输入 | 输出 | 缓存读 | 耗时(s) |
|---|---:|---:|---:|---:|---:|
| DeepSeek-Flash | 1 | 14,291 | 187 | 0 | 2.4 |
| MiniMax-M3.1-Flash | 1 | 14,672 | 5 | 128 | 1.5 |
| DeepSeek-Flash | 1 | 15,236 | 49 | 0 | 1.3 |
| MiniMax-M4 | 1 | 13,710 | 6 | 196 | 1.6 |
| DeepSeek-Flash | 1 | 15,236 | 90 | 0 | 1.3 |
