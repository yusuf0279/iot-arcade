// One input layer for keyboard, controller, mouse/touch and the ESP32 (joystick, gyro, button).
// Everything becomes actions: up, down, left, right, a (select / flap / fire), b (back).
const Input = (() => {
  const KEYS = {
    ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
    ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
    Space: 'a', Enter: 'a', Escape: 'b', Backspace: 'b', Tab: '',
  };
  // Standard gamepad layout: 0 Cross, 1 Circle, 8 Share, 9 Options, 12-15 D-pad
  const PAD = { 0: 'a', 1: 'b', 8: 'menu', 9: 'menu', 12: 'up', 13: 'down', 14: 'left', 15: 'right' };
  const HOLD_MS = 600;
  const MENU_HOLD_MS = 3000;   // ESP32: keep holding during a game to open the menu
  const UUID = {
    service: '6e400001-b5a3-f393-e0a9-e50e24dcca9e',
    rx: '6e400002-b5a3-f393-e0a9-e50e24dcca9e',
    tx: '6e400003-b5a3-f393-e0a9-e50e24dcca9e',
  };
  // Spray Wall firmware (single-button sketch) uses its own BLE service
  const SPRAY = {
    service: '4fafc201-1fb5-459e-8fcc-c5c9c331914b',
    trigger: 'beb5483e-36e1-4688-b7f5-ea07361b26a8',
  };

  let queue = [];
  const keys = new Set();
  let padHeld = new Set();
  let pointer = false;
  let espDownAt = 0;       // when the ESP32 button went down, 0 if up
  let espUsed = false;     // this press has already done something
  let espMenu = false;     // this press has already opened the menu
  let stickDir = { x: 0, y: 0 };
  let rx = null;
  let writing = Promise.resolve();

  const api = {
    mode: 'menu',          // 'menu': tap = next, hold = select. 'game': press = a
    device: 'keyboard',    // last device used
    esp: false,            // ESP32 connected
    onStatus: () => {},
    onButton: () => {},    // raw ESP32 press (true) and release (false)
    onSpray: () => {},     // Spray Wall ESP32 trigger (true = spraying)
    spray: false,          // connected device is the Spray Wall button sketch
    sprayDown: false,      // spray trigger currently held
    stick: false,          // the ESP32 has a joystick or gyro
    axes: { x: 0, y: 0 },  // where it points, -1..1
    onAxes: () => {},
    onFlick: () => {},
  };

  // Pushing the stick or tilting acts like the D-pad, once per push
  function onStick(x, y) {
    api.axes = { x, y };
    api.onAxes(api.axes);
    for (const [axis, value, low, high] of [['x', x, 'left', 'right'], ['y', y, 'up', 'down']]) {
      const size = Math.abs(value);
      const dir = size > 0.6 ? Math.sign(value) : size < 0.35 ? 0 : stickDir[axis];
      if (dir && dir !== stickDir[axis]) push(dir < 0 ? low : high, 'stick');
      stickDir[axis] = dir;
    }
  }

  function push(action, device, extra = {}) {
    api.device = device;
    queue.push({ action, device, ...extra });
  }

  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target.tagName === 'BUTTON' && (e.code === 'Space' || e.code === 'Enter')) return;
    const action = KEYS[e.code];
    const char = /^[a-z0-9]$/i.test(e.key) ? e.key.toUpperCase() : '';
    const tab = e.code === 'Tab' && api.mode === 'menu' && e.target.tagName === 'CANVAS';
    if (!action && !char && !tab) return;
    if (tab) e.preventDefault();
    if (action) e.preventDefault();
    if (e.repeat) return;
    if (action) keys.add(e.code);
    push(action || '', 'keyboard', { char, key: e.code });
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => { keys.clear(); pointer = false; });
  addEventListener('pointerup', () => { pointer = false; });
  addEventListener('pointercancel', () => { pointer = false; });
  addEventListener('gamepadconnected', (e) => api.onStatus(`Controller connected: ${e.gamepad.id}`));
  addEventListener('gamepaddisconnected', () => api.onStatus('Controller disconnected.'));

  api.pointerDown = (x, y) => { pointer = true; push('a', 'pointer', { x, y }); };

  function pollPads() {
    const now = new Set();
    for (const pad of navigator.getGamepads ? navigator.getGamepads() : []) {
      if (!pad) continue;
      for (const [i, action] of Object.entries(PAD)) if (pad.buttons[i]?.pressed) now.add(action);
      if (pad.axes[0] < -0.5) now.add('left');
      if (pad.axes[0] > 0.5) now.add('right');
      if (pad.axes[1] < -0.5) now.add('up');
      if (pad.axes[1] > 0.5) now.add('down');
    }
    for (const action of now) if (!padHeld.has(action)) push(action, 'controller');
    padHeld = now;
  }

  // Lines sent by the ESP32 sketch
  function onLine(line) {
    if (line === 'BTN DOWN' || line === 'BTN UP') api.onButton(line === 'BTN DOWN');
    const device = api.stick ? 'stick' : 'esp32';
    if (line === 'STICK') {
      api.stick = true;
      api.onStatus('ESP32 connected. Joystick or tilt to move, click to select.');
    } else if (line.startsWith('AX ')) {
      const [x, y] = line.slice(3).split(' ').map((n) => Number(n) / 100);
      onStick(x || 0, y || 0);
    } else if (line === 'FLICK') {
      api.onFlick();
      if (api.mode === 'game') push('a', 'stick');   // ignored in menus, too easy to do by accident
    } else if (line === 'BTN DOWN') {
      espDownAt = performance.now();
      espMenu = false;
      // with a stick to move around, a click selects at once
      espUsed = api.stick || api.mode === 'game';
      if (espUsed) push('a', device);
      api.device = device;
    } else if (line === 'BTN UP') {
      if (espDownAt && !espUsed && api.mode === 'menu') push('down', 'esp32');
      espDownAt = 0;
    } else if (line.startsWith('HIT ')) {
      // the armed press: reaction time measured on the chip
      espDownAt = performance.now();
      espUsed = true;
      push('a', device, { ms: Number(line.slice(4)) });
    }
  }

  api.send = (cmd) => {
    if (!api.esp || !rx) return;
    const data = new TextEncoder().encode(cmd + '\n');
    writing = writing.then(() => rx.writeValueWithoutResponse(data)).catch(() => {});
  };

  api.connectESP = async () => {
    if (!navigator.bluetooth) {
      api.onStatus('This browser has no Web Bluetooth. Use Chrome or Edge on a laptop or Android.');
      return;
    }
    try {
      api.onStatus('Choose "esp32game" (joystick/gyro) or "IoT-SprayCan" (spray button) in the list.');
      const device = await navigator.bluetooth.requestDevice({
        filters: [{ name: 'esp32game' }, { name: 'IoT-SprayCan' }],
        optionalServices: [UUID.service, SPRAY.service],
      });
      api.onStatus('Connecting...');
      const server = await device.gatt.connect();

      // Spray Wall single-button sketch: one characteristic, '1' = held, '0' = released
      if (device.name === 'IoT-SprayCan') {
        const service = await server.getPrimaryService(SPRAY.service);
        const trig = await service.getCharacteristic(SPRAY.trigger);
        trig.addEventListener('characteristicvaluechanged', (e) => {
          const dv = e.target.value;
          if (!dv || dv.byteLength < 1) return;
          const b = dv.getUint8(0);
          api.sprayDown = b === 49 || b === 1;
          api.device = 'spray';
          api.onSpray(api.sprayDown);
        });
        await trig.startNotifications();
        device.addEventListener('gattserverdisconnected', () => {
          api.esp = false;
          api.spray = false;
          api.sprayDown = false;
          api.onSpray(false);
          api.onStatus('ESP32 Spray disconnected. Press Connect ESP32 to reconnect.');
        }, { once: true });
        api.esp = true;
        api.spray = true;
        api.stick = false;
        api.onStatus('ESP32 Spray connected (IoT-SprayCan). Button = spray trigger.');
        return;
      }

      const service = await server.getPrimaryService(UUID.service);
      rx = await service.getCharacteristic(UUID.rx);
      const tx = await service.getCharacteristic(UUID.tx);
      let buffer = '';
      tx.addEventListener('characteristicvaluechanged', (e) => {
        buffer += new TextDecoder().decode(e.target.value);
        const lines = buffer.split('\n');
        buffer = lines.pop();
        lines.forEach((l) => onLine(l.trim()));
      });
      await tx.startNotifications();
      device.addEventListener('gattserverdisconnected', () => {
        api.esp = false;
        api.spray = false;
        api.stick = false;
        espDownAt = 0;
        onStick(0, 0);
        api.onStatus('ESP32 disconnected. Press Connect ESP32 to reconnect.');
      }, { once: true });
      api.esp = true;
      api.spray = false;
      api.send('HELLO');
      api.send('SENSORS');
      api.send('MODE menu');
      api.onStatus('ESP32 connected. Connect once — selecting any game switches modes automatically.');
    } catch (err) {
      api.onStatus(`Could not connect to the ESP32 (${err.message}). Check it is on and try again.`);
    }
  };

  api.setMode = (mode) => {
    if (mode !== api.mode) espUsed = true;   // a press that started elsewhere does nothing
    api.mode = mode;
  };

  // Call once per frame: returns the new presses
  api.poll = () => {
    pollPads();
    if (api.mode === 'menu' && espDownAt && !espUsed && performance.now() - espDownAt >= HOLD_MS) {
      espUsed = true;
      push('a', 'esp32');
    }
    if (api.holdProgress() >= 1 && !espMenu) {
      espMenu = true;
      espUsed = true;
      push('menu', 'esp32');
    }
    const out = queue;
    queue = [];
    return out;
  };

  // 0..1 while the ESP32 button is held during a game
  api.holdProgress = () =>
    (api.mode === 'game' && espDownAt && !espMenu ? Math.min(1, (performance.now() - espDownAt) / MENU_HOLD_MS) : 0);

  api.held = (action) =>
    padHeld.has(action) || [...keys].some((k) => KEYS[k] === action) ||
    (action === 'a' && (pointer || espDownAt > 0));

  return api;
})();
