/* INVADERBALL — head-to-head paddle defense. Dark sci-fi, 8-bit vibe.
   Two players face each other across the device: slide a finger near your
   edge to move your paddle; the ball wrecks whatever fleet it reaches. */
(() => {
const canvas = document.getElementById('c');
const ctx = canvas.getContext('2d');

// ---------- players / theme ----------
const P = [
  { paddle:'#24e0ff', alien:'#39ff6a', dim:'#0f5c2a', glow:'rgba(36,224,255,0.35)', name:'PLAYER 1' },  // bottom
  { paddle:'#ffb02e', alien:'#ff4fd8', dim:'#6b1f57', glow:'rgba(255,176,46,0.35)', name:'PLAYER 2' },  // top
];

// ---------- 8-bit alien sprites (11 x 8, two animation frames) ----------
const SPRITES = [
  [ // crab
    ['..X.....X..','...X...X...','..XXXXXXX..','.XX.XXX.XX.','XXXXXXXXXXX','X.XXXXXXX.X','X.X.....X.X','...XX.XX...'],
    ['..X.....X..','X..X...X..X','X.XXXXXXX.X','XXX.XXX.XXX','.XXXXXXXXX.','..XXXXXXX..','..X.....X..','.X.......X.'],
  ],
  [ // squid
    ['....XXX....','..XXXXXXX..','.XXXXXXXXX.','XXX.XXX.XXX','XXXXXXXXXXX','...X...X...','..X.X.X.X..','.X.X...X.X.'],
    ['....XXX....','..XXXXXXX..','.XXXXXXXXX.','XXX.XXX.XXX','XXXXXXXXXXX','..X.X.X.X..','.X..X.X..X.','X.X.....X.X'],
  ],
  [ // bug
    ['..X.....X..','..X..X..X..','..XXXXXXX..','.XXX.X.XXX.','XXXXXXXXXXX','X.XXXXXXX.X','X.X.....X.X','..XX...XX..'],
    ['..X.....X..','...X.X.X...','..XXXXXXX..','.XXX.X.XXX.','XXXXXXXXXXX','..XXXXXXX..','.X.X....X.X','X..XX..XX..'],
  ],
];

// ---------- layout / state ----------
// W/H is the PLAYFIELD (game world) — every gameplay number derives from it.
// On phones it equals the viewport; on squarer screens (iPads) the aspect is
// clamped to the phone range the tuning assumes and the field sits centered
// inside a prerendered arcade-cabinet bezel.
let W = 0, H = 0, dpr = 1;
let VW = 0, VH = 0, OX = 0, OY = 0;      // viewport size + playfield offset
const AR_MIN = 0.42, AR_MAX = 0.60;      // real-phone W/H range (21:9 .. iPhone-in-Safari)
let bezel = null;                        // prerendered bezel canvas (null on phones)
const COLS = 6, ROWS = 3;
const CELL = 2.4, AW = 11 * CELL, AH = 8 * CELL;   // alien pixel size
const S = {
  screen: 'title',            // title | countdown | play | over
  aliens: [[], []],           // per player: {x, y, row, alive}
  paddle: [{ x: 0, tx: 0 }, { x: 0, tx: 0 }],
  ball: null,                 // {x, y, vx, vy, trail:[]}
  spd: 0, count: 0, countT: 0,
  winner: -1, t: 0, shake: 0,
  stars: [],
};
const PADDLE_H = 12;
let PADDLE_W = 90, SPD0 = 5;

// ---------- AI opponent (solo test mode: add ?ai=1 to the URL) ----------
// The AI plays the top paddle through the same tx pathway a touch uses,
// sliding its "thumb" at a capped speed — no teleporting.
const AI_ON = new URLSearchParams(location.search).get('ai') === '1';
const AI = {
  SPEED: 8,          // max px/tick the AI slides its thumb target (a human sweeps faster)
  REACT: 11,         // reaction delay in ticks (~180ms) once the ball turns its way
  REACT_JITTER: 8,   // extra random reaction ticks
  ERR_BASE: 8,       // minimum aim error in px, rolled fresh each approach
  ERR_DIST: 0.09,    // extra aim error per px of ball distance when it reacts
  WHIFF: 0.22,       // chance per approach to badly misjudge, so rallies stay winnable
  IDLE: 0.35,        // fraction of the ball's x-offset it shadows while the ball moves away
};
const ai = { toward: false, wait: 0, err: 0 };
if (AI_ON) P[1].name = 'THE AI';

function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  VW = window.innerWidth; VH = window.innerHeight;
  // clamp the playfield to phone aspect; inside the range this is a no-op,
  // so phone behavior is pixel-identical to the unclamped game
  W = VW; H = VH;
  if (VW / VH > AR_MAX) W = Math.round(VH * AR_MAX);
  else if (VW / VH < AR_MIN) H = Math.round(VW / AR_MIN);
  OX = Math.round((VW - W) / 2); OY = Math.round((VH - H) / 2);
  canvas.width = VW * dpr; canvas.height = VH * dpr;
  canvas.style.width = VW + 'px'; canvas.style.height = VH + 'px';
  PADDLE_W = Math.max(72, Math.min(140, W * 0.2));
  SPD0 = Math.max(4.4, H / 165);
  // starfield (stable per size)
  S.stars = [];
  let seed = 12345;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 70; i++) S.stars.push({ x: rnd() * W, y: rnd() * H, r: 0.6 + rnd() * 1.4, p: rnd() * 7 });
  buildBezel();
}
window.addEventListener('resize', resize); resize();

