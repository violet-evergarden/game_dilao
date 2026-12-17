# 深渊地牢 —— 架构与设计规范

> 本文件由 MiniMax M4 编写，是所有开发 Agent 的共同依据。
> 跨模块接口以 `src/core/contracts.ts` 为准；本文件说明"为什么"和"怎么做"。
> 第 6～10 章的算法与数值是 M4 的设计，data/ 与各系统的实现必须与本文件一致。

## 1. 技术决策

| 决策 | 选择 | 理由 |
|---|---|---|
| 逻辑画布 | 640×360 | 1280×720 窗口 2 倍显示；始终整数倍放大。世界与 UI 都按 640×360 设计（2026-12 从 320×180 提升） |
| 瓦片 | 16×16 像素 | 屏幕可见 20×11 格，接近 Isaac 的房间视野 |
| 渲染 | 所有内容画在逻辑画布上，最后一次性整数倍放大到显示画布 | 整屏像素风格统一 |
| UI | 全部用 Canvas 绘制（不使用 DOM 控件） | 复古像素风格；PC 与手机完全一致 |
| 中文文字 | `PixelFont`：系统字体渲染到离屏小画布 → 二值化 → 缓存 → 最近邻放大 | 不依赖外部字体文件，仍是像素字 |
| 游戏循环 | `requestAnimationFrame` + 60Hz 固定步长累加器 | 逻辑与渲染分离 |
| 模块通信 | 直接调用 `IWorld` 上的系统接口；跨模块通知用事件总线 | 依赖单向、可并行开发 |
| 随机 | 玩法逻辑用可复现的 `RNG`；纯视觉用 `Math.random` | 存档靠种子重建地牢 |
| 资源 | 没有任何外部图片、音频、字体文件；不使用 Emoji | 全部由代码生成 |

## 2. 目录结构

```
src/
  main.ts                     入口：创建 Game 并启动
  core/
    contracts.ts              跨模块契约（M4 维护，改动需通知所有 Agent）
    math.ts  RNG.ts           叶子工具，可被任何模块直接 import
    Game.ts                   顶层：主循环驱动、状态机、界面切换、存档时机
    World.ts                  IWorld 实现：持有全部系统与实体，负责固定步进
    GameLoop.ts               rAF + 固定步长累加器
    InputManager.ts           键盘 + 鼠标 + 触摸
    Camera.ts  EventBus.ts
  renderer/
    Palette.ts                统一调色板（M4 维护）
    Renderer.ts               逻辑画布、整数缩放、世界绘制
    PixelRenderer.ts          像素绘制工具（静态方法）
    PixelFont.ts              中文像素文字
    SpriteManager.ts  AnimationManager.ts
    sprites/                  像素矩阵数据（纯数据，无逻辑）
      index.ts                registerAllSprites(sprites)
      playerSprites.ts  enemySprites.ts  bossSprites.ts  weaponSprites.ts
      tileSprites.ts  decorSprites.ts  itemSprites.ts  uiSprites.ts
  dungeon/
    DungeonGenerator.ts  Room.ts  Corridor.ts  TileMap.ts  FogOfWar.ts
    RoomLayouts.ts            房间布局模板
    EnemySpawner.ts           按层数与房间类型生成怪物
  entities/
    Entity.ts  Player.ts  Enemy.ts  Boss.ts  Projectile.ts  Ally.ts  Pickup.ts
  combat/
    CombatSystem.ts  WeaponSystem.ts  DamageSystem.ts
  systems/
    CollisionSystem.ts  LootSystem.ts  LevelSystem.ts  SaveSystem.ts
    AudioSystem.ts  FxSystem.ts
  items/
    Item.ts  Equipment.ts  ItemSystem.ts  ItemEffects.ts
    TreasureChest.ts  ShopStand.ts  Portal.ts  GroundItem.ts
  ui/
    UIKit.ts                  面板、按钮、滑块等即时绘制组件
    GameHUD.ts  InventoryUI.ts  Minimap.ts  MainMenu.ts  PauseMenu.ts
    SettingsUI.ts  LevelUpUI.ts  ResultScreen.ts  HelpScreen.ts  TouchControls.ts
  data/
    enemies.ts  weapons.ts  items.ts  equipment.ts  upgrades.ts
  styles/game.css
tests/                        vitest 单元测试（纯逻辑，不依赖 DOM）
docs/                         本文件、模型调用统计
tools/model-usage.mjs         双模型调用统计脚本
```

依赖规则：

- 叶子工具（`core/math.ts`、`core/RNG.ts`、`renderer/Palette.ts`、`renderer/PixelFont.ts`、`renderer/PixelRenderer.ts`、`ui/UIKit.ts`）可以被任何模块直接 import。
- 其余模块之间**只能**通过 `IWorld`（接口）和事件总线互相调用，不得 import 别的模块的具体实现类。
- `Game.ts` / `World.ts` 是唯一知道所有具体类的地方（组装根）。
- `data/*.ts` 只依赖 `contracts.ts`。

## 3. 运行模型

### 3.1 主循环（Game.frame）

```
1. input.poll()                         汇总本帧输入
2. 当前界面 screen.update(frameDt)       菜单 / 暂停 / 背包等，每帧一次
3. if state === 'playing':
     acc += min(frameDt, 0.1)
     steps = 0
     while acc >= FIXED_DT && steps < 5:
        if hitStop > 0: hitStop -= FIXED_DT; acc -= FIXED_DT; continue   // 顿帧
        world.update(FIXED_DT)
        input.consumeEdges()
        acc -= FIXED_DT; steps++
     if steps === 5: acc = 0            // 防止死亡螺旋
4. alpha = acc / FIXED_DT
5. if state !== 'menu': renderer.renderWorld(world, alpha)
6. screen.render(ctx)                   HUD 画在最上层
7. renderer.present()
8. input.endFrame()
```

### 3.2 逻辑步进顺序（World.update）

1. `time` 前进
2. `player.update`
3. 当前房间内的敌人 `update`（其他房间的敌人不更新、不绘制）
4. `allies` 更新
5. `combat.update`（子弹、状态效果、接触伤害）
6. `pickups` 更新（吸附、拾取）
7. `interactables` 更新 + 计算 `focus`
8. 房间逻辑：进入 / 上锁 / 清场 / Boss 触发 / 门
9. `fog.update`
10. 清理 `alive === false` 的实体（原地交换删除）
11. `camera.update`

### 3.3 状态机

```
menu ──新游戏/继续──▶ playing ◀──▶ paused
                         │  ▲
                         │  └── inventory
                         ├──▶ levelup（三选一，选完回到 playing；还有待选则继续选）
                         ├──▶ transition（换层黑屏）──▶ playing
                         ├──▶ dead ──▶ menu / 新游戏
                         └──▶ victory ──▶ menu / 新游戏
```

- 升级：`world.level.pending() > 0` 时进入 `levelup`。
- 失焦（`blur` / `visibilitychange` 隐藏）：`playing` → `paused`，并 `input.reset()`。
- 任何状态下按 Esc/P：暂停与游戏之间切换；背包（人物属性）按 M / I / B。

## 4. 坐标、相机、缩放

- 世界单位是像素，1 瓦片 = 16 像素，原点在地图左上角，Y 向下。
- 实体 `(x, y)` 是碰撞盒中心；`hw/hh` 是碰撞半宽高。
- 角色精灵的锚点在**脚底中心**，绘制位置 `(x, y + hh)`；按 `y + hh` 做 Y 排序（稳定的插入排序）。
- 人物朝向与武器朝向（2026-12 调整）：精灵左右翻转跟随移动方向（纯上下移动时保持上一次的左右朝向），站定时跟随瞄准方向；**武器显示朝向** `player.weaponAngle` 移动时跟随移动方向（上/下/左/右四个方向都会带动武器转向），站定时跟随瞄准方向；按住攻击或攻击后 0.25 秒内（`attackPose`）武器朝 `aimAngle`，与实际挥砍/射击方向一致。
- 渲染插值：`rx = px + (x − px) × alpha`，四舍五入到整数像素，避免亚像素抖动。
- 相机：左上角 = `round(目标 − 视口/2 + 震动偏移)`，平滑跟随（每帧向目标逼近 12×dt 的比例），不越出地图边界。
- 缩放：`scale = max(1, floor(min(宽·dpr / 640, 高·dpr / 360)))`；显示画布的像素尺寸 = `640·scale × 360·scale`，CSS 尺寸 = 像素尺寸 / dpr；两个画布都设 `imageSmoothingEnabled = false`（resize 会重置上下文状态，必须重新设置）。
- 指针 → 逻辑坐标：`x = (clientX − rect.left) / rect.width × 640`（y 同理用 360）。
- 竖屏手机：逻辑画布仍按宽度 1 倍显示，并在画面中央提示"请横屏游玩"。

## 5. 像素美术规范

> 完整的美术规范（调色板语义、轮廓与明暗阈值、尺寸锚点表、透明边缘约定、自动审计清单与新增素材流程）见 `docs/ART_STYLE.md`（2026-12 第 8 批）。

### 5.1 调色板

所有精灵与 UI 只使用 `renderer/Palette.ts` 中的颜色。精灵矩阵的每个字符查 `CHAR_COLORS`（该文件头部有速查表）。`SpriteDef.colors` 可以覆盖个别字符，用于同一形状换色。

### 5.2 绘制原则

- 角色、怪物、Boss 用 1 像素深色描边（`0` 或 `1`）；每种材质 2～3 个明度；光源统一在左上。
- 禁止 Emoji、禁止抗锯齿、禁止用大色块代替造型、禁止把角色画成纯几何体。
- 角色不旋转，只做水平翻转；武器与投射物可以旋转（指向 +x 方向绘制）。
- 动画帧之间只改动的像素越少越好，保持轮廓稳定。

### 5.3 尺寸与锚点

| 类型 | 尺寸 | 锚点 |
|---|---|---|
| 玩家 | 32×32（三向精灵表 `player` / `player_front` / `player_back`，17 帧） | 脚底中心 (16, 31) |
| 普通怪物 | 16×16（13 帧：idle 2 / walk 4 / attack 2 / hurt 1 / death 4） | 脚底中心 (8, 15) |
| Boss | 32×32（史莱姆王 / 骸骨领主）或 48×48（深渊之主） | 脚底中心 |
| 世界武器 | 24×24（`wpnw_*`，握柄即锚点） | 握柄处，指向 +x |
| UI 武器图标 | 16×16（`wpn_*`） | — |
| 投射物 | 8×8 | 中心，指向 +x |
| 道具 / 装备图标 | 12×12 | 中心 |
| UI 图标 | 8×8 | 中心 |
| UI 槽位 | 16×16 | 左上角 |
| 瓦片 | 16×16 | 左上角 |

### 5.4 精灵 key 命名（其他模块按这些 key 引用）

| key | 内容 | 动画集 |
|---|---|---|
| `player` | 冒险者 | idle, walk, attack, hurt, death, dodge |
| `slime` `skeleton` `archer` `ghost` `guard` | 五种怪物 | idle, walk, attack, hurt, death |
| `boss_slime` (32) `boss_bone` (32) `boss_abyss` (48) | 三个 Boss | idle, walk, attack, hurt, death |
| `ally_wisp` `ally_skeleton` | 召唤物 | idle, walk |
| `wpn_shortsword` `wpn_longsword` `wpn_bow` `wpn_staff` `wpn_fire` | 武器 | — |
| `proj_arrow` `proj_bolt` `proj_fire` `proj_enemy` `proj_bone` `proj_slime` `proj_abyss` | 投射物（8×8） | — |
| `floor_{1..3}_{0..3}` `wall_{1..3}_{top\|face}` `pillar_{1..3}` `pit_{1..3}` | 瓦片 | — |
| `door_{1..3}_{h\|v}_{open\|locked}` | 门 | — |
| `decor_*` | 地面装饰 | — |
| `torch` | 墙上火把 | 3 帧 |
| `chest_{0..4}_{closed\|open}` | 宝箱（数字 = 稀有度） | — |
| `shop_stand` `portal` | 货架、传送门 | portal 4 帧 |
| `pickup_coin` `pickup_heart` | 金币（4 帧旋转）、心 | — |
| `item_{道具id}` `eq_{装备模板id}` `upg_{强化id}` | 图标 | — |
| `ui_*` | 心、币、盾、槽位、按钮图标等 | — |

角色精灵表的帧布局统一为：0–1 idle，2–5 walk，6–7 attack，8 hurt，9–12 death（玩家另有 13 dodge）。

### 5.5 文字

`PixelFont.draw(ctx, text, x, y, { color, scale, align, shadow })`，字号 12（标题用 16 再放大）。实现：把文字画到离屏小画布，按 alpha 阈值二值化，结果按 `文字|颜色|字号` 缓存。数字与英文用等宽的像素数字精灵或同一套渲染。

## 6. 地牢生成算法（M4 设计）

`DungeonGenerator.generate(seed, floor)` 必须是纯函数：同一 `(seed, floor)` 永远得到同一张地图。内部用 `new RNG(hashInt(seed, floor))`。

### 6.1 参数

- 网格槽位 54×42 瓦片，最多 7×7 个槽位；地图固定为 `7×54+6 = 384` × `7×42+6 = 300` 瓦片，槽位 (3,3) 为起点（2026-12 第四批起房间整体放大 3 倍，`ROOM_SCALE = 3`）。
- 房间数：第 1 层 8～10，第 2 层 10～12，第 3 层及以上 12～15。
- 房间内部尺寸（瓦片）：起点 27×21，Boss 45×33，商店 33×21，宝箱 27×21，其余宽 27～45、高 21～33（旧版数值 × `ROOM_SCALE`）。
- 房间外墙 1 格厚。房间外框在槽位内的左上角 `ox ∈ [槽位左 + 3, 槽位左 + 54 − 3 − (w+2)]`，内部左上角 = `(ox+1, oy+1)`，随机取一个值（保证相邻槽位的房间之间至少隔 6 格）。

### 6.2 步骤

1. **生长房间树**。从槽位 (3,3) 出发，每放一个房间就把它记为之后新房间的父节点。候选 = 所有已放房间的四邻空槽位（越界、已占用跳过；与 3 个以上房间相邻的跳过）。权重 = `(相邻房间数 == 1 ? 3 : == 2 ? 1.2 : 0.4) × (父房间是最近放的 3 个之一 ? 1.6 : 1)`，按权重抽一个加入。候选为空则停止。
2. **叶子检查**。邻居数恰为 1 的房间叫叶子。要求叶子 ≥ 4，不足则换子种子重来。
3. **分配类型**。
   - 根 = Start。
   - Boss = 深度最大的叶子（深度 = 到根的房间步数）。
   - 其余叶子按深度从大到小：依次分配 Treasure、Shop，第 2 层起再分配一个 Treasure；叶子不够时从深度 ≥ 2 的普通房间里补。
   - Elite：第 1 层 1 个，第 2 层起 2 个，从深度 ≥ 2、未分配的房间里随机选（优先邻居数 ≥ 2 的）。
   - 其余 = Normal。
