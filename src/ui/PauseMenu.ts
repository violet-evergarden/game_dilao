/**
 * 暂停界面：继续、设置、操作说明、重新开始、返回主菜单。
 * 半透明遮罩下保留地牢场景氛围；石板面板 + 标题栏 + 石质金边按钮。
 */
import { LOGICAL_H, LOGICAL_W, RARITY_NAMES } from '../core/contracts';
import type { IInput, IScreen, IWorld } from '../core/contracts';
import { ITEM_BY_ID } from '../data/items';
import { WEAPON_DEFS } from '../data/weapons';
import { rarityColor } from './theme';
import { Palette } from '../renderer/Palette';
import { PixelFont } from '../renderer/PixelFont';
import { PixelRenderer } from '../renderer/PixelRenderer';
import { MenuList } from './MenuList';
import { THEME } from './theme';
import { button, dim, panel, pointer, text, wrapPixels } from './UIKit';

const PANEL_W = 240;
const PANEL_H = 232;

export class PauseMenu implements IScreen {
  private readonly list: MenuList;
  /** 「查看角色」浮层是否打开（第 8 批 U6） */
  private showStatus = false;

  constructor(private readonly world: IWorld, private readonly input: IInput) {
    this.list = new MenuList(world);
    // 列表几何保持不变（首项中心 y=119，第二项「游戏设置」中心 y=151 → 屏幕 (640,302)）
    this.list.layout((LOGICAL_W - 180) / 2, (LOGICAL_H - PANEL_H) / 2 + 42, 180, 26, 6);
    this.list.setItems([
      { label: '继续游戏', primary: true, action: () => this.world.events.emit('cmd:resume') },
      { label: '游戏设置', action: () => this.world.events.emit('cmd:settings') },
      { label: '操作说明', action: () => this.world.events.emit('cmd:help') },
      { label: '重新开始', danger: true, action: () => this.world.events.emit('cmd:restart') },
      { label: '返回主菜单', action: () => this.world.events.emit('cmd:toMenu') },
    ]);
  }

  onShow(): void {
    this.world.audio.music('none');
    this.showStatus = false;
  }

  /** 输入与绘制都在 render() 里完成（即时模式） */
  update(): void {}

  render(ctx: CanvasRenderingContext2D): void {
    dim(ctx, 0.62);
    const x = Math.floor((LOGICAL_W - PANEL_W) / 2);
    const y = Math.floor((LOGICAL_H - PANEL_H) / 2);
    panel(ctx, x, y, PANEL_W, PANEL_H);
    // 标题栏
    PixelRenderer.fillRect(ctx, x + 1, y + 1, PANEL_W - 2, 34, THEME.panelRaised);
    PixelRenderer.fillRect(ctx, x + 2, y + 2, PANEL_W - 4, 1, '#463c5c');
    PixelRenderer.fillRect(ctx, x + 2, y + 35, PANEL_W - 4, 1, THEME.border);
    PixelRenderer.fillRect(ctx, x + 2, y + 36, PANEL_W - 4, 1, '#0d0b14');
    // 两侧小装饰
    this.world.sprites.draw(ctx, 'ui_gear', x + 22, y + 18);
    this.world.sprites.draw(ctx, 'ui_gear', x + PANEL_W - 22, y + 18);
    PixelFont.draw(ctx, '暂 停', LOGICAL_W / 2 + 2, y + 8, { color: Palette.brown1, align: 'center', scale: 2 });
    PixelFont.draw(ctx, '暂 停', LOGICAL_W / 2, y + 6, { color: THEME.accent, align: 'center', scale: 2 });
    if (this.showStatus) {
      this.drawStatus(ctx, x, y);
      return;
    }
    this.list.run(ctx, this.input);
    // 左下角「查看角色」按钮（不改变既有菜单项的几何位置）
    if (button(ctx, pointer(this.input), x + 12, y + PANEL_H - 30, 70, 20, '查看角色', { compact: true })) {
      this.showStatus = true;
      this.world.audio.play('uiOk');
      this.input.consumeEdges();
      return;
    }
    // 底部提示
    text(ctx, 'Esc 继续游戏', LOGICAL_W / 2, y + PANEL_H - 20, { align: 'center', color: THEME.textMuted });
    if (this.input.state.cancel) this.world.events.emit('cmd:resume');
  }