// ---------- arcade-cabinet bezel (only exists when the screen is squarer
// than a phone): deep space continuing outward past the playfield, faint
// alien silhouettes, scanlines + vignette, and a glowing screen frame with
// player-colored corner ticks. Prerendered once per resize — one drawImage
// per frame. Phones (no margins) skip all of it.
function buildBezel() {
  if (!OX && !OY) { bezel = null; return; }
  bezel = document.createElement('canvas');
  bezel.width = VW * dpr; bezel.height = VH * dpr;
  const b = bezel.getContext('2d');
  b.setTransform(dpr, 0, 0, dpr, 0, 0);
  // deep space, a shade darker than the playfield so the screen glows
  b.fillStyle = '#020308'; b.fillRect(0, 0, VW, VH);
  let seed = 987654;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 170; i++) {
    b.fillStyle = `rgba(180,200,255,${0.08 + rnd() * 0.3})`;
    const r = 0.5 + rnd() * 1.4;
    b.fillRect(rnd() * VW, rnd() * VH, r, r);
  }
  // ghost fleets drifting far out in the dark (the field paints over the centre)
  for (let i = 0; i < 9; i++) {
    const spr = SPRITES[i % 3][i % 2], cell = 1.6 + rnd() * 2.6;
    const x = rnd() * (VW - 11 * cell), y = rnd() * (VH - 8 * cell);
    b.fillStyle = `rgba(100,120,170,${0.05 + rnd() * 0.08})`;
    for (let r = 0; r < 8; r++) for (let c = 0; c < 11; c++)
      if (spr[r][c] === 'X') b.fillRect(x + c * cell, y + r * cell, cell + 0.5, cell + 0.5);
  }
  // cabinet glass: scanlines + vignette matching the playfield's treatment
  b.fillStyle = 'rgba(0,0,0,0.16)';
  for (let y = 0; y < VH; y += 3) b.fillRect(0, y, VW, 1);
  const vg = b.createRadialGradient(VW / 2, VH / 2, Math.min(VW, VH) * 0.45, VW / 2, VH / 2, Math.max(VW, VH) * 0.75);
  vg.addColorStop(0, 'rgba(0,0,0,0.08)'); vg.addColorStop(1, 'rgba(0,0,0,0.6)');
  b.fillStyle = vg; b.fillRect(0, 0, VW, VH);
  // recessed screen frame: soft outer glow + hard inner edge
  b.strokeStyle = 'rgba(60,80,140,0.35)'; b.lineWidth = 10;
  b.strokeRect(OX - 7, OY - 7, W + 14, H + 14);
  b.strokeStyle = 'rgba(140,160,220,0.55)'; b.lineWidth = 2;
  b.strokeRect(OX - 3, OY - 3, W + 6, H + 6);
  // corner brackets in the player colors — doubles as an orientation cue
  // (P2 orange at top, P1 cyan at bottom)
  const arm = 24, th = 4;
  const bracket = (cx, cy, dx, dy, col) => {
    b.fillStyle = col;
    b.fillRect(dx > 0 ? cx : cx - arm, dy > 0 ? cy : cy - th, arm, th);
    b.fillRect(dx > 0 ? cx : cx - th, dy > 0 ? cy : cy - arm, th, arm);
  };
  bracket(OX - 9, OY - 9, 1, 1, P[1].paddle);
  bracket(OX + W + 9, OY - 9, -1, 1, P[1].paddle);
  bracket(OX - 9, OY + H + 9, 1, -1, P[0].paddle);
  bracket(OX + W + 9, OY + H + 9, -1, -1, P[0].paddle);
}

