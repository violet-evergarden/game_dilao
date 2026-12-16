/**
 * 事件总线：按事件名维护订阅者集合。
 * 派发时遍历 Set，处理函数可以安全地在回调里取消自己的订阅。
 */
import type { GameEvents, IEventBus } from './contracts';

/** 内部统一用 unknown 存 payload，对外仍由泛型保证类型安全。 */
type Handler = (payload: unknown) => void;

export class EventBus implements IEventBus {
  private readonly handlers = new Map<keyof GameEvents, Set<Handler>>();

  on<K extends keyof GameEvents>(event: K, handler: (payload: GameEvents[K]) => void): () => void {
    let set = this.handlers.get(event);
    if (!set) {
      set = new Set<Handler>();
      this.handlers.set(event, set);
    }
    const stored = handler as unknown as Handler;
    set.add(stored);

    let active = true;
    return () => {
      // 取消订阅函数可以重复调用
      if (!active) return;
      active = false;
      const current = this.handlers.get(event);
      if (!current) return;
      current.delete(stored);
      if (current.size === 0 && this.handlers.get(event) === current) {
        this.handlers.delete(event);
      }
    };
  }

  emit<K extends keyof GameEvents>(event: K, ...args: GameEvents[K] extends void ? [] : [GameEvents[K]]): void {
    const set = this.handlers.get(event);
    if (!set) return;
    const payload: unknown = args.length > 0 ? args[0] : undefined;
    // Set 的迭代器允许删除当前项，因此处理函数可以取消自己
    for (const handler of set) handler(payload);
  }

  clear(): void {
    // 同时清空集合内容：即使 clear() 发生在派发过程中，也不会继续回调剩余订阅者
    for (const set of this.handlers.values()) set.clear();
    this.handlers.clear();
  }
}
