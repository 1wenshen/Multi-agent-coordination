/**
 * reward-manager.js — 四类奖励的生命周期与效果计时（PRD M2）
 * 职责：
 *   - 普通食物常驻 1 个，被吃后立即刷新；
 *   - 加速 / 减速 / 双倍分三类道具按 5–10s 随机间隔刷新，场上同类最多 1 个，
 *     8 秒未吃则过期消失；
 *   - 拾取检测；加速/减速/双倍效果的剩余时间计时（加减速互斥，后者覆盖前者）。
 * 接口（架构 §4.2）：init(state, now) / update(now) / checkPickup(head, now) /
 *   spawnFood(now) / applyEffect(type) / reset()
 * 依赖：isCellFree(pos) 由装配层注入（架构 §4.3 占用查询单点化）。
 *
 * 计时说明（TODO: 实现决策）：所有"now"均使用 GameEngine 的游戏内累计时间
 * （state.elapsedMs，随逻辑步推进），因此暂停时刷新/过期/效果倒计时一并冻结，
 * 恢复后无缝继续——比墙钟时间更符合"暂停即冻结"的直觉。
 */
window.SnakeGame = window.SnakeGame || {};

(function () {
  const { CONFIG } = window.SnakeGame;

  const ITEM_TYPES = ['speed', 'slow', 'double'];

  const randomSpawnDelay = () =>
    CONFIG.REWARD.SPAWN_MIN_MS +
    Math.random() * (CONFIG.REWARD.SPAWN_MAX_MS - CONFIG.REWARD.SPAWN_MIN_MS);

  window.SnakeGame.RewardManager = class RewardManager {
    constructor() {
      this.rewards = { food: null, speed: null, slow: null, double: null };
      this.nextSpawnAtMs = { speed: 0, slow: 0, double: 0 };
      this.effects = null;        // init 时绑定到 GameEngine.state.effects
      this.isCellFree = null;     // 装配层注入
      this.lastUpdateMs = 0;
    }

    /**
     * 初始化一局：绑定 state.effects，清空场上奖励，
     * 立即刷 1 个普通食物，并为三类道具排定首次刷新时间。
     */
    init(state, now) {
      this.reset();
      this.effects = state.effects;
      state.rewards = this.rewards; // state 与 manager 共享同一引用，供 Renderer/UI 只读
      this.spawnFood(now);
      ITEM_TYPES.forEach((type) => {
        this.nextSpawnAtMs[type] = now + randomSpawnDelay();
      });
      this.lastUpdateMs = now;
    }

    /** 清空全部奖励与计时状态 */
    reset() {
      this.rewards.food = null;
      this.rewards.speed = null;
      this.rewards.slow = null;
      this.rewards.double = null;
      this.lastUpdateMs = 0;
    }

    /**
     * 每个逻辑步调用：道具刷新 / 过期，效果倒计时递减与恢复。
     * @param {number} now 游戏内累计毫秒
     */
    update(now) {
      const delta = now - this.lastUpdateMs;
      this.lastUpdateMs = now;
      this._tickEffects(delta);
      this._tickItems(now);
    }

    /** 效果倒计时：速度效果归零则恢复基础间隔倍率 1.0 */
    _tickEffects(delta) {
      if (!this.effects || delta <= 0) return;
      const fx = this.effects;
      if (fx.speedEffectRemainingMs > 0) {
        fx.speedEffectRemainingMs = Math.max(0, fx.speedEffectRemainingMs - delta);
        if (fx.speedEffectRemainingMs === 0) fx.speedMultiplier = 1.0;
      }
      if (fx.doubleScoreRemainingMs > 0) {
        fx.doubleScoreRemainingMs = Math.max(0, fx.doubleScoreRemainingMs - delta);
      }
    }

    /** 道具生命周期：过期移除并重排；到点且场上空缺则刷新 */
    _tickItems(now) {
      ITEM_TYPES.forEach((type) => {
        const reward = this.rewards[type];
        if (reward) {
          if (now - reward.spawnedAtMs >= CONFIG.REWARD.EXPIRE_MS) {
            this.rewards[type] = null;
            this.nextSpawnAtMs[type] = now + randomSpawnDelay();
          }
        } else if (now >= this.nextSpawnAtMs[type]) {
          // 找不到空格时 1 秒后重试（蛇占满地图的极端情况）
          if (!this._spawnRandom(type, now)) {
            this.nextSpawnAtMs[type] = now + 1000;
          }
        }
      });
    }

    /**
     * 拾取检测：蛇头命中任一在场奖励则移除该奖励并返回之，否则返回 null。
     * 命中道具类后重排下一次刷新时间；食物的立即补刷由 Engine 调 spawnFood。
     */
    checkPickup(head, now) {
      const types = ['food'].concat(ITEM_TYPES);
      for (const type of types) {
        const reward = this.rewards[type];
        if (reward && reward.pos.x === head.x && reward.pos.y === head.y) {
          this.rewards[type] = null;
          if (type !== 'food') this.nextSpawnAtMs[type] = now + randomSpawnDelay();
          return reward;
        }
      }
      return null;
    }

    /** 立即刷新普通食物（常驻，被吃后调用） */
    spawnFood(now) {
      return this._spawnRandom('food', now);
    }

    /**
     * 应用道具效果（架构 §3.3 互斥规则：speed 与 slow 共享
     * speedMultiplier / speedEffectRemainingMs，后吃覆盖前者）。
     * @param {'speed'|'slow'|'double'} type
     */
    applyEffect(type) {
      const fx = this.effects;
      if (!fx) return;
      if (type === 'speed') {
        fx.speedMultiplier = CONFIG.REWARD.SPEED.intervalScale; // 0.5 → 间隔减半 = 提速 50%
        fx.speedEffectRemainingMs = CONFIG.REWARD.SPEED.durationMs;
      } else if (type === 'slow') {
        fx.speedMultiplier = CONFIG.REWARD.SLOW.intervalScale; // 1.3 → 间隔 ×1.3 ≈ 降速 30%
        fx.speedEffectRemainingMs = CONFIG.REWARD.SLOW.durationMs;
      } else if (type === 'double') {
        fx.doubleScoreRemainingMs = CONFIG.REWARD.DOUBLE.durationMs;
      }
    }

    /** 在空格中随机刷新一个指定类型奖励；找不到空格返回 false */
    _spawnRandom(type, now) {
      const { COLS, ROWS } = CONFIG.GRID;
      const maxAttempts = COLS * ROWS;
      for (let i = 0; i < maxAttempts; i++) {
        const pos = {
          x: Math.floor(Math.random() * COLS),
          y: Math.floor(Math.random() * ROWS),
        };
        if (this.isCellFree(pos)) {
          this.rewards[type] = { type, pos, spawnedAtMs: now };
          return true;
        }
      }
      return false;
    }
  };
})();
