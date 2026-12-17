/**
 * 像素网格构建器：用代码"画"出像素矩阵。
 *
 * 16×16 的小图直接手写字符矩阵即可，不需要这个类。
 * 它适合 32×32 以上的 Boss 等大图：用椭圆、矩形、镜像、自动描边等操作拼出规整的形状，
 * 再用 set / stamp 点缀细节。产出的 rows 与手写矩阵完全同格式，交给 SpriteManager 编译。
 *
 * 例：
 *   const g = new PixelGrid(32, 32);
 *   g.ellipse(15.5, 18, 13, 11, 'r').ellipse(13, 14, 5, 3, 'R').outline('0');
 *   const def = { key: 'boss_slime', rows: g.rows() };
 */
export class PixelGrid {
  readonly w: number;
  readonly h: number;
  private cells: string[];

  constructor(w: number, h: number, fill = '.') {
    this.w = w;
    this.h = h;
    this.cells = new Array<string>(w * h).fill(fill);
  }

  /** 从手写矩阵创建（行长度不足的补透明） */
  static from(rows: string[]): PixelGrid {
    const h = rows.length;
    let w = 0;
    for (const r of rows) w = Math.max(w, r.length);
    const g = new PixelGrid(w, h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < rows[y].length; x++) g.cells[y * w + x] = rows[y][x];
    }
    return g;
  }

  clone(): PixelGrid {
    const g = new PixelGrid(this.w, this.h);
    g.cells = this.cells.slice();
    return g;
  }

  /** 越界返回 '.' */
  get(x: number, y: number): string {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return '.';
    return this.cells[y * this.w + x];
  }

  /** 越界忽略。坐标会四舍五入到整数。 */
  set(x: number, y: number, c: string): this {
    x = Math.round(x);
    y = Math.round(y);
    if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.cells[y * this.w + x] = c;
    return this;
  }

  /** 实心矩形 */
  rect(x: number, y: number, w: number, h: number, c: string): this {
    for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) this.set(xx, yy, c);
    return this;
  }

  /** 矩形边框（1 像素） */
  frame(x: number, y: number, w: number, h: number, c: string): this {
    return this.hline(x, x + w - 1, y, c).hline(x, x + w - 1, y + h - 1, c).vline(x, y, y + h - 1, c).vline(x + w - 1, y, y + h - 1, c);
  }

  hline(x0: number, x1: number, y: number, c: string): this {
    const a = Math.min(x0, x1);
    const b = Math.max(x0, x1);
    for (let x = a; x <= b; x++) this.set(x, y, c);
    return this;
  }

  vline(x: number, y0: number, y1: number, c: string): this {
    const a = Math.min(y0, y1);
    const b = Math.max(y0, y1);
    for (let y = a; y <= b; y++) this.set(x, y, c);
    return this;
  }

  /** 直线（Bresenham） */
  line(x0: number, y0: number, x1: number, y1: number, c: string): this {
    x0 = Math.round(x0);
    y0 = Math.round(y0);
    x1 = Math.round(x1);
    y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0);
    const dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      this.set(x0, y0, c);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        x0 += sx;
      }
      if (e2 <= dx) {
        err += dx;
        y0 += sy;
      }
    }
    return this;
  }

  /**
   * 椭圆。cx/cy 是中心（可以是 .5），rx/ry 是半轴（像素）。
   * fill = false 时只画边缘。
   */
  ellipse(cx: number, cy: number, rx: number, ry: number, c: string, fill = true): this {
    const inside = (x: number, y: number): boolean => {
      const dx = (x - cx) / (rx + 0.5);
      const dy = (y - cy) / (ry + 0.5);
      return dx * dx + dy * dy <= 1;
    };
    const x0 = Math.floor(cx - rx - 1);
    const x1 = Math.ceil(cx + rx + 1);
    const y0 = Math.floor(cy - ry - 1);
    const y1 = Math.ceil(cy + ry + 1);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        if (!inside(x, y)) continue;
        if (fill || !inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1)) this.set(x, y, c);
      }
    }
    return this;
  }

  circle(cx: number, cy: number, r: number, c: string, fill = true): this {
    return this.ellipse(cx, cy, r, r, c, fill);
  }

  /** 把左半边镜像到右半边（以画布竖直中线为轴） */
  mirrorX(): this {
    const half = Math.ceil(this.w / 2);
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < half; x++) this.cells[y * this.w + (this.w - 1 - x)] = this.cells[y * this.w + x];
    }
    return this;
  }

  /** 把上半边镜像到下半边（以画布水平中线为轴） */
  mirrorY(): this {
    const half = Math.ceil(this.h / 2);
    for (let y = 0; y < half; y++) {
      for (let x = 0; x < this.w; x++) this.cells[(this.h - 1 - y) * this.w + x] = this.cells[y * this.w + x];
    }
    return this;
  }

  /**
   * 给所有不透明像素的外轮廓描 1 像素边（四邻域）。
   * 画布边缘的像素向外不再描边：旧实现用下标加减再取模算坐标，
   * 左/右边缘会"绕回"到上一行 / 下一行的另一侧写出孤立描边像素（第 8 批修复）。
   */
  outline(c: string): this {
    const add: number[] = [];
    const mark = (x: number, y: number): void => {
      if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
      add.push(y * this.w + x);
    };
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        if (this.get(x, y) === '.') continue;
        if (this.get(x - 1, y) === '.') mark(x - 1, y);
        if (this.get(x + 1, y) === '.') mark(x + 1, y);
        if (this.get(x, y - 1) === '.') mark(x, y - 1);
        if (this.get(x, y + 1) === '.') mark(x, y + 1);
      }
    }
    for (const i of add) this.cells[i] = c;
    return this;
  }

  /** 把颜色 from 全部替换为 to */
  replace(from: string, to: string): this {
    for (let i = 0; i < this.cells.length; i++) if (this.cells[i] === from) this.cells[i] = to;
    return this;
  }

  /** 把一块小矩阵贴到 (x, y)。小矩阵里的 transparent 字符（默认 '.'）不会覆盖原有像素。 */
  stamp(rows: string[], x: number, y: number, transparent = '.'): this {
    for (let yy = 0; yy < rows.length; yy++) {
      for (let xx = 0; xx < rows[yy].length; xx++) {
        const c = rows[yy][xx];
        if (c !== transparent) this.set(x + xx, y + yy, c);
      }
    }
    return this;
  }

  /** 平移（移出画布的部分丢失） */
  shift(dx: number, dy: number): this {
    const next = new Array<string>(this.w * this.h).fill('.');
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx >= 0 && ny >= 0 && nx < this.w && ny < this.h) next[ny * this.w + nx] = this.cells[y * this.w + x];
      }
    }
    this.cells = next;
    return this;
  }

  /**
   * 纵向缩放，底部对齐（画布尺寸不变）。factor < 1 变矮（挤压），> 1 变高（拉伸）。
   * 用于从同一个基础形状生成呼吸、起跳、落地等动画帧。
   */
  scaleY(factor: number): this {
    const next = new Array<string>(this.w * this.h).fill('.');
    for (let y = 0; y < this.h; y++) {
      const fromBottom = this.h - 1 - y;
      const src = this.h - 1 - Math.round(fromBottom / factor);
      if (src < 0 || src >= this.h) continue;
      for (let x = 0; x < this.w; x++) next[y * this.w + x] = this.cells[src * this.w + x];
    }
    this.cells = next;
    return this;
  }

  /** 输出字符矩阵，直接用作 SpriteDef.rows */
  rows(): string[] {
    const out: string[] = [];
    for (let y = 0; y < this.h; y++) out.push(this.cells.slice(y * this.w, (y + 1) * this.w).join(''));
    return out;
  }
}
