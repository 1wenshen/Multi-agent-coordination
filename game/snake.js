/**
 * snake.js — 蛇实体（纯数据模型，不碰 DOM / Canvas）
 * 职责：蛇身坐标数组、前进一步、生长标记、自撞/撞墙判定、
 *       带 180° 掉头校验的方向缓冲队列（PRD M5）。
 * 接口（架构 §4.2）：step() / applyNextDirection() / enqueueDirection(dir) /
 *   selfCollision() / wallCollision(cols, rows) / grow(n) / reset()
 * 数据结构（架构 §3.2）：body[0] 为蛇头；direction 为当前实际方向；
 *   directionQueue 为本逻辑步内的方向缓冲；pendingGrowth 为待生长节数。
 */
window.SnakeGame = window.SnakeGame || {};

(function () {
  const { CONFIG } = window.SnakeGame;

  window.SnakeGame.Snake = class Snake {
    constructor() {
      this.reset();
    }

    /** 重置为初始状态：居中 3 节、朝右、清空缓冲与生长标记 */
    reset() {
      const { COLS, ROWS } = CONFIG.GRID;
      const cx = Math.floor(COLS / 2);
      const cy = Math.floor(ROWS / 2);
      this.body = [];
      for (let i = 0; i < CONFIG.SNAKE_INIT.LENGTH; i++) {
        // 朝右移动，蛇尾在蛇头左侧依次排开
        this.body.push({ x: cx - i, y: cy });
      }
      this.direction = { dx: 1, dy: 0 };
      this.directionQueue = [];
      this.pendingGrowth = 0;
    }

    /**
     * 方向入队（带合法性校验）。
     * 参考方向 = 队尾方向（有缓冲时）或当前方向：点积为 -1 即 180° 掉头，拒绝；
     * 点积为 1 即与参考方向相同，属于重复输入，忽略。
     * 这样同一逻辑步内"先上后左"会按序消费，不会瞬间掉头自杀（PRD M5 验收 3）。
     */
    enqueueDirection(dir) {
      const ref = this.directionQueue.length > 0
        ? this.directionQueue[this.directionQueue.length - 1]
        : this.direction;
      const dot = ref.dx * dir.dx + ref.dy * dir.dy;
      if (dot === -1 || dot === 1) return false;
      this.directionQueue.push(dir);
      return true;
    }

    /** 消费缓冲队首方向，作为本逻辑步的实际移动方向 */
    applyNextDirection() {
      if (this.directionQueue.length > 0) {
        this.direction = this.directionQueue.shift();
      }
    }

    /** 前进一步：头插新格；有待生长节数则不删尾（消化 1 节），否则删尾 */
    step() {
      const head = this.body[0];
      this.body.unshift({ x: head.x + this.direction.dx, y: head.y + this.direction.dy });
      if (this.pendingGrowth > 0) {
        this.pendingGrowth--;
      } else {
        this.body.pop();
      }
    }

    /** 撞墙判定：蛇头越出网格边界 */
    wallCollision(cols, rows) {
      const head = this.body[0];
      return head.x < 0 || head.y < 0 || head.x >= cols || head.y >= rows;
    }

    /** 自撞判定：蛇头与 body[1..] 任一节重合（step 后尾巴已正确删/留） */
    selfCollision() {
      const head = this.body[0];
      for (let i = 1; i < this.body.length; i++) {
        if (this.body[i].x === head.x && this.body[i].y === head.y) return true;
      }
      return false;
    }

    /** 标记待生长 n 节（吃到普通食物 +1） */
    grow(n) {
      this.pendingGrowth += n;
    }
  };
})();
