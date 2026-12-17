/**
 * 游戏顶层：驱动主循环、状态机、界面切换、换层过场、存档时机。
 *
 * 每个渲染帧的顺序（docs/ARCHITECTURE.md 3.1）：
 *   poll 输入 → 界面 / HUD 更新 → 若干个固定步长的逻辑步 → 渲染世界与界面 → 放大显示 → 清除边沿标志
 * 菜单类界面是即时模式：输入处理与绘制都在 render() 里完成。
 */
import { FIXED_DT, LOGICAL_H, LOGICAL_W, MAX_FLOORS, RoomType } from './contracts';
import { effectiveQuality, nextAutoLevel, setAutoLevel } from './quality';
import { GameLoop } from './GameLoop';
import { InputManager } from './InputManager';
import { World } from './World';
import { Palette } from '../renderer/Palette';
import { PixelFont } from '../renderer/PixelFont';
import { Renderer } from '../renderer/Renderer';
import type { AudioSystem } from '../systems/AudioSystem';
import { SaveSystem } from '../systems/SaveSystem';
import { GameHUD } from '../ui/GameHUD';
import { HelpScreen } from '../ui/HelpScreen';
import { InventoryUI } from '../ui/InventoryUI';
import { LevelUpUI } from '../ui/LevelUpUI';
import { MainMenu } from '../ui/MainMenu';
import { MetaUI } from '../ui/MetaUI';
import { PauseMenu } from '../ui/PauseMenu';
import { ResultScreen } from '../ui/ResultScreen';
import { SettingsUI } from '../ui/SettingsUI';
import { ShopUI } from '../ui/ShopUI';
import { clearToasts } from '../ui/UIKit';

/** 换层过场的淡入淡出时长（秒） */
const FADE_TIME = 0.45;
/** 自动存档间隔（秒） */
const AUTOSAVE_INTERVAL = 15;

