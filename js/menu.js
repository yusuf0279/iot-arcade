// Full-viewport HTML arcade cabinet grid with crisp pixel-art sprites.
const PALETTE = {
  y: '#ffd23f', o: '#ff8c32', w: '#ffffff', c: '#4fe3ff', b: '#3a6df0',
  p: '#a77bff', g: '#8b93ad', r: '#ff4d6d', n: '#b9845a', d: '#7a5134',
  k: '#20140c', e: '#3fbf5a', f: '#1f7a3a', l: '#c9f27a',
};

const SPRITES = {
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
};
// croc chasing the capybara
SPRITES.chomp = CHOMP_ART.croc(false).map((row, i) => row + '..' + CHOMP_ART.capy(true, false)[i]);

function sprite(ctx, rows, cx, cy, px) {
  const left = cx - (rows[0].length * px) / 2, top = cy - (rows.length * px) / 2;
  rows.forEach((row, r) => [...row].forEach((ch, c) => {
    if (ch === '.') return;
    ctx.fillStyle = PALETTE[ch];
    ctx.fillRect(left + c * px, top + r * px, px + 0.5, px + 0.5);
  }));
}

const NEON = {
  quickdraw: COLORS.accent,
  lantern: COLORS.good,
  nova: COLORS.cool,
  chomp: '#ff7ad9',
  spraywall: '#7dffb0',
  circle: '#4fe3ff',
  whack: '#ffb238',
  pong: '#ff8c32',
};

const GENRE = {
  quickdraw: 'REACTION',
  lantern: 'FLYING',
  nova: 'SPACE COMBAT',
  chomp: 'MAZE CHASE',
  spraywall: 'FREE PAINT',
  circle: 'ACCURACY',
  whack: 'REFLEX',
  pong: 'ARCADE VS CPU',
};

const MenuUI = (() => {
  const grid = document.getElementById('cabinet-grid');
  let cards = [];

  function hiText(gameId) {
    const best = Scores.top(gameId);
    return best ? `HI  ${best.name.slice(0, 10)}  ${best.best[gameId]}` : 'HI  ------';
  }

  function renderSpriteCanvas(rows) {
    const c = document.createElement('canvas');
    const px = 6;
    c.width = rows[0].length * px;
    c.height = rows.length * px;
    c.className = 'cab-sprite';
    const cx = c.getContext('2d');
    sprite(cx, rows, c.width / 2, c.height / 2, px);
    return c;
  }

  function build(onPick) {
    grid.innerHTML = '';
    cards = GAMES.map((game, i) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cab';
      btn.setAttribute('role', 'listitem');
      btn.style.setProperty('--neon', NEON[game.id] || COLORS.cool);

      const marquee = document.createElement('div');
      marquee.className = 'cab-marquee';
      marquee.textContent = game.name;

      const crt = document.createElement('div');
      crt.className = 'cab-crt';
      crt.appendChild(renderSpriteCanvas(SPRITES[game.id]));
      const genre = document.createElement('div');
      genre.className = 'cab-genre';
      genre.textContent = GENRE[game.id] || '';
      crt.appendChild(genre);

      const deck = document.createElement('div');
      deck.className = 'cab-deck';
      deck.innerHTML = '<span class="cab-joy"></span><span class="cab-btns"><i></i><i></i></span>';

      const hi = document.createElement('div');
      hi.className = 'cab-hi';
      hi.textContent = hiText(game.id);

      btn.append(marquee, crt, deck, hi);
      btn.addEventListener('pointerenter', () => setSelected(i));
      btn.addEventListener('click', () => onPick(game, i));
      grid.appendChild(btn);
      return { btn, hi, game };
    });
    setSelected(0);
  }

  function setSelected(idx) {
    cards.forEach((c, i) => c.btn.classList.toggle('selected', i === idx));
  }

  function refreshScores() {
    cards.forEach((c) => { c.hi.textContent = hiText(c.game.id); });
  }

  return { build, setSelected, refreshScores };
})();
