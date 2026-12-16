import { describe, expect, it, vi } from 'vitest';
import { EventBus } from '../src/core/EventBus';

describe('EventBus', () => {
  it('订阅并派发带 payload 事件', () => {
    const bus = new EventBus();
    const fn = vi.fn();
    bus.on('player:hurt', fn);
    bus.emit('player:hurt', { amount: 3 });
    bus.emit('player:hurt', { amount: 5 });
    expect(fn).toHaveBeenCalledTimes(2);
    expect(fn).toHaveBeenNthCalledWith(1, { amount: 3 });
    expect(fn).toHaveBeenNthCalledWith(2, { amount: 5 });
  });

  it('无 payload 事件（void）派发', () => {
    const bus = new EventBus();
    const fn = vi.fn();
    bus.on('player:dodge', fn);
    bus.emit('player:dodge');
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith(undefined);
  });

  it('取消订阅后不再收到事件，且可重复调用', () => {
    const bus = new EventBus();
    const fn = vi.fn();
    const off = bus.on('player:died', fn);
    bus.emit('player:died');
    off();
    off();
    bus.emit('player:died');
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('多个订阅者按注册顺序调用，互不影响', () => {
    const bus = new EventBus();
    const order: number[] = [];
    bus.on('floor:enter', () => order.push(1));
    const off2 = bus.on('floor:enter', () => order.push(2));
    bus.on('floor:enter', () => order.push(3));
    off2();
    bus.emit('floor:enter', { floor: 2 });
    expect(order).toEqual([1, 3]);
  });

  it('回调内取消自己的订阅是安全的', () => {
    const bus = new EventBus();
    let count = 0;
    const off = bus.on('player:heal', () => {
      count++;
      off();
    });
    bus.emit('player:heal', { amount: 1 });
    bus.emit('player:heal', { amount: 1 });
    expect(count).toBe(1);
  });

  it('clear 清空所有订阅', () => {
    const bus = new EventBus();
    const a = vi.fn();
    const b = vi.fn();
    bus.on('player:hurt', a);
    bus.on('room:cleared', b);
    bus.clear();
    bus.emit('player:hurt', { amount: 1 });
    bus.emit('room:cleared', { room: {} as never });
    expect(a).not.toHaveBeenCalled();
    expect(b).not.toHaveBeenCalled();
    // clear 后仍可重新订阅
    bus.on('player:hurt', a);
    bus.emit('player:hurt', { amount: 2 });
    expect(a).toHaveBeenCalledTimes(1);
  });

  it('未订阅的事件派发不报错', () => {
    const bus = new EventBus();
    expect(() => bus.emit('game:over', { victory: true })).not.toThrow();
  });
});