4. **确定尺寸与位置**（6.1）。
5. **挖房间与走廊**。对树的每条边（父 → 子，两槽位相邻）：
   - 水平相邻（西 A、东 B）：
     - 直线（50%）：`yd = rng.int(max(A.y, B.y), min(A.y+A.h, B.y+B.h) − 2)`；A 的门瓦片 = `(A.x+A.w, yd)` 与 `(A.x+A.w, yd+1)`，B 的门瓦片 = `(B.x−1, yd)` 与 `(B.x−1, yd+1)`；走廊地板 = x 从 `A.x+A.w+1` 到 `B.x−2`，行 `yd, yd+1`。
     - Z 形（50%）：`ydA`、`ydB` 各自在房间内部范围内随机且相差 ≥ 2（最多试 5 次，否则改直线）；`xm = floor((A.x+A.w + B.x−1) / 2)`；挖三段：A 门到 `xm` 的水平段（行 ydA, ydA+1）、`xm..xm+1` 列从 `min(ydA,ydB)` 到 `max(ydA,ydB)+1` 的竖直段、`xm` 到 B 门的水平段（行 ydB, ydB+1）。
   - 竖直相邻同理（北 A、南 B，门在 A 的下墙 `A.y+A.h` 与 B 的上墙 `B.y−1`）。
   - 走廊宽 2 格。
6. **生成墙**。所有与任意非 Void 瓦片八邻接的 Void 瓦片变成 Wall；门瓦片设为 Door。几何上走廊只会出现在两个房间之间的空隙，不会与第三个房间连通。
7. **布置障碍**（`RoomLayouts.ts`）。只对 Normal / Elite / Boss 房间；Start / Treasure / Shop 为 `open`。
   - 门内 2 格范围（与门内侧两格切比雪夫距离 ≤ 2）禁止放障碍。
   - 模板：`pillars`（对称四柱，可带中心柱）、`blocks`（随机 2×2 石块，水平镜像，50% 再垂直镜像）、`cross`（中心十字，隔一格放一个）、`ring`（围绕中心的矩形环，坑）、`pits`（2～4 个坑池，镜像）、`corners`（四角 L 形石柱）、`lanes`（交错的短墙段）。Boss 房间在 `open` 与四角石柱之间二选一。
   - 障碍不超过内部格数的 12%。放完后在房间内部做连通性洪泛（坑也算阻挡），要求所有可走格属于同一连通块；否则换模板重试，8 次失败则 `open`。
8. **装饰**。地面格 3.5% 概率放装饰（裂纹、骨头、苔藓、碎石、血迹、蛛网、水洼），左右镜像放置；门内 1 格不放。走廊地面 7%。墙面格（下方是地板的墙）12% 概率放火把。（房间放大 3 倍后密度调低，避免 9 倍面积下显得杂乱。）
9. **校验**。从起点房间中心对可走瓦片做洪泛：每个房间中心都可达；房间数在范围内；五种类型齐全；Boss 是叶子。不通过则换子种子重来（`hashInt(seed, floor, attempt)`），最多 50 次。
10. **兜底**。50 次都失败时用固定布局：8 个房间排成一条直线，类型依次为 Start、Normal、Normal、Treasure、Elite、Normal、Shop、Boss（始终有效）。生成函数最外层再包一层 `try/catch`，任何异常都回退到兜底布局。**绝不允许卡死或抛出未捕获异常。**

### 6.3 迷雾

- 每个瓦片三态：未探索 / 已探索 / 可见。
- 每 3 个逻辑帧更新一次：以玩家为中心、8.5 格为半径，对每个瓦片做视线检测（`collision.lineOfSight`），通过则为可见。上一帧可见的先降级为已探索。
- 玩家所在房间整体可见（含门），并揭示门外 4 格走廊。
- 渲染：未探索画纯黑；已探索不可见叠 55% 黑；实体只在其所在瓦片可见时绘制。

### 6.4 房间与刷怪

- 玩家进入未清理的战斗房间（Normal / Elite / Boss）：所有门上锁（瓦片变 `DoorLocked`），房间内敌人激活。
- 房间内敌人全部死亡：房间 `cleared = true`，门解锁，掉落清场奖励。
- 敌人只在所属房间激活时更新；敌人不会离开房间（门是墙）。
- 刷怪表（`data/enemies.ts` 的 `FLOOR_SPAWN`）：

| 层 | 怪物池（费用 / 权重） | 每房间预算 |
|---|---|---|
| 1 | slime 1/5，skeleton 2/3，archer 2/2 | 10～15 |
| 2 | slime 1/2，skeleton 2/4，archer 2/3，ghost 3/3，guard 4/1 | 16～22 |
| 3 | skeleton 2/4，archer 2/3，ghost 3/3，guard 4/2 | 24～32 |

按预算随机抽取（不超过预算），每种最少 1 个、最多 6 个；精英房间 = 1 个精英 + 预算一半的随从；Boss 房间只有 Boss。出生点离门至少 4 格。

## 7. 战斗系统（M4 设计）

### 7.1 操作

- 移动：PC 用 WASD / 方向键；手机用左半屏虚拟摇杆（手指落点为圆心）。
- 瞄准：PC 用鼠标位置；手机自动瞄准 110 像素内有视线的最近敌人，没有则沿移动方向。
- 攻击：按住持续攻击（受冷却限制）。
- 闪避：朝移动方向（静止时朝瞄准方向）冲刺，无敌帧，冷却 0.8 秒。
- 交互（E）：对 `world.focus` 执行 `interact()`。
- 切换武器（R）：两个武器栏互换（触摸端为双箭头按钮）。
- **背包入口**：PC 按 M / I / B，或点击（触摸）HUD 小地图右侧的「背包」按钮（`HUD_BAG_BUTTON`，PC 与触摸端通用）；触摸时点该按钮不会启动摇杆。
- **剑气斩（鼠标右键 / Q，2026-12 新增）**：按住鼠标右键（或 Q；触摸端为月牙按钮）开始蓄力，蓄力期间可正常移动（WASD），最多蓄力 3 秒（`SWORD_WAVE_MAX_CHARGE`），人物周围显示蓄力光环与进度弧，HUD 的 Q 技能格从下往上填充（青 → 满蓄金色闪烁）；松开后沿攻击方向（`aimAngle`）发出一道月牙剑气（`proj_wave`，穿透路径上所有敌人，每只命中一次），释放后冷却 1 秒（`SWORD_WAVE_COOLDOWN`）。蓄力比例 r = 蓄力秒数 / 3：伤害倍率 1.0 + 2.5×r（1.0～3.5 倍攻击力，可暴击），飞行距离 64 + 176×r 像素（速度 260 像素/秒），命中半径 6 + 8×r，击退 100 + 120×r，剑气绘制放大 2～4 倍，破甲 25%。实现：`Player.update` 处理蓄力/释放与冷却，`WeaponSystem.castSwordWave(chargeSec)` 生成投射物与释放特效；输入层 `InputState.skillHeld / skillDown / skillUp`。

### 7.2 玩家常量

碰撞半宽高 5；闪避持续 0.2 秒、速度 210 像素/秒，闪避期间及之后 0.15 秒无敌；受击后无敌 0.8 秒；交互半径 22 像素。

### 7.3 伤害公式

```
玩家 → 敌人：
  base   = stats.attack × info.damageMult
  crit   = rng < min(0.75, stats.critRate + (武器.critBonus + info.critBonus) / 100)
  amount = base × (crit ? stats.critDamage : 1) × rng.range(0.9, 1.1)
  def    = 敌人防御 × (1 − armorPen)
  final  = max(1, round(amount × (1 − def / (def + 20))))

敌人 → 玩家：
  final  = max(1, round(raw × (1 − 防御 / (防御 + 20))))
  先扣护盾（1 层抵消 1 点），再扣生命；无敌期间不受伤
```

- 吸血：造成伤害的 `stats.lifesteal` 比例转为生命，用概率取整（`floor(x) + (rng < frac ? 1 : 0)`）。
- 击退：敌人获得沿受击方向的速度 `knockback × (1 − knockbackResist)`，指数衰减。
- 顿帧：普通命中 0.03 秒，暴击 0.06 秒，Boss 阶段转换 0.12 秒。
- 震屏：玩家受伤 3 像素 / 0.2 秒；爆炸 2 像素 / 0.15 秒；Boss 砸地 4 像素 / 0.3 秒。

### 7.4 武器

- 近战：对扇形内（距离 ≤ range + 敌人 hw，夹角 ≤ arc/2）且有视线的敌人各造成一次伤害，播放刀光。
- 远程：生成投射物；`extraProjectiles` 时以 ±8° 扇形增加子弹。
- 实际冷却 = `武器.cooldown / stats.attackSpeed`（攻速上限 3 倍）。

### 7.5 状态效果

| 类型 | 效果 | 叠加规则 |
|---|---|---|
| burn | 每 0.5 秒造成 `power × 0.5` 点伤害（dot，不触发命中钩子） | 取最大 dps，时间刷新 |
| poison | 同上，按层数累加 dps | 层数累加（最多 8 层），时间刷新 |
| slow | 移动速度 × (1 − power)，上限 50% | 取最强，时间刷新 |
| stun | 无法移动与攻击 | 取最长时间；结束后 6 秒内免疫冰冻（Boss 的眩晕时间 ×0.3） |

### 7.6 怪物 AI

所有 AI 只在房间激活时运行；状态：idle → patrol → chase → windup → attack → recover。

- **史莱姆**（slime）：每 1.0 秒朝玩家跳一次（0.35 秒，3 倍速），其余时间静止；接触伤害。
- **骷髅兵**（melee）：直线追击；进入攻击距离后前摇 0.35 秒（停步、举刀），随后向前突进 28 像素，突进中碰到玩家造成伤害；恢复 0.4 秒。
- **弓箭手**（ranged）：有视线时保持距离（太近后撤，否则横向游走）；前摇 0.55 秒并显示瞄准线预警，然后射箭。
- **幽灵**（ghost）：飞行（无视坑），正弦摆动接近；每 3 秒进入 1.2 秒"虚化"（半透明、加速 1.5 倍）；接触伤害。
- **地牢守卫**（guard）：缓慢追击；前摇 0.6 秒并显示扇形预警，然后重击（范围 26、100°）；恢复 0.7 秒。
- 未发现玩家（超出警戒距离或无视线）时：在房间内随机巡逻（40% 速度，停 1～2.5 秒）。
- 敌人之间互相推开，避免重叠；被墙挡住超过 0.4 秒时随机选一个侧向绕行点。
- 受伤：闪白 0.1 秒 + 击退 + 短暂硬直（0.15 秒）；死亡：播放死亡动画（约 0.5 秒）后移除。
- 精英词条：`berserk`（生命低于 50% 时速度 +40%、攻击间隔 −30%）、`tank`（防御 +4、免疫击退）。精英 = 任意基础怪 ×3.2 生命、×1.5 攻击、精灵 2 倍绘制、金色光环。

## 8. 数值表（M4 平衡）

### 8.1 玩家基础属性

| 属性 | 初始值 |
|---|---|
| maxHp | 12（6 颗心，每颗 2 点） |
| attack | 10 |
| moveSpeed | 78 像素/秒 |
| attackSpeed | 1.0 |
| critRate | 5% |
| critDamage | 150% |
| defense | 0 |
| luck / pickupRange / lifesteal / goldBonus / xpBonus / regen | 0 / 26 / 0 / 0 / 0 / 0 |

最终属性 = 基础 + 装备 + 道具：`attack = (base.attack + Σattack) × (1 + ΣattackPct/100)`；`moveSpeed`、`attackSpeed` 同理按百分比（攻速上限 3.0）；`critRate` 上限 0.75；`defense` 上限 30。

### 8.2 武器（`data/weapons.ts`）

| kind | 名称 | 类型 | 伤害倍率 | 冷却 | 范围 | 弧度 | 击退 | 暴击加成 | 弹速 | 寿命 | 穿透 | 追踪 | 爆炸半径 | 灼烧 | 破甲 |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|---:|
| shortsword | 短剑 | 近战 | 1.0 | 0.34 | 24 | 120° | 90 | 0 | — | — | — | — | — | — | 0 |
| longsword | 长剑 | 近战 | 1.75 | 0.58 | 36 | 80° | 150 | 0 | — | — | — | — | — | — | 0 |
| bow | 弓箭 | 远程 | 0.85 | 0.40 | 150 | — | 60 | 10 | 230 | 0.65 | 0 | 0 | 0 | — | 0 |
| staff | 法杖 | 远程 | 1.2 | 0.62 | 220 | — | 40 | 0 | 140 | 1.6 | 0 | 4 | 0 | — | 0.5 |
| fire | 火焰法术 | 远程 | 1.3 | 0.95 | 180 | — | 50 | 0 | 150 | 1.2 | 0 | 0 | 20 | 3/秒 × 3 秒 | 0 |

### 8.3 怪物（`data/enemies.ts`）

| id | 名称 | AI | 生命 | 攻击 | 防御 | 速度 | hw/hh | 警戒 | 攻击距离 | 保持距离 | 冷却 | 前摇 | 接触伤害 | 弹速 | 经验 | 金币 | 飞行 | 击退抗性 |
|---|---|---|---:|---:|---:|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|:---:|---:|
| slime | 史莱姆 | slime | 30 | 1 | 0 | 36 | 5/5 | 100 | 12 | 0 | 0.9 | 0.3 | 1 | 0 | 5 | 1～4 | 否 | 0 |
| skeleton | 骷髅兵 | melee | 40 | 3 | 0 | 54 | 5/6 | 110 | 20 | 0 | 1.0 | 0.32 | 0 | 0 | 8 | 2～6 | 否 | 0.2 |
| archer | 弓箭手 | ranged | 26 | 3 | 0 | 44 | 5/6 | 140 | 160 | 64 | 1.6 | 0.55 | 0 | 130 | 9 | 3～7 | 否 | 0 |
| ghost | 幽灵 | ghost | 34 | 3 | 0 | 58 | 5/6 | 130 | 14 | 0 | 1.0 | 0.3 | 3 | 0 | 13 | 3～8 | 是 | 0.5 |
| guard | 地牢守卫 | guard | 95 | 4 | 3 | 34 | 7/7 | 110 | 24 | 0 | 1.7 | 0.6 | 0 | 0 | 20 | 6～12 | 否 | 0.7 |

按层缩放：生命 `× (1 + 0.5 × (层数 − 1))`，攻击与接触伤害 `+ (层数 − 1)`；精英生命 `×3.5`（2026-12 整体加强怪物后的数值）。

### 8.4 经验与升级

- 升级所需经验：`xpToNext(level) = 18 + 14 × (level − 1)`。
- 每次升级从下表抽 3 个不重复的选项（按权重，不超过各自上限）；`heal` 只在生命未满时出现。

| id | 名称 | 效果 | 权重 | 上限 |
|---|---|---|---:|---:|
| edge | 锋刃 | 攻击力 +20% | 10 | 8 |
| vigor | 强健 | 最大生命 +2，并回复 2 | 10 | 10 |
| haste | 急速 | 攻击速度 +15% | 9 | 6 |
| step | 轻步 | 移动速度 +10% | 8 | 5 |
| keen | 鹰眼 | 暴击率 +5% | 8 | 8 |
| tough | 坚韧 | 防御力 +2 | 7 | 6 |
| deadly | 致命 | 暴击伤害 +25% | 6 | 6 |
| heal | 治疗 | 立即回复 4 点生命 | 6 | — |
| greed | 贪婪 | 金币 +30 | 4 | — |
| wisdom | 博学 | 经验获取 +15% | 4 | 4 |
| fortune | 幸运 | 幸运 +1 | 4 | 5 |
| reach | 拾荒 | 拾取范围 +50% | 3 | 3 |
| gift | 馈赠 | 随机获得一个被动道具 | 2 | — |

