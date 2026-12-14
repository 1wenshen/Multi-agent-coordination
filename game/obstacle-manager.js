/**
 * obstacle-manager.js — 障碍物生成与查询（PRD M4）
 * 职责：开局按难度生成 N 个障碍物（避开出生点及前方 3 格、彼此不重叠、
 *       不压在蛇身/奖励上）；提供 isObstacle(pos) 命中查询。
 * 接口（架构 §4.2）：generate(count, forbiddenCells) / isObstacle(pos) / reset()
 * 依赖：构造后经属性注入 isCellFree(pos)（架构 §4.3 占用查询单点化，
 *       由 GameEngine 提供，禁止自行重复实现占用判断）。
 */
window.SnakeGame = window.SnakeGame || {};

(function () {
  const { CONFIG } = window.SnakeGame;

  const cellKey = (pos) => pos.x + ',' + pos.y;

  window.SnakeGame.ObstacleManager = class ObstacleManager {
    constructor() {
      this.obstacles = [];
      this.cellSet = new Set(); // 查询加速用
      this.isCellFree = null;   // 由 main.js 装配时注入（GameEngine.isCellFree）
    }

    /**
     * 生成 count 个障碍物。
     * @param {number} count 目标数量（难度决定：5 / 12 / 20）
     * @param {Array<{x,y}>} forbiddenCells 禁区：蛇出生点及前方 3 格等
     * 注：生成过程中逐个 push 进 this.obstacles，isCellFree 会实时看到，
     *     因此天然保证障碍物之间、与蛇身/奖励不重叠（PRD M4 验收 2）。
     */
    generate(count, forbiddenCells) {
      this.reset();
      const { COLS, ROWS } = CONFIG.GRID;
      const forbidden = new Set((forbiddenCells || []).map(cellKey));
      const maxAttempts = COLS * ROWS * 4; // 兜底，防止空格不足时死循环
      let attempts = 0;
      while (this.obstacles.length < count && attempts < maxAttempts) {
        attempts++;
        const pos = {
          x: Math.floor(Math.random() * COLS),
          y: Math.floor(Math.random() * ROWS),
        };
        if (forbidden.has(cellKey(pos))) continue;
        if (!this.isCellFree(pos)) continue;
        this.obstacles.push(pos);
        this.cellSet.add(cellKey(pos));
      }
    }

    /** 命中查询：pos 是否为障碍物 */
    isObstacle(pos) {
      return this.cellSet.has(cellKey(pos));
    }

    /** 清空（关闭障碍物开关 / 重开一局时调用） */
    reset() {
      this.obstacles = [];
      this.cellSet.clear();
    }
  };
})();
