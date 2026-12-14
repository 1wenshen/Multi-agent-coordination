/**
 * main.js — 装配入口（无业务逻辑）
 * 职责：创建各模块实例并接线，启动游戏（架构 §2 组件树）。
 *   - 依赖全部构造注入；isCellFree 占用查询由 GameEngine 提供，
 *     因 Engine 依赖 Manager 构造，故采用属性注入打破循环依赖（架构 §4.3）。
 *   - 按钮动作经 UIManager.bindActions 转发到 Engine，UI 不反向依赖 Engine。
 */
window.SnakeGame = window.SnakeGame || {};

(function () {
  const {
    EventBus, InputHandler, Snake, RewardManager,
    ObstacleManager, Renderer, UIManager, GameEngine,
  } = window.SnakeGame;

  window.addEventListener('DOMContentLoaded', () => {
    const canvas = document.getElementById('game-canvas');

    const eventBus = new EventBus();
    const snake = new Snake();
    const rewardManager = new RewardManager();
    const obstacleManager = new ObstacleManager();
    const renderer = new Renderer(canvas);
    const uiManager = new UIManager(eventBus);

    // engine 在回调触发前必然完成赋值（attach 在其后），此处用闭包延迟引用
    let engine = null;
    const inputHandler = new InputHandler({
      onTogglePause: () => engine && engine.togglePause(),
    });

    engine = new GameEngine({
      eventBus, inputHandler, snake, rewardManager,
      obstacleManager, renderer, uiManager,
    });

    // 占用查询单点注入（架构 §4.3：奖励/障碍物不允许各自重复实现占用判断）
    rewardManager.isCellFree = (pos) => engine.isCellFree(pos);
    obstacleManager.isCellFree = (pos) => engine.isCellFree(pos);

    inputHandler.attach();
    // 移动端输入装配：canvas 滑动识别 + 虚拟 D-pad，均复用同一方向缓冲队列（防掉头逻辑不变）
    inputHandler.attachTouch(canvas);
    inputHandler.attachDpad(document.getElementById('dpad'));
    uiManager.bindActions({
      onStart: () => engine.start(uiManager.getMenuSelection()),
      onRestart: () => engine.restart(),
      onBackToMenu: () => engine.backToMenu(),
    });

    engine.init();
  });
})();
