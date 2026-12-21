// Small beeps for the canvas games and menus. Nova Squadron has its own sounds.
const Sound = (() => {
  const KEY = 'iot-arcade-sound';
  let audio = null;
  let on = true;
  try { on = localStorage.getItem(KEY) !== 'off'; } catch { /* default on */ }

  // browsers only allow sound after a key press or click
  const unlock = () => {
    try {
      audio = audio || new AudioContext();
      if (audio.state === 'suspended') audio.resume();
    } catch { audio = null; }
  };
  addEventListener('keydown', unlock);
  addEventListener('pointerdown', unlock);

  function tone(from, to, dur, type = 'square', volume = 0.04) {
    if (!on || !audio) return;
    const t = audio.currentTime, osc = audio.createOscillator(), gain = audio.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(to, t + dur);
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain).connect(audio.destination);
    osc.start(t);
    osc.stop(t + dur);
  }

  return {
    get on() { return on; },
    toggle() {
      on = !on;
      try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* not kept */ }
      this.select();
    },
    move: () => tone(440, 440, 0.05),
    select: () => tone(660, 990, 0.1),
    hop: () => tone(300, 600, 0.09, 'triangle', 0.08),
    point: () => tone(880, 1320, 0.12),
    draw: () => tone(520, 520, 0.25, 'sawtooth', 0.07),
    bad: () => tone(220, 60, 0.35, 'sawtooth', 0.08),
    chomp: (n) => (n % 2 ? tone(330, 260, 0.05, 'square', 0.03) : tone(260, 330, 0.05, 'square', 0.03)),
    power: () => tone(200, 800, 0.3, 'sawtooth', 0.06),
    gulp: () => tone(300, 1200, 0.15, 'square', 0.06),
    die: () => tone(600, 50, 0.9, 'sawtooth', 0.08),
    clear: () => tone(500, 1500, 0.4),
  };
})();