## 9. 成长、装备与商店

### 9.1 被动道具（`data/items.ts`）

属性类道具只写 `mods`；带钩子的道具在 `items/ItemEffects.ts` 里实现。标签用于流派组合。

| id | 名称 | 稀有度 | 价格 | 标签 | 上限 | 效果 |
|---|---|---|---:|---|---:|---|
| whetstone | 磨刀石 | 普通 | 30 | might | 5 | 攻击力 +20% |
| heart_seed | 生命种子 | 普通 | 30 | vitality | 5 | 最大生命 +2 |
| clockwork | 发条装置 | 普通 | 35 | haste | 4 | 攻击速度 +15% |
| feather_boots | 轻羽靴 | 普通 | 30 | swift | 4 | 移动速度 +10% |
| hawk_eye | 鹰眼 | 普通 | 35 | crit | 5 | 暴击率 +5% |
| assassin_creed | 刺客信条 | 优秀 | 55 | crit | 3 | 暴击伤害 +50% |
| magnet | 磁石 | 普通 | 25 | gold | 2 | 拾取范围 +40 |
| greedy_hand | 贪婪之手 | 普通 | 30 | gold | 3 | 金币 +50% |
| clover | 四叶草 | 优秀 | 45 | luck | 3 | 幸运 +2 |
| giant_soul | 巨人之魂 | 稀有 | 80 | might, vitality | 1 | 最大生命 +4，攻击力 +10%，移动速度 −5% |
| glass_cannon | 玻璃大炮 | 史诗 | 110 | might, crit | 1 | 攻击力 +50%，暴击率 +10%，最大生命 −4 |
| vampire_fang | 吸血獠牙 | 优秀 | 60 | vitality | 3 | 吸血 +4% |
| regen_spring | 再生之泉 | 优秀 | 55 | vitality | 2 | 每秒回复 0.2 生命 |
| fire_core | 火焰核心 | 优秀 | 50 | fire | 3 | 攻击附加灼烧：每层 +2/秒，持续 3 秒 |
| oil_flask | 油瓶 | 优秀 | 50 | fire | 2 | 灼烧中的敌人死亡时爆炸（半径 22，伤害 = 攻击力 ×(0.75 + 0.25×层数)） |
| hot_blood | 炽热之血 | 稀有 | 80 | fire | 1 | 灼烧伤害翻倍 |
| blast_rune | 爆炸符文 | 稀有 | 85 | crit, fire | 2 | 暴击时在目标处爆炸（半径 18，伤害 = 攻击力 ×0.8） |
| frost_rune | 寒冰符文 | 优秀 | 50 | frost | 2 | 攻击减速 30%（第 2 层 45%），持续 2 秒 |
| ice_hammer | 碎冰锤 | 稀有 | 75 | frost | 2 | 对减速或眩晕的敌人伤害 +40%（第 2 层 +60%） |
| frozen_heart | 冰霜之心 | 史诗 | 110 | frost | 1 | 命中已减速的敌人时使其眩晕 1 秒 |
| thunder_stone | 雷石 | 优秀 | 55 | storm | 3 | 命中后 25% 几率连锁闪电：60 像素内最多 3（+层数−1）个敌人，各受攻击力 ×0.6 伤害 |
| storm_eye | 风暴之眼 | 稀有 | 80 | storm, swift | 2 | 闪避时对 48 像素内所有敌人造成攻击力 ×1.2 伤害并眩晕 0.4 秒 |
| ghost_lantern | 幽灵灯笼 | 优秀 | 60 | summon | 3 | 召唤 1 个鬼火（每层 +1，最多 3），每 1.2 秒向 90 像素内最近的敌人射击（攻击力 ×0.5） |
| bone_horn | 骷髅号角 | 稀有 | 85 | summon | 2 | 击杀后 20%（第 2 层 30%）几率召唤骷髅友军（存活 12 秒，近战攻击力 ×0.8） |
| thorn_armor | 荆棘甲 | 优秀 | 50 | guard | 2 | 受伤时对 80 像素内的攻击者反弹 2 倍（第 2 层 3 倍）伤害 |
| guardian_shield | 守护之盾 | 稀有 | 90 | guard | 1 | 每 8 秒获得 1 层护盾（最多 2 层） |
| twin_rune | 双子符文 | 稀有 | 80 | haste | 2 | 远程攻击 30%（第 2 层 50%）几率多发 1 颗 |
| pierce_arrow | 穿透箭矢 | 优秀 | 50 | crit | 3 | 远程攻击穿透 +1 |
| berserk_mark | 狂战之证 | 优秀 | 55 | haste | 1 | 生命低于 30% 时伤害 +50% |
| venom_sac | 毒囊 | 优秀 | 45 | poison | 4 | 攻击附加中毒：每层 +1.5/秒，持续 4 秒，可叠层 |

### 9.2 装备（`data/equipment.ts`）

| baseId | 名称 | 部位 | 词条 | 特殊效果 | 权重 | 价格 |
|---|---|---|---|---|---:|---:|
| cloth | 布甲 | 护甲 | 防御 +1 | — | 5 | 35 |
| leather | 皮甲 | 护甲 | 防御 +2 | — | 4 | 55 |
| chain | 锁甲 | 护甲 | 防御 +4 | — | 3 | 85 |
| plate | 板甲 | 护甲 | 防御 +6，移速 −5% | — | 2 | 120 |
| ring_crit | 暴击指环 | 饰品 | 暴击率 +8 | — | 5 | 40 |
| amulet_life | 生命护符 | 饰品 | 最大生命 +4 | — | 5 | 40 |
| boots_swift | 迅捷靴 | 饰品 | 移速 +10% | — | 5 | 40 |
| ring_might | 力量之戒 | 饰品 | 攻击力 +12% | — | 4 | 60 |
| ring_haste | 急速指环 | 饰品 | 攻速 +12% | — | 4 | 60 |
| magnet_ring | 磁力戒指 | 饰品 | 拾取范围 +40，金币 +20% | — | 4 | 35 |
| lucky_coin | 幸运金币 | 饰品 | 幸运 +2，金币 +25% | — | 3 | 55 |
| fang_ring | 吸血戒指 | 饰品 | 吸血 +3% | — | 3 | 90 |
| shield_charm | 护盾护符 | 饰品 | — | `shield_room`：进入房间时获得 1 层护盾 | 2 | 90 |
| thorn_brooch | 荆棘胸针 | 饰品 | — | `thorns`：被近战击中时反弹 100% | 3 | 65 |
| ember_ring | 余烬之戒 | 饰品 | — | `ember`：攻击附加灼烧 1.5/秒 × 2 秒 | 3 | 65 |
| frost_ring | 霜冻之戒 | 饰品 | — | `chill`：攻击减速 20% × 1.5 秒 | 3 | 65 |

生成规则（`LootSystem.rollEquipment`）：

- 稀有度权重 `[60, 25, 10, 4, 1]`，每点幸运让第 r 档权重 `× (1 + 0.15 × luck × r)`；`minRarity` 以下的档位直接跳过。
- 词条数值 `× [1, 1.25, 1.5, 1.8, 2.2][稀有度]` 后取整（非零值至少为 1）。
- 稀有及以上额外获得 1 条随机词条：最大生命 +2 / 暴击率 +3 / 攻击力 +5% / 移速 +5% / 攻速 +6% / 防御 +1。
- 名称前缀：`['', '优秀的', '稀有的', '史诗的', '传说的'][稀有度]`。
- 武器实例：`mods.attackPct = [0, 10, 22, 36, 55][稀有度] + 8 × (level − 1)`，同样吃额外词条。
- 价格 = 模板价格 × `[1, 1.6, 2.6, 4.2, 7][稀有度]` × `(1 + 0.15 × (level − 1))`。

### 9.3 掉落

| 来源 | 金币 | 心（回复 2） | 装备 | 被动道具 |
|---|---|---|---|---|
| 普通怪 | `goldMin～goldMax`（1～3 枚） | 6% | 4% × (1 + 0.1×幸运) | 1.5% × (1 + 0.1×幸运) |
| 精英怪 | ×3 | 40% | 70%（至少优秀） | 25% |
| 宝箱 | 10～18 | — | 1 件（至少优秀） | 1 个 |
| Boss 宝箱 | 30～45 | — | 1 件（至少稀有） | 1 个 |

清场奖励：战斗房间清场后 25% 几率在房间中心掉落 1 个心。

### 9.4 商店

商店房间上方站着店主（可交谈，给购物提示），前面并排 5 个货架：武器（至少优秀）、护甲或饰品、被动道具 ×2、心（回复 4）。价格 = 基础价格 × `(1 + 0.1 × (层数 − 1))`，心的价格 = `15 + 5 × 层数`。在货架前按交互键打开商店界面（`ui/ShopUI.ts`）：列出全部货物的图标、名称（稀有度配色）、词条与说明、价格，点击"购买"或方向键 + 回车购买；金币不足 / 满血 / 道具满层时拒绝并提示；已售出的货物标记为已售出。离开商店时自动存档（已售出的货架状态写入 `soldShop`）。

### 9.5 背包规则

- 5 个装备栏：武器 ×2、护甲 ×1、饰品 ×2；背包 8 格，存放未装备的装备。
- 地面装备按交互键拾取：对应栏位为空则直接装备，否则进背包；背包满则提示"背包已满"。
- 被动道具走过即拾取；已满层则转为 10 金币。
- 背包界面可装备 / 卸下 / 丢弃（丢弃 = 在脚边生成地面装备）。

## 10. Boss 设计

通用循环：缓慢逼近或绕行 → 从当前阶段的模式表里抽一个（不连续重复）→ 执行 → 等待 `interval` 秒。阶段切换：血量比例达到阈值时短暂无敌并咆哮 0.8 秒，清空敌方子弹，播放 `bossPhase` 音效与震屏。Boss 免疫击退，眩晕时间 ×0.3。死亡：1.2 秒连环爆炸后消失，生成 Boss 宝箱与传送门。

| 层 | Boss | 精灵 | 生命 | 攻击 | 阶段（血量阈值） | 模式 |
|---|---|---|---:|---:|---|---|
| 1 | 史莱姆王 | `boss_slime` 32×32 | 420 | 2 | P1 100% / P2 60% / P3 30% | hopSlam、ringSpit、summon |
| 2 | 骸骨领主 | `boss_bone` 32×32 | 760 | 2 | P1 100% / P2 60% / P3 30% | aimedVolley、dashCharge、spiral、summon、spikeRain |
| 3 | 深渊之主 | `boss_abyss` 48×48 | 1200 | 3 | P1 100% / P2 66% / P3 33% | meteor、fan、blink、ringBurst、abyssRay、summon |

模式说明（`entities/Boss.ts`）：

- `hopSlam`：在玩家位置放圆形预警（半径 26，0.9 秒）；Boss 腾空 0.7 秒飞向落点（只画影子）；落地造成范围伤害，P2 起落地再放一圈 8 发子弹。
- `ringSpit`：前摇 0.5 秒后放射 12 发子弹（速度 80）；P2 起 0.4 秒后错位再放一圈。
- `summon`：前摇 0.6 秒，在离玩家 ≥ 40 像素处召唤随从（史莱姆王召史莱姆，骸骨领主召骷髅兵，深渊之主召幽灵），场上随从上限 6。
- `aimedVolley`：前摇 0.45 秒，向玩家方向扇形射出 3 发（阶段越低越多，最多 5 发，间隔 6°），速度 130。
- `dashCharge`：沿指向玩家的方向画直线预警（长 170、宽 16，0.7 秒），然后以 320 像素/秒冲刺到撞墙或到头，冲刺中接触伤害；P2 起连续两次。
- `spiral`：原地 3 秒，每 0.12 秒射出 2～3 发，角度每次 +0.35 弧度，速度 75。
- `spikeRain`：在玩家位置及周围 70 像素内放 6～9 个圆形预警（半径 15，0.8 秒），触发时对圈内的玩家造成伤害。
- `meteor`：5 个圆形预警（半径 18，1.0 秒），一个在玩家位置，其余在 60 像素内随机；触发时爆炸伤害。
- `fan`：向玩家方向射出 5 发（±24°）子弹，速度 120；P3 连续两轮。
- `blink`：0.3 秒淡出，随机传送到离玩家 ≥ 60 像素的地面点，0.3 秒淡入。
- `ringBurst`：3 圈各 16 发，间隔 0.5 秒，圈与圈之间错开半格，速度 70。
- `abyssRay`：从 Boss 发出 3～5 条等间隔的直线预警（长 220、宽 10，0.9 秒），触发时对带宽内的玩家造成伤害。

所有伤害 = Boss 攻击值；子弹伤害 = `attack − 1`（至少 1）。

## 11. UI 布局（640×360）

> 下面的示意图仅示意分区；实现坐标已整体按 640×360 重排（2026-12 起参考暗黑破坏神 2 的布局）：
> - **电脑模式**：底部是暗黑 2 式控制台——左下生命宝珠（红色液面 = 生命比例）、右下经验宝珠（蓝色液面 = 经验比例，显示等级）、中间 216×52 的技能面板：左「攻击」技能格（当前武器图标 + 冷却压暗，标签"左键"）、中「切换武器」格（副武器图标，标签"Q"）+ 4 格道具腰带、右「闪避」技能格（`skill_dodge` 图标 + 冷却，标签"空格"）；面板上方一行当前武器与伤害小字。顶部细栏只留层数与金币。右上角为暗黑 2 式小纸娃娃装备栏：上排饰品 ×2，下排 武器 / 护甲 / 武器，空槽显示淡色部位提示图标，已装备槽右下角有稀有度宝石；道具栏在其下方 3 列。
> - **左上小地图（2026-12 第六批）**：放大的常驻小地图 90×70（逻辑 4,24；格子 10×8，5×5 房间徽记居中），「背包」按钮紧跟其右侧（`HUD_BAG_BUTTON = { x: 98, y: 26, w: 46, h: 16 }`）。**右侧常驻人物属性面板已隐藏**，属性改在背包界面中列查看（PC 按 M / I / B 或点「背包」按钮）。
> - **触摸模式**：保留顶部状态栏（心形生命、经验条、金币）、顶部居中武器条（含 `skill_dodge` / `skill_swap` 图标）、右侧竖排装备栏，左下道具格移到放大的小地图下方（y = 98），避开摇杆与按钮。
> - **背包界面**：左侧为暗黑 2 式纸娃娃——角色 3 倍预览居中，饰品槽在上排两侧、武器槽在左右两侧、护甲槽在下方；其下是背包 8 格与道具格（9 列）。
> - **升级三选一**：两步确认——点击（或 ←→）卡片只是选中（金框 + "已选中"），再点「确认选择」按钮（或回车）才生效，防止误触。
> - 技能图标在 `renderer/sprites/skillSprites.ts`（16×16）：`skill_attack`、`skill_dodge`、`skill_swap`、`skill_interact`。
> - 全屏地图 380×264；触摸按钮见 `core/touchLayout.ts`。

```
+----------------------------------------------------------------+
| 层1/3  ♥♥♥♥♥♥  Lv3 [====XP====]                        ◈ 125 |  顶部 14px
| +------+                                             +------+  |
| |小地图|                                             |武器1 |  |
| | 44×36|                                             |武器2 |  |
| +------+                                             |护甲  |  |
| |道具  |                                             |饰品1 |  |
| |8×8格 |                                             |饰品2 |  |
| +------+                                             +------+  |
|                                                                |
|                       （游戏画面）                              |
|                                                                |
|              [E] 开启宝箱                                      |
|        短剑 伤害10 冷却0.34s   [闪避]  [切换]                  |  底部 16px
+----------------------------------------------------------------+
```

