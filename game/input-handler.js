/**
 * input-handler.js — 输入采集（键盘 / 触摸滑动 / 虚拟方向键）与方向缓冲
 * 职责：把各种输入设备翻译成语义事件（方向 / 暂停），维护原始方向缓冲队列。
 * 只产出语义事件，不知道游戏状态（架构 §4.2）：
 *   - WASD + 方向键共 8 键映射为方向（PRD M5）
 *   - 空格 → 通过回调通知 Engine 切换暂停（是否生效由 Engine 状态机决定）
 *   - 移动端补充（架构文档未覆盖）：
 *       · canvas 上 touchstart/touchend 滑动识别，推入与键盘完全相同的方向缓冲队列，
 *         防 180° 掉头校验由消费方 Snake.enqueueDirection 统一执行
 *       · 虚拟 D-pad（data-dir / data-action 按钮）映射到同一输入队列
 * 接口：attach() / detach() / attachTouch(target) / detachTouch() /
 *       attachDpad(container) / detachDpad() / reset() / drainDirectionQueue()
 */
window.SnakeGame = window.SnakeGame || {};

(function () {
  // 8 键映射表：e.code → 方向向量（W/↑ 上、S/↓ 下、A/← 左、D/→ 右）
  const KEY_DIRECTION_MAP = {
    ArrowUp:    { dx: 0, dy: -1 }, KeyW: { dx: 0, dy: -1 },
    ArrowDown:  { dx: 0, dy: 1 },  KeyS: { dx: 0, dy: 1 },
    ArrowLeft:  { dx: -1, dy: 0 }, KeyA: { dx: -1, dy: 0 },
    ArrowRight: { dx: 1, dy: 0 },  KeyD: { dx: 1, dy: 0 },
  };

  // 滑动识别阈值（px）：水平/垂直位移绝对值的大者须超过该值才判定为有效滑动
  const SWIPE_THRESHOLD_PX = 24;

  const DPAD_DIRECTION_MAP = {
    up:    { dx: 0, dy: -1 },
    down:  { dx: 0, dy: 1 },
    left:  { dx: -1, dy: 0 },
    right: { dx: 1, dy: 0 },
  };

  window.SnakeGame.InputHandler = class InputHandler {
    /**
     * @param {Object} callbacks { onTogglePause } — 由 main.js 注入，回调到 GameEngine
     */
    constructor(callbacks) {
      this.callbacks = callbacks || {};
      this.directionQueue = [];
      this._touchTarget = null;
      this._touchStart = null;
      this._dpadContainer = null;
      this._onKeyDown = this._onKeyDown.bind(this);
      this._onTouchStart = this._onTouchStart.bind(this);
      this._onTouchEnd = this._onTouchEnd.bind(this);
      this._onDpadPress = this._onDpadPress.bind(this);
    }

    /** 开始监听键盘 */
    attach() {
      window.addEventListener('keydown', this._onKeyDown);
    }

    /** 停止监听（预留，正常生命周期内不调用） */
    detach() {
      window.removeEventListener('keydown', this._onKeyDown);
    }

    /**
     * 在目标元素（canvas）上启用滑动识别。
     * passive: false 是为了 preventDefault 阻止页面随触摸滚动（配合 CSS touch-action: none）。
     */
    attachTouch(target) {
      this.detachTouch();
      this._touchTarget = target;
      target.addEventListener('touchstart', this._onTouchStart, { passive: false });
      target.addEventListener('touchend', this._onTouchEnd, { passive: false });
    }

    /** 停止滑动识别 */
    detachTouch() {
      if (!this._touchTarget) return;
      this._touchTarget.removeEventListener('touchstart', this._onTouchStart);
      this._touchTarget.removeEventListener('touchend', this._onTouchEnd);
      this._touchTarget = null;
      this._touchStart = null;
    }

    /** 绑定虚拟 D-pad 容器：data-dir 按钮推方向，data-action="pause" 触发暂停切换 */
    attachDpad(container) {
      this.detachDpad();
      this._dpadContainer = container;
      container.addEventListener('pointerdown', this._onDpadPress);
    }

    /** 解绑虚拟 D-pad */
    detachDpad() {
      if (!this._dpadContainer) return;
      this._dpadContainer.removeEventListener('pointerdown', this._onDpadPress);
      this._dpadContainer = null;
    }

    /** 清空方向缓冲（开局时调用，防止菜单期按键残留） */
    reset() {
      this.directionQueue = [];
    }

    /** 取走并清空当前缓冲队列（GameEngine 每个逻辑步调用一次） */
    drainDirectionQueue() {
      const queue = this.directionQueue;
      this.directionQueue = [];
      return queue;
    }

    _onKeyDown(e) {
      const dir = KEY_DIRECTION_MAP[e.code];
      if (dir) {
        e.preventDefault(); // 阻止方向键滚动页面
        this.directionQueue.push(dir);
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault(); // 阻止空格滚动页面 / 触发聚焦按钮
        if (this.callbacks.onTogglePause) this.callbacks.onTogglePause();
      }
    }

    _onTouchStart(e) {
      e.preventDefault(); // 阻止页面随触摸滚动 / 双击缩放
      const touch = e.changedTouches[0];
      this._touchStart = { x: touch.clientX, y: touch.clientY };
    }

    _onTouchEnd(e) {
      e.preventDefault();
      if (!this._touchStart) return;
      const touch = e.changedTouches[0];
      const dx = touch.clientX - this._touchStart.x;
      const dy = touch.clientY - this._touchStart.y;
      this._touchStart = null;

      // TODO: 实现决策 — 阈值 24px 为架构文档未覆盖的新决策：低于该值的位移视为误触不触发，
      // 水平/垂直位移绝对值大者决定方向，斜向滑动归入主轴，避免对角线输入造成歧义。
      const absX = Math.abs(dx);
      const absY = Math.abs(dy);
      if (Math.max(absX, absY) < SWIPE_THRESHOLD_PX) return;

      const dir = absX > absY
        ? { dx: Math.sign(dx), dy: 0 }
        : { dx: 0, dy: Math.sign(dy) };
      this.directionQueue.push(dir);
    }

    _onDpadPress(e) {
      const btn = e.target.closest('[data-dir], [data-action="pause"]');
      if (!btn) return;
      e.preventDefault(); // 阻止 pointerdown 后合成 click 造成的重复响应与滚动

      // TODO: 实现决策 — D-pad 使用 pointerdown 而非 click：触屏上按下即响应，
      // 避免等待 click 合成的 300ms 延迟感；暂停按钮同样即时生效。
      if (btn.dataset.action === 'pause') {
        if (this.callbacks.onTogglePause) this.callbacks.onTogglePause();
        return;
      }
      const dir = DPAD_DIRECTION_MAP[btn.dataset.dir];
      if (dir) this.directionQueue.push(dir);
    }
  };
})();