// geometry helpers (side 0 = bottom, side 1 = top)
const paddleY = side => side === 0 ? H - 192 : 180;                    // paddle centre line
const alienY = (side, row) => side === 0 ? H - 56 - row * (AH + 14) : 56 + row * (AH + 14) - AH;
const backWallY = side => side === 0 ? H - 8 : 8;

function initFleets() {
  for (const side of [0, 1]) {
    S.aliens[side] = [];
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      S.aliens[side].push({ x: (c + 1) * W / (COLS + 1) - AW / 2, y: alienY(side, r), row: r, alive: true });
    }
  }
}
function aliveCount(side) { return S.aliens[side].filter(a => a.alive).length; }

function startGame() {
  initFleets();
  S.paddle[0] = { x: W / 2, tx: W / 2 };
  S.paddle[1] = { x: W / 2, tx: W / 2 };
  S.winner = -1;
  newBall();
}
function newBall() {
  S.screen = 'countdown'; S.count = 3; S.countT = 0;
  S.spd = SPD0;
  S.ball = null;
  sfx('count');
}
function launchBall() {
  const dir = Math.random() < 0.5 ? 1 : -1;                 // 1 = toward bottom
  const ang = (0.35 + Math.random() * 0.5) * (Math.random() < 0.5 ? 1 : -1); // radians off vertical
  S.ball = { x: W / 2, y: H / 2, vx: Math.sin(ang) * S.spd, vy: Math.cos(ang) * S.spd * dir, trail: [] };
  S.screen = 'play';
  sfx('launch');
}

// ---------- input: each half of the screen drives that player's paddle ----------
canvas.addEventListener('pointerdown', onPointer);
canvas.addEventListener('pointermove', onPointer);
function onPointer(e) {
  unlock();
  if (S.screen === 'title') { startGame(); return; }
  if (S.screen === 'over' && e.type === 'pointerdown') { startGame(); return; }
  if (e.buttons === 0 && e.pointerType === 'mouse' && e.type === 'pointermove') return;
  // map viewport touches into the playfield rect — bezel touches still steer
  const x = e.clientX - OX, y = e.clientY - OY;
  const side = y > H / 2 ? 0 : 1;
  if (AI_ON && side === 1) return;                          // the AI owns the far paddle
  S.paddle[side].tx = Math.max(PADDLE_W / 2 + 8, Math.min(W - PADDLE_W / 2 - 8, x));
  e.preventDefault();
}
document.addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('gesturestart', e => e.preventDefault());