- 顶部：层数、心形生命（每颗 2 点，半心显示）、等级与经验条、金币。
- 左侧：小地图（44×36，只画已探索房间；Tab 打开全屏地图）；下方是道具图标格。
- 右侧：5 个装备栏（16×16）。
- 底部居中：当前武器图标、名称、伤害、冷却条；闪避与切换武器的冷却图标。
- Boss 血条：顶部居中（宽 140），带名字。
- 提示消息：画面中上方。
- 触摸设备：左下虚拟摇杆；右下攻击（大）、闪避、交互、切换武器四个圆形按钮；右上角暂停按钮。底部武器信息在触摸模式下上移，避免被按钮遮挡。

界面清单：主菜单（新游戏 / 继续 / 设置 / 操作说明 / 最佳纪录）、暂停、设置（主音量、音效、音乐、屏幕震动、伤害数字、全屏）、背包（装备栏、背包格、属性、选中物品详情与操作）、升级三选一、失败、胜利、操作说明。

## 12. 存档

- LocalStorage 键：`abyss-dungeon:save`、`abyss-dungeon:settings`、`abyss-dungeon:best`。读写都包在 `try/catch` 里，失败时静默降级（不存档但游戏照常）。
- 存档内容见 `SaveData`。读档时用 `(seed, floor)` 重新生成地牢（必须与存档时完全一致），再套用已清理 / 已进入 / 已开箱 / 已售出 / Boss 已击败等标记；玩家出现在起点房间（若 Boss 已击败则出现在 Boss 房间）。
- 存档时机：进入新楼层后、打开宝箱后、购买后、每 15 秒自动（仅当不在战斗中）、暂停时、页面隐藏时、`beforeunload`。
- 死亡或胜利：清除存档，更新最佳纪录。

## 13. 音效

`AudioSystem` 用 Web Audio API 实时合成：振荡器（方波 / 三角波 / 锯齿波）+ 噪声 + 包络。每个 `SfxName` 一个短小的合成配方；`MusicTrack` 是简单的步进音序器（低音 + 主旋律），音量默认较低。首次用户手势时 `unlock()`。同一音效 30 毫秒内不重复触发（防止叠音爆音）。

## 14. 性能与稳定性

- 子弹、粒子、飘字、拾取物全部用对象池；`spawnProjectile` 从池中取，`reset` 复用。
- 更新循环里不创建临时对象（不 `new`、不 `{}` 字面量、不闭包、不数组展开）；活动列表原地交换删除。
- 精灵在启动时一次性编译成离屏画布；运行时不做逐像素操作。
- 粒子上限 256；同屏敌人上限 40。
- 渲染只画视口内的瓦片；地图按 8×8 瓦片分块缓存（最多 64 块，LRU），门单独动态绘制。
- 每帧逻辑步最多 5 步；标签页恢复时不追帧。
- 任何生成 / 读档 / 换层失败都不能让游戏卡死：捕获异常、提示并回退。

## 15. 开发约定

- 注释与提交说明用中文；标识符用英文。
- 不修改 `contracts.ts`、`Palette.ts` 与本文件；确需修改时在报告里写明，由 M4 统一处理。
- 每完成一个任务必须实际运行 `npm run typecheck`（涉及逻辑的还要 `npm test`），并如实报告结果。
- 单元测试只测纯逻辑（地牢生成、碰撞、伤害、掉落、升级、存档、迷雾、道具效果），不依赖 DOM 与 Canvas。
- 调试：开发模式下把 `game` 挂到 `window.__abyss`，便于自动化测试读取状态。

## 16. 品质升级（2026-12 全面优化批次）

### 16.1 画面与环境
- **动态光照**：`Renderer.drawLighting` 在 160×90（1/4 分辨率）离屏画布上铺一层地牢夜色（`AMBIENT_DARK = 0.46`），再用 `destination-out` 径向渐变挖出光源：玩家（半径 78，呼吸闪烁，蓄力时更亮）、可见火把（半径 46，摇曳）、传送门（紫色微光）。光源画布按 4 倍最近邻放大叠到逻辑画布，保持像素块状衰减。
- **漂浮尘埃**：`Renderer.drawDust` 每帧绘制 22 个确定性轨迹的 1 像素尘埃，低成本环境动画。
- **Boss 血条阶段刻度**：血条上按 `BossDef.phases[i].hpThreshold` 画出阶段切换刻度线。
- **音效**：新增 `wave`（剑气斩：风声 + 上扬剑鸣）；`AudioSystem.startAmbient` 在解锁后启动低频风声环境音床（噪声 → 170Hz 低通 → 接到音乐总线，跟随音乐音量）。

### 16.2 新玩法内容
- **地刺陷阱 `items/SpikeTrap.ts`**：不可交互的 `IInteractable`，周期 3 秒（安全 2.0s → 预警 0.45s 闪烁 → 出刺 0.55s），各陷阱相位错开；出刺瞬间对站在上面的玩家造成 `2 + floor(floor/2)` 点伤害（`hazard`，走无敌帧）。`World.placeTraps` 用种子确定性放置：每层 `2 + 层数` 个，只放在普通房间（避开事件房、门内 3 格与房间中心）。
- **事件房 `items/EventShrine.ts`**：每层从普通房间按种子选一间作为事件房（不刷怪、`cleared = true`），中心放一个神龛，四种之一：
  - `spring` 治愈泉水：回复 40% 最大生命（满血不消耗）
  - `altar` 恶魔祭坛：献祭 3 点生命换一个随机被动道具（生命 ≤ 3 时拒绝）
  - `cup` 命运圣杯：花 20 金币，35% 道具 / 25% 装备 / 20% +45 金币 / 20% 落空
  - `forge` 锻造台：花 30 金币把当前武器 `mods.attackPct += 10`
  使用状态存进存档 `openedChests`（uid：`${floor}-${roomId}-ev`）。
- **永久成长 `systems/MetaProgress.ts` + `ui/MetaUI.ts`**：每次冒险结算按 `max(1, 层数×2 + ⌊击杀/4⌋ + 通关?12:0)` 发放「灵魂结晶」；主菜单「灵魂祭坛」里用结晶购买跨局保留的永久强化（体魄 +2 生命 / 力量 +5% 攻击 / 财富 +15 初始金币 / 幸运 +1 / 再生 +0.15/秒，各有等级上限与递增价格）。数据存 `abyss-dungeon:meta`；新开一局时 `World.newGame` 调用 `meta.applyTo(this)` 后 `items.recompute()`。单局成长（等级/装备/道具/强化）仍每局重置。
- **流派共鸣 `ItemSystem.RESONANCES`**：按道具标签累计层数（`tagCount`），达到门槛激活：烈焰（fire≥3，灼烧 +30%）、寒冰（frost≥2，减速 +15%）、疾风（haste≥2，攻速 +8%）、守护（guard≥2，防御 +2）、锐眼（crit≥3，暴击率 +5%）。属性类在 `recompute()` 里生效，异常状态类在 `dispatchAttack()` 末尾生效；背包属性面板会列出当前已激活的共鸣；新激活时弹出提示。
- **新增精灵**：`eventSprites.ts`（`event_spring` / `event_altar` / `event_cup` / `event_forge`，16×16）。

## 17. 渲染与体验升级（2026-12 第二批）

### 17.1 Three.js 世界渲染层（`renderer/ThreeWorld.ts`）
- **分层**：WebGL 画面（Three.js）与世界逻辑坐标一一对应（640×360 逻辑单位，正交相机 `OrthographicCamera`，场景 y 向上：`sceneY = 360 − logicalY`）；UI 仍在独立的 2D 逻辑画布上绘制，`Renderer.present()` 把 UI 画布按整数倍最近邻叠到最上层的显示画布上。`index.html` 的 `#game` 被包进 `.game-stage` 容器，WebGL 画布垫在下面。
- **WebGL 渲染器**：`WebGLRenderer({ antialias: false, alpha: false })`，输出 sRGB；画布始终按逻辑分辨率（640×360）渲染，再由 CSS `image-rendering: pixelated` 整数倍放大，填充率为 1/scale²，移动端与软件渲染下也能稳定帧率。所有 `CanvasTexture` 使用 `NearestFilter`、关闭 mipmap。
- **静态地形**：沿用 Renderer 的 8×8 瓦片分块构建器（`ensureChunk`），每块画进 128×128 离屏画布后包装成 `CanvasTexture` + 单个 `PlaneGeometry` 网格（z = −1000，1 次 draw call/块，LRU 淘汰时同步 `dropChunk` 释放纹理）。
- **精灵池**：门、火把、交互物（宝箱 / 货架 / 店主 / 传送门 / 地面装备 / 事件神龛 / 地刺陷阱）、拾取物、角色、武器、投射物全部通过对象池化的 `THREE.Sprite` 绘制（每个精灵共享几何体、独立 SpriteMaterial；只有贴图变化时才 `needsUpdate`）。纹理缓存按 `key|flash|flip` 生成白色受击剪影 / 水平翻转版本。
- **像素点云特效**：特效层由 `FxSystem.renderWith(sink)` 驱动（Canvas2D 版 `render()` 保留给回退路径），Three 端用 `THREE.Points`（1×1 与 2×2 两层，顶点色）绘制粒子、刀光弧线、连锁闪电、蓄力进度弧、弹道拖尾；飘字用 `PixelFont.getCanvas()` 的二值化位图作为 `CanvasTexture` 精灵（带黑色投影）；扩散圆环、技能预警填充用精灵面片绘制（`ringTex` / `discTex` / `whiteTex`）。粒子、刀光、闪电全部在 Three 中渲染，坐标换算在 `ThreeWorld` 内完成。
- **动态光照与迷雾**：光照仍在 160×90 画布上计算（玩家 / 火把 / 传送门），作为挂在相机下的全屏 `CanvasTexture` 面片（z = 200）叠在世界上；迷雾状态按瓦片画进 160×90 画布（z = 150）由 Three 渲染；漂浮尘埃为 22 个 `THREE.Points` 顶点。
- **回退**：`new ThreeWorld()` 失败（无 WebGL）时 `Renderer` 自动使用原 Canvas2D `renderWorld2D` 路径，逻辑与 UI 不受影响；`renderer.mode` 暴露 `'webgl' | 'canvas'`。
- **对象池/分配**：`PointBatch` 使用定长 `Float32Array` 与 `DynamicDrawUsage`；`entityScratch` 复用排序数组；纹理缓存有上限（帧纹理 900 / 文字 420，超出整体释放）。

### 17.2 UI 设计规范（`ui/theme.ts` + `ui/UIKit.ts`）
- **色彩 token**：`THEME`（深石面板 `#1c1724`、内嵌底 `#120f1a`、暗金边框 `gold1`、高亮金 `gold2`、焦点金 `gold3`、米白正文、灰褐次级文字 `#b3a58f`、危险红、生命红、魔法蓝紫、经验青绿、流派色 `SCHOOL_COLORS`、稀有度色 `rarityColor`）。`Palette.UI_COLORS` 同步为同一套语义色。
- **面板**：`PixelRenderer.panel` 改为统一石质面板——右下方 2px 投影 → 四角切 1px 的暗金边框 → 深石底色 → 内侧上/左高光与下/右阴影 → 四角金饰铆钉（小面板自动省略）。`UIKit.panelTitle` 提供标题栏（凸起底色 + 高光 + 暗金分隔线 + 左右装饰）；`divider` 为带中央菱形的分隔线；`titleText` 为双层投影的 2 倍大标题。
- **按钮**：`UIKit.button` 统一为石质金边按钮（投影、四角金饰、悬停提亮 + 两侧金箭头、选中金色描边、按下下沉、`primary` 金色强调、`danger` 暗红、`disabled` 置灰）；`MenuList` 与所有界面共用。
- **其它组件**：`slotFrame`（品质物品格：`ui_slot` + 稀有度内框 + 底部品质条 + 选中金色括角 + 悬停亮边）、`countBadge`（层数角标）、`tagChip`（流派标签 / 共鸣进度）、`tooltip`（悬停提示框）、`meter`（装饰进度条）、`slider` / `toggle`（金边滑块与开关）、`keyCap`（按键帽）、`drawToasts`（石质横幅提示）。
- **字体层级**：标题 2 倍（`titleText`）/ 区块小标题（金色）/ 正文（米白）/ 次级（灰褐）/ 弱提示（灰紫）；修复了 `PixelFont.draw` 在 `scale > 1` 时居中 / 右对齐未乘缩放倍数的偏移问题。

### 17.3 玩法与数值改动
- **每把武器独立技能**（右键 / Q 按住蓄力，松开释放，冷却 1.0～1.3 秒由 `WeaponDef.skillCooldown` 决定）：短剑 剑气斩（`castSwordWave`）、长剑 旋风斩（360° 横扫 + 强击退，蓄满眩晕 0.6s）、弓箭 箭雨（3～7 支扇形穿透箭）、法杖 追踪魔弹（2～6 枚环形散开后追踪 + 预判）、火焰法术 烈焰新星（大火球，爆炸半径 24～44、灼烧 3～6/s）；空手回退为剑气斩。`IWeaponSystem.castWeaponSkill(chargeSec)` 按武器分派；`WeaponDef` 新增 `skillName / skillDesc / skillCooldown / skillIcon`；新增技能图标 `skill_whirl / skill_volley / skill_bolt / skill_nova`，HUD 技能格与触摸端月牙按钮图标随之切换。
- **近战距离**：短剑 24 → 32，长剑 36 → 46。
- **远程弹道**：`CombatSystem` 用线段—圆扫掠判定（`segDistSq`）避免高速子弹穿过敌人 / 玩家；撞墙额外检查线段中点；追踪弹搜索半径 90 → 150 并带 0.12s 预判提前量；箭矢每帧拖尾，大号弹体（火球 / 剑气）拉长并带侧向火星；`Renderer/ThreeWorld.drawProjectile` 绘制像素拖尾短线和放大火焰粒子。
- **商店出售 `items/ShopTrade.ts`**：`sellPriceOfEquipment`（原价 40%）、`sellPriceOfItem`（原价 35%），均至少 1 金币；`sellEquipment` / `sellItem` 负责移出背包或扣 1 层、加金币、播放 `coin`、提示并发出 `equipment:changed`（触发存档）。`ShopUI` 增加「购买 / 出售」双标签页（购买页按钮几何保持不变）。
- **人物高清化**：玩家精灵升级为 24×24、三张 17 帧精灵表（`player` 侧面、`player_front` 正面、`player_back` 背面），6 帧步态（触地 / 过渡 / 抬腿通过交替）+ 3 帧攻击 + 呼吸待机；`IPlayer.viewDir` 跟随移动方向，攻击时按瞄准方向选表（`renderer/playerView.ts`）；行走时脚下扬起细小尘土。`Renderer/ThreeWorld/InventoryUI/MainMenu` 统一按 `playerSheet()` 选表。
- **地图可读性**：`tileSprites.ts` 重做对比度（地面压暗低对比、墙顶 / 墙面提亮为亮石砖、柱顶更亮、深坑纯黑坑心 + 亮坑沿）；`Renderer.buildChunk` 生成相邻关系明暗——地面贴障碍物处 1～3px 接触阴影，墙体临空地一侧 1px 高光 + 暗描边，柱 / 坑补暗描边。
- **HUD 信息**：右侧新增人物属性速览面板（攻击 / 防御 / 攻速 / 移速 / 暴击 / 暴伤 / 吸血 / 幸运，PC 与触摸端共用）；电脑模式道具格改为 4 列品质格（层数角标、悬停提示名称 / 稀有度 / 流派 / 说明 / 加成），装备格悬停显示词条与武器技能；技能格图标随武器切换。
- **Boss 奖励防卡死**：`World.spawnBossRewards` 通过 `safeRewardSpot` 把宝箱与传送门放到周围 3×3 瓦片均可通行的位置（Boss 死在墙边也不会生成在障碍里）；`Portal.radius` 14 → 18。