  /** 查看角色浮层（第 8 批 U6）：暂停中随时查看属性、装备与道具，不改变暂停状态 */
  private drawStatus(ctx: CanvasRenderingContext2D, _px: number, _py: number): void {
    const w = this.world;
    const p = w.player;
    const st = p.stats;
    const pw = 420;
    const ph = 244;
    const x = Math.floor((LOGICAL_W - pw) / 2);
    const y = Math.floor((LOGICAL_H - ph) / 2);
    dim(ctx, 0.66);
    panel(ctx, x, y, pw, ph);
    PixelRenderer.fillRect(ctx, x + 1, y + 1, pw - 2, 28, THEME.panelRaised);
    PixelRenderer.fillRect(ctx, x + 2, y + 2, pw - 4, 1, '#463c5c');
    PixelRenderer.fillRect(ctx, x + 2, y + 29, pw - 4, 1, THEME.border);
    PixelRenderer.fillRect(ctx, x + 2, y + 30, pw - 4, 1, '#0d0b14');
    PixelFont.draw(ctx, '角色状态', LOGICAL_W / 2, y + 6, { color: THEME.accent, align: 'center', scale: 2 });

    // 左列：核心属性
    const attrs: [string, string][] = [
      ['生命', `${Math.max(0, Math.ceil(p.hp))}/${st.maxHp}`],
      ['攻击力', String(Math.round(st.attack))],
      ['防御力', String(st.defense)],
      ['攻击速度', `${Math.round(st.attackSpeed * 100)}%`],
      ['移动速度', String(Math.round(st.moveSpeed))],
      ['暴击率', `${Math.round(st.critRate * 100)}%`],
      ['暴击伤害', `${Math.round(st.critDamage * 100)}%`],
      ['吸血', `${Math.round(st.lifesteal * 100)}%`],
      ['幸运', String(st.luck)],
    ];
    for (let i = 0; i < attrs.length; i++) {
      const ly = y + 40 + i * 15;
      if (i % 2 === 0) {
        ctx.globalAlpha = 0.35;
        PixelRenderer.fillRect(ctx, x + 14, ly - 2, 178, 14, '#241f30');
        ctx.globalAlpha = 1;
      }
      text(ctx, attrs[i][0], x + 20, ly, { color: THEME.textDim });
      text(ctx, attrs[i][1], x + 186, ly, { align: 'right', color: THEME.text });
    }

    // 右列：装备与道具
    const rx = x + 206;
    let ry = y + 40;
    const slotLine = (label: string, name: string, color: string): void => {
      text(ctx, label, rx, ry, { color: THEME.textDim });
      text(ctx, name, rx + 40, ry, { color });
      ry += 15;
    };
    const w0 = p.weapons[0];
    const w1 = p.weapons[1];
    slotLine('主武器', w0 && w0.kind ? WEAPON_DEFS[w0.kind].name : '空手', w0 ? rarityColor(w0.rarity) : THEME.textMuted);
    slotLine('副武器', w1 && w1.kind ? WEAPON_DEFS[w1.kind].name : '无', w1 ? rarityColor(w1.rarity) : THEME.textMuted);
    slotLine('护甲', p.armor ? p.armor.name : '无', p.armor ? rarityColor(p.armor.rarity) : THEME.textMuted);
    slotLine('饰品', p.accessories[0] ? p.accessories[0].name : '无', p.accessories[0] ? rarityColor(p.accessories[0].rarity) : THEME.textMuted);
    slotLine('饰品', p.accessories[1] ? p.accessories[1].name : '无', p.accessories[1] ? rarityColor(p.accessories[1].rarity) : THEME.textMuted);
    ry += 4;
    text(ctx, `道具（${w.items.items.length} 种）`, rx, ry, { color: THEME.accent });
    ry += 15;
    if (w.items.items.length === 0) {
      text(ctx, '暂无被动道具', rx, ry, { color: THEME.textMuted });
    } else {
      const names = w.items.items.map((s) => `${ITEM_BY_ID[s.id]?.name ?? s.id}×${s.count}`).join('、');
      const lines = wrapPixels(names, 196);
      for (let i = 0; i < lines.length && i < 5; i++) {
        text(ctx, lines[i], rx, ry, { color: THEME.textDim });
        ry += 13;
      }
    }
    void RARITY_NAMES;

    if (button(ctx, pointer(this.input), LOGICAL_W / 2 - 42, y + ph - 32, 84, 22, '返回', { primary: true }) || this.input.state.cancel) {
      this.showStatus = false;
      this.input.consumeEdges();
    }
  }
}