// ---------- simulation ----------
let last = performance.now(), acc = 0;
function tick(now) {
  requestAnimationFrame(tick);
  const dt = Math.min(now - last, 100); last = now;
  acc += dt;
  let n = 0;
  while (acc >= 1000 / 60 && n < 3) { step(); acc -= 1000 / 60; n++; }
  if (n === 3) acc = 0;
  render();
}
// where the ball will cross the AI paddle line, with wall bounces folded in
function predictX(b) {
  const t = (b.y - paddleY(1)) / -b.vy;                     // ticks until arrival (vy < 0)
  const span = W - 26;                                      // ball centre travels 13 .. W-13
  let x = (b.x - 13 + b.vx * t) % (2 * span);
  if (x < 0) x += 2 * span;
  if (x > span) x = 2 * span - x;
  return x + 13;
}
function aiStep() {
  const p = S.paddle[1];
  const b = S.screen === 'play' ? S.ball : null;
  let want = W / 2;
  if (b) {
    const toward = b.vy < 0;
    if (toward && !ai.toward) {                             // ball just turned this way: react like a human
      ai.wait = AI.REACT + Math.floor(Math.random() * AI.REACT_JITTER);
      ai.err = (Math.random() * 2 - 1) * (AI.ERR_BASE + (b.y - paddleY(1)) * AI.ERR_DIST);
      if (Math.random() < AI.WHIFF) ai.err = (Math.random() < 0.5 ? -1 : 1) * PADDLE_W * (0.8 + Math.random() * 0.8);
    }
    ai.toward = toward;
    if (toward) {
      if (ai.wait > 0) { ai.wait--; want = p.tx; }          // still reacting: hold position
      else want = predictX(b) + ai.err;
    } else want = W / 2 + (b.x - W / 2) * AI.IDLE;          // loosely shadow while it's away
  } else ai.toward = false;
  const lo = PADDLE_W / 2 + 8, hi = W - PADDLE_W / 2 - 8;   // same clamp a touch gets
  want = Math.max(lo, Math.min(hi, want));
  p.tx = Math.max(lo, Math.min(hi, p.tx + Math.max(-AI.SPEED, Math.min(AI.SPEED, want - p.tx))));
}
function step() {
  S.t++;
  if (AI_ON) aiStep();
  for (const p of S.paddle) p.x += (p.tx - p.x) * 0.45;
  if (S.screen === 'countdown') {
    S.countT++;
    if (S.countT >= 45) { S.countT = 0; S.count--; if (S.count <= 0) launchBall(); else sfx('count'); }
  }
  if (S.screen !== 'play' || !S.ball) return;
  const b = S.ball;
  b.trail.unshift({ x: b.x, y: b.y });
  if (b.trail.length > 9) b.trail.pop();
  // sub-steps to avoid tunneling
  for (let sub = 0; sub < 2; sub++) {
    b.x += b.vx / 2; b.y += b.vy / 2;
    // side walls
    if (b.x < 13) { b.x = 13; b.vx = Math.abs(b.vx); sfx('wall'); }
    if (b.x > W - 13) { b.x = W - 13; b.vx = -Math.abs(b.vx); sfx('wall'); }
    // paddles
    for (const side of [0, 1]) {
      const py = paddleY(side), p = S.paddle[side];
      const towards = side === 0 ? b.vy > 0 : b.vy < 0;
      if (!towards) continue;
      if (Math.abs(b.y - py) < 5 + PADDLE_H / 2 && Math.abs(b.x - p.x) < PADDLE_W / 2 + 5) {
        const off = (b.x - p.x) / (PADDLE_W / 2);            // -1 .. 1
        const vx = off * S.spd * 0.85;
        const vy = Math.sqrt(Math.max(S.spd * S.spd - vx * vx, 1)) * (side === 0 ? -1 : 1);
        b.vx = vx; b.vy = vy;
        b.y = py + (side === 0 ? -1 : 1) * (5 + PADDLE_H / 2);
        sfx('paddle');
      }
    }
    // aliens (only the fleet on the half the ball is in)
    const side = b.y > H / 2 ? 0 : 1;
    for (const a of S.aliens[side]) {
      if (!a.alive) continue;
      const dx = b.x - (a.x + AW / 2), dy = b.y - (a.y + AH / 2);
      const ox = AW / 2 + 5 - Math.abs(dx), oy = AH / 2 + 5 - Math.abs(dy);
      if (ox > 0 && oy > 0) {
        a.alive = false;
        // predictable reflection off the shallower penetration axis
        if (ox < oy) { b.vx = Math.sign(dx) * Math.abs(b.vx); b.x += Math.sign(dx) * ox; }
        else { b.vy = Math.sign(dy) * Math.abs(b.vy); b.y += Math.sign(dy) * oy; }
        S.spd = Math.min(S.spd * 1.025, SPD0 * 1.4);
        const s = Math.hypot(b.vx, b.vy); b.vx *= S.spd / s; b.vy *= S.spd / s;
        S.shake = 6;
        sfx('zap');
        if (aliveCount(side) === 0) { S.winner = 1 - side; S.screen = 'over'; sfx('win'); }
        break;
      }
    }
    // back walls
    if (b.y < 8) { b.y = 8; b.vy = Math.abs(b.vy); sfx('wall'); }
    if (b.y > H - 8) { b.y = H - 8; b.vy = -Math.abs(b.vy); sfx('wall'); }
  }
}