### 17.4 测试
- 新增 `tests/shop.test.ts`（出售定价与出售逻辑）、`tests/combat.test.ts` 增加近战射程 / 五把武器技能 / 扫掠碰撞 / 追踪弹测试；`tests/sprites.test.ts` 更新为 24×24×17 帧×3 张玩家表与新技能图标；`tests/player.test.ts` 替身补 `castWeaponSkill`。
- `tools/shot.mjs` 的无头 Chrome 改用 ANGLE + SwiftShader 以启用 WebGL（真实浏览器不受影响），并加固临时目录清理；`tools/e2e/boss.mjs` 击败 Boss 后卸下测试机器人、换层等待放宽以适配无头软件渲染首帧；`tools/e2e/misc.mjs` 增加商店出售步骤。
- `tools/e2e/helpers.mjs` 新增 `waitReady`（轮询等待 `window.__abyss` 就绪），所有用例在无头软件渲染下不再依赖固定等待时间。

### 17.5 主角体型 / 手持武器 / 场景细节（2026-12 第三批）

- **主角 32×32**：`sprites/playerSprites.ts` 用 `Pen`（坐标 ×4/3 重光栅化）把 24 空间设计稿画进 32×32 网格，锚点 `(16,31)`；腿部按像素空间重画（4px 宽腿、3 行靴子、脚尖）；15% 不透明像素阈值对死亡残骸帧单独补了几粒残骸。`tests/sprites.test.ts` 的尺寸期望同步为 `[32,32]`；背包角色预览改为 2 倍（64px）并重排了左侧槽位；主菜单主角站姿下移 4px。
- **手持武器摆位 `renderer/weaponView.ts`**：`computeWeaponPose(world, rx, ry)` 返回复用单例：
  - 肩部基准点 `(rx, ry − 10)`，握柄沿瞄准方向前伸 `GRIP_DIST = 10`，右手侧偏移 `HAND_SIDE = 2`（`−sin·2, cos·2`）；蓄力时 `−2`，挥砍时 `+3.5·sin(progress·π)` 前探；
  - 朝向判定与旧版一致（按住攻击或攻击姿态用 `aimAngle`，否则 `weaponAngle`）；攻击动画期间 `rotation = aim + (progress − 0.5)·0.9π`；
  - `behind = sin(aim) < −0.35`：朝上时武器与双手画在人物身后（2D 在 `drawEntities` 前后各画一遍；Three 用 `z = playerZ − 0.25`），不再糊在脸上；
  - 世界武器新精灵 `wpnw_shortsword / wpnw_longsword / wpnw_bow / wpnw_staff / wpnw_fire`（24×24，锚点在握柄：刀剑/法杖 `(4,12)`、弓 `(15,12)`）；UI 图标继续用 16×16 的 `wpn_*`；
  - 握柄上叠 4×4 手部像素 `HAND_PATTERN`（`o` 描边 / `n` 亮肤色 / `M` 暗肤色；2D 用 `drawHand2D`，Three 用 `handTex` 精灵）；双手武器（长剑/弓/法杖/火焰）在握柄后方 6px 再画一只副手；
  - 主角脚下椭圆影子加宽到 18px（2D 与 Three 一致）。
- **场景细节**：
  - `tileSprites.ts`：新增 `floor_?_4`（大石板）、`floor_?_5`（裂纹旧砖）、`wall_?_face_b`（裂纹 + 崩角）、`wall_?_face_c`（苔藓 / 第三层为晶簇）、`wall_?_top_b`（缺角顶面）；`buildChunk` 用 `variant % 6` 与 `(variant>>2)&3` 选变体。
  - `decorSprites.ts`：新增 `decor_candles / decor_rubble / decor_mushrooms / decor_skulls / decor_vines / decor_chain`（均 ≤16×16，走既有 `decor_` 前缀校验）；`buildChunk` 按瓦片哈希在空装饰的墙根 / 墙边格子上补充摆放（蜡烛/骷髅堆 1/17、1/29；碎石 1/23；蘑菇 1/31），墙面脸瓦片按 `(hsh>>5)&15` 叠藤蔓 / 铁链。
  - `roomDecor.ts`：`paintRoomMotifs(g, world, originX, originY, chunkPx)` 在分块缓存里绘制房间地面纹章——Boss 房六芒召唤法阵（双环 + 刻度 + 六芒星 + 魔眼 + 四角菱形）、商店房金边织纹地毯 + 流苏 + 菱形花纹、宝箱房金色圆徽、起点房青绿阵纹、精英房暗红战纹；只影响静态地形，不改任何逻辑。
- **氛围光照**：
  - `Renderer.renderLightCanvas` 房间氛围色（Boss `rgba(30,9,28,0.55)`、商店 `rgba(18,10,12,0.44)`、默认 `rgba(8,6,20,0.46)`）；除玩家 / 火把 / 传送门外，新增未使用神龛、火焰弹（随 scale 增大）、追踪魔弹、深渊弹与 `FxSystem.forEachLight` 提供的大号扩散圆环（爆炸 / 技能）作为瞬时照明；最后叠椭圆暗角（vignette）。
  - 同一遍计算顺带收集 `GlowLight[]`（屏幕逻辑坐标）：暖色火把、玩家（蓄力时青色）、传送门紫光、神龛、火焰弹 / 奥术弹、FX 圆环颜色。Three 层用加法混合精灵池（`glowTex` 径向渐变 + `AdditiveBlending`，`renderOrder = 12`、`z = 320`，画在光照覆盖层之上）；2D 回退用 `lighter` 合成模式的径向渐变（`drawGlows2D`）。
  - `IFxSystem` 新增可选 `forEachLight?(cb)`。
- **测试**：新增 `tests/weaponView.test.ts`（姿势/前后层/双手副手/蓄力后收/挥砍前探 5 项）；`tests/sprites.test.ts` 更新玩家尺寸 32×32、`wpnw_` 24×24 与 `weaponSprites` 前缀；`tools/e2e/helpers.mjs` 新增 `waitFor` 轮询助手，`basic` 用例的暂停/设置/背包状态切换改为等待条件满足（保留全部断言，避免无头软件渲染帧率波动导致的偶发超时）。

### 17.6 三倍房间 / 地图房间类型徽记 / 主角立体光影 / 跳跃闪避（2026-12 第四批）

- **房间放大 3 倍（`dungeon/DungeonGenerator.ts`）**：
  - `MAP_W = 384, MAP_H = 300`，槽位 `SLOT_W = 54, SLOT_H = 42`（7×7 槽位，边距 3，中心槽位 3）；新增常量 `ROOM_SCALE = 3`。
  - `assignGeometry`：起点 `9×7 → 27×21`、Boss `15×11 → 45×33`、商店 `11×7 → 33×21`、宝箱 `9×7 → 27×21`、普通房 `rng.int(9,15)×rng.int(7,11)` 各乘 3；兜底 8 房链 `widths = [27×7, 33, 45]`、`heights = 21×7`（末间 33）。
  - `RoomLayouts.ts` 模板全部按房间面积缩放：`buildBlocks` 对数上限 `clamp(floor(w·h/180), 1, 8)`（不足 8 退回旧布局）、`buildRing` 椭圆半轴 `clamp(round(0.1w),1,5) / clamp(round(0.1h),1,4)` 且周长需 ≤ 上限、`buildPits` 上限 `clamp(floor(w·h/240), 1, 5)`、`buildCorners` 臂长在 `w≥24 && h≥18 && cap≥20` 时为 3、`buildLanes` 行偏移按 `h` 比例（`h≥18` 用 25% / 75%）且分段长 `clamp(floor(0.2w), 2, 8)`。
  - 刷怪同步：`data/enemies.ts` 的 `FLOOR_SPAWN` 预算提升到 1 层 10–15 / 2 层 16–22 / 3 层 24–32；`EnemySpawner.MAX_SAME_KIND` 4 → 6。
  - 装饰密度：`decorate()` 房间地面装饰概率 0.09 → 0.035（镜像成对）、走廊 0.09 → 0.07；`Renderer.buildChunk` 自动点缀的哈希阈值放宽（蜡烛 1/97、骷髅 1/131、墙边碎石 1/107、蘑菇 1/149、藤蔓与铁链各 1/32），避免 9 倍面积下显得杂乱。
  - 纹章随尺寸缩放（`renderer/roomDecor.ts`）：`bossCircle` 环宽 `max(2, round(r/44))`、刻度与魔眼按半径比例；`shopRug` 宽 `min(w−56, 208)` 高 `min(h−90, 60)`；`paintRoomMotifs` 半径改为 `clamp((minSide−48)·0.36, 10, 132)`（Boss）、`clamp(minSide·0.15, 12, 56)`（宝箱 / 精英）、`clamp(minSide·0.17, 14, 60)`（起点）。
  - 测试同步：`tests/dungeon.test.ts` 宽高 384×300；`tests/spawner.test.ts` 同屏同种上限 6；`tests/fog.test.ts` 可见瓦片上界 `start.w·start.h + 300`；`tests/player.test.ts` `TestEnv` 增加 `fx`。
- **地图房间类型徽记（`ui/Minimap.ts`）**：
  - 5×5 像素字形表 `GLYPHS`：起点（▶ 实心三角）、战斗（✕）、已清（✓）、宝箱（实心菱形）、精英（八角星爆）、商店（圆环钱币）、首领（骷髅）、事件（空心菱形）、未知（?）。每个类型有 `FILL` 底色与 `INK` 墨色（`LEGEND` 8 项）。
  - `markOf(room, eventRoomId)`：`eventRoomId()` 扫描 `world.interactables` 中带字符串 `kind` 与布尔 `used` 的对象（EventShrine）反查所在房间；该类房间优先显示事件徽记；已清的精英 / Boss 用暗化底色 + 亮墨色，未清的普通战斗房显示 `combat` 或 `cleared`。
  - `drawRooms`：已探索房间画底色 + 居中徽记（小地图 scale 1、全屏地图 scale 2，scale>1 时带 1px 深色投影）；已探索房间的相邻未探索格画暗底 `#1a1624` + 边框 `#4f4a62` + `unknown` 问号。`renderFull` 底部紧凑图例（每项 = 徽记 + 名称，共 8 项宽 312px 适配 380px 面板）。
- **主角立体光影（`renderer/sprites/playerSprites.ts`）**：
  - 腿部 `legSide / legFront`：左列受光色 `p`、右列背光 `o`，靴口高光 `P/p`、鞋底 `o`；上装 `upperSide / upperFront`：兜帽右侧椭圆阴影、兜帽受光高光 `U`、围巾上沿高光 `H` 与下沿阴影 `g`、躯干右下阴影椭圆 + 胸口高光 `P` + 肩部高光、腰带左侧受光 `O` 与带扣高光 `J/K`。
  - `DODGE` 帧重画为腾空跃姿：双腿收起、双臂张开、围巾向左上方飘起；帧表尺寸与数量不变（仍 32×32、17 帧）。
- **跳跃闪避**：
  - `contracts.ts` 的 `IPlayer` 新增 `jumpHeight: number; landTime: number;`；`entities/Player.ts` 常量 `JUMP_HEIGHT = 14`、`LAND_TIME = 0.12`。闪避期间 `progress = 1 − dodgeTime / DODGE_DURATION`，`jumpHeight = sin(progress·π)·14`；起跳瞬间 `landTime = 0` 并 `fx.burst('dust', x, y+hh)` + `fx.ring(x, y+hh, 8, '#b9b7c4', 0.14)`；闪避结束归零 `jumpHeight`、置 `landTime = 0.12` 并迸发落地尘土 + 更大圆环（半径 11、时长 0.18）；`landTime` 每帧递减，`reset / resetProgress / 死亡` 归零。
  - 渲染（2D `Renderer.drawEntity` 与 Three `ThreeWorld.drawEntity` 同逻辑）：玩家影子拆成两层——外圈淡影 `sw·1.45`（alpha `0.14·(1−0.4jr)`）与内圈实影 `sw`（alpha `0.34·(1−0.35jr)`，`sw = 18·(1−0.3jr)`，`jr = min(1, jump/14)`），跳得越高影子越小越淡；人物精灵与武器整体上移 `jumpHeight`（武器姿态用 `ry − jumpHeight` 计算肩部与握柄）；闪避残影的基准 y 抬升 `jump·0.5`（`ry − jump*0.5 − dy*k*9 + hh`），随跳跃拉出弧线。`PixelRenderer.shadow` 增加可选 `alpha` 参数。
  - 测试：`tests/player.test.ts` 新增「跳跃闪避：离地高度按弧线先升后落，落地归零并有余韵与落地尘土」。

### 17.7 战斗反馈分级 / 连击 / 无敌反馈 / WebGL 坐标修复（2026-12 第五批，品质升级 P1）

- **伤害类型 → 反馈表（`combat/DamageSystem.ts`）**：`FEEDBACK: Record<DamageKind, Feedback>` 决定每种伤害的爆点 / 圆环 / 音效 / 顿帧 / 飘字颜色 / 敌人白闪时长：
  - `melee`：`hit` 爆点 + `hit` 音 + 30ms 顿帧 + 红色飘字；`projectile`：同爆点与音，顿帧 20ms；
  - `aoe`：`spark` 爆点 + 橙色环（半径 10）+ 50ms 顿帧 + 亮橙飘字 `#ffb066`；
  - `dot`：**不顿帧、不播打击音、不累加连击**，只出小号飘字（灼烧橙 `#ff9a4a` / 中毒绿 `#9be05a`，由 `DamageInfo.status` 区分）与极小元素粒子（灼烧 `ember`、中毒 `poison`），白闪缩短为 0.05s；
  - `thorns`：`spark` 爆点、无音、无顿帧、淡紫飘字 `#c9a6ff`；`summon`：`magic` 爆点 + `hit` 音（无顿帧）、青绿飘字 `#8ee8d0`；
  - 暴击统一覆盖：`crit` 爆点 + 橙金环（半径 11、0.16s）+ `crit` 音 + 60ms 顿帧 + 橙金大字。
  - 导出 `DAMAGE_TEXT_COLORS` 供测试与 UI 引用。`DamageInfo` 新增可选 `status?: StatusType`；`CombatSystem.updateStatuses` 跳伤时传入 `status: s.type`。
  - 击杀反馈：普通怪紫色环（14）；精英额外 `crit` 爆点 + 金色环（20、0.3s）+ `ui:toast`「精英击杀」；Boss 额外 `explosion` 爆点 + 大橙金环（26、0.45s）。
