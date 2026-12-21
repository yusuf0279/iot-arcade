// Canvas games. Each has create() -> { update(dt, presses), draw(ctx), over, score, result }
const W = 960, H = 540;
// Same palette and fonts as Nova Squadron
const COLORS = { bg: '#04060d', panel: '#0a1020', line: '#2a3a5f', text: '#e6ecff', dim: '#8d9ac0', accent: '#ffb238', cool: '#4fe3ff', bad: '#ff4d5e', good: '#7dffb0' };
const TITLE_FONT = 'Orbitron, monospace';
const BODY_FONT = 'Rajdhani, system-ui, sans-serif';
document.fonts?.load(`900 40px ${TITLE_FONT}`).catch(() => {});
document.fonts?.load(`600 20px ${BODY_FONT}`).catch(() => {});

// Nebula, ringed planet and drifting stars, shared by every screen
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const nebula = document.createElement('canvas');
nebula.width = W;
nebula.height = H;
{
  const n = nebula.getContext('2d');
  for (const [x, y, r, c] of [[200, 120, 320, '110,60,200,0.24'], [760, 400, 380, '20,140,190,0.20'], [520, 260, 260, '200,60,120,0.12']]) {
    const g = n.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${c})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    n.fillStyle = g;
    n.fillRect(0, 0, W, H);
  }
}

function drawSpace(ctx, planet = true) {
  const t = calm ? 0 : performance.now() / 1000;
  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, W, H);
  ctx.drawImage(nebula, 0, 0);
  if (planet) {
    const g = ctx.createRadialGradient(845, 75, 5, 865, 95, 58);
    g.addColorStop(0, '#f2a86b');
    g.addColorStop(0.55, '#a4523a');
    g.addColorStop(1, '#2a1018');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(865, 95, 55, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffbe7870';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(865, 95, 94, 20, -0.35, 0, Math.PI);
    ctx.stroke();
  }
  for (let i = 0; i < 80; i++) {
    const speed = 6 + (i % 3) * 14;
    const x = (((i * 197 - t * speed) % W) + W) % W;
    ctx.fillStyle = i % 3 === 2 ? '#dfe9ffcc' : '#9fb3e877';
    ctx.fillRect(x, (i * 83) % H, 1 + (i % 3) * 0.6, 1 + (i % 3) * 0.6);
  }
}