// ---------- render ----------
function px(n) { return Math.round(n) + 0.5; }
function render() {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (bezel) ctx.drawImage(bezel, 0, 0, VW, VH);
  ctx.save();
  if (OX || OY) { ctx.beginPath(); ctx.rect(OX, OY, W, H); ctx.clip(); }  // shake stays on-screen
  ctx.translate(OX, OY);                       // everything below is playfield coords
  let shx = 0, shy = 0;
  if (S.shake > 0) { S.shake *= 0.85; shx = (Math.random() - 0.5) * S.shake; shy = (Math.random() - 0.5) * S.shake; if (S.shake < 0.3) S.shake = 0; }
  ctx.fillStyle = '#04050d';
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.translate(shx, shy);

  // starfield
  for (const s of S.stars) {
    const tw = 0.35 + 0.65 * Math.abs(Math.sin(S.t * 0.01 + s.p));
    ctx.fillStyle = `rgba(180,200,255,${0.5 * tw})`;
    ctx.fillRect(s.x, s.y, s.r, s.r);
  }
  // centre line
  ctx.strokeStyle = 'rgba(120,140,200,0.25)'; ctx.lineWidth = 2; ctx.setLineDash([8, 10]);
  ctx.beginPath(); ctx.moveTo(14, px(H / 2)); ctx.lineTo(W - 14, px(H / 2)); ctx.stroke();
  ctx.setLineDash([]);
  // side walls
  ctx.fillStyle = 'rgba(120,140,200,0.18)';
  ctx.fillRect(6, 0, 3, H); ctx.fillRect(W - 9, 0, 3, H);

  // fleets
  const frame = Math.floor(S.t / 28) % 2;
  for (const side of [0, 1]) {
    for (const a of S.aliens[side]) {
      if (!a.alive) continue;
      drawAlien(a.x, a.y, SPRITES[a.row % 3][frame], P[side].alien, side === 1);
    }
  }
  // paddles
  for (const side of [0, 1]) {
    const p = S.paddle[side], py = paddleY(side);
    ctx.fillStyle = P[side].glow;
    ctx.fillRect(p.x - PADDLE_W / 2 - 4, py - PADDLE_H / 2 - 4, PADDLE_W + 8, PADDLE_H + 8);
    ctx.fillStyle = P[side].paddle;
    ctx.fillRect(p.x - PADDLE_W / 2, py - PADDLE_H / 2, PADDLE_W, PADDLE_H);
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.fillRect(p.x - PADDLE_W / 2, py - PADDLE_H / 2, PADDLE_W, 3);
  }
  // ball + trail
  if (S.ball) {
    S.ball.trail.forEach((t, i) => {
      const a = (1 - i / 9) * 0.35;
      ctx.fillStyle = `rgba(200,230,255,${a})`;
      const r = 5 - i * 0.4;
      ctx.fillRect(t.x - r, t.y - r, r * 2, r * 2);
    });
    ctx.fillStyle = '#eaf6ff';
    ctx.fillRect(S.ball.x - 5, S.ball.y - 5, 10, 10);
    ctx.fillStyle = 'rgba(140,220,255,0.9)';
    ctx.fillRect(S.ball.x - 5, S.ball.y - 5, 4, 4);
  }
  // HUD: fleet counts near each player's edge
  ctx.font = '11px "Press Start 2P", monospace';
  ctx.fillStyle = P[0].alien; ctx.textAlign = 'left';
  ctx.fillText('FLEET ' + aliveCount(0), 16, H - 16);
  ctx.save();
  ctx.translate(W - 16, 16); ctx.rotate(Math.PI);
  ctx.fillStyle = P[1].alien;
  ctx.fillText('FLEET ' + aliveCount(1), 0, -6);
  ctx.restore();
  if (AI_ON) {
    ctx.font = '9px "Press Start 2P", monospace';
    ctx.fillStyle = 'rgba(143,163,217,0.8)'; ctx.textAlign = 'right';
    ctx.fillText('VS AI', W - 16, H / 2 + 26);
  }

  // countdown
  if (S.screen === 'countdown') {
    bothWays(() => {
      ctx.font = '34px "Press Start 2P", monospace'; ctx.textAlign = 'center';
      ctx.fillStyle = '#eaf6ff';
      ctx.fillText(String(S.count), 0, 12);
    }, Math.min(H * 0.14, 120));
  }
  if (S.screen === 'title') {
    // scrim so the explainer reads over the arena
    ctx.fillStyle = 'rgba(4,5,13,0.88)';
    ctx.fillRect(-20, -20, W + 40, H + 40);
    // ONE upright, full-screen explainer: both players hold the phone
    // normally and read it together, then lay it flat to play.
    const cx = W / 2;
    const RULES = [
      ['slide', 'SLIDE TO STEER YOUR PADDLE'],
      ['edge',  'PADDLE EDGE ANGLES THE SHOT'],
      ['zap',   'BALL ZAPS ALIENS + REBOUNDS'],
      ['fast',  'EVERY ZAP: BALL SPEEDS UP'],
      ['wall',  'MISS = REBOUND THRU YOUR FLEET'],
      ['win',   'LAST FLEET STANDING WINS'],
    ];
    const maxLen = Math.max(...RULES.map(r => r[1].length));
    // big two-tone wordmark
    const titleFs = Math.max(18, Math.min(30, Math.floor((W - 44) / 11)));
    const titleY = Math.round(H * 0.12) + titleFs;
    ctx.font = titleFs + 'px "Press Start 2P", monospace';
    ctx.textAlign = 'left';
    const wInv = ctx.measureText('INVADER').width, wBall = ctx.measureText('BALL').width;
    ctx.fillStyle = '#39ff6a'; ctx.fillText('INVADER', cx - (wInv + wBall) / 2, titleY);
    ctx.fillStyle = '#ff4fd8'; ctx.fillText('BALL', cx - (wInv + wBall) / 2 + wInv, titleY);
    ctx.textAlign = 'center';
    ctx.font = Math.min(10, Math.floor((W - 40) / 28)) + 'px "Press Start 2P", monospace';
    ctx.fillStyle = '#eaf6ff';
    ctx.fillText('2 PLAYERS. 2 FLEETS. 1 BALL.', cx, titleY + 30);
    // rules column, centred in the space between subtitle and closing lines
    const tapFs = Math.min(14, Math.floor((W - 40) / 13));
    const tapY = H - Math.round(H * 0.065);
    const layFs = Math.min(11, Math.floor((W - 36) / 34));
    const layY = tapY - tapFs - 22;
    const rulesTop = titleY + 66, rulesBottom = layY - 44;
    const rowH = Math.max(30, Math.min(58, Math.floor((rulesBottom - rulesTop) / (RULES.length - 1))));
    const s = Math.max(1.4, Math.min(1.9, rowH / 25));       // icon scale grows with the row pitch
    const iconW = 18 * s, gap = 14;
    const fs = Math.max(8, Math.min(13, Math.floor((W - 40 - iconW - gap) / maxLen)));
    const left = cx - (iconW + gap + maxLen * fs) / 2;
    const startY = Math.round((rulesTop + rulesBottom - rowH * (RULES.length - 1)) / 2);
    ctx.font = fs + 'px "Press Start 2P", monospace';
    ctx.textAlign = 'left';
    RULES.forEach(([icon, text], i) => {
      const y = startY + i * rowH;
      drawRuleIcon(icon, left, y, s);
      ctx.fillStyle = '#8fa3d9';
      ctx.fillText(text, left + iconW + gap, y + fs * 0.45);
    });
    // hand-off: read together, then set the phone down between you
    ctx.textAlign = 'center';
    ctx.font = layFs + 'px "Press Start 2P", monospace';
    ctx.fillStyle = '#ffb02e';
    ctx.fillText('NOW LAY THE PHONE FLAT BETWEEN YOU', cx, layY);
    if (Math.floor(S.t / 30) % 2) {
      ctx.font = tapFs + 'px "Press Start 2P", monospace';
      ctx.fillStyle = '#eaf6ff';
      ctx.fillText('TAP TO START', cx, tapY);
    }
  }
  if (S.screen === 'over') {
    bothWays(() => {
      ctx.textAlign = 'center';
      ctx.font = '20px "Press Start 2P", monospace';
      ctx.fillStyle = P[S.winner].paddle;
      ctx.fillText(P[S.winner].name + ' WINS', 0, 0);
      if (Math.floor(S.t / 30) % 2) {
        ctx.font = '10px "Press Start 2P", monospace';
        ctx.fillStyle = '#eaf6ff'; ctx.fillText('TAP TO REMATCH', 0, 34);
      }
    }, Math.min(H * 0.17, 160));
  }
  ctx.restore();

  // scanlines + vignette
  ctx.fillStyle = 'rgba(0,0,0,0.16)';
  for (let y = 0; y < H; y += 3) ctx.fillRect(0, y, W, 1);
  const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.45, W / 2, H / 2, Math.max(W, H) * 0.75);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.5)');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
  ctx.restore();                               // leave playfield coords
}
// draw a message right-side-up for the bottom player AND rotated for the top
// player, mirrored about the centre line so the copies never overlap
function bothWays(draw, dist) {
  ctx.save(); ctx.translate(W / 2, H / 2 + dist); draw(); ctx.restore();
  ctx.save(); ctx.translate(W / 2, H / 2 - dist); ctx.rotate(Math.PI); draw(); ctx.restore();
}
// 8-bit icons for the title-screen rules (x = left edge, y = row centre,
// s = pixel scale so the big single explainer can draw them larger)
function drawRuleIcon(kind, x, y, s = 1) {
  const dot = (c, dx, dy, w = 2, h = 2) => { ctx.fillStyle = c; ctx.fillRect(x + dx * s, y + dy * s, w * s, h * s); };
  if (kind === 'slide') {
    dot('#eaf6ff', 0, -1); dot('#eaf6ff', 15, -1);           // side-to-side nubs
    dot('#24e0ff', 3, -2, 11, 4);                            // the paddle
  } else if (kind === 'zap') {
    const spr = SPRITES[0][0];                               // mini crab
    ctx.fillStyle = '#39ff6a';
    for (let r = 0; r < 8; r++) for (let c = 0; c < 11; c++)
      if (spr[r][c] === 'X') ctx.fillRect(x + c * 1.5 * s, y + (-6 + r * 1.5) * s, 1.9 * s, 1.9 * s);
  } else if (kind === 'fast') {
    dot('rgba(200,230,255,0.25)', 0, -1, 3, 3);              // fading trail...
    dot('rgba(200,230,255,0.5)', 5, -1, 3, 3);
    dot('#eaf6ff', 10, -3, 6, 6);                            // ...behind the ball
  } else if (kind === 'edge') {
    dot('#ffb02e', 0, 3, 11, 4);                             // paddle
    dot('#eaf6ff', 8, -1); dot('#eaf6ff', 11, -4); dot('#eaf6ff', 14, -7); // ball off the edge
  } else if (kind === 'wall') {
    dot('rgba(120,140,200,0.9)', 14, -7, 3, 14);             // the back wall
    dot('#eaf6ff', 10, -5); dot('#eaf6ff', 6, -2); dot('#eaf6ff', 10, 1);  // in-and-out bounce
  } else if (kind === 'win') {
    dot('#ffd94a', 2, -7, 13, 2);                            // trophy rim
    dot('#ffd94a', 4, -5, 9, 4);                             // bowl
    dot('#ffd94a', 7, -1, 3, 3);                             // stem
    dot('#ffd94a', 4, 2, 9, 2);                              // base
  }
}
function drawAlien(x, y, rows, color, flip) {
  ctx.save();
  ctx.translate(x + AW / 2, y + AH / 2);
  if (flip) ctx.rotate(Math.PI);
  ctx.fillStyle = color;
  for (let r = 0; r < 8; r++) for (let c = 0; c < 11; c++) {
    if (rows[r][c] === 'X') ctx.fillRect(-AW / 2 + c * CELL, -AH / 2 + r * CELL, CELL + 0.5, CELL + 0.5);
  }
  ctx.restore();
}

