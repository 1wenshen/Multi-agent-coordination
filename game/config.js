/**
 * config.js — 全局常量配置（唯一的魔法数字出口）
 * 职责：集中定义网格尺寸、蛇初始参数、难度参数、奖励参数、配色、localStorage key。
 * 不做任何逻辑，只导出 window.SnakeGame.CONFIG。
 * 后续调整难度/奖励/换肤只改本文件（架构文档 §3.4、§6 ADR-6）。
 */
window.SnakeGame = window.SnakeGame || {};

window.SnakeGame.CONFIG = {
  // 网格尺寸：渲染器按 COLS/ROWS × CELL_PX 计算 canvas 像素（24×24×24 = 576px）
  GRID: { COLS: 24, ROWS: 24, CELL_PX: 24 },

  // 蛇初始状态：3 节，居中出生，朝右（PRD M1）
  SNAKE_INIT: { LENGTH: 3, DIRECTION: 'right' },

  // 三档难度（PRD M3 参数表）：基础移动间隔 + 障碍物数量
  DIFFICULTY: {
    easy:   { label: '简单', tickIntervalMs: 200, obstacleCount: 5  },
    normal: { label: '中等', tickIntervalMs: 140, obstacleCount: 12 },
    hard:   { label: '困难', tickIntervalMs: 90,  obstacleCount: 20 },
  },

  // 奖励系统参数（PRD M2 / 架构 §3.3）
  REWARD: {
    SPAWN_MIN_MS: 5000,   // 道具刷新最小随机间隔
    SPAWN_MAX_MS: 10000,  // 道具刷新最大随机间隔
    EXPIRE_MS: 8000,      // 道具在场 8 秒未吃则消失
    FOOD:   { score: 10, growth: 1 },                  // 普通食物：+10 分、+1 节
    SPEED:  { intervalScale: 0.5, durationMs: 5000 },  // 加速：间隔 ×0.5 = 提速 50%，5s
    SLOW:   { intervalScale: 1.3, durationMs: 5000 },  // 减速：间隔 ×1.3 ≈ 降速 30%，5s
    DOUBLE: { durationMs: 10000, scoreMultiplier: 2 }, // 双倍分：10s 内食物 ×2
  },

  // localStorage 最高分 key（架构 §4.4，唯一持久化 key）
  STORAGE_KEY: 'snake-game-best-score',

  // 全部配色（Renderer 唯一取色处；P1 换肤只改这里）
  COLORS: {
    PAGE_BG_START: '#a8e063',     // 页面渐变背景（亮绿 → 青）
    PAGE_BG_END:   '#56ab2f',
    BOARD_BG:      '#f6fbf1',     // 棋盘底色
    GRID_LINE:     'rgba(0, 0, 0, 0.04)',
    SNAKE_HEAD:    '#7bed9f',     // 蛇头（亮绿）
    SNAKE_TAIL:    '#2ed5a0',     // 蛇尾（青绿），中间逐节插值成渐变
    SNAKE_EYE:     '#ffffff',
    SNAKE_PUPIL:   '#2d3436',
    FOOD:          '#ff4757',     // 普通食物：红色圆点
    FOOD_SHINE:    '#ff8a93',
    SPEED:         '#ffa502',     // 加速道具：黄色闪电
    SPEED_ICON:    '#fff3b0',
    SLOW:          '#1e90ff',     // 减速道具：蓝色雪花
    SLOW_ICON:     '#dff3ff',
    DOUBLE:        '#a55eea',     // 双倍分道具：紫色星星
    DOUBLE_ICON:   '#f3e5ff',
    OBSTACLE:      '#57606f',     // 障碍物：深灰圆角方块
    OBSTACLE_HI:   '#747d8c',
  },
};
