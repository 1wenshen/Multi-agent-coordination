/**
 * renderer.js — Canvas 2D 渲染器（仿《贪吃蛇大作战》视觉风格）
 * 职责：每帧把 GameState 快照只读绘制到 canvas：
 *   - 圆润蛇身（圆角矩形逐节渐变）+ 蛇头眼睛（PRD M6 验收 1）；
 *   - 四类奖励图形（红圆点 / 黄闪电 / 蓝雪花 / 紫星星，全部几何绘制，零图片依赖）；
 *   - 障碍物、网格背景。
 * 接口（架构 §4.2）：render(state) / resize()。所有绘制参数来自 CONFIG。
 * 不修改任何游戏状态。
 */
window.SnakeGame = window.SnakeGame || {};

(function () {
  const { CONFIG } = window.SnakeGame;

  /** 两个 hex 颜色按 t(0~1) 插值，用于蛇身头→尾渐变 */
  function lerpColor(hexA, hexB, t) {
    const a = parseInt(hexA.slice(1), 16);
    const b = parseInt(hexB.slice(1), 16);
    const mix = (shift) => {
      const va = (a >> shift) & 0xff;
      const vb = (b >> shift) & 0xff;
      return Math.round(va + (vb - va) * t);
    };
    return `rgb(${mix(16)}, ${mix(8)}, ${mix(0)})`;
  }

  window.SnakeGame.Renderer = class Renderer {
    /** @param {HTMLCanvasElement} canvas */
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.resize();
    }

    /** 按网格配置设置 canvas 像素尺寸 */
    resize() {
      this.canvas.width = CONFIG.GRID.COLS * CONFIG.GRID.CELL_PX;
      this.canvas.height = CONFIG.GRID.ROWS * CONFIG.GRID.CELL_PX;
    }

    /** 每帧入口：只读 state，依次绘制背景 → 网格 → 障碍 → 奖励 → 蛇 */
    render(state) {
      const ctx = this.ctx;
      const w = this.canvas.width;
      const h = this.canvas.height;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = CONFIG.COLORS.BOARD_BG;
      ctx.fillRect(0, 0, w, h);
      this._drawGrid();
      state.obstacles.forEach((pos) => this._drawObstacle(pos));
      this._drawRewards(state.rewards);
      this._drawSnake(state.snake);
    }

    _drawGrid() {
      const { COLS, ROWS, CELL_PX } = CONFIG.GRID;
      const ctx = this.ctx;
      ctx.strokeStyle = CONFIG.COLORS.GRID_LINE;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = 1; x < COLS; x++) {
        ctx.moveTo(x * CELL_PX, 0);
        ctx.lineTo(x * CELL_PX, ROWS * CELL_PX);
      }
      for (let y = 1; y < ROWS; y++) {
        ctx.moveTo(0, y * CELL_PX);
        ctx.lineTo(COLS * CELL_PX, y * CELL_PX);
      }
      ctx.stroke();
    }

    /** 圆角矩形路径工具 */
    _roundRect(px, py, size, radius) {
      const ctx = this.ctx;
      const r = Math.min(radius, size / 2);
      ctx.beginPath();
      ctx.moveTo(px + r, py);
      ctx.arcTo(px + size, py, px + size, py + size, r);
      ctx.arcTo(px + size, py + size, px, py + size, r);
      ctx.arcTo(px, py + size, px, py, r);
      ctx.arcTo(px, py, px + size, py, r);
      ctx.closePath();
    }

    _drawObstacle(pos) {
      const { CELL_PX } = CONFIG.GRID;
      const ctx = this.ctx;
      const pad = 2;
      const px = pos.x * CELL_PX + pad;
      const py = pos.y * CELL_PX + pad;
      const size = CELL_PX - pad * 2;
      this._roundRect(px, py, size, 5);
      ctx.fillStyle = CONFIG.COLORS.OBSTACLE;
      ctx.fill();
      // 顶部高光，增加立体感
      this._roundRect(px + 2, py + 2, size - 4, 4);
      ctx.fillStyle = CONFIG.COLORS.OBSTACLE_HI;
      ctx.globalAlpha = 0.5;
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    _drawRewards(rewards) {
      if (rewards.food) this._drawFood(rewards.food.pos);
      if (rewards.speed) this._drawItem(rewards.speed.pos, CONFIG.COLORS.SPEED, (cx, cy, r) => this._iconLightning(cx, cy, r));
      if (rewards.slow) this._drawItem(rewards.slow.pos, CONFIG.COLORS.SLOW, (cx, cy, r) => this._iconSnowflake(cx, cy, r));
      if (rewards.double) this._drawItem(rewards.double.pos, CONFIG.COLORS.DOUBLE, (cx, cy, r) => this._iconStar(cx, cy, r));
    }

    /** 普通食物：红色圆点 + 高光点 */
    _drawFood(pos) {
      const { CELL_PX } = CONFIG.GRID;
      const ctx = this.ctx;
      const cx = pos.x * CELL_PX + CELL_PX / 2;
      const cy = pos.y * CELL_PX + CELL_PX / 2;
      ctx.beginPath();
      ctx.arc(cx, cy, CELL_PX * 0.36, 0, Math.PI * 2);
      ctx.fillStyle = CONFIG.COLORS.FOOD;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx - CELL_PX * 0.1, cy - CELL_PX * 0.1, CELL_PX * 0.1, 0, Math.PI * 2);
      ctx.fillStyle = CONFIG.COLORS.FOOD_SHINE;
      ctx.fill();
    }

    /** 道具通用底座：彩色圆底（带呼吸脉动）+ 白色图标回调 */
    _drawItem(pos, color, drawIcon) {
      const { CELL_PX } = CONFIG.GRID;
      const ctx = this.ctx;
      const cx = pos.x * CELL_PX + CELL_PX / 2;
      const cy = pos.y * CELL_PX + CELL_PX / 2;
      // 呼吸脉动仅影响渲染（用墙钟做视觉动效，不影响游戏逻辑时间）
      const pulse = 1 + Math.sin(performance.now() / 200) * 0.08;
      const r = CELL_PX * 0.42 * pulse;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      drawIcon(cx, cy, r);
    }

    /** 闪电图标（加速） */
    _iconLightning(cx, cy, r) {
      const ctx = this.ctx;
      ctx.beginPath();
      ctx.moveTo(cx + r * 0.15, cy - r * 0.7);
      ctx.lineTo(cx - r * 0.35, cy + r * 0.1);
      ctx.lineTo(cx - r * 0.02, cy + r * 0.1);
      ctx.lineTo(cx - r * 0.15, cy + r * 0.7);
      ctx.lineTo(cx + r * 0.35, cy - r * 0.1);
      ctx.lineTo(cx + r * 0.02, cy - r * 0.1);
      ctx.closePath();
      ctx.fillStyle = CONFIG.COLORS.SPEED_ICON;
      ctx.fill();
    }

    /** 雪花图标（减速）：六向辐条，几何绘制避免字体差异 */
    _iconSnowflake(cx, cy, r) {
      const ctx = this.ctx;
      ctx.strokeStyle = CONFIG.COLORS.SLOW_ICON;
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const angle = (Math.PI / 3) * i;
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(angle) * r * 0.62, cy + Math.sin(angle) * r * 0.62);
      }
      ctx.stroke();
    }

    /** 五角星图标（双倍分） */
    _iconStar(cx, cy, r) {
      const ctx = this.ctx;
      const outer = r * 0.62;
      const inner = outer * 0.45;
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const radius = i % 2 === 0 ? outer : inner;
        const angle = -Math.PI / 2 + (Math.PI / 5) * i;
        const px = cx + Math.cos(angle) * radius;
        const py = cy + Math.sin(angle) * radius;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = CONFIG.COLORS.DOUBLE_ICON;
      ctx.fill();
    }

    /** 蛇：逐节圆角矩形 + 头尾渐变配色 + 蛇头眼睛 */
    _drawSnake(snake) {
      const { CELL_PX } = CONFIG.GRID;
      const body = snake.body;
      const last = Math.max(body.length - 1, 1);
      // 从尾画到头，保证头在最上层
      for (let i = body.length - 1; i >= 0; i--) {
        const seg = body[i];
        const t = i / last;
        this.ctx.fillStyle = lerpColor(CONFIG.COLORS.SNAKE_HEAD, CONFIG.COLORS.SNAKE_TAIL, t);
        const pad = i === 0 ? 1 : 2; // 蛇头略大，与身体可区分
        this._roundRect(seg.x * CELL_PX + pad, seg.y * CELL_PX + pad, CELL_PX - pad * 2, CELL_PX * 0.38);
        this.ctx.fill();
      }
      this._drawEyes(body[0], snake.direction);
    }

    /** 蛇头眼睛：随移动方向朝向，白眼 + 黑瞳 */
    _drawEyes(head, direction) {
      const { CELL_PX } = CONFIG.GRID;
      const ctx = this.ctx;
      const cx = head.x * CELL_PX + CELL_PX / 2;
      const cy = head.y * CELL_PX + CELL_PX / 2;
      const { dx, dy } = direction;
      const perp = { x: -dy, y: dx }; // 垂直于移动方向
      const forward = CELL_PX * 0.14;
      const side = CELL_PX * 0.2;
      [-1, 1].forEach((sign) => {
        const ex = cx + dx * forward + perp.x * side * sign;
        const ey = cy + dy * forward + perp.y * side * sign;
        ctx.beginPath();
        ctx.arc(ex, ey, CELL_PX * 0.12, 0, Math.PI * 2);
        ctx.fillStyle = CONFIG.COLORS.SNAKE_EYE;
        ctx.fill();
        ctx.beginPath();
        ctx.arc(ex + dx * CELL_PX * 0.04, ey + dy * CELL_PX * 0.04, CELL_PX * 0.06, 0, Math.PI * 2);
        ctx.fillStyle = CONFIG.COLORS.SNAKE_PUPIL;
        ctx.fill();
      });
    }
  };
})();