// ---------- 8-bit audio ----------
let actx = null;
function unlock() {
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === 'suspended') actx.resume();
  } catch {}
}
function blip(f0, f1, t0, dur, vol) {
  if (!actx) return;
  const o = actx.createOscillator(), g = actx.createGain();
  o.type = 'square';
  const t = actx.currentTime + t0;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(f1, 1), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(actx.destination);
  o.start(t); o.stop(t + dur + 0.02);
}
function sfx(kind) {
  if (kind === 'wall') blip(200, 160, 0, 0.05, 0.08);
  else if (kind === 'paddle') blip(420, 520, 0, 0.06, 0.1);
  else if (kind === 'zap') { blip(900, 90, 0, 0.16, 0.14); blip(1400, 200, 0.02, 0.1, 0.08); }
  else if (kind === 'count') blip(660, 660, 0, 0.07, 0.09);
  else if (kind === 'launch') blip(330, 880, 0, 0.12, 0.1);
  else if (kind === 'win') [523, 659, 784, 1047].forEach((f, i) => blip(f, f, i * 0.12, 0.12, 0.1));
}

// populate the arena behind the title screen
initFleets();
S.paddle[0] = { x: W / 2, tx: W / 2 };
S.paddle[1] = { x: W / 2, tx: W / 2 };

requestAnimationFrame(tick);

// test hooks
window.__g = {
  S,
  start: startGame,
  setBall(x, y, vx, vy) { S.screen = 'play'; S.ball = { x, y, vx, vy, trail: [] }; },
  paddle(side, x) { S.paddle[side].tx = x; },
  count: aliveCount,
  step,
  AI,
  geom() { return { W, H, VW, VH, OX, OY, PADDLE_W, SPD0, bezel: !!bezel }; },
  pointer: onPointer,
};
})();
