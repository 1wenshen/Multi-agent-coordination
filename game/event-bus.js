/**
 * event-bus.js — 极简发布订阅事件总线
 * 职责：提供 on / off / emit，解耦组件通信，为音效、皮肤等 P2 扩展预留订阅点。
 * 接口：on(event, handler) / off(event, handler) / emit(event, payload)
 * 事件目录见架构文档 §3.5（score:changed / effect:changed / game:over /
 * game:stateChanged / best:changed）。
 */
window.SnakeGame = window.SnakeGame || {};

window.SnakeGame.EventBus = class EventBus {
  constructor() {
    // { eventName: Set<handler> }，用 Set 避免重复订阅
    this.listeners = {};
  }

  /** 订阅事件，返回 handler 便于 off */
  on(event, handler) {
    if (!this.listeners[event]) this.listeners[event] = new Set();
    this.listeners[event].add(handler);
    return handler;
  }

  /** 取消订阅 */
  off(event, handler) {
    if (this.listeners[event]) this.listeners[event].delete(handler);
  }

  /** 发布事件；单个订阅者异常不阻断其他订阅者 */
  emit(event, payload) {
    if (!this.listeners[event]) return;
    this.listeners[event].forEach((handler) => {
      try {
        handler(payload);
      } catch (err) {
        // 订阅者（如未来音效模块）出错不应影响游戏主流程
        console.error('[EventBus] handler error on "' + event + '":', err);
      }
    });
  }
};
