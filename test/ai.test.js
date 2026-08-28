// Minimal DOM-stubbed sanity test for the ?ai=1 solo mode. Run: node test/ai.test.js
const fs = require('fs');
const path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'game.js'), 'utf8');

// Boot the game IIFE against a stub DOM; render never runs (rAF is a no-op).
function boot(search) {
  const noop = () => {};
  const ctx = new Proxy({}, { get: () => noop, set: () => true });
  const canvas = { style: {}, getContext: () => ctx, addEventListener: noop };
  globalThis.window = { innerWidth: 400, innerHeight: 800, devicePixelRatio: 1, addEventListener: noop };
  globalThis.document = { getElementById: () => canvas, addEventListener: noop };
  globalThis.requestAnimationFrame = noop;
  globalThis.location = { search };
  new Function(src)();
  return globalThis.window.__g;
}

let failed = 0;
function ok(cond, msg) {
  console.log((cond ? 'ok   - ' : 'FAIL - ') + msg);
  if (!cond) failed = 1;
}

// ---- without ?ai=1: exactly today's two-player behavior ----
let g = boot('');
g.start();
g.setBall(200, 400, 1.5, -4.5);
const before = g.S.paddle[1].tx;
for (let i = 0; i < 150; i++) g.step();
ok(g.S.paddle[1].tx === before, 'no ?ai=1: far paddle target never moves on its own');
g.paddle(1, 300); g.step();
ok(g.S.paddle[1].tx === 300, 'no ?ai=1: manual far-paddle input still lands');

// ---- with ?ai=1: AI drives the far paddle through tx, speed-capped ----
g = boot('?ai=1');
g.start();
g.setBall(60, 400, 1.5, -4.5);
let prev = g.S.paddle[1].tx, maxJump = 0, moved = false;
for (let i = 0; i < 400; i++) {
  g.step();
  const tx = g.S.paddle[1].tx;
  maxJump = Math.max(maxJump, Math.abs(tx - prev));
  if (tx !== 200) moved = true;
  prev = tx;
}
ok(moved, 'ai=1: AI moves the far paddle');
ok(maxJump <= g.AI.SPEED + 1e-9, 'ai=1: thumb-target speed capped at AI.SPEED, max/tick = ' + maxJump.toFixed(2));
ok(g.S.paddle[1].tx >= 48 && g.S.paddle[1].tx <= 352, 'ai=1: paddle target stays inside the same clamp a touch gets');
ok(g.S.screen === 'play' || g.S.screen === 'over', 'ai=1: sim still healthy after 400 ticks (screen=' + g.S.screen + ')');

process.exit(failed);
