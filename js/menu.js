// The arcade-style main menu: one cabinet per game, in Nova Squadron's colours.
function neonText(ctx, str, x, y, size, color, glow = 0, weight = 700, font = TITLE_FONT) {
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = color;
  ctx.shadowBlur = glow;
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
  ctx.shadowBlur = 0;
}

// Pixel art: each letter is one coloured square, "." is empty
const PALETTE = { y: '#ffd23f', o: '#ff8c32', w: '#ffffff', c: '#4fe3ff', b: '#3a6df0', p: '#a77bff', g: '#8b93ad', r: '#ff4d6d', n: '#b9845a', d: '#7a5134', k: '#20140c', e: '#3fbf5a', f: '#1f7a3a', l: '#c9f27a' };

const SPRITES = {
  // five start lamps on a gantry, over a chequered line
  quickdraw: [
    '............',
    'gggggggggggg',
    'grrgrrgrrggg',
    'grrgrrgrrggg',
    'gggggggggggg',
    '.g........g.',
    '.g........g.',
    '............',
    'wkwkwkwkwkwk',
    'kwkwkwkwkwkw',
    '............',
    '............',
  ],
  lantern: [
    '..ccccowwww.',
    '......g.....',
    '.oo.d.g.....',
    '.oo.dnnnnnn.',
    '....nnnnknnn',
    '...nnnnnnnnk',
    '.nnnnnnnnnnn',
    'nnnnnnnnnnn.',
    'nnnnnnnnnn..',
    'nnnnnnnnn...',
    '.dd....dd...',
    '.dd....dd...',
  ],
  nova: [
    '.....ww.....',
    '.....ww.....',
    '....wccw....',
    '....wccw....',
    '.y..wwww..y.',
    '.g.gwyywg.g.',
    '.ggggyygggg.',
    'gggggwwggggg',
    'ggg.wwww.ggg',
    'g....ww....g',
    '....o..o....',
    '....r..r....',
  ],
  spraywall: [
    '....cccc....',
    '....c..c....',
    '...yyyyyy...',
    '..ywwwwwwy..',
    '..ywwwwwwy..',
    '..ywwwwwwy..',
    '..ywwwwwwy..',
    '..ywwwwwwy..',
    '..ywwwwwwy..',
    '..ywwwwwwy..',
    '...yyyyyy...',
    '............',
  ],
  circle: [
    '....cccc....',
    '..cc....cc..',
    '.c........c.',
    'c..........c',
    'c..........c',
    'c..........c',
    'c..........c',
    'c..........c',
    'c..........c',
    '.c........c.',
    '..cc....cc..',
    '....cccc....',
  ],
  whack: [
    '............',
    '..nn....nn..',
    '.nnnnnnnnnn.',
    'nnnnnnnnnnnn',
    'nnkknnnnkknn',
    'nnkknnnnkknn',
    'nnnnnnnnnnnn',
    'nnnnnkknnnnn',
    'nnnnnnnnnnnn',
    '.nnnnnnnnnn.',
    '..nnnnnnnn..',
    '............',
  ],
  pong: [
    '............',
    '............',
    '..cc....ww..',
    '..cc...ww...',
    '..cc..ww....',
    '..cc.ww.....',
    '..ccww......',
    '..ccw.......',
    '..cc........',
    '............',
    '............',
    '............',
  ],
  gallery: [
    '............',
    '.wwwwwwwwww.',
    '.wccccccccw.',
    '.wc.ccccccw.',
    '.wcccc.cccw.',
    '.wcccccc.ccw',
    '.wccc.ccccw.',
    '.wccccc.ccw.',
    '.wccccccccw.',
    '.wwwwwwwwww.',
    '............',
    '............',
  ],
};
for (const [k, rows] of Object.entries(SPRITES)) for (const row of rows) if (row.length !== 12) console.warn('sprite row length', k, row);

function sprite(ctx, rows, cx, cy, px) {
  const left = cx - (rows[0].length * px) / 2, top = cy - (rows.length * px) / 2;
  rows.forEach((row, r) => [...row].forEach((ch, c) => {
    if (ch === '.') return;
    ctx.fillStyle = PALETTE[ch];
    ctx.fillRect(left + c * px, top + r * px, px + 0.5, px + 0.5);   // overlap hides seams
  }));
}

