// Minimal DOM-stubbed sanity test for the ?ai=1 solo mode. Run: node test/ai.test.js
const fs = require('fs');
const path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'game.js'), 'utf8');

// Boot the game IIFE against a stub DOM; render never runs (rAF is a no-op).
// The 2d-context stub chains: every get/call yields another stub, so the
// bezel prerender (which runs at boot on iPad-shaped viewports) is a no-op.
function boot(search, w = 400, h = 800) {
  const noop = () => {};
  const mkCtx = () => new Proxy(function () {}, { get: (t, p) => mkCtx(), apply: () => mkCtx(), set: () => true });
  const mkCanvas = () => ({ style: {}, getContext: mkCtx, addEventListener: noop, width: 0, height: 0 });
  const canvas = mkCanvas();
  globalThis.window = { innerWidth: w, innerHeight: h, devicePixelRatio: 1, addEventListener: noop };
  globalThis.document = { getElementById: () => canvas, addEventListener: noop, createElement: mkCanvas };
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

// ---- aspect clamp: phones untouched, iPads letterboxed to phone shape ----
let geo = boot('').geom();
ok(geo.W === 400 && geo.H === 800 && geo.OX === 0 && geo.OY === 0 && !geo.bezel,
  'phone 400x800: playfield = viewport, no offsets, no bezel');

g = boot('', 768, 1024);                       // iPad mini/9.7 portrait
geo = g.geom();
ok(geo.W === 614 && geo.H === 1024, 'iPad 768x1024: playfield clamps to 614x1024 (W/H = ' + (geo.W / geo.H).toFixed(3) + ')');
ok(geo.W / geo.H <= 0.60 + 1e-9 && geo.W / geo.H >= 0.42, 'iPad 768x1024: aspect inside phone range 0.42..0.60');
ok(geo.OX === 77 && geo.OY === 0 && geo.bezel, 'iPad 768x1024: field centered (OX=77) with bezel');

geo = boot('', 820, 1180).geom();              // iPad Air/10.9 portrait
ok(geo.W === 708 && geo.H === 1180 && geo.OX === 56 && geo.bezel, 'iPad 820x1180: playfield clamps to 708x1180, OX=56');

geo = boot('', 300, 900).geom();               // narrower than any phone: clamp the other way
ok(geo.H === Math.round(300 / 0.42) && geo.OY > 0, 'ultra-tall 300x900: height clamps, field centered vertically');

// ---- sim geometry identity: an iPad IS a 614x1024 phone, world-for-world ----
const pad = boot('', 768, 1024);               // clamped playfield 614x1024
const ph = boot('', 614, 1024);                // real phone of exactly that size
ok(pad.geom().PADDLE_W === ph.geom().PADDLE_W && pad.geom().SPD0 === ph.geom().SPD0,
  'iPad vs 614x1024 phone: PADDLE_W and SPD0 identical (' + pad.geom().PADDLE_W.toFixed(1) + ', ' + pad.geom().SPD0.toFixed(2) + ')');
pad.start(); ph.start();
ok(JSON.stringify(pad.S.aliens) === JSON.stringify(ph.S.aliens), 'iPad vs phone: fleet layout world-identical');
pad.setBall(300, 500, 3, 4); ph.setBall(300, 500, 3, 4);
pad.paddle(0, 250); ph.paddle(0, 250); pad.paddle(1, 380); ph.paddle(1, 380);
for (let i = 0; i < 300; i++) { pad.step(); ph.step(); }
ok(pad.S.ball.x === ph.S.ball.x && pad.S.ball.y === ph.S.ball.y && pad.S.ball.vx === ph.S.ball.vx && pad.S.ball.vy === ph.S.ball.vy,
  'iPad vs phone: 300-tick ball trajectory bit-identical');
ok(pad.count(0) === ph.count(0) && pad.count(1) === ph.count(1) &&
   JSON.stringify(pad.S.aliens) === JSON.stringify(ph.S.aliens), 'iPad vs phone: alien kills identical after 300 ticks');

// ---- touch input maps through the playfield rect on iPad, both edges ----
g = boot('', 768, 1024);
const ev = (x, y, type = 'pointermove') => ({ clientX: x, clientY: y, type, pointerType: 'touch', buttons: 1, preventDefault: () => {} });
g.pointer(ev(0, 0, 'pointerdown'));            // title -> start
ok(g.S.screen === 'countdown', 'iPad: tap starts the game');
g.pointer(ev(77 + 100, 900));                  // bottom half, playfield x=100
ok(g.S.paddle[0].tx === 100, 'iPad: bottom-edge touch maps viewport->playfield (OX subtracted)');
g.pointer(ev(77 + 500, 60));                   // top half, playfield x=500
ok(g.S.paddle[1].tx === 500, 'iPad: top-edge touch maps viewport->playfield');
const lo = g.geom().PADDLE_W / 2 + 8;
g.pointer(ev(10, 900));                        // finger in the left bezel
ok(g.S.paddle[0].tx === lo, 'iPad: bezel touch still steers, clamped to the playfield');

// ---- ?ai=1 on iPad: AI clamps to the playfield, sim stays healthy ----
g = boot('?ai=1', 768, 1024);
g.start();
g.setBall(60, 500, 1.5, -4.5);
for (let i = 0; i < 400; i++) g.step();
const hi = 614 - g.geom().PADDLE_W / 2 - 8;
ok(g.S.paddle[1].tx >= lo - 1e-9 && g.S.paddle[1].tx <= hi + 1e-9, 'iPad ai=1: AI paddle stays inside playfield clamp');
ok(g.S.screen === 'play' || g.S.screen === 'over', 'iPad ai=1: sim healthy after 400 ticks (screen=' + g.S.screen + ')');

process.exit(failed);