- **连击（`contracts.ts` 新增 `COMBO_WINDOW = 3`，`IPlayer` 新增 `combo / comboTimer / maxCombo`）**：
  - `DamageSystem.damageEnemy` 中非持续伤害（且实际造成伤害）后 `combo++`、`comboTimer = COMBO_WINDOW`、更新 `maxCombo`；`Player.update` 递减计时，归零时 `combo = 0`；`Player.takeDamage`（只要未处于无敌并真正结算，即使全被护盾吸收）立刻清零；`resetProgress / reset / 死亡` 清零；不写入存档。
  - `GameHUD.drawCombo`：连击 ≥ 2 时在小地图下方（逻辑 8,78）显示石质小牌「连击 ×N」+ 底部剩余时间条；2～9 米白、10～24 金色、≥25 橙红；末尾 0.5 秒闪烁；PC 与触摸模式共用。
- **无敌帧 / 受击可见反馈（`renderer/feedback.ts` 共享规则，2D 与 Three 双路径共用）**：
  - `contracts.ts` 导出 `HIT_INVULN = 0.8`（原 `Player.ts` 私有常量移入契约）；`invulnBlinkAlpha(player, elapsed)`：无敌期间（非闪避中）以 8Hz 在 0.4 / 1.0 不透明度之间闪烁，人物精灵、手持武器与双手像素一起应用（`Renderer.drawEntity/drawWeapon`、`ThreeWorld.drawEntity/drawWeapon`）；
  - `hurtRing(player)`：受击后 `HIT_INVULN` 开始的前 0.3 秒内，在脚下画红色脉冲环（半径 9→14、透明度 0.7→0），2D 用 `PixelRenderer.circle` + `globalAlpha`，Three 用 `ringTex` 精灵 + 透明度；闪避无敌不算"刚受伤"；
  - `hurtFlashColor(isPlayer, flash)`：玩家受击剪影改为红色 `#ff6b6b`，敌人仍为白色。
- **WebGL 路径修复（`renderer/ThreeWorld.ts`）**：
  - `drawCanvasSprite(tex, cx, cyScene, ...)` 的 `cyScene` 改为直接使用场景坐标（y 向上）。此前该函数对传入的 y 再做一次 `LOGICAL_H − cy` 取反，而所有调用点（影子 `discTex`、蓄力环 / 受伤环 `ringTex`、地刺 `trapTex`、地面装备底光、手部像素 `handTex`、FxSink 的 `ring` / `circleFill`）传入的已经是场景 y，导致这些元素在 WebGL 模式下被画到屏幕外（影子、技能扩散环、范围预警圈填充、蓄力环均不可见）。
  - `ringTex` 圆环改为 2px 厚（半径 24～28 的双像素环），缩小时最近邻采样不再大量丢像素；所有扩散环（升级、暴击、落点、冲击波、预警圈）在 WebGL 下恢复可见。
- **测试**：新增 `tests/feedback.test.ts`（DoT 不顿帧 / 不累加连击 / 按元素配色，近战与弹道顿帧档位，暴击覆盖，范围 / 反伤 / 召唤差异，精英击杀提示，`feedback.ts` 纯函数规则）；`tests/player.test.ts` 新增连击超时 / 受伤 / 重开清零用例；`tests/helpers/fakeWorld.ts` 的 `fx` 替身新增 `burst / text / ring` 调用记录与玩家连击字段。

### 17.8 属性面板收进背包 / M 键 / 放大小地图（2026-12 第六批）

- **隐藏常驻属性面板**：`GameHUD.render` 不再调用 `drawStatsPanel`（方法及 `STATS_X/Y/W` 常量已删除），PC 与触摸模式的右侧不再常驻属性速览；完整属性（攻击 / 防御 / 攻速 / 移速 / 暴击 / 暴伤 / 吸血 / 幸运 / 拾取范围 / 金币与经验加成 / 再生等 14 项）、流派共鸣与装备对比仍在 `InventoryUI` 中列显示。
- **M 键打开背包（人物属性）**：`InputManager` 的 `KeyM` 与 `KeyI / KeyB` 同样 `latch('inventory')`，`Game` 在 playing 状态打开背包、`InventoryUI` 在背包状态再次按下时关闭（与 I / B 行为一致）；`HelpScreen` 按键行改为「I/B/M — 背包·人物属性」；README 操作表同步。
- **小地图放大**：`Minimap` 单元格 7×6 → 10×8；`GameHUD` 常驻小地图区域 60×48 → 90×70（逻辑 4,24，最大 7×7 槽位 = 70×56 居中）；「背包」按钮右移到 x=98（`core/touchLayout.ts`）；连击牌与触摸模式道具格下移到 y=98（x=60 避开道具格），避免与放大的小地图重叠。
- **e2e**：`tools/e2e/basic.mjs` 增加 M 键开 / 关背包断言，背包按钮点击坐标更新为屏幕 (242, 68)。

### 17.9 美术规范与素材审计（2026-12 第八批，IMPLEMENTATION_PLAN V1）

- **`docs/ART_STYLE.md`**：统一像素美术规范正文——风格定位、调色板语义表、1px 深色轮廓规则（暗轮廓色 = 相对亮度 ≤ 0.06 的调色板颜色；幽灵可用深蓝 `v`；`ally_wisp` / 瓦片 / 装饰 / 特效 / UI 图标豁免）、光源左上与 2～3 档明度、尺寸与锚点表、透明边缘（字符矩阵天然无半透明）、命名与帧布局、自动审计清单、新增素材流程。
- **`tests/sprites.test.ts` 新增审计**（865 → 2032 项）：`colors` 覆盖值必须在 `Palette` 内；单色帧不得是 `C`（`#e85aa8` 缺图占位色）且覆盖率 < 50%；孤立单像素（8 邻域无邻居）非 `decor_*` 为 0、`decor_*` ≤ 2；深色轮廓覆盖率（角色含幽灵 / Boss / 召唤物 ≥ 0.60、实体道具 / 装备 / 武器 / 投射物 / 宝箱 / 商店物件 ≥ 0.40）与暗部像素占比（角色 0.20～0.90、实体道具 ≥ 0.25）；实体道具每帧 ≥ 3 色；锚点为整数、在画布内、同表一致，角色锚点 `floor(w/2), h-1`（`ally_wisp` 居中）。
- **`PixelGrid.outline` 修复**：旧实现用 `下标 ± 1` 再取模计算待描边格，画布左 / 右边缘会绕回到上一行行尾 / 下一行行首，`boss_bone` 骨杖贴右边缘时 9 帧在第 0 列出现孤立 `0` 像素；改为先判断越界再入队。新增 `tests/pixelGrid.test.ts`（描边边缘回归、内部描边、shift / scaleY 基础行为）。
- **对照表复核**：用 `tools/sprite-preview.mjs` 生成角色 / Boss / 怪物 / 武器与道具 / 装备 / 事件 / 技能 / UI 图标两张放大对照表，确认调色板、描边与光源方向一致；16px 怪物与 32px 主角的分辨率落差评估留待 V5。

### 17.10 地牢地面与墙壁升级（2026-12 第九批，IMPLEMENTATION_PLAN V2）

- **地板变体 6 → 9 种**（`tileSprites.ts`）：新增 `floor_*_6` 破损（碎坑 + 深色底 + 亮边碎片）、`floor_*_7` 苔藓（第三层 `FLOOR` 字符映射为紫色晶簇斑）、`floor_*_8` 积水（左上高光浅水洼）；`FLOOR` 字符表追加 `K/S/V/W/G/E` 6 个占位字符。`pickFloorVariant(theme, hash)` 按主题权重表 `FLOOR_WEIGHTS`（每个主题 9 项权重和 100，`hash % 100` 落桶）选择变体：石制地牢 `[24,14,15,10,15,13,4,3,2]`、腐朽墓穴 `[12,16,12,11,10,15,8,12,4]`、深渊 `[15,14,14,9,12,16,12,2,6]`；Renderer 与 ThreeWorld（水洼微光判定）共用。
- **明暗分区**（`Renderer.floorTone`）：4×4 瓦片一区的低频哈希分成约 32% 偏暗 / 14% 偏亮区块（`rgba(6,4,14,0.13)` / `rgba(210,205,235,0.045)`），再按 `hash % 9` 给少量单格叠 0.10 暗 / 0.035 亮，叠在地板之后、装饰与贴墙阴影之前（Pillar / Door 下的地板同样处理）。
- **水洼 / 积水呼吸微光**：新精灵表 `decor_puddle_shine`（12×6，2 帧，锚点 6,3）；可见范围内 `decor=10`（水洼装饰）或地板变体为 8 的瓦片上以 1.6fps 交替叠画（交互式水洼透明度 0.9 / 积水 0.65）——2D 在 `renderWorld2D` 的动态层（火把循环之后）、Three 在 `drawTorches` 末尾绘制，z 略高于地形低于实体。
- **墙体**：
  - 可疑裂缝墙 `wall_*_face_s`：倒 U 形细缝 + 崩口，比普通裂纹墙更规整；`contracts.ts` 新增 `SECRET_WALL_DECOR = 21`，`buildChunk` 对 `decor[i] === SECRET_WALL_DECOR` 的墙面格优先使用该变体（G2 隐藏房接入生成）。
  - 墙角过渡：`buildChunk` 邻接明暗阶段对「四邻均不临空地、仅与空地斜对角相邻」的墙顶格（即 4 个房间外角）朝外两边补亮边、朝内凹角 3×3 压暗、外角点 2×2 受光倒角石。
  - 拱门门楣 `door_*_arch`（16×16 透明底拱圈 + 楔石 + 短门柱）：`buildChunk` 遍历 `world.dungeon.rooms[].doors`，对 `vertical === false`（左右侧墙、两格竖排）的门洞取上方墙格盖拱圈；上下墙门洞本身 `door_*_v_open` 已是拱形暗门。
- **新增装饰精灵**（`decorSprites.ts`，全部走 `decor_` 前缀与既有审计豁免）：`decor_barrel`（12×14）、`decor_crate`（12×12）、`decor_statue`（12×16）、`decor_coffin`（14×10）、`decor_broken_weapon`（12×9）、`decor_chandelier`（16×12）、`decor_altar`（14×12）、`decor_idol`（10×13）、`decor_runes`（16×16 透明底叠层）、`decor_puddle_shine`（12×6×2 帧）。`buildChunk` 自动点缀：墙根（上方是墙）新增木箱 `hsh%197`、木桶 `hsh%211`、小神像 `hsh%223`、破损武器 `hsh%229`；墙边（左右是墙）新增棺材 `hsh%241`；开阔地新增石像 `hsh%251`、小祭坛 `hsh%181`；墙面（face）新增符文 `wv===7`；墙顶新增吊灯 `wv===5 && (hsh&3)===0`（约 1/32）。全部为纯视觉、不参与碰撞，不改地牢生成逻辑与存档。
- **测试**：`tests/sprites.test.ts` 的 `REQUIRED` 扩展到 `floor_*_0..8`、`wall_*_face_s`、`door_*_arch` 与新装饰 key，`expectedSize/expectedFrames` 增加 `decor_puddle_shine`（12×6、2 帧）；新增 `tests/floorVariant.test.ts`（9 变体齐全、256 哈希全覆盖、各主题倾向差异、越界回退）。`tools/e2e/basic.mjs` 在读档对比前先 `stopBot` 并等 500ms 让吸附中的金币结算完，消除暂停 / 背包往返期间机器人又拾取金币导致的偶发金币数不一致。

### 17.11 楼层主题、Boss 场地氛围、特殊房间纹章与中央平台房（2026-12 第十批，IMPLEMENTATION_PLAN V3）

- **楼层主题表 `renderer/floorTheme.ts`**（纯视觉，Renderer 与 ThreeWorld 共用）：
  - 每层一组 `FloorThemeDef`：`ambient`（夜色）、`vignette`（暗角外圈不透明度）、`playerGlow` / `torchGlow`（辉光色）、`bossAmbient`（Boss 房场地夜色）、`dust`（环境粒子配置）。
  - 三层：① 古老石制地牢 `rgba(8,6,20,0.46)`、暖金玩家光 `#ffd9a0`、缓落尘埃 22 个 `#b9b7c4`（保持原观感）；② 腐朽墓穴 `rgba(9,17,14,0.50)`、黄绿光 `#d8f2b4` / 绿火把 `#9fe06a`、上浮磷火 16 个（青绿 / 毒绿 / 青蓝）；③ 熔岩深渊 `rgba(22,7,18,0.52)`、紫光 `#dcb8ff` / 紫火把 `#c77dff`、上升火星 20 个（橙 / 橙红 / 黄）。
  - `roomAmbient(theme, roomType)`：Boss 房 → 该层 `bossAmbient`（史莱姆王毒绿暗、骸骨领主暗红、深渊之主深紫）；商店房 → 暖色 `rgba(18,10,12,0.44)`；其余 → 楼层默认夜色。
  - `sampleDust(theme, i, t, out)`：屏幕空间 640×360 循环取样的纯函数（位置 / 透明度 / 颜色下标），Renderer `drawDust`（2D）与 ThreeWorld `updateDust`（点云，缓冲上限 22 = `MAX_DUST`，每帧先清零颜色再按本层 `count` 写入）共用同一份公式。
- **装饰主题倾向**（`Renderer.buildChunk`）：腐朽墓穴骷髅 `hsh%79`、棺材 `hsh%113`、蘑菇 `hsh%59`、藤蔓 `wv∈{1,6}`；熔岩深渊破损武器 `hsh%151`、符文 `wv∈{7,3}`；其余维持 V2 阈值。
- **Boss 房法阵按层分化**（`roomDecor.ts` `bossCircle(g,cx,cy,r,floor)`）：外环 / 虚线环 / 内环 / 12 刻度 / 四角菱形的骨架不变；1 层毒绿 + 三滴黏液三角与中心大液滴；2 层暗红 + 内接菱形与四角交叉骨 + 眼窝牙列；3 层紫色 + 六芒星与魔眼（原设计）。
- **特殊房间视觉预留**：`contracts.ts` 的 `IRoom` 追加可选 `motif?: 'hidden' | 'cursed' | 'challenge' | 'rest' | 'teleport'`（G2 生成器写入）；`roomDecor.paintRoomMotifs` 对带 `motif` 的普通房绘制对应纹章（`cursedMark` 紫红裂纹眼、`challengeMark` 双环交叉剑、`restSeal` 暖色火苗、`teleportSeal` 蓝色传送阵、`hiddenSeal` 低透明度青绿暗记）；`Renderer.floorTone` 通过 `motifTint(motif)` 给对应房间地板叠 8%～10% 色调。未设置 `motif` 时行为与之前完全一致。
- **中央平台房布局 `platform`**（`RoomLayouts.ts`，`TEMPLATES` 增为 8 种）：以房间中心为中心、`pw = clamp(floor(w·0.13),2,5)`、`ph = clamp(floor(h·0.13),2,4)` 的可行走平台，外一圈深坑环；正上 / 正下留 2 格宽桥（列 cx..cx+1）、正左 / 正右留 2 格宽桥（行 cy..cy+1）；坑环按上下左右分段 `putMany` 原子放置（被门区保护区挡住只跳过该段），平台四角放 1 根短柱；仍受 12% 上限、中心保护区与连通性洪泛约束。`tests/dungeon.test.ts` 的合法布局集合加入 `platform`。
- **测试**：新增 `tests/floorTheme.test.ts`（5 项：三层配色 / 辉光 / Boss 氛围互不相同、粒子数量与漂移方向、取样确定且在屏幕内、`roomAmbient`、`motifTint`）。