// a croc chasing the capybara
SPRITES.chomp = CHOMP_ART.croc(false).map((row, i) => row + '..' + CHOMP_ART.capy(true, false)[i]);

const NEON = {
  quickdraw: COLORS.accent, lantern: COLORS.good, nova: COLORS.cool, chomp: '#ff7ad9',
  spraywall: '#7dffb0', circle: '#4fe3ff', whack: '#ffb238', pong: '#ff8c32', gallery: '#a77bff',
};
const GENRE = {
  quickdraw: 'REACTION', lantern: 'FLYING', nova: 'SPACE COMBAT', chomp: 'MAZE CHASE',
  spraywall: 'SPRAY PAINT', circle: 'ACCURACY', whack: 'REFLEX', pong: 'ARCADE VS CPU', gallery: 'WALL OF FAME',
};

// 5 + 4 cabinet grid, with the two pill buttons underneath
const MENU = [
  ...GAMES.map((g, i) => (
    i < 5
      ? { x: 27 + i * 184, y: 66, w: 170, h: 178 }
      : { x: 119 + (i - 5) * 184, y: 258, w: 170, h: 178 }
  )),
  { x: 150, y: 458, w: 260, h: 44 },   // high scores
  { x: 440, y: 458, w: 260, h: 44 },   // switch user
  { x: 14, y: 462, w: 48, h: 48 },     // settings (gear)
  { x: 898, y: 462, w: 48, h: 48 },    // sound
];

// floor grid running towards the player
function drawFloor(ctx, t) {
  const horizon = 360;
  ctx.strokeStyle = '#4fe3ff30';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = -12; i <= 12; i++) {
    ctx.moveTo(W / 2 + i * 30, horizon);
    ctx.lineTo(W / 2 + i * 170, H);
  }
  for (let i = 0; i < 9; i++) {
    const k = ((i + ((t * 0.6) % 1)) / 9) ** 2;
    const y = horizon + k * (H - horizon);
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
  }
  ctx.stroke();
}

function drawCabinet(ctx, game, box, on, t) {
  const { x, w, h } = box, y = box.y - (on ? 5 : 0), cx = x + w / 2, neon = NEON[game.id];

  // body
  ctx.shadowColor = neon;
  ctx.shadowBlur = on ? 24 : 0;
  ctx.fillStyle = COLORS.panel;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, [16, 16, 4, 4]);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = on ? neon : COLORS.line;
  ctx.lineWidth = on ? 3.5 : 2;
  ctx.stroke();

  // lit marquee with the game name
  ctx.fillStyle = on ? neon : '#131d36';
  ctx.fillRect(x + 8, y + 8, w - 16, 26);
  neonText(ctx, game.name.toUpperCase(), cx, y + 21, game.name.length > 10 ? 9.5 : 11, on ? COLORS.bg : neon);

  // screen with scanlines
  ctx.fillStyle = '#050410';
  ctx.beginPath();
  ctx.roundRect(x + 12, y + 40, w - 24, 82, 8);
  ctx.fill();
  const art = SPRITES[game.id];
  sprite(ctx, art, cx, y + 72 + (on && !calm ? Math.round(Math.sin(t * 4) * 3) : 0), art[0].length > 12 ? 4.5 : 4);
  neonText(ctx, GENRE[game.id], cx, y + 113, 8, neon);
  ctx.fillStyle = '#00000055';
  for (let line = y + 42; line < y + 120; line += 4) ctx.fillRect(x + 14, line, w - 28, 1);

  // control panel: joystick and two buttons
  ctx.fillStyle = '#131d36';
  ctx.fillRect(x + 6, y + 128, w - 12, 26);
  const tilt = on && !calm ? Math.sin(t * 3) * 5 : 0;
  ctx.strokeStyle = '#8b93ad';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(x + 40, y + 148);
  ctx.lineTo(x + 40 + tilt, y + 136);
  ctx.stroke();
  circle(ctx, x + 40 + tilt, y + 135, 6, '#ff4d6d');
  circle(ctx, x + w - 52, y + 141, 6, '#4fe3ff');
  circle(ctx, x + w - 32, y + 137, 6, '#ffd23f');

  // best score (points)
  const best = Scores.top(game.id);
  neonText(ctx, best ? `HI  ${best.name.slice(0, 9)}  ${best.best[game.id]}` : 'HI  ------', cx, y + 166, 12, on ? COLORS.text : COLORS.dim, 0, 700, BODY_FONT);
}

