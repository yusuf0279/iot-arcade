// One scoring scale for every game: each is worth up to 1000 points.
// A player's total is their best score in all seven games (Quickdraw, Capy Hop, Nova Squadron,
// Capy Chomp, plus the Spray Wall games Circle, Whack and Pong) — max 7000.
const Scores = (() => {
  const KEY = 'iot-arcade-scores';
  const NOVA_KEY = 'novaSquadron.board.v2';   // Nova Squadron keeps its own list of runs
  const GAME_IDS = ['quickdraw', 'lantern', 'nova', 'chomp', 'circle', 'whack', 'pong'];

  // raw result -> points. Change these to make a game harder or easier to max out.
  const RULES = {
    quickdraw: (ms) => (650 - ms) * 2,       // 150 ms average or faster = 1000
    lantern: (reeds) => reeds * 40,          // 25 reeds = 1000
    nova: (score) => score / 10,             // 10,000 in Nova = 1000
    chomp: (score) => score / 5,             // 5,000 in Capy Chomp = 1000
    circle: (accuracy) => accuracy * 10,     // 100% circle accuracy = 1000
    whack: (hits) => hits * 50,              // 20 whacks = 1000
    pong: (pts) => pts,                      // win points (1000 - seconds*12 - conceded*60) = 1000 max
  };
  const points = (game, raw) => Math.round(Math.max(0, Math.min(1000, RULES[game](raw))));

  const read = (key, fallback) => {
    try {
      return JSON.parse(localStorage.getItem(key)) || fallback;
    } catch {
      return fallback;                        // storage blocked or damaged
    }
  };
  const write = (key, value) => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch { /* the score is not kept */ }
  };
  const runs = (game) => {
    const all = game === 'nova' ? read(NOVA_KEY, []) : read(KEY, {})[game];
    return Array.isArray(all) ? all : [];
  };

  // every player with their best points in each game, highest total first
  function table() {
    const players = new Map();
    for (const game of GAME_IDS) {
      for (const run of runs(game)) {
        const id = String(run.id || 'guest');
        const key = id.toLowerCase();
        const player = players.get(key) || { id, name: String(run.name), best: {}, total: 0 };
        player.best[game] = Math.max(player.best[game] || 0, points(game, Number(run.score) || 0));
        players.set(key, player);
      }
    }
    for (const p of players.values()) p.total = GAME_IDS.reduce((sum, g) => sum + (p.best[g] || 0), 0);
    return [...players.values()].sort((a, b) => b.total - a.total);
  }

  return {
    points,
    table,
    player: (id) => table().find((p) => p.id.toLowerCase() === String(id).toLowerCase()),
    // the best single player of one game, for the cabinet's HI line
    top(game) {
      const rows = table().filter((p) => p.best[game] !== undefined);
      return rows.sort((a, b) => b.best[game] - a.best[game])[0];
    },
    add(game, entry) {
      if (game === 'nova') return write(NOVA_KEY, [...runs('nova'), { ...entry, ts: Date.now() }].slice(-1000));
      const data = read(KEY, {});
      const same = (r) => String(r.id).toLowerCase() === entry.id.toLowerCase();
      const better = (a, b) => (points(game, a.score) >= points(game, b.score) ? a : b);
      const best = runs(game).filter(same).reduce(better, entry);
      data[game] = [...runs(game).filter((r) => !same(r)), best];
      write(KEY, data);
    },
  };
})();
