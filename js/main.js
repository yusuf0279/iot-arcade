// Full-viewport IoT Arcade shell: persistent top bar (ESP32, Camera, Pilot, Gallery, Scores)
// + responsive 4x2 game menu + canvas games (Quickdraw, Capy Hop, Capy Chomp) + embedded games.
const stageEl = document.getElementById('stage');
const bgCanvas = document.getElementById('bg-canvas');
const bgCtx = bgCanvas.getContext('2d');
const canvas = document.getElementById('screen');
const ctx = canvas.getContext('2d');
const frameEl = document.getElementById('embed');
const menuView = document.getElementById('menu-view');
const boardView = document.getElementById('board-view');
const boardBody = document.getElementById('board-body');
const guideEl = document.getElementById('guide');
const guideBody = document.getElementById('guide-body');

const menuBtn = document.getElementById('menubtn');
const scoresBtn = document.getElementById('scoresbtn');
const galleryBtn = document.getElementById('gallerybtn');
const connectBtn = document.getElementById('connect');
const espDot = document.getElementById('esp-dot');
const espLabel = document.getElementById('esp-label');
const pilotBtn = document.getElementById('pilotbtn');
const pilotDot = document.getElementById('pilot-dot');
const pilotLabel = document.getElementById('pilot-label');
const soundBtn = document.getElementById('soundbtn');
const fsBtn = document.getElementById('fsbtn');
const statusEl = document.getElementById('status');

const state = {
  screen: 'menu',
  choice: 0,
  item: 0,
  game: null,
  meta: null,
  saved: '',
  lock: 0,
  back: 'menu',
};

const LISTS = ['pause', 'over'];
const CANVAS_SCREENS = ['game', 'pilot', 'pause', 'over'];
const playing = () => state.screen === 'game' || state.screen === 'embed';