// speaker icon in the bottom-right corner; crossed out when muted
function drawSoundIcon(ctx, on) {
  const b = MENU[MENU.length - 1], x = b.x, y = b.y;
  ctx.fillStyle = on ? COLORS.accent : COLORS.panel;
  ctx.beginPath();
  ctx.roundRect(x, y, b.w, b.h, 10);
  ctx.fill();
  ctx.strokeStyle = COLORS.accent;
  ctx.lineWidth = 2;
  ctx.stroke();
  const ink = on ? COLORS.bg : COLORS.accent;
  ctx.fillStyle = ink;
  ctx.beginPath();
  [[10, 19], [17, 19], [26, 11], [26, 37], [17, 29], [10, 29]].forEach(([px, py]) => ctx.lineTo(x + px, y + py));
  ctx.fill();
  ctx.strokeStyle = ink;
  ctx.lineWidth = 3;
  ctx.beginPath();
  if (Sound.on) {
    ctx.arc(x + 27, y + 24, 6, -0.9, 0.9);
    ctx.moveTo(x + 33, y + 13);
    ctx.arc(x + 27, y + 24, 12, -0.9, 0.9);
  } else {
    ctx.moveTo(x + 31, y + 18);
    ctx.lineTo(x + 41, y + 30);
    ctx.moveTo(x + 41, y + 18);
    ctx.lineTo(x + 31, y + 30);
  }
  ctx.stroke();
}

// gear icon in the bottom-left corner
function drawGearIcon(ctx, b, picked) {
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2, ink = picked ? COLORS.bg : COLORS.accent;
  ctx.fillStyle = picked ? COLORS.accent : COLORS.panel;
  ctx.beginPath();
  ctx.roundRect(b.x, b.y, b.w, b.h, 10);
  ctx.fill();
  ctx.strokeStyle = COLORS.accent;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = ink;
  ctx.beginPath();
  for (let i = 0; i < 32; i++) {             // eight square teeth
    const a = (i / 32) * Math.PI * 2, r = i % 4 < 2 ? 16 : 11.5;
    ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.moveTo(cx + 5, cy);
  ctx.arc(cx, cy, 5, 0, Math.PI * 2, true);  // hole in the middle
  ctx.fill('evenodd');
}

function drawMenu(ctx, choice) {
  const t = performance.now() / 1000;
  drawFloor(ctx, calm ? 0 : t);

  neonText(ctx, 'IOT ARCADE', W / 2, 36, 34, COLORS.accent, 18, 900);
  if (Pilot.current) text(ctx, `PILOT: ${Pilot.current.name.toUpperCase()}  (${Pilot.current.id})`, 18, 18, 13, COLORS.dim, 'left');

  GAMES.forEach((game, i) => drawCabinet(ctx, game, MENU[i], i === choice, t));

  ['HIGH SCORES', 'SWITCH USER'].forEach((label, i) => {
    const b = MENU[GAMES.length + i], on = choice === GAMES.length + i;
    ctx.shadowColor = COLORS.accent;
    ctx.shadowBlur = on ? 22 : 0;
    ctx.fillStyle = on ? COLORS.accent : COLORS.panel;
    ctx.beginPath();
    ctx.roundRect(b.x, b.y, b.w, b.h, 23);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = COLORS.accent;
    ctx.lineWidth = 2;
    ctx.stroke();
    neonText(ctx, label, b.x + b.w / 2, b.y + 23, 15, on ? COLORS.bg : COLORS.accent);
  });

  const s = MENU[GAMES.length + 2], picked = choice === GAMES.length + 2;
  drawGearIcon(ctx, s, picked);

  neonText(ctx, Input.stick ? 'JOYSTICK OR TILT: MOVE     CLICK: PLAY' : 'ARROWS / D-PAD: MOVE     ENTER / X: PLAY     ESP32: TAP = NEXT, HOLD = PLAY', W / 2, H - 14, 13, COLORS.dim, 0, 600, BODY_FONT);
}
