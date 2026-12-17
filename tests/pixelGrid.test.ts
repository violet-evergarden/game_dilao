/**
 * PixelGrid 像素网格构建器测试：outline 边缘回归（不跨行绕回）、基础绘制与变换。
 */
import { describe, expect, it } from 'vitest';
import { PixelGrid } from '../src/renderer/PixelGrid';

describe('PixelGrid.outline', () => {
  it('贴着画布左右边缘的像素不会绕回到上一行 / 下一行的另一侧', () => {
    // 只有第 0 行最右侧 (w-1, 0) 有一个像素：旧实现会在 (0, 1) 写出绕回的孤立描边
    const g = new PixelGrid(8, 4);
    g.set(7, 0, 'r');
    g.outline('0');
    // 正确结果：只在左邻 (6,0) 与下方 (7,1) 描边；上一行行尾 / 下一行行首都不应出现任何像素
    expect(g.rows()).toEqual(['......0r', '.......0', '........', '........']);
    // 左侧边缘同理：第 1 行 (0,1) 不会在上一个行尾 (7,0) 写出孤立像素
    const g2 = new PixelGrid(8, 4);
    g2.set(0, 1, 'r');
    g2.outline('0');
    expect(g2.rows()).toEqual(['0.......', 'r0......', '0.......', '........']);
  });

  it('内部像素的四邻域描边正常，轮廓不覆盖原有像素', () => {
    const g = new PixelGrid(5, 5);
    g.set(2, 2, 'r');
    g.outline('0');
    expect(g.rows()).toEqual(['.....', '..0..', '.0r0.', '..0..', '.....']);
  });

  it('贴底边的像素不会向下越界，原像素颜色保持不变', () => {
    const g = new PixelGrid(4, 3);
    g.hline(1, 2, 2, 's');
    g.outline('0');
    expect(g.rows()).toEqual(['....', '.00.', '0ss0']);
  });
});

describe('PixelGrid 基础操作', () => {
  it('set 越界忽略、坐标四舍五入；shift 移出画布的部分丢弃', () => {
    const g = new PixelGrid(4, 4);
    g.set(-1, 0, 'r').set(4, 0, 'r').set(1.4, 1.6, 'r');
    expect(g.rows()).toEqual(['....', '....', '.r..', '....']);
    g.shift(1, -1);
    expect(g.rows()).toEqual(['....', '..r.', '....', '....']);
  });

  it('scaleY 底部对齐：缩小后内容仍贴底', () => {
    const g = new PixelGrid(3, 4);
    g.vline(1, 0, 3, 'r');
    g.scaleY(0.5);
    const rows = g.rows();
    expect(rows[3][1]).toBe('r');
    expect(rows[0][1]).toBe('.');
  });
});
