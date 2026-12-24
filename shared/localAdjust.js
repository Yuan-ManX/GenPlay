// 本地规则：按描述关键词推断难度修饰因子
export const LOCAL_RULES = [
  { pattern: /(地狱|困难|hard|hardcore|nightmare|insane|very hard|极难)/i, factor: { hp: 0.6, speed: 1.4, spawn: 0.7, dmg: 1.3 } },
  { pattern: /(简单|easy|简单模式|休闲|casual|轻松)/i, factor: { hp: 1.5, speed: 0.7, spawn: 1.5, dmg: 0.6 } },
  { pattern: /(普通|normal|medium|中等)/i, factor: { hp: 1.0, speed: 1.0, spawn: 1.0, dmg: 1.0 } },
  { pattern: /(快速|fast|极速|高速|狂飙)/i, factor: { hp: 0.9, speed: 1.5, spawn: 0.85, dmg: 1.0 } },
  { pattern: /(慢速|slow|悠闲|慢节奏)/i, factor: { hp: 1.1, speed: 0.7, spawn: 1.3, dmg: 0.9 } },
  { pattern: /( Boss|首领|boss|精英)/i, factor: { hp: 1.4, speed: 1.1, spawn: 0.85, dmg: 1.4 } },
  { pattern: /(大量|潮涌|swarm|海量|无数)/i, factor: { hp: 0.9, speed: 1.0, spawn: 0.5, dmg: 1.0 } },
  { pattern: /(迷你|mini|小型|small)/i, factor: { hp: 0.85, speed: 1.0, spawn: 1.0, dmg: 0.9 } },
  { pattern: /(巨型|huge|giant|大型|boss-size)/i, factor: { hp: 1.6, speed: 0.85, spawn: 1.2, dmg: 1.2 } },
];

export function localAdjust(genre, description, baseConfig) {
  const desc = String(description || '');
  if (!desc) return null;

  // 收集所有匹配的规则，累乘因子
  let factor = { hp: 1, speed: 1, spawn: 1, dmg: 1 };
  let matched = false;
  for (const rule of LOCAL_RULES) {
    if (rule.pattern.test(desc)) {
      matched = true;
      for (const k of Object.keys(factor)) {
        factor[k] *= rule.factor[k];
      }
    }
  }
  if (!matched) return null;

  const config = structuredClone(baseConfig);
  const apply = applyGenreAdjust(genre, factor);
  apply(config);
  return config;
}

// 各 genre 的本地调整函数：把抽象因子映射到具体字段
function applyGenreAdjust(genre, f) {
  const adjusters = {
    shooter: (c) => {
      if (c.player) { c.player.hp = Math.max(1, Math.round((c.player.hp || 3) * f.hp)); c.player.speed = round1((c.player.speed || 4.6) * f.speed); }
      if (c.enemy) { c.enemy.spawnEvery = Math.max(8, Math.round((c.enemy.spawnEvery || 36) * f.spawn)); c.enemy.speed = round1((c.enemy.speed || 1.6) * f.speed); }
    },
    adventure: (c) => {
      if (c.player) { c.player.hp = Math.max(1, Math.round((c.player.hp || 1) * f.hp)); c.player.speed = round1((c.player.speed || 4.6) * f.speed); }
      if (c.enemy) { c.enemy.spawnEvery = Math.max(8, Math.round((c.enemy.spawnEvery || 36) * f.spawn)); }
      if (c.coin) c.coin.speed = round1((c.coin.speed || 1.2) / f.spawn);
    },
    rpg: (c) => {
      if (c.player) { c.player.hp = Math.round((c.player.hp || 100) * f.hp); c.player.atk = Math.round((c.player.atk || 18) * f.dmg); c.player.def = Math.round((c.player.def || 6) * f.hp); }
      if (c.enemy) { c.enemy.hp = Math.round((c.enemy.hp || 80) * f.hp * 1.2); c.enemy.atk = Math.round((c.enemy.atk || 12) * f.dmg); }
    },
    puzzle: (c) => {
      if (c.grid) c.grid.size = Math.min(6, Math.max(3, Math.round((c.grid.size || 3) + (f.hp < 1 ? 1 : 0))));
    },
    battle: (c) => {
      if (c.player) { c.player.hp = Math.round((c.player.hp || 100) * f.hp); }
      if (c.enemy) { c.enemy.hp = Math.round((c.enemy.hp || 100) * f.hp * 1.1); c.enemy.speed = round1((c.enemy.speed || 3.5) * f.speed); }
    },
    racing: (c) => {
      if (c.player) c.player.speed = round1((c.player.speed || 5.2) * f.speed);
      if (c.obstacle) { c.obstacle.spawnEvery = Math.max(8, Math.round((c.obstacle.spawnEvery || 24) * f.spawn)); c.obstacle.speed = round1((c.obstacle.speed || 3.2) * f.speed); }
    },
    simulation: (c) => {
      if (c.player) c.player.speed = round1((c.player.speed || 4) * f.speed);
      if (c.resource) c.resource.spawnEvery = Math.max(15, Math.round((c.resource.spawnEvery || 50) * f.spawn));
    },
    platformer: (c) => {
      if (c.player) { c.player.speed = round1((c.player.speed || 3.2) * f.speed); c.player.jumpForce = round1((c.player.jumpForce || 11) * (f.speed > 1 ? 1.1 : 0.95)); }
      if (c.enemy) c.enemy.spawnEvery = Math.max(30, Math.round((c.enemy.spawnEvery || 90) * f.spawn));
    },
    tower: (c) => {
      if (c.enemy) { c.enemy.hp = Math.round((c.enemy.hp || 30) * f.hp * 1.3); c.enemy.speed = round1((c.enemy.speed || 1) * f.speed); c.enemy.spawnEvery = Math.max(30, Math.round((c.enemy.spawnEvery || 90) * f.spawn)); }
      if (c.tower) c.tower.damage = Math.round((c.tower.damage || 8) * f.dmg);
      if (c.player) c.player.gold = Math.round((c.player.gold || 100) * (f.hp < 1 ? 1.3 : 1));
    },
    snake: (c) => {
      if (c.snake) c.snake.speed = Math.max(3, Math.min(20, Math.round((c.snake.speed || 8) * f.speed)));
    },
    breakout: (c) => {
      if (c.paddle) c.paddle.speed = round1((c.paddle.speed || 6) * f.speed);
      if (c.ball) c.ball.speed = round1((c.ball.speed || 4) * f.speed);
      if (c.brick) c.brick.rows = Math.max(2, Math.min(8, Math.round((c.brick.rows || 5) * (f.hp < 1 ? 1.4 : 0.8))));
    },
    maze: (c) => {
      if (c.grid) { c.grid.cols = Math.max(8, Math.min(25, Math.round((c.grid.cols || 15) * (f.hp < 1 ? 1.3 : 0.85)))); c.grid.rows = Math.max(6, Math.min(18, Math.round((c.grid.rows || 10) * (f.hp < 1 ? 1.3 : 0.85)))); }
    },
    rhythm: (c) => {
      if (c.track) c.track.noteSpeed = round1((c.track.noteSpeed || 3.2) * f.speed);
      if (c.song) c.song.bpm = Math.round((c.song.bpm || 120) * f.speed);
    },
  };
  return adjusters[genre] || (() => {});
}

function round1(v) { return Math.round(v * 10) / 10; }