// ------------------------------------------------------------ full-viewport starfield
let bgStars = [];
function resizeBg() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(1, stageEl.clientWidth);
  const h = Math.max(1, stageEl.clientHeight);
  bgCanvas.width = Math.round(w * dpr);
  bgCanvas.height = Math.round(h * dpr);
  bgCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  bgStars = Array.from({ length: 90 }, (_, i) => ({
    x: (i * 197.3) % w,
    y: (i * 83.7) % h,
    speed: 6 + (i % 3) * 12,
    size: 1 + (i % 3) * 0.7,
    color: i % 3 === 2 ? '#dfe9ffaa' : '#9fb3e855',
  }));
}
function drawBg(t) {
  const w = stageEl.clientWidth;
  const h = stageEl.clientHeight;
  bgCtx.fillStyle = COLORS.bg;
  bgCtx.fillRect(0, 0, w, h);
  for (const [fx, fy, fr, c] of [[0.2, 0.22, 0.42, '110,60,200,0.22'], [0.8, 0.78, 0.45, '20,140,190,0.18'], [0.52, 0.48, 0.35, '200,60,120,0.10']]) {
    const g = bgCtx.createRadialGradient(w * fx, h * fy, 0, w * fx, h * fy, Math.max(w, h) * fr);
    g.addColorStop(0, `rgba(${c})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    bgCtx.fillStyle = g;
    bgCtx.fillRect(0, 0, w, h);
  }
  for (const s of bgStars) {
    const x = (((s.x - (calm ? 0 : t * s.speed)) % w) + w) % w;
    bgCtx.fillStyle = s.color;
    bgCtx.fillRect(x, s.y, s.size, s.size);
  }
}
window.addEventListener('resize', resizeBg);
resizeBg();

// ------------------------------------------------------------ top bar sync
function syncPilotUi() {
  if (Pilot.current) {
    pilotLabel.textContent = `${Pilot.current.name} · ${Pilot.current.id}`;
    pilotDot.className = 'dot dot-live';
  } else {
    pilotLabel.textContent = 'Pilot: Check in';
    pilotDot.className = 'dot dot-warn';
  }
}

function syncEspUi() {
  if (Input.esp) {
    connectBtn.classList.add('tb-connected');
    connectBtn.classList.remove('tb-primary');
    espDot.className = 'dot dot-live';
    espLabel.textContent = Input.spray ? 'IoT-SprayCan' : 'esp32game';
  } else {
    connectBtn.classList.remove('tb-connected');
    connectBtn.classList.add('tb-primary');
    espDot.className = 'dot dot-dim';
    espLabel.textContent = 'Connect ESP32';
  }
}

Input.onStatus = (msg) => {
  statusEl.textContent = msg;
  syncEspUi();
};

function syncSoundUi() {
  soundBtn.innerHTML = Sound.on ? '&#128266;' : '&#128263;';
  soundBtn.title = Sound.on ? 'Mute sound (M)' : 'Unmute sound (M)';
}

function go(screen) {
  state.screen = screen;
  menuView.hidden = screen !== 'menu';
  boardView.hidden = screen !== 'board';
  guideEl.hidden = screen !== 'guide';
  canvas.hidden = !CANVAS_SCREENS.includes(screen);
  menuBtn.hidden = screen === 'menu';
  scoresBtn.classList.toggle('active', screen === 'board');
  galleryBtn.classList.toggle('active', screen === 'embed' && state.meta?.id === 'gallery');
  state.item = 0;
  state.lock = 0.3;
  Input.setMode(playing() ? 'game' : 'menu');
  if (screen === 'menu') {
    MenuUI.refreshScores();
    MenuUI.setSelected(state.choice);
  }
  syncPilotUi();
  if (screen !== 'game') Input.send('RESET');
}

function checkIn(then) {
  Pilot.open(() => {
    syncPilotUi();
    then();
  });
  go('pilot');
  canvas.focus();
}

// ------------------------------------------------------------ embedded page games & Gallery
const tellFrame = (msg) => frameEl.contentWindow?.postMessage(msg, '*');

function openEmbedded(meta) {
  const esp = Input.device === 'esp32' || Input.device === 'stick' ? `&esp=1${Input.stick ? '&stick=1' : ''}` : '';
  const base = meta.href.endsWith('/') ? `${meta.href}index.html` : meta.href;
  frameEl.src = `${base}?embed=1${meta.query || ''}${esp}`;
  frameEl.title = meta.name || 'IoT Arcade';
  frameEl.style.visibility = 'visible';
  frameEl.hidden = false;
  frameEl.focus();
  go('embed');
  setTimeout(() => tellFrame({ type: 'spray-btn', down: Input.sprayDown }), 150);
}
function closeEmbedded() {
  frameEl.hidden = true;
  frameEl.removeAttribute('src');
  canvas.focus();
}

Input.onButton = (down) => { if (state.screen === 'embed') tellFrame({ type: 'esp', down }); };
Input.onSpray = (down) => { if (state.screen === 'embed') tellFrame({ type: 'spray-btn', down }); };
Input.onAxes = ({ x, y }) => { if (state.screen === 'embed') tellFrame({ type: 'stick', x, y }); };
Input.onFlick = () => { if (state.screen === 'embed') tellFrame({ type: 'flick' }); };
Camera.onLed = (payload) => { if (state.screen === 'embed') tellFrame({ type: 'led', ...payload }); };

addEventListener('message', (e) => {
  if (frameEl.hidden || e.source !== frameEl.contentWindow) return;
  if ((e.data?.type === 'nova-menu' || e.data?.type === 'spray-menu') && state.screen === 'embed') {
    if (state.meta?.id === 'gallery') toMenu();
    else pause();
  } else if (e.data?.type === 'nova-over') {
    const { score, wave, kills } = e.data;
    closeEmbedded();
    state.game = { score, extra: { wave, kills }, result: `Nova score ${score}, wave ${wave}` };
    finishGame();
  } else if (e.data?.type === 'spray-over') {
    const { raw, meta } = e.data;
    closeEmbedded();
    state.game = { score: raw === null || raw === undefined ? null : Number(raw), extra: { meta }, result: meta || `${state.meta?.name || 'Spray'} ${raw ?? ''}` };
    finishGame();
  }
});
frameEl.addEventListener('load', () => {
  if (state.screen === 'embed') tellFrame({ type: 'spray-btn', down: Input.sprayDown });
});

// ------------------------------------------------------------ game flow
function start(meta) {
  state.meta = meta;
  if (!meta.noPilot && !Pilot.current) return checkIn(() => start(meta));
  if (meta.href) {
    openEmbedded(meta);
    Input.send(`MODE ${meta.id}`);
    return;
  }
  state.game = meta.create();
  go('game');
  canvas.focus();
  Input.send(`MODE ${meta.id}`);
}

function openGallery() {
  start({ id: 'gallery', name: 'Gallery', href: 'spray/gallery.html', noPilot: true });
}

function pause() {
  if (state.meta?.id === 'gallery') return toMenu();
  state.back = state.screen;
  if (state.back === 'embed') {
    tellFrame({ type: 'pause' });
    frameEl.style.visibility = 'hidden';
    canvas.focus();
  }
  go('pause');
}

function resume() {
  if (state.back === 'embed') {
    frameEl.style.visibility = 'visible';
    frameEl.focus();
    tellFrame({ type: 'resume' });
    tellFrame({ type: 'stick', ...Input.axes });
    go('embed');
  } else {
    state.game.resume?.();
    go('game');
    canvas.focus();
  }
}

function toMenu() {
  if (!frameEl.hidden) closeEmbedded();
  state.meta = null;
  go('menu');
  Input.send('MODE menu');
}

function finishGame() {
  const { game, meta } = state;
  const pilot = Pilot.current;
  state.saved = '';
  if (game.score !== null && pilot) {
    const earned = Scores.points(meta.id, game.score);
    Scores.add(meta.id, { name: pilot.name, id: pilot.id, score: game.score, ...game.extra });
    game.result = `${earned} / 1000 points  (${game.raw || game.result})`;
    state.saved = `Your total: ${Scores.player(pilot.id).total} / 7000`;
  }
  Sound.select();
  go('over');
  canvas.focus();
}

function toggleSound() {
  Sound.toggle();
  syncSoundUi();
  tellFrame({ type: 'sound', on: Sound.on });
}

function toggleBrowserFullscreen() {
  const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
  if (fsEl) {
    const exit = document.exitFullscreen || document.webkitExitFullscreen;
    if (exit) Promise.resolve(exit.call(document)).catch(() => {});
  } else {
    const req = document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen;
    if (req) Promise.resolve(req.call(document.documentElement)).catch(() => {});
  }
}

// ------------------------------------------------------------ high scores table
function renderBoard() {
  const ids = ['quickdraw', 'lantern', 'nova', 'chomp', 'circle', 'whack', 'pong'];
  const rows = Scores.table().slice(0, 20);
  boardBody.innerHTML = '';
  if (!rows.length) {
    const tr = document.createElement('tr');
    tr.innerHTML = '<td colspan="11" style="text-align:center;color:var(--dim);padding:28px;">No scores yet. Play any game to set the first score.</td>';
    boardBody.appendChild(tr);
    return;
  }
  rows.forEach((row, i) => {
    const tr = document.createElement('tr');
    const cells = [
      `<td>${i + 1}</td>`,
      `<td class="left">${escapeHtml(row.name)}</td>`,
      `<td class="left" style="color:var(--dim)">${escapeHtml(row.id)}</td>`,
      ...ids.map((id) => `<td>${row.best[id] ?? '-'}</td>`),
      `<td class="total-col">${row.total}</td>`,
    ];
    tr.innerHTML = cells.join('');
    boardBody.appendChild(tr);
  });
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function showBoard() {
  if (!frameEl.hidden) closeEmbedded();
  renderBoard();
  go('board');
}

function openGuide() {
  go('guide');
  guideBody.scrollTop = 0;
  guideBody.focus();
}
function closeGuide() {
  toMenu();
}

function updateGuide(presses) {
  for (const p of presses) {
    const esp = p.device === 'esp32';
    if (p.action === 'b' || p.action === 'menu' || (p.action === 'a' && p.device !== 'pointer')) return closeGuide();
    if (p.action === 'up') guideBody.scrollBy(0, -90);
    else if (p.action === 'down') {
      const end = guideBody.scrollTop + guideBody.clientHeight >= guideBody.scrollHeight - 2;
      if (esp && end) guideBody.scrollTop = 0;
      else guideBody.scrollBy(0, esp ? guideBody.clientHeight * 0.8 : 90);
    }
  }
}

// ------------------------------------------------------------ pause / over lists
function listRows() {
  if (state.screen === 'pause') {
    return [
      { label: 'Resume', run: resume },
      { label: 'Restart', run: () => { if (!frameEl.hidden) closeEmbedded(); start(state.meta); } },
      { label: 'Exit to main menu', run: toMenu },
    ];
  }
  return [
    { label: 'Play again', run: () => start(state.meta) },
    { label: 'High scores', run: showBoard },
    { label: 'Switch user', run: () => checkIn(() => start(state.meta)) },
    { label: 'Exit to main menu', run: toMenu },
  ];
}

const listBox = (i) => ({ x: 280, y: 210 + i * 62, w: 400, h: 50 });
const inside = (p, b) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h;

function updateList(presses) {
  for (const p of presses) {
    const rows = listRows(), n = rows.length;
    if (p.device === 'pointer') {
      const i = rows.findIndex((_, k) => inside(p, listBox(k)));
      if (i >= 0) { state.item = i; return rows[i].run(); }
    } else if (p.action === 'up') state.item = (state.item + n - 1) % n;
    else if (p.action === 'down') state.item = (state.item + 1) % n;
    else if (p.action === 'a') return rows[state.item].run();
    else if (p.action === 'b' || p.action === 'menu' || p.char === 'P') return state.screen === 'pause' ? resume() : toMenu();
  }
}

function updateMenu(presses) {
  const n = GAMES.length;   // 8 games in 4 x 2 grid
  for (const p of presses) {
    if (p.device === 'pointer') continue;   // DOM buttons handle clicks
    if (p.action === 'left' || p.action === 'right') {
      const dir = p.action === 'right' ? 1 : -1;
      state.choice = (state.choice + dir + n) % n;
      MenuUI.setSelected(state.choice);
      Sound.move();
    } else if (p.action === 'up' || p.action === 'down') {
      if (p.device === 'esp32') state.choice = (state.choice + 1) % n;
      else state.choice = (state.choice + 4) % n;
      MenuUI.setSelected(state.choice);
      Sound.move();
    } else if (p.action === 'a') {
      Sound.select();
      return start(GAMES[state.choice]);
    }
  }
}

function updateBoard(presses) {
  if (presses.some((p) => p.action === 'a' || p.action === 'b' || p.action === 'menu' || p.device === 'esp32')) toMenu();
}

function drawList() {
  const titles = { pause: 'PAUSED', over: 'GAME OVER' };
  text(ctx, titles[state.screen], W / 2, 90, 48, COLORS.accent);
  const who = Pilot.current ? `Pilot: ${Pilot.current.name}  (${Pilot.current.id})` : 'No pilot checked in';
  text(ctx, state.screen === 'over' ? state.game.result : who, W / 2, 146, 22);
  if (state.screen === 'over') text(ctx, state.saved, W / 2, 178, 18, COLORS.good);
  listRows().forEach((row, i) => {
    const b = listBox(i), on = i === state.item;
    ctx.fillStyle = on ? COLORS.accent : COLORS.panel;
    ctx.fillRect(b.x, b.y, b.w, b.h);
    ctx.strokeStyle = on ? COLORS.accent : COLORS.line;
    ctx.lineWidth = 2;
    ctx.strokeRect(b.x, b.y, b.w, b.h);
    text(ctx, row.label, W / 2, b.y + b.h / 2 + 1, 22, on ? COLORS.bg : COLORS.text);
  });
  text(ctx, 'Arrows / D-pad and Enter / Cross, or click.  ESP32: tap = next, hold = select', W / 2, H - 22, 16, COLORS.dim);
}

// ------------------------------------------------------------ main loop
function frame(dt) {
  let presses = Input.poll();
  state.lock -= dt;

  if (!playing() && state.screen !== 'pilot') {
    const muting = (p) => p.char === 'M';
    if (presses.some(muting)) toggleSound();
    presses = presses.filter((p) => !muting(p));
  }

  if (playing()) {
    const asks = (p) => p.action === 'menu' || (state.screen === 'game' && (p.action === 'b' || p.char === 'P'));
    if (presses.some(asks)) pause();
    else if (state.screen === 'game' && Input.holdProgress() < 0.25) {
      state.game.update(dt, presses);
      if (state.game.over) finishGame();
    }
  } else if (state.lock <= 0) {
    if (state.screen === 'menu') updateMenu(presses);
    else if (state.screen === 'pilot') Pilot.update(presses);
    else if (state.screen === 'board') updateBoard(presses);
    else if (state.screen === 'guide') updateGuide(presses);
    else if (LISTS.includes(state.screen)) updateList(presses);
  }

  drawBg(performance.now() / 1000);

  if (CANVAS_SCREENS.includes(state.screen)) {
    ctx.clearRect(0, 0, W, H);
    if (state.screen === 'game') {
      state.game.draw(ctx);
      if (Input.holdProgress() > 0.4) text(ctx, 'Keep holding for the menu...', W / 2, H - 30, 18, COLORS.accent);
    } else if (state.screen === 'pilot') Pilot.draw(ctx);
    else if (LISTS.includes(state.screen)) drawList();
  }
}

// ------------------------------------------------------------ wire top bar & events
document.getElementById('brandbtn').addEventListener('click', toMenu);
document.getElementById('board-close').addEventListener('click', toMenu);
document.getElementById('guide-close').addEventListener('click', closeGuide);
document.getElementById('guidebtn').addEventListener('click', openGuide);
scoresBtn.addEventListener('click', showBoard);
galleryBtn.addEventListener('click', openGallery);
pilotBtn.addEventListener('click', () => checkIn(() => toMenu()));
soundBtn.addEventListener('click', toggleSound);
fsBtn.addEventListener('click', toggleBrowserFullscreen);

connectBtn.addEventListener('click', (e) => {
  e.target.blur();
  Input.connectESP();
});
menuBtn.addEventListener('click', (e) => {
  e.target.blur();
  if (state.screen === 'embed' && state.meta?.id === 'gallery') toMenu();
  else if (playing()) pause();
  else if (state.screen === 'pause') resume();
  else toMenu();
});
canvas.addEventListener('pointerdown', (e) => {
  const box = canvas.getBoundingClientRect();
  canvas.focus();
  // account for object-fit: contain letterboxing
  const scale = Math.min(box.width / W, box.height / H);
  const drawW = W * scale, drawH = H * scale;
  const ox = (box.width - drawW) / 2, oy = (box.height - drawH) / 2;
  Input.pointerDown((e.clientX - box.left - ox) / scale, (e.clientY - box.top - oy) / scale);
});
addEventListener('visibilitychange', () => {
  if (document.hidden && state.screen === 'game') pause();
});

MenuUI.build((game, i) => {
  state.choice = i;
  Sound.select();
  start(game);
});
syncPilotUi();
syncEspUi();
syncSoundUi();
go('menu');

let last = performance.now();
function loop(now) {
  frame(Math.min((now - last) / 1000, 0.05));
  last = now;
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