function text(ctx, str, x, y, size = 24, color = COLORS.text, align = 'center') {
  ctx.fillStyle = color;
  ctx.font = size >= 40 ? `900 ${size}px ${TITLE_FONT}` : `600 ${size + 2}px ${BODY_FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

function circle(ctx, x, y, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

const rand = (min, max) => min + Math.random() * (max - min);

// ---------------------------------------------------------------- Quickdraw
// A race start: five red lamps light one by one, then go out. Press the moment they do.
const LAMPS = 5, LAMP_GAP = 0.7;

// pixel-art lamp: a disc built from square blocks
const LAMP_DISC = ['..xxxx..', '.xxxxxx.', 'xxxxxxxx', 'xxxxxxxx', 'xxxxxxxx', 'xxxxxxxx', '.xxxxxx.', '..xxxx..'];
function pixelLamp(ctx, cx, cy, px, color, shine) {
  LAMP_DISC.forEach((row, r) => [...row].forEach((ch, c) => {
    if (ch === '.') return;
    ctx.fillStyle = shine && r < 3 && c < 4 && r + c < 4 ? '#ffffff90' : color;
    ctx.fillRect(cx + (c - 4) * px, cy + (r - 4) * px, px, px);
  }));
}

// top-down circuit: asphalt, red and white kerbs, a dashed centre line and a chequered grid line
function drawCircuit(ctx, t, speed) {
  ctx.fillStyle = '#0b1a14';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#16231d';
  for (let i = 0; i < 40; i++) ctx.fillRect((i * 137) % W, (i * 71) % H, 6, 6);   // infield speckle
  const top = 175, bottom = 470, K = 16;
  ctx.fillStyle = '#242a3a';
  ctx.fillRect(0, top, W, bottom - top);
  ctx.fillStyle = '#2d3446';
  for (let i = 0; i < 60; i++) ctx.fillRect((i * 211) % W, top + ((i * 97) % (bottom - top)), 4, 4);   // tarmac grain
  const shift = (t * speed) % (K * 2);
  for (let x = -K * 2; x < W + K * 2; x += K) {
    const red = Math.round((x + shift) / K) % 2 === 0;
    ctx.fillStyle = red ? '#e23b3b' : '#f2f2f2';
    ctx.fillRect(x + shift, top - K, K, K);
    ctx.fillRect(x + shift, bottom, K, K);
  }
  ctx.fillStyle = '#d8dcea';
  for (let x = -80; x < W + 80; x += 80) ctx.fillRect(x + ((t * speed * 1.5) % 80), (top + bottom) / 2 - 3, 44, 6);
  // chequered start line
  for (let r = 0; r < (bottom - top) / 12; r++) {
    for (let c = 0; c < 2; c++) {
      ctx.fillStyle = (r + c) % 2 ? '#f2f2f2' : '#10131c';
      ctx.fillRect(120 + c * 12, top + r * 12, 12, 12);
    }
  }
}

function quickdraw() {
  const ROUNDS = 5, NEEDED = 3;
  const times = [];
  let round = 1, state, timer, goAt = 0, message = '', color = COLORS.text, elapsed = 0, hold = 0, clock = 0;

  function arm() {
    state = 'wait';
    elapsed = 0;
    hold = rand(0.4, 2.6);                      // how long all five stay lit
    timer = LAMPS * LAMP_GAP + hold;
    Input.send('RESET');
  }
  function finishRound(msg, c) {
    if (c === COLORS.good) Sound.point();
    else Sound.bad();
    state = 'show';
    timer = 1.4;
    message = msg;
    color = c;
  }
  arm();

  const game = {
    over: false,
    score: null,
    result: '',
    // after a pause, replay the round so waiting time never counts
    resume() { if (state !== 'show') arm(); },
    update(dt, presses) {
      const press = presses.find((p) => p.action === 'a');
      clock += dt;
      timer -= dt;
      if (state === 'wait') {
        const before = Math.min(LAMPS, Math.floor(elapsed / LAMP_GAP));
        elapsed += dt;
        if (Math.min(LAMPS, Math.floor(elapsed / LAMP_GAP)) > before) Sound.move();
        if (press) finishRound('Jumped the start! Round lost.', COLORS.bad);
        else if (timer <= 0) {
          state = 'draw';
          Sound.draw();
          timer = 3;
          goAt = performance.now();
          Input.send('GO');
        }
      } else if (state === 'draw') {
        if (press) {
          const ms = Math.round(press.ms ?? performance.now() - goAt);
          if (press.ms === undefined) Input.send('RESET');
          times.push(ms);
          finishRound(`${ms} ms`, COLORS.good);
        } else if (timer <= 0) {
          Input.send('RESET');
          finishRound('Too slow!', COLORS.bad);
        }
      } else if (timer <= 0) {
        if (round < ROUNDS) {
          round++;
          arm();
        } else {
          game.over = true;
          if (times.length >= NEEDED) {
            game.score = Math.round(times.reduce((a, b) => a + b) / times.length);
            game.result = `Average ${game.score} ms, best ${Math.min(...times)} ms`;
          } else {
            game.result = `Only ${times.length} good rounds. You need ${NEEDED} to rank.`;
          }
        }
      }
    },
    draw(ctx) {
      drawSpace(ctx, false);
      drawCircuit(ctx, calm ? 0 : clock, state === 'draw' ? 40 : 6);
      if (state === 'draw') {
        ctx.fillStyle = '#7dffb030';
        ctx.fillRect(0, 175, W, 295);
      }

      // the horizontal lamp gantry
      const lit = state === 'wait' ? Math.min(LAMPS, Math.floor(elapsed / LAMP_GAP)) : state === 'show' && color === COLORS.bad && message.startsWith('Jumped') ? LAMPS : 0;
      const gw = 460, gh = 100, gx = (W - gw) / 2, gy = 40;
      ctx.fillStyle = '#10131c';
      ctx.fillRect(gx, gy, gw, gh);
      ctx.strokeStyle = state === 'draw' ? COLORS.good : COLORS.line;
      ctx.lineWidth = 4;
      ctx.strokeRect(gx, gy, gw, gh);
      ctx.fillStyle = '#242a3a';
      ctx.fillRect(gx + 40, gy + gh, 16, 36);               // gantry legs
      ctx.fillRect(gx + gw - 56, gy + gh, 16, 36);
      for (let i = 0; i < LAMPS; i++) {
        const on = i < lit;
        const cx = gx + 52 + i * ((gw - 104) / (LAMPS - 1)), cy = gy + gh / 2;
        if (on) {
          ctx.shadowColor = '#ff2a2a';
          ctx.shadowBlur = 22;
        }
        pixelLamp(ctx, cx, cy, 6, on ? '#ff3030' : '#3a1418', on);
        ctx.shadowBlur = 0;
      }

      text(ctx, `Round ${round} of ${ROUNDS}`, 110, 40, 22, COLORS.dim, 'left');
      const mid = 258;
      if (state === 'wait') {
        text(ctx, 'Wait for the lights to go out...', W / 2, mid, 34, COLORS.text);
        text(ctx, 'Press only when they do', W / 2, 400, 22, COLORS.dim);
      } else if (state === 'draw') text(ctx, 'LIGHTS OUT!  GO!', W / 2, mid, 56, COLORS.good);
      else text(ctx, message, W / 2, mid, 56, color);
    },
  };
  return game;
}

// ---------------------------------------------------------------- Capy Hop
// The cabinet's pixel capybara (SPRITES.lantern, facing right), tilting as it rises and falls
const BLADES = ['..ccccowwww.', '....ccoww...', '.....cow....', '....ccoww...'];
function drawCapybara(ctx, x, y, tilt, spin) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);
  sprite(ctx, [BLADES[Math.floor(spin) % BLADES.length], ...SPRITES.lantern.slice(1)], 0, -5, 5);
  ctx.restore();
}

function lanternHop() {
  const X = 240, R = 16, GAP = 170, WIDTH = 80, SPACING = 320;
  let y = H / 2, vy = 0, started = false, t = 0;
  const reeds = [];
  const addReed = (x) => reeds.push({ x, gap: rand(120, H - 120), passed: false });
  for (let i = 0; i < 3; i++) addReed(W + i * SPACING);

  const game = {
    over: false,
    score: 0,
    result: '',
    update(dt, presses) {
      t += dt;
      if (presses.some((p) => p.action === 'a' || p.action === 'up')) {
        started = true;
        vy = -420;
        Sound.hop();
      }
      if (!started) return;
      vy += 1300 * dt;
      y += vy * dt;
      const speed = 220 + Math.min(game.score * 5, 140);
      for (const r of reeds) {
        r.x -= speed * dt;
        if (!r.passed && r.x + WIDTH < X - R) {
          r.passed = true;
          game.score++;
          Sound.point();
        }
        const overlaps = X + R > r.x && X - R < r.x + WIDTH;
        if (overlaps && (y - R < r.gap - GAP / 2 || y + R > r.gap + GAP / 2)) game.over = true;
      }
      if (reeds[0].x < -WIDTH) {
        reeds.shift();
        addReed(reeds[reeds.length - 1].x + SPACING);
      }
      if (y + R > H || y - R < 0) game.over = true;
      if (game.over) {
        game.result = `You passed ${game.score} reeds`;
        Sound.bad();
      }
    },
    draw(ctx) {
      drawSpace(ctx, false);
      for (const r of reeds) {
        ctx.fillStyle = '#1c3a5e';
        ctx.fillRect(r.x, 0, WIDTH, r.gap - GAP / 2);
        ctx.fillRect(r.x, r.gap + GAP / 2, WIDTH, H);
        ctx.fillStyle = COLORS.cool;
        ctx.fillRect(r.x - 6, r.gap - GAP / 2 - 14, WIDTH + 12, 14);
        ctx.fillRect(r.x - 6, r.gap + GAP / 2, WIDTH + 12, 14);
      }
      // the turbine spins faster while climbing
      drawCapybara(ctx, X, y, Math.max(-0.3, Math.min(0.4, vy / 1400)), t * (vy < 0 ? 24 : 12));
      text(ctx, String(game.score), W / 2, 50, 48);
      if (!started) text(ctx, 'Press to hop', W / 2, H / 2 + 90, 28, COLORS.accent);
    },
  };
  return game;
}

// ---------------------------------------------------------------- Capy Chomp
// Pac-Man in the swamp: the capybara eats grass, four crocodiles hunt it.
// 19 x 21 tiles. # wall, . grass, o power pellet, - croc den door, P start.
const CHOMP_MAP = [
  '###################',
  '#........#........#',
  '#o##.###.#.###.##o#',
  '#.................#',
  '#.##.#.#####.#.##.#',
  '#....#...#...#....#',
  '####.###.#.###.####',
  '####.#.......#.####',
  '####.#.##-##.#.####',
  '.......#   #.......',
  '####.#.#####.#.####',
  '####.#.......#.####',
  '####.###.#.###.####',
  '#........#........#',
  '#o##.###.#.###.##o#',
  '#..#.....P.....#..#',
  '##.#.#.#####.#.#.##',
  '#....#...#...#....#',
  '#.######.#.######.#',
  '#.................#',
  '###################',
];

// 12 x 12 pixel art, letters are PALETTE colours (see menu.js)
const CHOMP_ART = {
  capy: (open, legs) => [
    '............',
    '........dd..',
    '..nnnnnnnnn.',
    '.nnnnnnnnnnn',
    'nnnnnnnnknnn',
    'nnnnnnnnnnnk',
    ...(open ? ['nnnnnnnn....', 'nnnnnnnnn...'] : ['nnnnnnnnnnnn', 'nnnnnnnnnddd']),
    '.nnnnnnnnnn.',
    '.nnnnnnnnn..',
    ...(legs ? ['..dd....dd..', '..d......d..'] : ['.dd......dd.', '.dd......dd.']),
  ],
  // side view, long and lean: ridged back, eye bump, long toothy snout, thin tail, short legs
  croc: (legs) => [
    '............',
    '............',
    '............',
    '............',
    '..f.f.f.yk..',
    'eeeeeeeeeeee',
    '.eeeeeeekwkw',
    '..lllllllll.',
    ...(legs ? ['..ff...ff...', '..f....f....'] : ['...ff..ff...', '...f.....f..']),
    '............',
    '............',
  ],
};

const capyChomp = (() => {
  const COLS = 19, ROWS = 21, T = 24, OX = (W - COLS * T) / 2, OY = 18;
  const ORDER = [[0, -1], [-1, 0], [0, 1], [1, 0]];   // up, left, down, right (also the tie-break order)
  const SCATTER = [[17, 1], [1, 1], [17, 19], [1, 19]];
  const SCHEDULE = [7, 20, 7, 20, 5, 20, 5, Infinity]; // scatter, chase, scatter, ...
  const TINTS = [
    { e: '#3fbf5a', f: '#1f7a3a', l: '#c9f27a' },
    { e: '#35c6c6', f: '#1c7f86', l: '#b8f4f0' },
    { e: '#d9c93a', f: '#8a7d1c', l: '#f6f0a0' },
    { e: '#c079e8', f: '#7a3fa0', l: '#e8c8ff' },
  ];
  const DEATH_T = 2.4;                                  // spin for 1.5 s, then the popup stays a moment
  // the popup photo, shrunk to a small canvas and drawn back up without smoothing so it is pixelated too
  const guy = { img: new Image(), pix: document.createElement('canvas'), ready: false };
  guy.pix.width = 72;
  guy.pix.height = 72;
  guy.img.onload = () => {
    guy.pix.getContext('2d').drawImage(guy.img, 0, 0, 72, 72);
    guy.ready = true;
  };
  guy.img.src = 'assets/chomp-lose.webp';
  const wrapX = (x) => (x + COLS) % COLS;               // the side tunnel
  const tileAt = (x, y) => (y < 0 || y >= ROWS ? '#' : CHOMP_MAP[y][wrapX(x)]);
  const walk = (x, y, door = false) => {
    const c = tileAt(x, y);
    return c !== '#' && (c !== '-' || door);
  };
  const gx = (e) => e.tx + e.dx * e.p;
  const gy = (e) => e.ty + e.dy * e.p;
  const near = (a, b, r = 0.62) => {
    let dx = Math.abs(gx(a) - gx(b));
    dx = Math.min(dx, COLS - dx);
    return Math.hypot(dx, gy(a) - gy(b)) < r;
  };

  // walking distance to a tile, for crocs heading home or leaving the den
  function field(tx, ty) {
    const d = Array.from({ length: ROWS }, () => Array(COLS).fill(Infinity));
    d[ty][tx] = 0;
    const queue = [[tx, ty]];
    for (let i = 0; i < queue.length; i++) {
      const [x, y] = queue[i];
      for (const [dx, dy] of ORDER) {
        const nx = wrapX(x + dx), ny = y + dy;
        if (walk(nx, ny, true) && d[ny][nx] === Infinity) {
          d[ny][nx] = d[y][x] + 1;
          queue.push([nx, ny]);
        }
      }
    }
    return d;
  }
  const toDen = field(9, 9), toExit = field(9, 7);

  // walls never change, so draw them once
  const mazeImg = document.createElement('canvas');
  mazeImg.width = COLS * T;
  mazeImg.height = ROWS * T;
  {
    const m = mazeImg.getContext('2d');
    m.fillStyle = 'rgba(4,6,13,0.82)';
    m.fillRect(0, 0, mazeImg.width, mazeImg.height);
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const c = tileAt(x, y), px = x * T, py = y * T;
        if (c === '#') {
          m.fillStyle = '#0d1b45';
          m.fillRect(px, py, T, T);
          m.fillStyle = '#4fe3ffc0';
          for (const [dx, dy] of ORDER) {
            const nx = x + dx, ny = y + dy;
            if (nx < 0 || nx >= COLS || ny < 0 || ny >= ROWS || tileAt(nx, ny) === '#') continue;
            if (dy < 0) m.fillRect(px, py, T, 2);
            if (dy > 0) m.fillRect(px, py + T - 2, T, 2);
            if (dx < 0) m.fillRect(px, py, 2, T);
            if (dx > 0) m.fillRect(px + T - 2, py, 2, T);
          }
        } else if (c === '-') {
          m.fillStyle = '#ff8fd0';
          m.fillRect(px, py + T / 2 - 2, T, 4);
        }
      }
    }
  }

  function spr(ctx, rows, cx, cy, px, map, flip) {
    const left = Math.round(cx - (rows[0].length * px) / 2), top = Math.round(cy - (rows.length * px) / 2);
    rows.forEach((row, r) => {
      for (let c = 0; c < row.length; c++) {
        const ch = row[flip ? row.length - 1 - c : c];
        if (ch === '.') continue;
        ctx.fillStyle = map[ch];
        ctx.fillRect(left + c * px, top + r * px, px, px);
      }
    });
  }
  // draw again one maze-width away so something leaving the tunnel is seen entering the other side
  function wrapped(x, draw) {
    draw(x);
    if (x < 1.2 * T) draw(x + COLS * T);
    else if (x > (COLS - 1.2) * T) draw(x - COLS * T);
  }

  function step(e, dt, pick, arrive) {
    let d = e.speed * dt;
    for (let guard = 0; d > 0 && guard < 10; guard++) {
      if (!e.dx && !e.dy) {
        pick(e);
        if (!e.dx && !e.dy) return;
      }
      const need = 1 - e.p;
      if (d < need) {
        e.p += d;
        return;
      }
      d -= need;
      e.tx = wrapX(e.tx + e.dx);
      e.ty += e.dy;
      e.p = 0;
      arrive(e);
      pick(e);
    }
  }
  // turn around, even halfway between two tiles
  function reverse(e) {
    if (!e.dx && !e.dy) return;
    if (e.p > 0) {
      e.tx = wrapX(e.tx + e.dx);
      e.ty += e.dy;
      e.p = 1 - e.p;
    }
    e.dx = -e.dx;
    e.dy = -e.dy;
  }

  return function create() {
    const game = { over: false, score: 0, result: '' };
    let dots, left, eaten, level = 1, lives = 3, phase, timer, anim = 0;
    let fright = 0, chain = 0, freeze = 0, playT = 0, modeIdx = 0, modeT = SCHEDULE[0], scatter = true;
    let fruit = null;
    const popups = [];
    let player, ghosts;

    function fillDots() {
      dots = CHOMP_MAP.map((row) => [...row].map((c) => (c === '.' ? 1 : c === 'o' ? 2 : 0)));
      left = dots.flat().filter(Boolean).length;
      eaten = 0;
      fruit = null;
    }
    const ghostSpeed = () => Math.min(8, 5.6 + 0.35 * (level - 1));

    function resetActors() {
      const start = { tx: 9, ty: 15 };
      player = { ...start, dx: 0, dy: 0, p: 0, speed: 6.4, want: [-1, 0], fx: -1, fy: 0 };
      const release = Math.max(0.4, 1 - 0.15 * (level - 1));
      ghosts = [
        { tx: 9, ty: 7, dx: -1, dy: 0, state: 'normal', wait: 0 },
        { tx: 9, ty: 9, dx: 0, dy: 0, state: 'house', wait: 2 * release },
        { tx: 8, ty: 9, dx: 0, dy: 0, state: 'house', wait: 5 * release },
        { tx: 10, ty: 9, dx: 0, dy: 0, state: 'house', wait: 8 * release },
      ].map((g, i) => ({ ...g, id: i, p: 0, scared: false, speed: 5.6, face: 1 }));
      fright = 0;
      playT = 0;
      modeIdx = 0;
      modeT = SCHEDULE[0];
      scatter = true;
      phase = 'ready';
      timer = 2.2;
    }
    fillDots();
    resetActors();

    // ------------------------------------------------ player
    function pickPlayer(e) {
      const [wx, wy] = e.want;
      if ((wx || wy) && walk(e.tx + wx, e.ty + wy)) {
        e.dx = wx;
        e.dy = wy;
      } else if ((!e.dx && !e.dy) || !walk(e.tx + e.dx, e.ty + e.dy)) {
        e.dx = 0;
        e.dy = 0;
      }
      if (e.dx || e.dy) { e.fx = e.dx; e.fy = e.dy; }
    }
    function arrivePlayer(e) {
      const v = dots[e.ty][e.tx];
      if (!v) return;
      dots[e.ty][e.tx] = 0;
      left--;
      eaten++;
      if (v === 1) {
        game.score += 10;
        Sound.chomp(eaten);
      } else {
        game.score += 50;
        Sound.power();
        fright = Math.max(1.5, 6.5 - (level - 1));
        chain = 0;
        for (const g of ghosts) {
          if (g.state !== 'normal') continue;
          g.scared = true;
          reverse(g);
        }
      }
      if (eaten === 60 || eaten === 150) fruit = { t: 9 };
    }

    function readInput(presses) {
      for (const p of presses) {
        const dir = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[p.action];
        if (dir) player.want = dir;
        else if (p.action === 'a' && p.device === 'pointer' && p.x !== undefined) {
          // touch or mouse: steer towards the tap
          const dx = p.x - (OX + (gx(player) + 0.5) * T), dy = p.y - (OY + (gy(player) + 0.5) * T);
          player.want = Math.abs(dx) > Math.abs(dy) ? [Math.sign(dx), 0] : [0, Math.sign(dy)];
        } else if (p.action === 'a' && p.device === 'esp32') {
          // one button and no stick: every click turns right
          const [x, y] = player.dx || player.dy ? [player.dx, player.dy] : [player.fx, player.fy];
          player.want = [-y, x];
        }
      }
      // ESP32 tilt or stick: lean left, right, forward (up) or back (down). A gentle lean is enough,
      // the stronger lean wins on a diagonal, and levelling the board keeps the capybara going.
      const { x, y } = Input.axes;
      if (Input.stick && Math.max(Math.abs(x), Math.abs(y)) > 0.3) {
        player.want = Math.abs(x) > Math.abs(y) ? [Math.sign(x), 0] : [0, Math.sign(y)];
      }
      const [wx, wy] = player.want;
      if ((player.dx || player.dy) && wx === -player.dx && wy === -player.dy) reverse(player);
    }

    // ------------------------------------------------ crocodiles
    function targetOf(g) {
      if (scatter) return SCATTER[g.id];
      const [fx, fy] = [player.fx, player.fy];
      if (g.id === 0) return [player.tx, player.ty];
      if (g.id === 1) return [player.tx + fx * 4, player.ty + fy * 4];
      if (g.id === 2) return [(player.tx + fx * 2) * 2 - ghosts[0].tx, (player.ty + fy * 2) * 2 - ghosts[0].ty];
      const far = (g.tx - player.tx) ** 2 + (g.ty - player.ty) ** 2 > 64;
      return far ? [player.tx, player.ty] : SCATTER[3];
    }
    function pickGhost(g) {
      const door = g.state === 'eaten' || g.state === 'exit';
      if (door) {
        const f = g.state === 'eaten' ? toDen : toExit;
        let best = null, bestD = Infinity;
        for (const [dx, dy] of ORDER) {
          if (!walk(g.tx + dx, g.ty + dy, true)) continue;
          const d = f[g.ty + dy][wrapX(g.tx + dx)];
          if (d < bestD) { bestD = d; best = [dx, dy]; }
        }
        if (best) [g.dx, g.dy] = best;
        return;
      }
      const back = g.dx || g.dy ? [-g.dx, -g.dy] : null;
      let opts = ORDER.filter(([dx, dy]) => walk(g.tx + dx, g.ty + dy) && !(back && dx === back[0] && dy === back[1]));
      if (!opts.length) opts = ORDER.filter(([dx, dy]) => walk(g.tx + dx, g.ty + dy));
      let best = opts[0];
      if (g.scared) best = opts[Math.floor(Math.random() * opts.length)];
      else {
        const [tx, ty] = targetOf(g);
        let bestD = Infinity;
        for (const [dx, dy] of opts) {
          const d = (g.tx + dx - tx) ** 2 + (g.ty + dy - ty) ** 2;
          if (d < bestD) { bestD = d; best = [dx, dy]; }
        }
      }
      [g.dx, g.dy] = best;
    }
    function arriveGhost(g) {
      if (g.state === 'eaten' && g.tx === 9 && g.ty === 9) { g.state = 'exit'; g.scared = false; }
      else if (g.state === 'exit' && g.tx === 9 && g.ty === 7) g.state = 'normal';
    }
    function ghostSpeedNow(g) {
      if (g.state === 'eaten') return 12;
      if (g.state === 'exit') return 4.5;
      if (g.scared) return 3.4;
      if (g.ty === 9 && (g.tx < 4 || g.tx > 14)) return 3.6;   // slow in the tunnel
      return ghostSpeed();
    }

    // ------------------------------------------------ flow
    const popup = (x, y, txt) => popups.push({ x, y, txt, t: 1.1 });
    function die() {
      phase = 'dying';
      timer = DEATH_T;
      Sound.die();
    }
    function nextLevel() {
      level++;
      fillDots();
      resetActors();
    }

    game.update = function update(dt, presses) {
      anim += dt;
      readInput(presses);
      for (const p of popups) p.t -= dt;
      while (popups.length && popups[0].t <= 0) popups.shift();

      if (phase === 'ready') {
        timer -= dt;
        if (timer <= 0) phase = 'play';
        return;
      }
      if (phase === 'dying') {
        timer -= dt;
        if (timer > 0) return;
        if (--lives <= 0) {
          game.over = true;
          game.result = `Score ${game.score}, level ${level}`;
        } else resetActors();
        return;
      }
      if (phase === 'clear') {
        timer -= dt;
        if (timer <= 0) nextLevel();
        return;
      }
      if (freeze > 0) { freeze -= dt; return; }

      playT += dt;
      if (fright > 0) {
        fright -= dt;
        if (fright <= 0) for (const g of ghosts) g.scared = false;
      } else {
        // scatter and chase take turns, but only while nothing is frightened
        modeT -= dt;
        if (modeT <= 0) {
          modeIdx++;
          modeT = SCHEDULE[Math.min(modeIdx, SCHEDULE.length - 1)];
          scatter = modeIdx % 2 === 0;
          for (const g of ghosts) if (g.state === 'normal') reverse(g);
        }
      }

      step(player, dt, pickPlayer, arrivePlayer);
      if (player.dx || player.dy) anim += dt;

      for (const g of ghosts) {
        if (g.state === 'house') {
          g.wait -= dt;
          if (g.wait <= 0) g.state = 'exit';
          continue;
        }
        g.speed = ghostSpeedNow(g);
        step(g, dt, pickGhost, arriveGhost);
        if (g.dx) g.face = g.dx;
      }

      if (fruit) {
        fruit.t -= dt;
        if (fruit.t <= 0) fruit = null;
        else if (Math.abs(gx(player) - 9) < 0.6 && Math.abs(gy(player) - 11) < 0.6) {
          game.score += 500;
          popup(9, 11, '500');
          Sound.point();
          fruit = null;
        }
      }

      for (const g of ghosts) {
        if (g.state !== 'normal' || !near(player, g)) continue;
        if (g.scared) {
          g.state = 'eaten';
          g.scared = false;
          chain++;
          const pts = 200 * 2 ** Math.min(chain - 1, 3);
          game.score += pts;
          popup(gx(g), gy(g), String(pts));
          freeze = 0.45;
          Sound.gulp();
        } else {
          die();
          return;
        }
      }

      if (left <= 0) {
        phase = 'clear';
        timer = 1.6;
        Sound.clear();
      }
    };

    // ------------------------------------------------ drawing
    function drawCapy(ctx, cx, cy) {
      const moving = player.dx || player.dy;
      const open = phase === 'dying' || (moving && Math.floor(anim * 9) % 2 === 0);
      const rows = CHOMP_ART.capy(open, moving && Math.floor(anim * 8) % 2 === 0);
      if (phase !== 'dying' && fright <= 0) return spr(ctx, rows, cx, cy, 2, PALETTE, player.fx < 0);
      if (phase !== 'dying') {
        // powered up: bigger, ringed by a blocky yellow outline that blinks, and blinks faster as the power runs out
        const px = 3, w = rows[0].length, flip = player.fx < 0;
        const left = Math.round(cx - (w * px) / 2), top = Math.round(cy - (rows.length * px) / 2);
        const solid = (r, c) => r >= 0 && r < rows.length && c >= 0 && c < w && rows[r][flip ? w - 1 - c : c] !== '.';
        const beat = Math.floor(anim * (fright < 1.8 ? 12 : 6)) % 2 === 0;
        if (!fright || fright >= 1.8 || beat) {
          ctx.fillStyle = beat || calm ? '#ffd23f' : '#fff0a0';
          for (let r = -2; r < rows.length + 2; r++) {
            for (let c = -2; c < w + 2; c++) {
              if (solid(r, c)) continue;
              if (solid(r + 1, c) || solid(r - 1, c) || solid(r, c + 1) || solid(r, c - 1)) ctx.fillRect(left + c * px, top + r * px, px, px);
            }
          }
        }
        spr(ctx, rows, cx, cy, px, PALETTE, flip);
        return;
      }
      const k = Math.min(1, (DEATH_T - timer) / 1.5);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(k * Math.PI * 4);
      ctx.scale(Math.max(0.05, 1 - k), Math.max(0.05, 1 - k));
      spr(ctx, rows, 0, 0, 2, PALETTE, player.fx < 0);
      ctx.restore();
    }

    function drawGhost(ctx, g, cx, cy, t) {
      if (g.state === 'eaten') {
        for (const ex of [-5, 5]) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(cx + ex - 3, cy - 4, 6, 8);
          ctx.fillStyle = '#20140c';
          ctx.fillRect(cx + ex - 1 + Math.sign(g.dx), cy - 1 + Math.sign(g.dy), 3, 4);
        }
        return;
      }
      let map = { ...PALETTE, ...TINTS[g.id] };
      if (g.scared) {
        const flash = fright < 1.8 && Math.floor(t * 6) % 2 === 0;
        map = { ...PALETTE, e: flash ? '#ffffff' : '#2b4ae0', f: flash ? '#cfd6ff' : '#1b2f9c', l: flash ? '#ffffff' : '#8fa6ff', k: '#ffffff', w: '#ffffff' };
      }
      const legs = Math.floor(t * 6 + g.id) % 2 === 0;
      spr(ctx, CHOMP_ART.croc(legs), cx, cy, 2, map, g.face < 0);
    }

    game.draw = function draw(ctx) {
      drawSpace(ctx, false);
      const t = performance.now() / 1000;

      ctx.drawImage(mazeImg, OX, OY);
      if (phase === 'clear' && Math.floor(timer * 6) % 2 === 0) {
        ctx.fillStyle = '#4fe3ff40';
        ctx.fillRect(OX, OY, COLS * T, ROWS * T);
      }
      ctx.save();
      ctx.beginPath();
      ctx.rect(OX, OY, COLS * T, ROWS * T);
      ctx.clip();

      const blink = calm || Math.floor(t * 3) % 2 === 0;
      for (let y = 0; y < ROWS; y++) {
        for (let x = 0; x < COLS; x++) {
          const v = dots[y][x];
          if (v === 1) {
            ctx.fillStyle = '#b6e88a';
            ctx.fillRect(OX + x * T + 10, OY + y * T + 10, 4, 4);
          } else if (v === 2 && blink) {
            ctx.fillStyle = COLORS.accent;
            ctx.fillRect(OX + x * T + 6, OY + y * T + 6, 12, 12);
            ctx.fillStyle = '#fff3c4';
            ctx.fillRect(OX + x * T + 8, OY + y * T + 8, 4, 4);
          }
        }
      }
      if (fruit) {
        // yuzu: capybaras love to wear them
        const fx = OX + 9.5 * T, fy = OY + 11.5 * T;
        spr(ctx, ['.....gg.....', '....ggg.....', '...oooooo...', '..oyyyyyyo..', '.oyyyyyyyyo.', '.oyywyyyyyo.', '.oyyyyyyyyo.', '..oyyyyyyo..', '...oooooo...'], fx, fy, 2, PALETTE, false);
      }

      if (phase !== 'clear') {
        for (const g of ghosts) {
          const bob = g.state === 'house' ? Math.sin(t * 8 + g.id) * 2 : 0;
          wrapped(OX + (gx(g) + 0.5) * T, (x) => drawGhost(ctx, g, x, OY + (gy(g) + 0.5) * T + bob, t));
        }
      }
      if (phase !== 'dying' || DEATH_T - timer < 1.5) {
        wrapped(OX + (gx(player) + 0.5) * T, (x) => drawCapy(ctx, x, OY + (gy(player) + 0.5) * T));
      }
      ctx.restore();

      for (const p of popups) text(ctx, p.txt, OX + (p.x + 0.5) * T, OY + (p.y + 0.5) * T - (1.1 - p.t) * 20, 20, COLORS.cool);
      if (phase === 'ready') text(ctx, 'READY!', W / 2, OY + 11.5 * T, 28, COLORS.accent);

      // lost a life: a pixelated photo pops up over the maze
      if (phase === 'dying' && guy.ready) {
        const into = DEATH_T - timer, grow = Math.min(1, into / 0.18), e = 1 - (1 - grow) ** 3;
        const h = 200 * e, w = h, cx = W / 2, cy = H / 2 + 10;
        ctx.fillStyle = '#000000a0';
        ctx.fillRect(OX, OY, COLS * T, ROWS * T);
        ctx.fillStyle = '#ff7ad9';
        ctx.fillRect(cx - w / 2 - 6, cy - h / 2 - 6, w + 12, h + 12);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(guy.pix, cx - w / 2, cy - h / 2, w, h);
        ctx.imageSmoothingEnabled = true;
        if (e === 1) text(ctx, 'OUCH!', cx, cy - 128, 32, COLORS.accent);
      }

      // side panels
      text(ctx, 'SCORE', 126, 60, 16, COLORS.dim);
      text(ctx, String(game.score), 126, 98, 40, COLORS.text);
      text(ctx, 'LEVEL', 126, 170, 16, COLORS.dim);
      text(ctx, String(level), 126, 208, 40, COLORS.cool);
      text(ctx, 'LIVES', 126, 280, 16, COLORS.dim);
      for (let i = 0; i < lives; i++) spr(ctx, CHOMP_ART.capy(false, false), 66 + i * 40, 322, 2, PALETTE, false);

      const steer = Input.stick ? 'Tilt or push: left, right, up, down' : 'Arrows, WASD or D-pad: steer';
      ['HOW TO PLAY', steer, 'Tap: steer towards the tap', 'ESP32 button only: turn right', '', 'Eat all the grass', 'Orange pellets: chomp the crocs', 'Yuzu fruit: bonus points'].forEach((line, i) => {
        text(ctx, line, 834, 150 + i * 30, 16, i === 0 ? COLORS.accent : COLORS.dim);
      });
    };

    return game;
  };
})();

const GAMES = [
  { id: 'quickdraw', name: 'Quickdraw', about: 'Reaction duel. Lowest average wins.', create: quickdraw, lowWins: true, unit: ' ms' },
  { id: 'lantern', name: 'Capy Hop', about: 'Keep the capybara clear of the reeds.', create: lanternHop, lowWins: false, unit: '' },
  // its own page (nova/), with its own leaderboard
  { id: 'nova', name: 'Nova Squadron', about: 'Take down the armada.', href: 'nova/', lowWins: false, unit: '' },
  { id: 'chomp', name: 'Capy Chomp', about: 'Eat the grass, dodge the crocodiles.', create: capyChomp, lowWins: false, unit: '' },
  // Spray Wall modes, embedded from spray/ and scored into the same high-score table
  { id: 'spraywall', name: 'Spray Wall', about: 'Free spray painting with LED, stick or mouse.', href: 'spray/', query: '&game=wall', noPilot: true, lowWins: false, unit: '' },
  { id: 'circle', name: 'Circle', about: 'One-try circle accuracy test.', href: 'spray/', query: '&game=circle', lowWins: false, unit: '%' },
  { id: 'whack', name: 'Whack', about: '20 second whack-a-mole.', href: 'spray/', query: '&game=whack', lowWins: false, unit: ' hits' },
  { id: 'pong', name: 'Pong', about: 'Beat the CPU to 5 points.', href: 'spray/', query: '&game=pong', lowWins: false, unit: '' },
  { id: 'gallery', name: 'Gallery', about: 'Drawings saved from the Spray Wall.', href: 'spray/gallery.html', noPilot: true, lowWins: false, unit: '' },
];
