/**
 * 可复现的伪随机数（mulberry32）。地牢生成、掉落等玩法逻辑必须用它，
 * 这样同一个种子能重建同一层（存档恢复依赖这一点）。
 */
import type { IRng } from './contracts';

export class RNG implements IRng {
  private s: number;

  constructor(seed = 1) {
    this.s = seed >>> 0 || 1;
  }

  seed(n: number): void {
    this.s = n >>> 0 || 1;
  }

  /** [0, 1) */
  next(): number {
    let t = (this.s += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** [min, max) */
  range(min: number, max: number): number {
    return min + this.next() * (max - min);
  }

  /** 闭区间整数 [min, max] */
  int(min: number, max: number): number {
    return Math.floor(this.next() * (max - min + 1)) + min;
  }

  chance(p: number): boolean {
    return this.next() < p;
  }

  pick<T>(list: readonly T[]): T {
    return list[Math.floor(this.next() * list.length)];
  }

  /** 按权重抽取；权重全为 0 时退化为均匀抽取 */
  weighted<T>(list: readonly T[], weight: (item: T) => number): T {
    let total = 0;
    for (let i = 0; i < list.length; i++) total += Math.max(0, weight(list[i]));
    if (total <= 0) return this.pick(list);
    let r = this.next() * total;
    for (let i = 0; i < list.length; i++) {
      r -= Math.max(0, weight(list[i]));
      if (r <= 0) return list[i];
    }
    return list[list.length - 1];
  }

  /** 原地洗牌并返回同一个数组 */
  shuffle<T>(list: T[]): T[] {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      const tmp = list[i];
      list[i] = list[j];
      list[j] = tmp;
    }
    return list;
  }
}
