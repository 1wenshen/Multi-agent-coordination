/**
 * game-engine.js — 游戏引擎：状态机 + 主循环，唯一的状态拥有者（架构 §2）
 * 职责：
 *   - 状态机 menu / playing / paused / gameover（架构 §5）；
 *   - requestAnimationFrame 主循环 + 时间累积器，逻辑步与渲染帧解耦，
 *     加速/减速只需改 tickIntervalMs（架构 §6 ADR-2）；
 *   - 每个逻辑步按 §4.1 固定顺序编排各模块并汇总结算；
 *   - 提供 isCellFree(pos) 占用查询单点（§4.3），注入给 Reward/ObstacleManager。
 * 接口（§4.2）：init() / start(options) / togglePause() / restart() / backToMenu()
 * 不负责：渲染细节、DOM 操作（分别交给 Renderer / UIManager）。
 */
window.SnakeGame = window.SnakeGame || {};

(function () {
  const { CONFIG } = window.SnakeGame;

  window.SnakeGame.GameEngine = class GameEngine {
    /**
     * @param {Object} deps { eventBus, inputHandler, snake, rewardManager,
     *   obstacleManager, renderer, uiManager } — 全部由 main.js 装配注入
     */
    constructor(deps) {
      this.eventBus = deps.eventBus;
      this.inputHandler = deps.inputHandler;
      this.snake = deps.snake;
      this.rewardManager = deps.rewardManager;
      this.obstacleManager = deps.obstacleManager;
      this.renderer = deps.renderer;
      this.uiManager = deps.uiManager;

      // 全部运行时状态集中于此，Renderer / UIManager 只读（架构 §3.1）
      this.state = {
        phase: 'menu',
        difficulty: 'normal',
        obstaclesEnabled: true,
        score: 0,
        bestScore: 0,
        snake: this.snake,
        rewards: this.rewardManager.rewards,
        obstacles: this.obstacleManager.obstacles,
        effects: {
          speedMultiplier: 1.0,       // 间隔倍率：1.0 正常 / 0.5 加速 / 1.3 减速
          speedEffectRemainingMs: 0,
          doubleScoreRemainingMs: 0,
        },
        baseTickIntervalMs: CONFIG.DIFFICULTY.normal.tickIntervalMs,
        tickIntervalMs: CONFIG.DIFFICULTY.normal.tickIntervalMs,
        accumulatorMs: 0,
        elapsedMs: 0,                 // 游戏内累计毫秒（暂停时冻结）
        lastTimestamp: 0,
      };

      this._loop = this._loop.bind(this);
    }

    /** 装配完成后调用一次：读最高分、显示开始界面、启动 rAF 主循环 */
    init() {
      this.state.bestScore = this.uiManager.loadBest();
      this.uiManager.showScreen('menu');
      this.uiManager.updateHUD(this.state);
      requestAnimationFrame(this._loop);
    }

    /**
     * 开始新一局。仅在 menu / gameover 态由 UI 触发。
     * @param {Object} options { difficulty, obstaclesEnabled }
     */
    start(options) {
      const difficulty = CONFIG.DIFFICULTY[options.difficulty]
        ? options.difficulty
        : 'normal';
      this.state.difficulty = difficulty;
      this.state.obstaclesEnabled = !!options.obstaclesEnabled;
      this.state.score = 0;
      this.state.baseTickIntervalMs = CONFIG.DIFFICULTY[difficulty].tickIntervalMs;
      this.state.tickIntervalMs = this.state.baseTickIntervalMs;
      this.state.accumulatorMs = 0;
      this.state.elapsedMs = 0;
      this.state.effects.speedMultiplier = 1.0;
      this.state.effects.speedEffectRemainingMs = 0;
      this.state.effects.doubleScoreRemainingMs = 0;

      this.snake.reset();
      this.inputHandler.reset();
      this.rewardManager.reset();

      // 障碍物：开关闭合时按难度生成，禁区 = 出生蛇身 + 蛇头前方 3 格（PRD M4）
      if (this.state.obstaclesEnabled) {
        this.obstacleManager.generate(
          CONFIG.DIFFICULTY[difficulty].obstacleCount,
          this._spawnForbiddenCells()
        );
      } else {
        this.obstacleManager.reset();
      }
      this.state.obstacles = this.obstacleManager.obstacles;

      // 奖励：障碍物就绪后再刷，保证奖励不落在障碍物上
      this.rewardManager.init(this.state, this.state.elapsedMs);

      this._setPhase('playing');
      this.eventBus.emit('score:changed', { score: this.state.score });
      this.eventBus.emit('effect:changed', { effects: this.state.effects });
    }

    /** 空格暂停 / 继续：仅在 playing / paused 间切换，menu/gameover 态无效 */
    togglePause() {
      if (this.state.phase === 'playing') {
        this._setPhase('paused');
      } else if (this.state.phase === 'paused') {
        this._setPhase('playing');
      }
    }

    /**
     * 结算屏"重新开始"：沿用本局难度与障碍开关立即开新局（PRD M1 验收 5）。
     * TODO: 实现决策——架构 §5 状态图对 restart 去向描述含糊，按 PRD
     * "点击后可立即开启新一局"实现；返回菜单由 backToMenu() 单独承担。
     */
    restart() {
      this.start({
        difficulty: this.state.difficulty,
        obstaclesEnabled: this.state.obstaclesEnabled,
      });
    }

    /** 返回开始界面（可重新选择难度，PRD M3 验收 3） */
    backToMenu() {
      this._setPhase('menu');
    }

    /**
     * 占用查询单点（架构 §4.3）：空格 = 界内 ∧ 非蛇身 ∧ 非障碍物 ∧ 非任何在场奖励。
     * RewardManager 刷新、ObstacleManager 生成均通过注入拿到本函数引用。
     */
    isCellFree(pos) {
      const { COLS, ROWS } = CONFIG.GRID;
      if (pos.x < 0 || pos.y < 0 || pos.x >= COLS || pos.y >= ROWS) return false;
      if (this.snake.body.some((s) => s.x === pos.x && s.y === pos.y)) return false;
      if (this.obstacleManager.isObstacle(pos)) return false;
      const rewards = this.rewardManager.rewards;
      return !['food', 'speed', 'slow', 'double'].some((type) => {
        const r = rewards[type];
        return r && r.pos.x === pos.x && r.pos.y === pos.y;
      });
    }

    /** rAF 主循环：累积器推进逻辑步；渲染与 HUD 每帧刷新（只读） */
    _loop(timestamp) {
      requestAnimationFrame(this._loop);
      if (!this.state.lastTimestamp) this.state.lastTimestamp = timestamp;
      // 钳制单帧 delta，防止切后台回来后一次性追帧暴毙
      const delta = Math.min(timestamp - this.state.lastTimestamp, 500);
      this.state.lastTimestamp = timestamp;

      if (this.state.phase === 'playing') {
        // 加速/减速只改这里：逻辑步间隔 = 基础间隔 × 间隔倍率
        this.state.tickIntervalMs =
          this.state.baseTickIntervalMs * this.state.effects.speedMultiplier;
        this.state.accumulatorMs += delta;
        let guard = 0; // 单帧最多补 10 步，防极端卡顿死循环
        while (
          this.state.accumulatorMs >= this.state.tickIntervalMs &&
          this.state.phase === 'playing' &&
          guard < 10
        ) {
          this.state.accumulatorMs -= this.state.tickIntervalMs;
          this._tick();
          guard++;
        }
      }

      if (this.state.phase !== 'menu') this.renderer.render(this.state);
      this.uiManager.updateHUD(this.state);
    }

    /** 单个逻辑步：严格按架构 §4.1 顺序编排 */
    _tick() {
      // 1. 采集本间隔内的方向输入，逐个校验入蛇的缓冲队列
      this.inputHandler.drainDirectionQueue().forEach((dir) => {
        this.snake.enqueueDirection(dir);
      });
      // 2. 消费缓冲队首方向
      this.snake.applyNextDirection();
      // 3. 前进一步
      this.snake.step();
      // 4. 碰撞判定（命中即 gameover，顺序固定：墙 → 障碍物 → 自身）
      const head = this.snake.body[0];
      if (this.snake.wallCollision(CONFIG.GRID.COLS, CONFIG.GRID.ROWS)) {
        return this._gameOver('wall');
      }
      if (this.obstacleManager.isObstacle(head)) {
        return this._gameOver('obstacle');
      }
      if (this.snake.selfCollision()) {
        return this._gameOver('self');
      }
      // 5. 奖励拾取与效果应用
      this._applyPickup(head);
      // 6. 奖励刷新/过期 + 效果倒计时，随后推进游戏内时钟
      this.rewardManager.update(this.state.elapsedMs);
      this.state.elapsedMs += this.state.tickIntervalMs;
    }

    /** 拾取结算：食物加分/生长并立即补刷；道具设置效果（互斥由 Manager 处理） */
    _applyPickup(head) {
      const reward = this.rewardManager.checkPickup(head, this.state.elapsedMs);
      if (!reward) return;
      if (reward.type === 'food') {
        const doubleActive = this.state.effects.doubleScoreRemainingMs > 0;
        const multiplier = doubleActive ? CONFIG.REWARD.DOUBLE.scoreMultiplier : 1;
        this.state.score += CONFIG.REWARD.FOOD.score * multiplier;
        this.snake.grow(CONFIG.REWARD.FOOD.growth);
        this.rewardManager.spawnFood(this.state.elapsedMs);
        this.eventBus.emit('score:changed', { score: this.state.score });
      } else {
        this.rewardManager.applyEffect(reward.type);
        this.eventBus.emit('effect:changed', { effects: this.state.effects });
      }
    }

    /** 游戏结束：更新最高分（唯一持久化出口在 UIManager），发事件通知结算 */
    _gameOver(cause) {
      this.state.bestScore = this.uiManager.saveBest(this.state.score);
      this._setPhase('gameover');
      this.eventBus.emit('game:over', {
        score: this.state.score,
        bestScore: this.state.bestScore,
        cause,
      });
    }

    _setPhase(phase) {
      this.state.phase = phase;
      this.eventBus.emit('game:stateChanged', { phase });
    }

    /** 禁区：出生蛇身全部 + 蛇头前方 3 格（PRD M4 验收 2） */
    _spawnForbiddenCells() {
      const head = this.snake.body[0];
      const dir = this.snake.direction;
      const cells = this.snake.body.map((s) => ({ x: s.x, y: s.y }));
      for (let i = 1; i <= 3; i++) {
        cells.push({ x: head.x + dir.dx * i, y: head.y + dir.dy * i });
      }
      return cells;
    }
  };
})();
