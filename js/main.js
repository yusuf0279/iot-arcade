// Screens: menu -> pilot check-in (first game only) -> game (canvas, or embedded page) -> game over.
// "pause" and "over" are the same kind of list, so every input works the same way.
const stageEl = document.getElementById('stage');
const canvas = document.getElementById('screen');
const ctx = canvas.getContext('2d');
const frameEl = document.getElementById('embed');

function enterFullscreen() {
  if (document.fullscreenElement || document.webkitFullscreenElement) return;
  const req = stageEl.requestFullscreen || stageEl.webkitRequestFullscreen;
  if (req) Promise.resolve(req.call(stageEl)).catch(() => {});
}
function exitFullscreen() {
  if (!document.fullscreenElement && !document.webkitFullscreenElement) return;
  const exit = document.exitFullscreen || document.webkitExitFullscreen;
  if (exit) Promise.resolve(exit.call(document)).catch(() => {});
}

const state = { screen: 'menu', choice: 0, item: 0, board: 0, game: null, meta: null, saved: '', lock: 0, back: 'menu' };

const LISTS = ['pause', 'over', 'settings'];
const guideEl = document.getElementById('guide');
const guideBody = document.getElementById('guide-body');
const playing = () => state.screen === 'game' || state.screen === 'embed';

Input.onStatus = (msg) => { document.getElementById('status').textContent = msg; };

function go(screen) {
  state.screen = screen;
  guideEl.hidden = screen !== 'guide';
  state.item = 0;
  state.lock = 0.35;                     // ignore mashing for a moment
  Input.setMode(screen === 'game' || screen === 'embed' ? 'game' : 'menu');
  if (screen !== 'game') Input.send('RESET');
}

function checkIn(then) {
  Pilot.open(then);
  go('pilot');
}

// ------------------------------------------------------------ embedded page games
const tellFrame = (msg) => frameEl.contentWindow?.postMessage(msg, '*');

