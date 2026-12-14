/**
 * ui-manager.js — DOM 界面管理（唯一操作 DOM 与 localStorage 的模块）
 * 职责：
 *   - 开始 / 游戏 / 结算三屏显隐（.screen--active 控制）；
 *   - HUD：当前分 / 最高分 / 道具状态倒计时（PRD M6 验收 2）；
 *   - 结算屏填充与按钮事件转发；
 *   - 难度选择与障碍物开关读取（getMenuSelection）；
 *   - 最高分 localStorage 读写（架构 §4.4，唯一持久化出口）。
 * 接口（架构 §4.2）：showScreen(name) / updateHUD(state) / getMenuSelection() /
 *   loadBest() / saveBest(score) / bindActions({onStart, onRestart, onBackToMenu})
 */
window.SnakeGame = window.SnakeGame || {};

(function () {
  const { CONFIG } = window.SnakeGame;

  window.SnakeGame.UIManager = class UIManager {
    /** @param {EventBus} eventBus 订阅游戏事件驱动界面流转 */
    constructor(eventBus) {
      this.eventBus = eventBus;
      this.bestScore = 0;
      this.selectedDifficulty = 'normal';

      // DOM 引用集中缓存
      this.el = {
        screens: {
          menu: document.getElementById('screen-menu'),
          game: document.getElementById('screen-game'),
          gameover: document.getElementById('screen-gameover'),
        },
        difficultyBtns: Array.from(document.querySelectorAll('.menu__difficulty-btn')),
        obstacleToggle: document.getElementById('obstacle-toggle'),
        menuBest: document.getElementById('menu-best'),
        btnStart: document.getElementById('btn-start'),
        hudScore: document.getElementById('hud-score'),
        hudBest: document.getElementById('hud-best'),
        effectSpeed: document.getElementById('effect-speed'),
        effectDouble: document.getElementById('effect-double'),
        pausedOverlay: document.getElementById('paused-overlay'),
        finalScore: document.getElementById('final-score'),
        finalBest: document.getElementById('final-best'),
        btnRestart: document.getElementById('btn-restart'),
        btnMenu: document.getElementById('btn-menu'),
      };

      this._bindDifficultyButtons();
      this._subscribeEvents();
    }

    /** 由 main.js 注入按钮动作，UI 不直接依赖 GameEngine */
    bindActions(actions) {
      this.el.btnStart.addEventListener('click', () => actions.onStart());
      this.el.btnRestart.addEventListener('click', () => actions.onRestart());
      this.el.btnMenu.addEventListener('click', () => actions.onBackToMenu());
    }

    /** 三屏切换：'menu' | 'game' | 'gameover' */
    showScreen(name) {
      Object.keys(this.el.screens).forEach((key) => {
        this.el.screens[key].classList.toggle('screen--active', key === name);
      });
    }

    /** 每帧刷新 HUD（只读 state）：分数 + 道具倒计时徽标 */
    updateHUD(state) {
      this.el.hudScore.textContent = String(state.score);
      this.el.hudBest.textContent = String(Math.max(state.bestScore, state.score));

      // 加速/减速共享同一个倒计时字段，按倍率区分显示哪一个（互斥规则）
      const fx = state.effects;
      if (fx.speedEffectRemainingMs > 0) {
        const sec = Math.ceil(fx.speedEffectRemainingMs / 1000);
        const isSpeedUp = fx.speedMultiplier < 1;
        this.el.effectSpeed.textContent = (isSpeedUp ? '⚡ 加速 ' : '❄ 减速 ') + sec + 's';
        this.el.effectSpeed.classList.add('hud__effect--active');
      } else {
        this.el.effectSpeed.classList.remove('hud__effect--active');
      }

      if (fx.doubleScoreRemainingMs > 0) {
        const sec = Math.ceil(fx.doubleScoreRemainingMs / 1000);
        this.el.effectDouble.textContent = '★ 双倍分 ' + sec + 's';
        this.el.effectDouble.classList.add('hud__effect--active');
      } else {
        this.el.effectDouble.classList.remove('hud__effect--active');
      }
    }

    /** 读取开始界面选择：{ difficulty, obstaclesEnabled } */
    getMenuSelection() {
      return {
        difficulty: this.selectedDifficulty,
        obstaclesEnabled: this.el.obstacleToggle.checked,
      };
    }

    /** 启动时读最高分（架构 §4.4：启动时执行一次） */
    loadBest() {
      this.bestScore = parseInt(localStorage.getItem(CONFIG.STORAGE_KEY), 10) || 0;
      this.el.menuBest.textContent = String(this.bestScore);
      return this.bestScore;
    }

    /** gameover 时写最高分：仅当打破纪录时写 localStorage，返回最新最高分 */
    saveBest(score) {
      if (score > this.bestScore) {
        this.bestScore = score;
        localStorage.setItem(CONFIG.STORAGE_KEY, String(score));
        this.el.menuBest.textContent = String(score);
        this.eventBus.emit('best:changed', { bestScore: score });
      }
      return this.bestScore;
    }

    /** 难度按钮组：单选高亮（PRD M3 验收 1） */
    _bindDifficultyButtons() {
      this.el.difficultyBtns.forEach((btn) => {
        btn.addEventListener('click', () => {
          this.selectedDifficulty = btn.dataset.difficulty;
          this.el.difficultyBtns.forEach((b) => {
            b.classList.toggle('menu__difficulty-btn--selected', b === btn);
          });
        });
      });
    }

    /** 事件订阅：状态机驱动界面流转与结算填充（架构 §3.5 事件目录） */
    _subscribeEvents() {
      this.eventBus.on('game:stateChanged', ({ phase }) => {
        if (phase === 'menu') this.showScreen('menu');
        else if (phase === 'playing' || phase === 'paused') this.showScreen('game');
        else if (phase === 'gameover') this.showScreen('gameover');
        this.el.pausedOverlay.classList.toggle(
          'paused-overlay--visible',
          phase === 'paused'
        );
      });

      this.eventBus.on('game:over', ({ score, bestScore }) => {
        this.el.finalScore.textContent = String(score);
        this.el.finalBest.textContent = String(bestScore);
      });
    }
  };
})();