### 17.12 主角施法 / 拾取 / 胜利姿态与装备外观（2026-12 第十一批，IMPLEMENTATION_PLAN V4）

- **玩家精灵表 17 → 20 帧**（`playerSprites.ts`，`player` / `player_front` / `player_back` 三张同步）：`ArmPose` 追加 `'cast' | 'pickup' | 'cheer'`（`upperSide` / `upperFront` 各加三种手臂姿态）；帧序变为 idle `0–1`、walk `2–7`、attack `8–10`、hurt `11`、**cast `12`、pickup `13`、victory `14`**、death `15–18`、dodge `19`；`ANIMS` 新增 `cast`（10fps 单帧非循环）、`pickup`（7fps 单帧非循环）、`victory`（5fps 循环）。`tests/sprites.test.ts` 的 `expectedFrames(player)` 17→20，`requiredAnims(player)` 追加三项。
- **动画触发逻辑**（`Player.ts` / `Game.ts`）：
  - `player:attack` 监听器按 `WEAPON_DEFS[e.weapon].ranged` 选择动画：近战（短剑 / 长剑 / 空手）播放 `attack`，远程（弓 / 法杖 / 火焰，含其武器技能）播放 `cast`；
  - `pickup:collected` 且 `kind !== 'gold'` 时播放一次 `pickup`（金币不打断走位）；
  - 一次性动作保护：`anim.name ∈ {attack, cast, pickup}` 且未 `done` 时不被 idle / walk 覆盖（闪避 / 受伤仍可打断）；
  - `Game.gameOver(true)` 在进入胜利状态前把主角动画切到 `victory`（结算面板背后显示欢呼姿态；该状态不再执行 `World.update`，姿态保持）。
  - 渲染层选表方向（`Renderer.drawEntity` / `ThreeWorld.drawEntity`）：`attacking = attackPose > 0 || ((anim.name === 'attack' || anim.name === 'cast') && !anim.done)`，施法同样面向瞄准方向；`weaponView` 的挥砍弧线仍只认 `attack`，远程施法时武器保持瞄准朝向。
- **装备外观 `renderer/playerGear.ts`**：`playerGearRects(player, view)` 返回模块级复用的 `GearRect[]`（最多 10 块，零每帧分配），坐标相对脚底锚点（按 32×32 帧像素换算）：
  - 护甲四档肩甲色（`cloth` 灰白 / `leather` 棕 / `chain` 灰钢 / `plate` 亮钢，均带左上受光高光）：正面 / 背面双肩各一块 4×3，侧面肩部一块 4×3；胸口 2×2 稀有度宝石（`RARITY_COLORS[armor.rarity]`）；未知护甲 baseId 不画。
  - 饰品：`boots_swift` 把靴口染成青色（正面两只 4×2，侧面一只）；其余 11 种带颜色的饰品在双手位置画 2×2 坠饰（正面左手 dx −9 / 右手 dx +7，dy −11；侧面 dy −11 / −9）。
  - 绘制：Renderer 2D 在 `drawAnim` 之后用 `fillRect` 叠画；ThreeWorld 用 2×2 白色贴图精灵 `drawCanvasSprite(whiteTex, …)` 以 `z + 0.06` 叠在人物之上；两者都乘上无敌闪烁 / 实体透明度。
- **移动拖尾**：常速行走的微小尘土拖尾（`Player.update` 中 `time.frame % 7 === 0` 的 `fx.trail`）原有已具备，本批未重复实现。
- **测试**：新增 `tests/playerGear.test.ts`（7 项：无装备、板甲正面 5 块与对称、侧面 3 块、未知护甲、迅捷靴、双饰品、零分配复用）；`tests/player.test.ts` 的替身 `ANIMS` 补 `cast / pickup / victory` 并新增施法动画与拾取姿态两项测试。

### 17.13 怪物追击动画、攻击预警补齐与精英表现统一（2026-12 第十二批，IMPLEMENTATION_PLAN V5）

- **追击动画 `chase`**：`enemySprites.ts` 与 `bossSprites.ts` 的 `CHAR_ANIMS` 新增 `chase: { frames: [2,3,4,5], fps: 15, loop: true }`（复用步行 4 帧、步频从 10 提到 15）；`Enemy.update` 动画优先级改为 受伤 > 攻击动作 > 追击（`state === 'chase'`）> 移动（位移）> 待机。`tests/sprites.test.ts` 的 `requiredAnims` 对角色类加入 `chase`。
- **怪物攻击前摇预警补齐**（`Enemy.ts`）：
  - 史莱姆：看到玩家并进入前摇时，发出从当前位置沿 `lockedAngle` 到扑击落点（距离 = `speed × SLIME_HOP_SPEED_MUL × HOP_DURATION`）的 `fx.telegraphLine`，宽 10（`SLIME_HOP_TELEGRAPH_WIDTH`）、时长 = `def.windup`；未看到玩家时的巡逻跳不发预警。
  - 骷髅兵：进入前摇时发出沿 `lockedAngle`、长 `MELEE_DASH_DISTANCE`（28）的 `fx.telegraphLine`，宽 8（`MELEE_TELEGRAPH_WIDTH`）、时长 = `def.windup`。
  - 至此 5 种怪物全部有前摇预警：史莱姆 / 骷髅 / 弓手为直线预警，守卫为圆形预警，幽灵为接触型无前摇。
- **精英表现统一（双路径）**：`renderer/feedback.ts` 新增 `ELITE_SCALE = 1.5`、`ELITE_RING_COLOR = '#ffd24a'`、`eliteTint(enemy)`（`berserk` 赤红 `#ff6a5a` / `tank` 钢蓝 `#9fc4ff` / 其余金色）、`eliteRingRadius(enemy, elapsed)`（`max(hw, hh) + 6 + sin(t·8)·1.2`）。
  - Canvas2D：`Enemy.drawElite` 改为 1.5 倍精灵 + 金色圆环 + 受击白闪之外叠一层 `alpha 0.32` 的 `eliteTint` 剪影（原实现为 2 倍精灵且无换色）。
  - Three.js：`ThreeWorld.drawEntity` 新增精英分支（此前完全缺失，精英按普通 16px 无环绘制）——`ringTex` 精灵画金色脉动环（`z − 0.015`）、主精灵 `scale = 1.5`、非受击时再叠一层 `alpha 0.32` 的色调剪影（`z + 0.02`）。
  - 碰撞盒仍为 `scaleEnemyStats` 的 1.5 倍，表现与碰撞一致。
- **精英房入场**：`World` 锁门时若房间类型为 `Elite`，对房内每个存活精英触发 `fx.ring(22, '#ffd24a', 0.5)` + `fx.burst('crit')`，并发出 `ui:toast`「精英房间」与轻微震屏。
- **测试**：`tests/enemy.test.ts` 更新精英渲染断言（主精灵 + 色调覆层 2 次 drawAnim、`scale = 1.5`、`alpha 0.32`）并新增：精英词条色调区分与受击不叠色、chase 动画、史莱姆 / 骷髅预警参数（方向 / 距离 / 宽度 / 时长）、巡逻跳无预警；`tests/helpers/fakeWorld.ts` 的 `spriteDraws` 记录 `flash / scale / alpha`。
- **分辨率评估（结论：暂缓）**：16px 怪物与 32px 主角经 V1 对照表与近两批截图确认仍是同一画风体系；升级怪物分辨率会牵动全部怪物帧（5 种 × 13 帧 = 65 帧重画）、`tests/sprites.test.ts` 尺寸期望、出生 / 碰撞观感与精英缩放，收益低于 V6 之后的 UI / 战斗 / 玩法批次；如需升级，建议放到产品完善阶段结合新怪物一起做。

### 17.14 粒子与光照扩展（2026-12 第十三批，IMPLEMENTATION_PLAN V6，第一批收尾）

- **按敌人类型的命中粒子**：`contracts.ts` 的 `FxKind` 追加 `'goo' | 'bone' | 'wisp'`；`FxSystem.PRESETS` 新增对应预设（goo 6 粒绿 25–65 速带重力 110；bone 5 粒灰白带重力 140；wisp 6 粒紫蓝上浮）。`DamageSystem` 的 `HIT_BURST_BY_DEF` 把 `slime/boss_slime→goo`、`skeleton/boss_bone→bone`、`ghost/boss_abyss→wisp`、`archer/guard→blood` 映射到类型粒子，在非持续伤害命中时**先于**主爆点 / 暴击爆点叠加；DoT 不触发。
- **预警升级**（`FxSystem`）：最后 30% 时间内进度圈（2D / `renderWith` 的 sink.ring）与直线进度边线在闪烁帧变白（`#fff0a0` / `Palette.white`）；预警到期触发时在落点（圆形，半径 `max(6, round(size·0.9))`）或末端（直线，半径 `max(6, round(半宽·2.2))`）追加一圈 `#fff0a0` 扩散环（0.18 秒），由对象池统一渲染。
- **蓄力汇聚**（`Player.update` 蓄力段）：每 4 帧发射两粒对称 `fx.trail` 光点，角度随蓄力加速旋转、半径 `26 → 14` 向内收拢，蓄满改金色；蓄满瞬间（`t ≥ 1` 且本次蓄力尚未触发）放一次 `fx.ring(18, '#fff0a0', 0.25)` + `fx.burst('crit')`（私有字段 `chargeFlashed` 去重，松开 / `reset` 时清零）。
- **护盾 / 治疗 / 召唤视觉**：
  - 能量护盾罩：玩家 `shield > 0` 时两条渲染路径在人物周围画青色脉动圆环（2D `PixelRenderer.circle(17 + sin·1.5, '#73a9f2')` alpha 0.55±0.2；Three 用 `ringTex` 精灵 `z − 0.012`）。
  - 护盾吸收：`Player.takeDamage` 护盾抵消伤害时 `fx.burst('shield')` + 14 像素蓝环。
  - 治疗光环：`Player.heal` 一次回复 ≥ 2 点生命时 `fx.ring(15, '#8fd65a', 0.35)`（1 点再生跳不刷屏）。
  - 召唤阵法：`World.spawnAlly` 时 `fx.ring(12, '#8ee8d0', 0.3)` + `fx.burst('magic')`。
- **光源补齐**（`Renderer.renderLightCanvas` 与 `floorTheme.roomAmbient`）：墙根蜡烛小暖光（地板格、`decor=0`、上方为墙、`variant % 97 === 0`——与 `buildChunk` 蜡烛自动点缀同一条件，半径 22 摇曳 + `#ffb85c` 辉光）；未开宝箱金色呼吸光（半径 26 + 辉光）；未用神龛额外挖亮（半径 24）；`roomAmbient` 新增 `RoomType.Elite → 'rgba(22, 10, 16, 0.50)'` 精英房偏暗红氛围。
- **测试**：`tests/fx.test.ts`（预警触发爆闪环、三个新预设粒子数）；`tests/feedback.test.ts`（类型粒子映射 & DoT 不触发，主爆点断言同步）；`tests/player.test.ts`（蓄满闪光只一次 + 光点汇聚半径收拢、治疗 ≥ 2 触发绿环、护盾吸收蓝环与碎光）；`tests/floorTheme.test.ts`（精英房氛围色）。

### 17.15 第二批 UI 升级（2026-12 第十四批，IMPLEMENTATION_PLAN U1–U7）

- **U1 主菜单**：新精灵 `ui_crest`（16×16 金冠盾徽）分列标题两侧，随 `sin(t·2.2)` 轻微浮动并带星点；`MainMenu.enterT` 驱动标题 / 副标题 / 分隔线的入场缓出滑入（0.55s，上移 −28px）；每 3.2 秒一颗十字星沿标题上缘划过；新增「制作人员」第 6 项与 `drawCredits` 浮层（返回按钮 / Esc / 回车关闭，关闭时 `consumeEdges`）；`onShow` 重置入场计时与浮层状态；菜单列表沿用原几何，前两项（继续冒险 / 新的冒险）坐标不变。
- **U2 HUD**：`GameHUD.roomStatus()` 给出顶部栏房间状态（战斗中红 / 已清绿 / 商店蓝 / 宝箱金；Boss 房交给 Boss 血条，走廊与起点不显示）；`formatClock` 以 `m:ss` 显示 `time.elapsed`（PC 顶栏居中，触摸端放在经验条与金币之间）；新增 `drawEliteBar`：当前普通 / 精英房有存活精英时在顶部居中（PC y=28 / 触摸 y=54）画 132×6 小血条与「精英 · 名称」，颜色取 `eliteTint`（狂战赤红 / 铁甲钢蓝 / 普通精英文金）。
- **U3 背包**：`InventoryUI` 道具格新增排序（默认 / 稀有 / 数量）与筛选（全部 / 输出 / 生存 / 功能——分别对应 might·crit·haste·fire·frost·storm·poison / vitality·guard / swift·summon·gold·luck）循环按钮；`filteredItems()` 只影响显示顺序与可见子集，选中仍按 id 追踪；『丢弃』改为二次确认（`discardConfirm` 记录 uid，第一次点变为「确认丢弃」，换选 / 重开界面取消）。
- **U4 升级选择**：`UpgradeDef.rarity?: 0 | 1 | 2`（13 项强化中史诗：锋刃 / 致命 / 馈赠；稀有：强健 / 急速 / 鹰眼 / 坚韧 / 治疗 / 贪婪；其余普通）；`data/upgrades.ts` 新增只读 `upgradePreview(id, world)` 返回「当前 → 新」文案（攻击 / 生命上限 / 攻速 / 移速 / 暴击 / 防御 / 暴伤 / 生命 / 金币 / 经验加成 / 幸运 / 拾取范围 / 随机道具）；`LevelUpUI` 按稀有度画蓝框（稀有）或金框 + 呼吸光晕 + 四角星点（史诗）与右上标签，描述下方以绿色显示预览行（描述最多 2 行）。卡片尺寸、两步确认与按钮坐标不变。
- **U5 商店**：`ShopUI` 货物行加稀有度左侧色条；`buy()` 成功时记录 `flashRow / flashTime = 0.35`，`update(dt)` 递减并在该行叠金色高亮；表头新增「刷新·15金」按钮 → `reroll()`：校验有未售出货物且金币 ≥ 15，扣款后 `world.loot.rollShopStock(floor)` 重新分配给所有未售出货架并重写 `stand.prompt`（`ShopStand.entryName` 改为导出），再 `refresh()` + 提示 + `coin` 音效；`IScreen.update(dt)` 首次在 ShopUI 中使用。
- **U6 暂停 / 设置**：`PauseMenu` 面板左下新增紧凑「查看角色」按钮，打开 `drawStatus` 浮层（左列 9 项属性，右列主副武器 / 护甲 / 双饰品 / 道具列表，最多 5 行折行；返回按钮或 Esc 关闭，不触发继续游戏）；`Settings` 新增可选 `quality?: 'high' | 'medium' | 'low' | 'auto'` 与 `highContrast?: boolean`，`DEFAULT_SETTINGS` 补 `quality: 'auto'`、`highContrast: false`，`readSettings` 解析并兼容旧存档；`SettingsUI` 把原提示文字位置换成「特效强度：自动 / 高 / 中 / 低」循环按钮（`QUALITY_ORDER`），提示文字移到返回按钮下方；降级实际效果在 F5 接入。
- **U7 结算**：`RunStats` 新增 `bossKills`（`DamageSystem.killEnemy` 中 `enemy.boss` 时自增，`World.newGame` 清零，不入存档）；`ResultScreen` 面板高 300（`list.layout` 偏移 182→196 保持「再来一局」中心 (320,239)），统计改为 2×5 网格（到达层数 / 等级、用时 / 击杀、最高连击 / Boss 击败、造成伤害 / 承受伤害、金币 / 道具数）+ 灵魂结晶高亮行 + 「使用武器」「获得道具」两行（道具超过 3 种时显示「… 等 N 种」）。
- **测试**：更新 `tests/save.test.ts` 设置用例（新字段读写、旧存档缺字段回落默认、非法值忽略）；`tests/sprites.test.ts` UI 必需列表加入 `ui_crest`；其余为界面表现改动，通过截图核对（主菜单 / 制作人员 / 背包 / 升级 / 商店 / 暂停角色状态 / 设置 / 结算）与 e2e 五用例。