function openEmbedded(meta) {
  const esp = Input.device === 'esp32' || Input.device === 'stick' ? `&esp=1${Input.stick ? '&stick=1' : ''}` : '';
  const base = meta.href.endsWith('/') ? `${meta.href}index.html` : meta.href;
  frameEl.src = `${base}?embed=1${meta.query || ''}${esp}`;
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

addEventListener('message', (e) => {
  if (frameEl.hidden || e.source !== frameEl.contentWindow) return;
  if ((e.data?.type === 'nova-menu' || e.data?.type === 'spray-menu') && state.screen === 'embed') pause();
  else if (e.data?.type === 'nova-over') {
    const { score, wave, kills } = e.data;
    closeEmbedded();
    state.game = { score, extra: { wave, kills }, result: `Nova score ${score}, wave ${wave}` };
    finishGame();
  } else if (e.data?.type === 'spray-over') {
    const { game, raw, meta } = e.data;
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
  enterFullscreen();
  if (meta.href) {
    openEmbedded(meta);
    Input.send(`MODE ${meta.id}`);
    return;
  }
  state.game = meta.create();
  go('game');
  Input.send(`MODE ${meta.id}`);
}

function pause() {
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
  }
}

function toMenu() {
  if (!frameEl.hidden) closeEmbedded();
  exitFullscreen();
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
}

function toggleSound() {
  Sound.toggle();
  tellFrame({ type: 'sound', on: Sound.on });
}

const showBoard = () => go('board');

function openGuide() {
  go('guide');
  guideBody.scrollTop = 0;
  guideBody.focus();
}
function closeGuide() {
  go('settings');
  canvas.focus();
}
function updateGuide(presses) {
  for (const p of presses) {
    const esp = p.device === 'esp32';
    if (p.action === 'b' || p.action === 'menu' || (p.action === 'a' && p.device !== 'pointer')) return closeGuide();
    if (p.action === 'up') guideBody.scrollBy(0, -90);
    else if (p.action === 'down') {
      // one button: tap pages down, and wraps to the top at the end
      const end = guideBody.scrollTop + guideBody.clientHeight >= guideBody.scrollHeight - 2;
      if (esp && end) guideBody.scrollTop = 0;
      else guideBody.scrollBy(0, esp ? guideBody.clientHeight * 0.8 : 90);
    }
  }
}

function listRows() {
  if (state.screen === 'settings') {
    return [
      { label: 'ESP32 setup', run: openGuide },
      { label: 'Back', run: toMenu },
    ];
  }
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
  const count = MENU.length, scores = GAMES.length, user = scores + 1, settings = scores + 2, sound = scores + 3;
  for (const p of presses) {
    let pick = -1;
    if (p.device === 'pointer') {
      pick = MENU.findIndex((b) => inside(p, b));
      if (pick >= 0) state.choice = pick;
    } else if (p.action === 'left' || p.action === 'right') {
      const dir = p.action === 'right' ? 1 : -1;
      if (state.choice < scores) state.choice = (state.choice + dir + scores) % scores;
      else {
        const n = count - scores, b = state.choice - scores;
        state.choice = scores + (b + dir + n) % n;
      }
    } else if (p.action === 'up' || p.action === 'down') {
      // the ESP32 only has "tap = next", so it steps through everything
      if (p.device === 'esp32') state.choice = (state.choice + 1) % count;
      else if (state.choice < 5) state.choice = 5 + Math.min(3, state.choice);       // top row (5) -> bottom row (4)
      else if (state.choice < scores) state.choice = state.choice - 5;                // bottom row (4) -> top row (5)
      else state.choice = 5 + Math.min(3, state.choice - scores);                     // buttons -> bottom row
    } else if (p.action === 'a') pick = state.choice;
    if (p.action === 'left' || p.action === 'right' || p.action === 'up' || p.action === 'down') Sound.move();
    if (pick === sound) toggleSound();
    else if (pick >= 0) {
      Sound.select();
      if (pick < scores) start(GAMES[pick]);
      else if (pick === scores) showBoard();
      else if (pick === settings) go('settings');
      else checkIn(toMenu);
      return;
    }
  }
}

function updateBoard(presses) {
  if (presses.some((p) => p.action === 'a' || p.action === 'b' || p.action === 'menu' || p.device === 'esp32')) toMenu();
}

// ------------------------------------------------------------ drawing
function drawList() {
  const titles = { pause: 'PAUSED', over: 'GAME OVER', settings: 'SETTINGS' };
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

// one table: each player's best in every game, and the total
function drawBoard() {
  text(ctx, 'HIGH SCORES', W / 2, 46, 38, COLORS.accent);
  // seven games (four arcade + three Spray Wall) plus the total
  const columns = [['Quick', 392], ['Hop', 448], ['Nova', 506], ['Chomp', 574], ['Circle', 640], ['Whack', 710], ['Pong', 776], ['Total', 900]];
  text(ctx, 'Player', 42, 94, 14, COLORS.dim, 'left');
  text(ctx, 'ID', 152, 94, 14, COLORS.dim, 'left');
  columns.forEach(([label, x]) => text(ctx, label, x, 94, 14, COLORS.cool, 'right'));
  const ids = ['quickdraw', 'lantern', 'nova', 'chomp', 'circle', 'whack', 'pong'];
  const rows = Scores.table().slice(0, 10);
  if (!rows.length) text(ctx, 'No scores yet. Play a game to set the first one.', W / 2, H / 2, 22, COLORS.dim);
  rows.forEach((row, i) => {
    const y = 128 + i * 34;
    text(ctx, `${i + 1}.`, 32, y, 17, COLORS.dim, 'right');
    text(ctx, row.name, 42, y, 16, COLORS.text, 'left');
    text(ctx, row.id, 152, y, 14, COLORS.dim, 'left');
    ids.forEach((id, g) => {
      text(ctx, String(row.best[id] ?? '-'), columns[g][1], y, 15, COLORS.text, 'right');
    });
    text(ctx, String(row.total), columns[7][1], y, 18, COLORS.accent, 'right');
  });
  text(ctx, 'Each game is worth up to 1000 (max 7000).  Select, Back or the ESP32 button: main menu', W / 2, H - 22, 16, COLORS.dim);
}

function frame(dt) {
  let presses = Input.poll();
  state.lock -= dt;

  // sound: the corner icon or M, on any screen except while playing or typing a name
  if (!playing() && state.screen !== 'pilot') {
    const icon = MENU[MENU.length - 1];
    const muting = (p) => p.char === 'M' || (p.device === 'pointer' && state.screen !== 'menu' && inside(p, icon));
    if (presses.some(muting)) toggleSound();
    presses = presses.filter((p) => !muting(p));
  }

  if (playing()) {
    // embedded pages keep Circle for themselves, so only "menu" pauses them
    const asks = (p) => p.action === 'menu' || (state.screen === 'game' && (p.action === 'b' || p.char === 'P'));
    if (presses.some(asks)) pause();
    // a long ESP32 hold freezes the game, so there is time to reach the menu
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

  drawSpace(ctx);
  if (state.screen === 'game') {
    state.game.draw(ctx);
    if (Input.holdProgress() > 0.4) text(ctx, 'Keep holding for the menu...', W / 2, H - 30, 18, COLORS.accent);
  } else if (state.screen === 'menu') drawMenu(ctx, state.choice);
  else if (state.screen === 'pilot') Pilot.draw(ctx);
  else if (state.screen === 'board') drawBoard();
  else if (LISTS.includes(state.screen)) drawList();
  if (!playing()) drawSoundIcon(ctx, state.screen === 'menu' && state.choice === MENU.length - 1);
}

// ------------------------------------------------------------ page controls
document.getElementById('guide-close').addEventListener('click', closeGuide);
document.getElementById('connect').addEventListener('click', (e) => {
  e.target.blur();
  canvas.focus();
  Input.connectESP();
});
document.getElementById('menubtn').addEventListener('click', (e) => {
  e.target.blur();
  canvas.focus();
  if (playing()) pause();
  else if (state.screen === 'pause') resume();
  else if (state.screen !== 'menu') toMenu();
});
canvas.addEventListener('pointerdown', (e) => {
  const box = canvas.getBoundingClientRect();
  canvas.focus();
  Input.pointerDown((e.clientX - box.left) * W / box.width, (e.clientY - box.top) * H / box.height);
});
addEventListener('visibilitychange', () => { if (document.hidden && playing()) pause(); });

let last = performance.now();
function loop(now) {
  frame(Math.min((now - last) / 1000, 0.05));   // cap so a hidden tab cannot jump the game
  last = now;
  requestAnimationFrame(loop);
}
canvas.focus();
requestAnimationFrame(loop);   // always open on the main menu; start() asks for the pilot