function randomSeed(): number {
  return ((Date.now() & 0x7fffffff) ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0 || 1;
}

export class Game {
  readonly renderer: Renderer;
  readonly input: InputManager;
  readonly world: World;
  readonly hud: GameHUD;

  private readonly menu: MainMenu;
  private readonly pause: PauseMenu;
  private readonly levelUp: LevelUpUI;
  private readonly inventory: InventoryUI;
  private readonly result: ResultScreen;
  private readonly settingsUI: SettingsUI;
  private readonly help: HelpScreen;
  private readonly shopUI: ShopUI;
  private readonly metaUI: MetaUI;
  private readonly loop: GameLoop;

  /** 盖在当前界面之上的浮层 */
  private overlay: 'settings' | 'help' | 'meta' | null = null;
  /** 本帧是否已经汇总过输入（poll 每帧只调用一次） */
  private polled = false;
  /** 顿帧剩余时间：大于 0 时逻辑暂停，渲染照常 */
  private hitStop = 0;
  /** 玩家死亡后的倒计时：归零后进入失败界面 */
  private deathTimer = 0;
  private autosave = 0;
  /** 本逻辑步里玩家触发了货架交互，随后切换到商店界面 */
  private pendingShop = false;
  /** 换层过场：当前黑幕浓度、方向（1 淡出 / -1 淡入）、目标楼层 */
  private fade = 0;
  private fadeDir = 0;
  private pendingFloor = 1;

  constructor(displayCanvas: HTMLCanvasElement) {
    this.renderer = new Renderer(displayCanvas);
    this.input = new InputManager(displayCanvas);
    this.world = new World(this.input, new SaveSystem().readSettings(), new SaveSystem());

    this.hud = new GameHUD(this.world, this.input, this.input.joystick);
    this.menu = new MainMenu(this.world, this.input);
    this.pause = new PauseMenu(this.world, this.input);
    this.levelUp = new LevelUpUI(this.world, this.input);
    this.inventory = new InventoryUI(this.world, this.input);
    this.result = new ResultScreen(this.world, this.input);
    this.settingsUI = new SettingsUI(this.world, this.input);
    this.help = new HelpScreen(this.world, this.input);
    this.shopUI = new ShopUI(this.world, this.input);
    this.metaUI = new MetaUI(this.world, this.input);
    this.applySettings();

    this.loop = new GameLoop(
      (dt) => this.update(dt),
      (alpha) => this.render(alpha)
    );

    const ev = this.world.events;
    ev.on('cmd:newGame', () => this.newGame(randomSeed()));
    ev.on('cmd:restart', () => this.newGame(randomSeed()));
    ev.on('cmd:continue', () => this.continueGame());
    ev.on('cmd:resume', () => this.resume());
    ev.on('cmd:back', () => this.back());
    ev.on('cmd:inventory', () => {
      // 点击 HUD 上的背包按钮（PC 与触摸端通用）
      if (this.world.state === 'playing') {
        this.world.state = 'inventory';
        this.inventory.onShow();
        this.input.consumeEdges();
      }
    });
    ev.on('cmd:toMenu', () => this.toMenu());
    ev.on('cmd:settings', () => {
      this.overlay = 'settings';
    });
    ev.on('cmd:help', () => {
      this.overlay = 'help';
    });
    ev.on('cmd:meta', () => {
      this.overlay = 'meta';
    });
    ev.on('cmd:portal', (e) => this.usePortal(e.targetFloor));
    ev.on('shop:open', () => {
      this.pendingShop = true;
    });
    ev.on('fx:hitstop', (e) => {
      if (e.duration > this.hitStop) this.hitStop = e.duration;
    });
    ev.on('player:died', () => {
      this.deathTimer = 1.2;
    });
    ev.on('room:locked', (e) => this.world.audio.music(e.room.type === RoomType.Boss ? 'boss' : e.room.type === RoomType.Elite ? 'elite' : 'combat'));
    ev.on('room:cleared', (e) => {
      if (e.room.type !== RoomType.Boss) this.world.audio.music('explore');
    });
    ev.on('boss:spawn', () => this.world.audio.play('bossIntro'));
    ev.on('boss:defeated', () => this.world.audio.music('explore'));
    ev.on('chest:opened', () => this.save());
    ev.on('equipment:changed', () => this.save());

    // 浏览器要求用户手势后才能发声：每次点击 / 按键都尝试解锁，成功后移除监听
    const audio = this.world.audio as AudioSystem;
    const unlock = (): void => {
      audio.unlock();
      if (audio.ready) {
        window.removeEventListener('pointerdown', unlock);
        window.removeEventListener('keydown', unlock);
      }
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);

    window.addEventListener('blur', () => this.onBlur());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.onBlur();
    });
    window.addEventListener('beforeunload', () => this.save());

    // 调试 / 自动化测试入口
    (window as unknown as { __abyss?: Game }).__abyss = this;
  }

  /**
   * 启动。URL 参数：
   *   ?autostart[&seed=数字]  跳过主菜单直接开新局（自动化测试用）
   */
  start(): void {
    const params = new URLSearchParams(location.search);
    if (params.has('autostart')) {
      this.newGame(Number(params.get('seed')) || randomSeed());
    } else {
      this.world.state = 'menu';
      this.menu.onShow();
      this.world.audio.music('menu');
    }
    this.loop.start();
  }

  // ------------------------------------------------------------
  // 流程
  // ------------------------------------------------------------

  newGame(seed: number): void {
    this.hitStop = 0;
    this.deathTimer = 0;
    this.autosave = 0;
    this.pendingShop = false;
    this.overlay = null;
    clearToasts();
    this.world.newGame(seed);
    this.world.state = 'playing';
    this.world.audio.music('explore');
    this.save();
  }

  private continueGame(): void {
    const data = this.world.save.read();
    if (!data || !this.world.applySave(data)) {
      // 存档损坏或恢复失败：当作新游戏
      this.newGame(randomSeed());
      return;
    }
    this.hitStop = 0;
    this.deathTimer = 0;
    this.autosave = 0;
    this.pendingShop = false;
    this.overlay = null;
    clearToasts();
    this.world.state = 'playing';
    this.world.audio.music('explore');
  }

  private resume(): void {
    if (this.world.state !== 'paused') return;
    this.world.state = 'playing';
    this.world.audio.music(this.world.currentRoom && !this.world.currentRoom.cleared ? 'combat' : 'explore');
  }

  /** 返回：先关浮层，其次从暂停 / 背包回到游戏 */
  private back(): void {
    if (this.overlay) {
      this.overlay = null;
      // 从灵魂祭坛 / 设置返回主菜单时刷新菜单上的文字（灵魂结晶数、最佳纪录）
      if (this.world.state === 'menu') this.menu.onShow();
    } else if (this.world.state === 'paused') {
      this.resume();
    } else if (this.world.state === 'inventory') {
      this.world.state = 'playing';
    } else if (this.world.state === 'shop') {
      // 离开商店时存档，把已售出的货架状态记下来；音乐切回探索曲
      this.world.state = 'playing';
      this.world.audio.music('explore');
      this.save();
    }
  }

  private toMenu(): void {
    this.save();
    this.overlay = null;
    clearToasts();
    this.world.state = 'menu';
    this.menu.onShow();
    this.world.audio.music('menu');
  }

  private usePortal(targetFloor: number): void {
    if (this.world.state !== 'playing') return;
    if (targetFloor > MAX_FLOORS) {
      this.gameOver(true);
      return;
    }
    this.pendingFloor = targetFloor;
    this.fade = 0;
    this.fadeDir = 1;
    this.world.state = 'transition';
    this.world.audio.play('portal');
  }

  private gameOver(victory: boolean): void {
    const w = this.world;
    w.state = victory ? 'victory' : 'dead';
    // 胜利时主角摆出欢呼姿态（结算面板背后；第 8 批 V4）
    if (victory && !w.player.dead) {
      w.player.charging = false;
      w.anim.play(w.player.anim, w.player.sprite, 'victory', true);
    }
    const best = w.save.readBest();
    const better =
      (victory && !best.victory) ||
      (victory === best.victory && (w.floor > best.floor || (w.floor === best.floor && w.player.level > best.level)));
    if (better) w.save.writeBest({ floor: w.floor, level: w.player.level, kills: w.stats.kills, victory: victory || best.victory });
    // 结算发放灵魂结晶（永久成长货币），死亡与胜利都会获得
    this.result.soulsGained = w.meta.award(w.floor, w.stats.kills, victory);
    w.save.clearSave();
    this.result.onShow();
    w.audio.music(victory ? 'victory' : 'dead');
  }

  /** 写入存档。菜单、结算、玩家已死亡时不存档。 */
  private save(): void {
    const w = this.world;
    if (w.state === 'menu' || w.state === 'dead' || w.state === 'victory' || w.player.dead) return;
    try {
      w.save.write(w.buildSaveData());
    } catch {
      // 存档失败不影响游戏
    }
  }

  private applySettings(): void {
    const s = this.world.settings;
    this.world.audio.setVolumes(s.master, s.sfx, s.music);
    this.world.camera.shakeEnabled = s.shake;
  }

  // ------------------------------------------------------------
  // 每帧
  // ------------------------------------------------------------

  /** 同步输入管理器的 UI 模式：非游玩状态或浮层打开时，触摸作为 UI 指针而不是摇杆 / 虚拟按键 */
  private syncInputMode(): void {
    const st = this.world.state;
    const ui = this.overlay !== null || (st !== 'playing' && st !== 'transition');
    this.input.setUiMode(ui);
  }

  private perfAcc = 0;
  private perfFrames = 0;
  private avgFps = 60;

  /** 自动降级（第 8 批 F5）：每 120 帧统计一次平均帧率，低于 45fps 时自动档位降一级（高 → 中 → 低） */
  private trackPerf(dt: number): void {
    this.perfAcc += dt;
    this.perfFrames++;
    if (this.perfFrames < 120) return;
    const avg = this.perfAcc / this.perfFrames;
    this.perfAcc = 0;
    this.perfFrames = 0;
    const fps = avg > 0 ? 1 / avg : 60;
    this.avgFps = Math.round(fps * 10) / 10;
    if ((this.world.settings.quality ?? 'auto') !== 'auto') return;
    const cur = effectiveQuality(this.world.settings);
    const next = nextAutoLevel(cur, fps);
    if (next !== cur) {
      setAutoLevel(next);
      this.world.events.emit('ui:toast', { text: `性能不足：特效强度已自动降为「${next === 'low' ? '低' : '中'}」`, color: '#ffb066' });
    }
  }

  /** 当前生效的特效强度档位（e2e / 调试用） */
  get qualityLevel(): string {
    return effectiveQuality(this.world.settings);
  }

  /** 最近一次统计的平均帧率（e2e / 调试用） */
  get avgFrameFps(): number {
    return this.avgFps;
  }

  private update(dt: number): void {
    if (this.world.state === 'playing' && !this.overlay) this.trackPerf(dt);
    if (!this.polled) {
      // 每帧开始：同步 UI 模式并汇总输入，然后让 HUD 处理本帧的按键边沿（必须在逻辑步消费边沿之前）
      this.syncInputMode();
      this.input.poll();
      this.polled = true;
      if (!this.overlay && this.world.state !== 'menu') this.hud.update(FIXED_DT);
    }
    const w = this.world;
    if (this.overlay) return; // 浮层打开时只渲染

    switch (w.state) {
      case 'menu':
        this.menu.update(dt);
        break;
      case 'levelup':
        this.levelUp.update();
        this.input.consumeEdges();
        break;
      case 'playing':
        this.updatePlaying(dt);
        break;
      case 'transition':
        this.updateTransition(dt);
        break;
      default:
        // paused / inventory / dead / victory：界面在 render() 里处理输入
        break;
    }
  }

  private updatePlaying(dt: number): void {
    const w = this.world;
    const s = this.input.state;

    if (s.pause) {
      w.state = 'paused';
      this.pause.onShow();
      this.input.consumeEdges(); // 触发切换的这次按键不应再被暂停界面当成"继续"
      this.save();
      return;
    }
    if (s.inventory) {
      w.state = 'inventory';
      this.inventory.onShow();
      this.input.consumeEdges();
      return;
    }
    if (this.hitStop > 0) {
      this.hitStop -= dt;
      return;
    }

    w.update(dt);
    this.input.consumeEdges();

    if (this.pendingShop) {
      this.pendingShop = false;
      w.state = 'shop';
      w.audio.music('shop');
      this.shopUI.onShow();
      return;
    }

    if (!w.player.dead && w.level.pending() > 0) {
      w.state = 'levelup';
      this.levelUp.onShow();
      return;
    }
    if (this.deathTimer > 0) {
      this.deathTimer -= dt;
      if (this.deathTimer <= 0) this.gameOver(false);
      return;
    }

    // 不在战斗中时定时自动存档
    this.autosave += dt;
    if (this.autosave >= AUTOSAVE_INTERVAL) {
      this.autosave = 0;
      if (!w.currentRoom || w.currentRoom.cleared) this.save();
    }
  }

  private updateTransition(dt: number): void {
    if (this.fadeDir === 1) {
      this.fade += dt / FADE_TIME;
      if (this.fade >= 1) {
        this.fade = 1;
        this.world.loadFloor(this.pendingFloor);
        this.save();
        this.fadeDir = -1;
      }
    } else if (this.fadeDir === -1) {
      this.fade -= dt / FADE_TIME;
      if (this.fade <= 0) {
        this.fade = 0;
        this.fadeDir = 0;
        this.world.state = 'playing';
      }
    }
  }

  private render(alpha: number): void {
    const w = this.world;
    const ctx = this.renderer.ctx;

    // 竖屏：画面太小无法游玩，提示玩家横屏
    if (window.innerHeight > window.innerWidth) {
      ctx.fillStyle = Palette.black;
      ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
      PixelFont.draw(ctx, '请将设备横屏', LOGICAL_W / 2, LOGICAL_H / 2 - 12, { align: 'center', color: Palette.white, scale: 2 });
      this.renderer.present();
      this.input.endFrame();
      this.polled = false;
      return;
    }

    // 浮层（设置 / 操作说明）打开时，底下的界面只画不响应输入：
    // 菜单类界面是即时模式，若照常调用 render()，点击会穿透到浮层下面的按钮上。
    if (w.state === 'menu') {
      if (!this.overlay) {
        this.menu.render(ctx);
      } else {
        ctx.fillStyle = Palette.black;
        ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
      }
    } else {
      this.renderer.renderWorld(w, alpha);
      this.hud.render(ctx);
      if (!this.overlay) {
        if (w.state === 'paused') this.pause.render(ctx);
        else if (w.state === 'levelup') this.levelUp.render(ctx);
        else if (w.state === 'inventory') this.inventory.render(ctx);
        else if (w.state === 'shop') this.shopUI.render(ctx);
        else if (w.state === 'dead' || w.state === 'victory') this.result.render(ctx);
        else if (w.state === 'transition' && this.fade > 0) {
          ctx.globalAlpha = this.fade;
          ctx.fillStyle = Palette.black;
          ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
          ctx.globalAlpha = 1;
        }
      }
    }

    if (this.overlay === 'settings') this.settingsUI.render(ctx);
    else if (this.overlay === 'help') this.help.render(ctx);
    else if (this.overlay === 'meta') this.metaUI.render(ctx);

    this.renderer.present();
    this.input.endFrame();
    this.polled = false;
  }

  /** 窗口失焦或页面隐藏：清空输入，暂停游戏并存档 */
  private onBlur(): void {
    this.input.reset();
    if (this.world.state === 'playing') {
      this.world.state = 'paused';
      this.pause.onShow();
    }
    this.save();
  }
}