### 17.16 第三批 战斗扩充（2026-12 第十五批，IMPLEMENTATION_PLAN B1/B2/B3/B5/B6）

- **大剑 greatsword（B1）**：`WeaponKind` 追加 `'greatsword'`（`WEAPON_KINDS` 追加后自动进入掉落池）；`data/weapons.ts` 定义：伤害倍率 2.4、冷却 0.78、范围 52、扇形 105°、击退 220、`sfx: 'swingHeavy'`、技能「震地斩」；`weaponSprites.ts` 新增 `wpn_greatsword`（16×16）与 `wpnw_greatsword`（24×24，锚点 (4,12)）；`WeaponSystem.castWeaponSkill` 新增 `greatsword → castQuake`（半径 44→82、倍率 1.6→3.2、击退 180→300，蓄满眩晕 0.7s，`slam` + `wave` 音效 + 震屏）；挥砍重击配色、武器拖尾判定、`OFFHAND_BACK`、HUD 图标锚点与 `skillColor` 同步。
- **武器进化（B2）**：`StatMods` 追加 `evolved?: number`（`ItemSystem` 的 `ModSum` 排除该键，不计入属性求和）；`data/weapons.ts` 导出 `EVOLVED_NAMES / EVOLVED_DESC`；`items/WeaponEvolution.ts`：`EVOLVE_MIN_LEVEL = 4`、`EVOLVE_FORGE_PCT = 10`、`canEvolveWeapon / evolveWeapon / isEvolvedWeapon`；`EventShrine.useForge` 在可进化时改为执行进化（同价 30 金，替换名字 / 描述、`mods.evolved = 1`、levelup 爆点与提示「武器进化：xxx！」）。`WeaponSystem`：`buildAttackInfo` 进化后 `damageMult ×1.15`、弓 `pierce +1`、法杖 `extraProjectiles +1`、火 `burnTime +1`；各技能内按 `weapon.mods.evolved` 分支质变（剑气斩三道并行 ±0.2 弧度、旋风斩半径 ×1.25 / 击退 ×1.5 / 眩晕 1.0、震地斩半径 ×1.2 / 眩晕 1.0、箭雨 +2 / 穿透 +1、魔弹 +2 / `aoeRadius 14`、新星半径 ×1.2 / 灼烧 +2）。
- **Boss 演出（B3）**：`World` 在 `boss:spawn` 时追加金环 34 + `crit` 爆点 + 震屏 2 + 「首领 · 名称 登场」提示；`Boss.enterPhase` 追加双层冲击环（半径 26+8×阶段 与 16+5×阶段）+ `explosion` 爆点 + 「名称 · 第 N 阶段」提示；`GameHUD.drawBossBar` 显示 `名称 · 称号`（`BossDef.title`），Boss `invulnerable` 期间画金色脉冲框与「蓄势」。
- **自爆虫 bomber（B5）**：`EnemyAIKind` 追加 `'bomber'`；`data/enemies.ts` 新增 `bomber`（生命 16 / 攻击 5 / 速度 58 / 触发距离 26 / 前摇 0.7s / 入第 2、3 层刷怪池）；`enemySprites.ts` 用 `PixelGrid` 变换生成 13 帧（idle 2 / walk 4 / attack 2 鼓胀发亮 / hurt 1 / death 4 塌落成灰），并接入精灵审计（REQUIRED / 前缀 / 16×16 / 角色检查）；`Enemy.updateBomber`：贴近后原地蓄爆（`telegraphCircle` 半径 30），引爆对圈内玩家（`damagePlayer(..., 'aoe')`）与范围内其余敌人（攻击 ×1.5 误伤）结算，随后以 `damageEnemy` 对自己结算致死（正常发经验 / 掉落）；`DamageSystem.HIT_BURST_BY_DEF.bomber = 'blood'`。
- **音乐与音效（B6）**：`MusicTrack` 追加 `'elite' | 'shop'`；`AudioSystem.TRACKS` 新增两首步进音序曲目；`Game` 的 `room:locked` 对精英房切 `elite`，打开商店切 `shop`，离店切回 `explore`。
- **测试**：新增 `tests/evolution.test.ts`（大剑数据与震地斩、进化条件 / 不可重复 / 事件、普攻 +15%、各武器进化技能差异）；`tests/enemy.test.ts` 新增自爆虫 2 项；`tests/sprites.test.ts` 武器与敌人必需列表扩充。

### 17.17 第四批 玩法深度（2026-12 第十六批，IMPLEMENTATION_PLAN G2 部分 / G3）

- **诅咒房 / 挑战房（G2）**：`Room` 新增 `motif?: IRoom['motif']`；`DungeonGenerator.assignMotifs(rooms, seed, floor)` 用独立 RNG（`hashInt(hashInt(seed, floor), 0x3a7e)`）在 `tryGenerate` 与 `createFallback` 返回前为深度 ≥ 2 的普通房确定性分配 1 间 `cursed`（候选 ≥ 3）与 1 间 `challenge`（剩余候选 ≥ 3），不扰动其它随机序列；`EnemySpawner.planRoom` 对 `challenge` 返回空、对 `cursed` 预算 ×1.4；新增 `CHALLENGE_WAVES = 3`、`planChallengeWave(room, floor, wave)`（预算 5+3×波次+(层-1)×2，第 3 波带 1 只精英）与 `spawnChallengeWave`（出生点橙色召唤环）；`World`：`loadFloor` 跳过带修饰房的事件房抽取、对诅咒房怪物生命 ×1.25 / 攻击 +1；`updateRooms(dt)`（新增 dt 参数，`update` 传入）锁门时为诅咒房弹提示 + 紫环、为挑战房初始化波次并刷第 1 波；清场判定里挑战房在波次 < 3 时走 0.9 秒倒计时刷下一波，三波全清或诅咒房清场时额外掉落 1 件装备 + 金币（35 / 30）并提示；`Minimap.markOf` 为 `cursed`（暗紫 `#5b1d6e` 骷髅）与 `challenge`（橙红 `#a14a1f` 星爆）返回专属配色。
- **流派共鸣 10 个（G3）**：`ItemSystem.RESONANCES` 追加 storm / poison / summon / gold / swift 五项并导出 `hasResonance(world, id)`；实现：storm 在 `applyCombatResonances` 计数非持续命中，每第 4 次 `chainZap`（120 像素内最近敌人，攻击 ×0.4，`fx.bolt` + `zap` 音效，`kind: 'summon'` 且由 `dispatching` 防递归）；poison 在 `CombatSystem` 内生效（`applyStatus` 层数上限 8→10、`updateStatuses` 毒伤 ×1.3）；summon 在 `Ally` 的鬼火 / 骷髅伤害 ×1.25；gold 在 `recompute` 中 `goldBonus +0.25`；swift 在 `recompute` 中 `moveSpeed ×1.08` 且 `dodgeCooldownMult = 0.8`（`PlayerStats.dodgeCooldownMult?`，`Player.dodgeCooldownMax` 乘以该系数）。
- **道具组合（G3）**：`ItemSystem.ITEM_COMBOS` 6 组 + `getActiveCombos`；`barrage`（攻击 `extraProjectiles+1, pierce+1`）、`permafrost`（有减速时 `slowPct+0.1, slowTime+0.5`）、`giant_flame`（`maxHp+2`、`burnDps×1.2`）、`iron_bulwark`（`defense+2`）、`blood_frenzy`（暴击 `healPlayer(1)`）、`thunder_eye`（25% 概率 `chainZap` 攻击 ×0.5）；`addItem` 新激活时弹「道具组合·名称」提示。
- **装备套装（G3）**：`EquipmentDef.setId?`；`data/equipment.ts` 为 6 件装备标注套装并导出 `EQUIPMENT_SETS`（gravekeeper 板甲 + 护盾护符 / ember 皮甲 + 余烬之戒 / ranger 迅捷靴 + 暴击指环）、`countEquippedSet(p, setId)`、`getActiveSets(p)`；`ItemSystem.recompute` 应用守墓人（防御 +2、最大生命 +2）、余烬契约（攻击 ×1.05）、游侠（移速 ×1.05、暴击 +5%），`dispatchAttack` 应用余烬契约（灼烧 ×1.2、时长 +1）；`InventoryUI` 详情面板显示「套装·名称 x/y（已激活）」。
- **测试**：`tests/combos.test.ts`（16 项）、`tests/motifs.test.ts`（3 项），并同步 `tests/itemSystem.test.ts` 的财富加成期望。

### 17.18 第五批 性能档位与自动降级（2026-12 第十七批，IMPLEMENTATION_PLAN F5 部分）

- **`core/quality.ts`**：`QualityLevel = 'high' | 'medium' | 'low'`；`QUALITY_CAPS`（high：粒子 256 / 辉光 40 / 环境粒子 22；medium：160 / 24 / 14；low：96 / 12 / 6）；模块级 `autoLevel` 与 `setAutoLevel / getAutoLevel`；`effectiveQuality(settings)`（显式档位优先，`auto` / 缺省取 `autoLevel`）；`nextAutoLevel(cur, avgFps)` 纯函数（`AUTO_DEGRADE_FPS = 45`，低于阈值 high→medium→low 单向降级）。
- **消费方**：`FxSystem.allocParticle` 按当前档位粒子上限取槽（超出覆盖环形下标）；`Renderer.renderLightCanvas` 的辉光收集上限与 `drawDust` 的粒子数、`ThreeWorld.updateDust(t, floor, dustCap)` 的点云粒子数都按档位收缩。
- **Game 自动降级**：`trackPerf(dt)` 在每帧 `update`（playing 且无浮层）累加，每 120 帧求平均帧率存 `avgFps`；设置档位为 `auto` 时按 `nextAutoLevel` 降级并 `setAutoLevel` + 弹提示「性能不足：特效强度已自动降为…」；暴露 `qualityLevel / avgFrameFps` getter（`window.__abyss` 可读）。
- **测试**：`tests/quality.test.ts`（档位表、effectiveQuality、nextAutoLevel、低档位下 FxSystem 粒子上限 96）。

### 17.19 图鉴与成就、隐藏房与休息房（2026-12 第十八批，IMPLEMENTATION_PLAN F1 + G2 补充）

- **图鉴与成就 `systems/CodexSystem.ts`（F1）**：
  - 条目 `CODEX_ENTRIES`（61 条，key = `${kind}:${id}`）：怪物（`ENEMY_DEFS` 6）、首领（`BOSS_DEFS` 3）、武器（`WEAPON_KINDS` 6）、道具（`ITEM_DEFS` 30）、装备（`EQUIPMENT_DEFS` 16）；`unlock(kind, id)` 忽略未知 id。
  - `attach()` 监听事件：`enemy:hurt` / `enemy:died` → 解锁怪物；`boss:spawn` → 解锁首领；`item:acquired` → 解锁道具；`equipment:changed` / `room:entered` / `floor:enter` → `scanEquipment()` 扫描已装备武器（按 kind）与护甲 / 饰品（按 baseId）；多个事件后调用 `checkAchievements()`。
  - `ACHIEVEMENTS` 12 项（初战告捷 kills≥1、地牢清道夫 kills≥20、行云流水 maxCombo≥20、弑首者 bossKills≥1、深入深渊 floor≥3、深渊征服者 state==='victory'、腰缠万贯 gold≥200、久经沙场 level≥6、破茧成刃 持有已进化武器、收藏家 图鉴 ≥ 30、军械库 6 种武器全解锁、怪物学者 怪物 + 首领全解锁）；新解锁时 `ui:toast` + `levelup` 音效，只触发一次。
  - 持久化：`ISaveSystem` 追加 `readCodex / writeCodex`（`SaveSystem` 写 `abyss-dungeon:codex`，`NullSave` 空实现，坏数据回落空表）；`ICodexSystem` 只读接口 + `IWorld.codex`；`World` 构造时创建并 `attach()`。
  - 主菜单（`MainMenu`）：右下角「图鉴」（逻辑 476,326，48×18）与「成就」（528,326）按钮；`drawCodex` 浮层 470×286：六个页签（怪物 / 首领 / 武器 / 道具 / 装备 / 成就），图鉴页 5 列网格（未解锁剪影 + `???`，点击 / 悬停选中，底部详情条显示说明），成就页 12 行（`ui_check` / `ui_cross` + 名称 + 说明）与达成计数；关闭按钮 / Esc 关闭。
- **隐藏房（G2 补充）**：`assignMotifs` 先从深度 ≥ 1 的普通叶子房（`neighbors.length === 1`）里选 1 间 `hidden`；`EnemySpawner.planRoom` 对 `hidden` / `rest` 返回空；`World.loadFloor` 将隐藏房 `cleared = true`，未发现时 `sealHiddenRoom(room)` 把它唯一门洞的门瓦片改成 `Wall` 并写 `decor = SECRET_WALL_DECOR`，在门洞中点放置 `items/SecretWall.ts`（`IInteractable`，prompt「敲击可疑的裂缝墙」，闪烁青点提示，`render` 仅 2D 路径绘制），房内中心预置 `TreasureChest`（`rollRarity(new RNG(room.seed), 0, Rarity.Rare)`，uid 复用 `chestUid`）。交互后 `SecretWall.interact` 发出 `secret:found { roomId, tiles }`（`GameEvents` 新增该事件）并移除自身；`World` 监听该事件：瓦片恢复为 `Door`、清 `decor`、`room.visited = true` + `fog.revealRoom`、`crit` 爆点 + 圆环、提示「发现隐藏房间！」、uid `${floor}-${roomId}-secret` 记入 `foundSecrets` 并 `emit('equipment:changed')` 触发自动存档。读档时若 `openedChests` 含该 uid 则保持开启并揭示。小地图 `markOf`：hidden → 暗青 `#23666b` 事件徽记；rest → 暗金 `#8a5a14` 事件徽记。
- **休息房（G2 补充）**：`assignMotifs` 在诅咒 / 挑战之后再选 1 间普通房标 `rest`；`World.loadFloor` 置 `cleared = true`；`updateRooms` 在进入房间时若该 uid `${floor}-${roomId}-rest` 尚未在 `restUsed` 中：恢复 `max(2, ceil(maxHp × 0.3))` 生命（`player.heal`，≥ 2 点时自带治疗光环）、`fx.burst('heal')`、提示「篝火旁休整：恢复 N 点生命」；`restUsed` 并入存档 `openedChests`。
- **测试**：`tests/codex.test.ts`（5 项）、`tests/save.test.ts` 图鉴往返、`tests/motifs.test.ts` 更新（隐藏房叶子约束、修饰互不重叠、隐藏 / 休息房不刷怪）。
