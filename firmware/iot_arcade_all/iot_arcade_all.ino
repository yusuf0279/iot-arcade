/*
 * AUS IoT Club — Unified ESP32 Arcade Firmware (ALL games, ONE BLE connection)
 * ===========================================================================
 * Works with https://iot.openexplorer.xyz — connect ONCE as "esp32game".
 * Whenever you select a game on the website, the site automatically sends:
 *   MODE menu | quickdraw | lantern | nova | chomp | spraywall | circle | whack | pong | gallery
 * so the ESP32 always knows which game is active.
 *
 * Supported hardware (auto-detected — use as little or as much as you have):
 *   1. Minimal (zero wiring): built-in BOOT button (GPIO0 on classic / GPIO9 on C3)
 *      + built-in LED (GPIO2 on classic / GPIO8 active-LOW on C3).
 *   2. Recommended (no camera needed for ANY game!):
 *        - KY-023 joystick -> 3V3, GND, VRx, VRy, SW
 *        - MPU6050 gyro    -> 3V3, GND, SDA, SCL (optional, tilt + flick)
 *   3. Optional Spray extras:
 *        - External spray button -> GPIO26 to GND (classic) — works alongside SW/BOOT
 *        - External red tracking LED -> GPIO25 (+ resistor to GND, classic) for webcam mode
 *
 * Pinout:
 *   Classic ESP32 DevKit:
 *     LED_PIN=2  EXT_LED_PIN=25  BTN_PIN=32 (joy SW)  ALT_BTN_PIN=26  BOOT_PIN=0
 *     JOY_X_PIN=34  JOY_Y_PIN=35  SDA_PIN=21  SCL_PIN=22
 *   ESP32-C3 SuperMini:
 *     LED_PIN=8 (active LOW)  EXT_LED_PIN=-1  BTN_PIN=3 (joy SW)  ALT_BTN_PIN=-1  BOOT_PIN=9
 *     JOY_X_PIN=0  JOY_Y_PIN=1  SDA_PIN=5  SCL_PIN=6
 *
 * Commands from website (newline-delimited over BLE Nordic UART):
 *   HELLO           -> HELLO esp32game
 *   PING            -> PONG
 *   STATUS          -> STATUS mode=<m> stick=<0|1> gyro=<0|1> led=<0|1>
 *   SENSORS         -> calibrates stick/gyro, replies STICK (or ERR no joystick or gyro)
 *   MODE <name>     -> sets active game mode, replies MODE <name>
 *   GO              -> arms Quickdraw on-chip reaction timer (LED ON)
 *   RESET           -> disarms Quickdraw (LED OFF)
 *   LED ON|OFF|TOGGLE -> manual LED control
 *
 * Events sent to website:
 *   BTN DOWN / BTN UP    -> press/release (menu nav, hop, pulse, spray/hit/paddle trigger)
 *   HIT <ms>             -> Quickdraw reaction time measured on-chip
 *   AX <x> <y>           -> -100..100 joystick or tilt axes (powers Chomp, Nova, Spray cursor)
 *   FLICK                -> sharp gyro flick (hop, pulse, draw)
 *
 * Arduino IDE:
 *   - Board: "ESP32 Dev Module" (or "ESP32C3 Dev Module" with USB CDC On Boot)
 *   - Core: esp32 by Espressif Systems (no extra libraries needed)
 *   - Do NOT pair in OS Bluetooth settings — connect via the website's "Connect ESP32" button
 *     in Chrome or Edge.
 */

#include <BLEDevice.h>
#include <BLEServer.h>
#include <BLEUtils.h>
#include <BLE2902.h>
#include <Wire.h>

#define DEVICE_NAME   "esp32game"
#define SERVICE_UUID  "6E400001-B5A3-F393-E0A9-E50E24DCCA9E"
#define RX_UUID       "6E400002-B5A3-F393-E0A9-E50E24DCCA9E"  // laptop -> ESP32
#define TX_UUID       "6E400003-B5A3-F393-E0A9-E50E24DCCA9E"  // ESP32 -> laptop

// Pins selected automatically from the board chosen in Arduino IDE
#if CONFIG_IDF_TARGET_ESP32C3
const int  LED_PIN        = 8;
const bool LED_ACTIVE_LOW = true;
const int  EXT_LED_PIN    = -1;    // set a GPIO if you wire an external tracking LED
const int  BTN_PIN        = 3;     // joystick SW
const int  ALT_BTN_PIN    = -1;    // optional external arcade button
const int  BOOT_PIN       = 9;     // built-in BOOT button fallback
const int  JOY_X_PIN      = 0;     // joystick VRx
const int  JOY_Y_PIN      = 1;     // joystick VRy
const int  SDA_PIN        = 5;     // gyro SDA
const int  SCL_PIN        = 6;     // gyro SCL
#else
const int  LED_PIN        = 2;     // built-in blue LED
const bool LED_ACTIVE_LOW = false;
const int  EXT_LED_PIN    = 25;    // optional external red LED (+ resistor -> GND)
const int  BTN_PIN        = 32;    // joystick SW
const int  ALT_BTN_PIN    = 26;    // optional external arcade/spray button -> GND
const int  BOOT_PIN       = 0;     // built-in BOOT button fallback (avoid holding at reset)
const int  JOY_X_PIN      = 34;    // joystick VRx
const int  JOY_Y_PIN      = 35;    // joystick VRy
const int  SDA_PIN        = 21;    // gyro SDA
const int  SCL_PIN        = 22;    // gyro SCL
#endif

// Gyro tuning — flip if tilting moves the wrong way
const int   GYRO_ADDR   = 0x68;
const float TILT_FULL   = 30.0f;   // degrees of tilt for full speed
const bool  TILT_FLIP_X = false;
const bool  TILT_FLIP_Y = false;
const bool  TILT_SWAP   = false;
const float FLICK_DPS   = 220.0f;  // deg/s threshold for flick

// ---------------------------------------------------------------- state
BLECharacteristic* txChar = nullptr;
QueueHandle_t rxQueue;
volatile bool connected = false;
volatile bool dropped = false;

String line;
String currentMode = "menu";

bool ledState = false;
bool armed = false;
unsigned long armedAt = 0;

bool lastBtnPressed = false;
unsigned long lastBtnChange = 0;
unsigned long lastBlinkMs = 0;
bool blinkState = false;
unsigned long flashUntil = 0;

bool streaming = false;
bool hasStick = false, hasGyro = false;
int midX = 2048, midY = 2048;
float zeroX = 0, zeroY = 0;
int sentX = 0, sentY = 0;
unsigned long lastSample = 0, lastSent = 0, lastFlick = 0;

// ---------------------------------------------------------------- helpers
void writeLed(bool on) {
  ledState = on;
  digitalWrite(LED_PIN, (on ^ LED_ACTIVE_LOW) ? HIGH : LOW);
  if (EXT_LED_PIN >= 0) digitalWrite(EXT_LED_PIN, on ? HIGH : LOW);
}

void send(const String& s) {
  if (connected && txChar) {
    String out = s + "\n";
    for (unsigned int i = 0; i < out.length(); i += 20) {
      String part = out.substring(i, i + 20);
      txChar->setValue((uint8_t*)part.c_str(), part.length());
      txChar->notify();
    }
  }
  Serial.println("-> " + s);
}

bool isSprayMode() {
  return currentMode == "spraywall" || currentMode == "circle" ||
         currentMode == "whack" || currentMode == "pong";
}

bool readAnyButton() {
  if (BTN_PIN >= 0 && digitalRead(BTN_PIN) == LOW) return true;
  if (ALT_BTN_PIN >= 0 && digitalRead(ALT_BTN_PIN) == LOW) return true;
  if (BOOT_PIN >= 0 && digitalRead(BOOT_PIN) == LOW) return true;
  return false;
}

void updateStatusLed(unsigned long now) {
  if (!connected) {
    if (now - lastBlinkMs >= 450) {
      lastBlinkMs = now;
      blinkState = !blinkState;
      writeLed(blinkState);
    }
    return;
  }
  if (currentMode == "quickdraw") {
    // Quickdraw: LED is strictly the DRAW signal controlled by GO / HIT / RESET
    return;
  }
  if (isSprayMode()) {
    // Spray games: LED lights up while holding the button (also works as webcam LED)
    writeLed(lastBtnPressed);
    return;
  }
  if (now < flashUntil) {
    writeLed(false);
    return;
  }
  writeLed(true);
}

void hit() {
  armed = false;
  writeLed(false);
  send("HIT " + String(millis() - armedAt));
}

// ---------------------------------------------------------------- joystick & gyro
void writeGyro(uint8_t reg, uint8_t value) {
  Wire.beginTransmission(GYRO_ADDR);
  Wire.write(reg);
  Wire.write(value);
  Wire.endTransmission();
}

bool readGyro(int16_t* v) {
  Wire.beginTransmission(GYRO_ADDR);
  Wire.write(0x3B);
  if (Wire.endTransmission(false) != 0) return false;
  if (Wire.requestFrom((uint8_t)GYRO_ADDR, (uint8_t)14) != 14) return false;
  for (int i = 0; i < 7; i++) {
    int hi = Wire.read();
    v[i] = (int16_t)((hi << 8) | Wire.read());
  }
  return true;
}

void tiltAngles(const int16_t* v, float& x, float& y) {
  x = -atan2f(v[0], v[2]) * 180.0f / PI;
  y =  atan2f(v[1], v[2]) * 180.0f / PI;
}

void startSensors() {
  Wire.begin(SDA_PIN, SCL_PIN);
  Wire.setTimeOut(20);
  Wire.beginTransmission(GYRO_ADDR);
  hasGyro = (Wire.endTransmission() == 0);
  if (hasGyro) {
    writeGyro(0x6B, 0);     // wake up MPU6050
    writeGyro(0x1B, 0x08);  // 500 deg/s full scale
  }
  Serial.println(hasGyro ? "[SENSOR] MPU6050 gyro found" : "[SENSOR] No gyro (stick/button only)");
}

void calibrate() {
  midX = analogRead(JOY_X_PIN);
  midY = analogRead(JOY_Y_PIN);
  // A KY-023 at rest reads near middle; floating pins sit near 0 or 4095
  hasStick = (midX > 1000 && midX < 3100 && midY > 1000 && midY < 3100);
  int16_t v[7];
  if (hasGyro && readGyro(v)) tiltAngles(v, zeroX, zeroY);
  sentX = sentY = 0;
  Serial.printf("[SENSOR] calibrate: stick=%d (%d,%d) gyro=%d\n", hasStick, midX, midY, hasGyro);
}

int shape(float value) {
  int n = constrain((int)(value * 100), -100, 100);
  return abs(n) < 12 ? 0 : n;
}

void pollSensors(unsigned long now) {
  if (!streaming || now - lastSample < 20) return;
  lastSample = now;
  int x = 0, y = 0;
  if (hasStick) {
    x = shape((analogRead(JOY_X_PIN) - midX) / 1700.0f);
    y = shape((analogRead(JOY_Y_PIN) - midY) / 1700.0f);
  }
  int16_t v[7];
  if (hasGyro && readGyro(v)) {
    float ax, ay;
    tiltAngles(v, ax, ay);
    ax = (ax - zeroX) / TILT_FULL;
    ay = (ay - zeroY) / TILT_FULL;
    if (TILT_SWAP) { float t = ax; ax = ay; ay = t; }
    int tx = shape(TILT_FLIP_X ? -ax : ax);
    int ty = shape(TILT_FLIP_Y ? -ay : ay);
    if (abs(tx) > abs(x)) x = tx;
    if (abs(ty) > abs(y)) y = ty;

    float gx = v[4] / 65.5f, gy = v[5] / 65.5f, gz = v[6] / 65.5f;
    if (sqrtf(gx * gx + gy * gy + gz * gz) > FLICK_DPS && now - lastFlick > 400) {
      lastFlick = now;
      if (armed) hit();
      else send("FLICK");
    }
  }
  bool moved = abs(x - sentX) >= 5 || abs(y - sentY) >= 5 || ((!x && !y) && (sentX || sentY));
  if (moved && now - lastSent >= 50) {
    lastSent = now;
    sentX = x;
    sentY = y;
    send("AX " + String(x) + " " + String(y));
  }
}

// ---------------------------------------------------------------- commands
void setMode(String mode) {
  mode.trim();
  mode.toLowerCase();
  if (!mode.length()) mode = "menu";
  currentMode = mode;
  armed = false;
  if (currentMode == "quickdraw") writeLed(false);
  else if (isSprayMode()) writeLed(lastBtnPressed);
  else writeLed(connected);
  Serial.println("[MODE] " + currentMode);
  send("MODE " + currentMode);
}

void handle(String cmd) {
  cmd.trim();
  if (!cmd.length()) return;
  Serial.println("<- " + cmd);
  String upper = cmd;
  upper.toUpperCase();

  if (upper == "PING") send("PONG");
  else if (upper == "HELLO") {
    armed = false;
    setMode("menu");
    send("HELLO esp32game");
  } else if (upper == "SENSORS") {
    calibrate();
    streaming = hasStick || hasGyro;
    send(streaming ? "STICK" : "ERR no joystick or gyro");
  } else if (upper.startsWith("MODE ")) {
    setMode(cmd.substring(5));
  } else if (upper == "STATUS") {
    send("STATUS mode=" + currentMode + " stick=" + String(hasStick) +
         " gyro=" + String(hasGyro) + " led=" + String(ledState));
  } else if (upper == "LED ON") {
    writeLed(true);
    send("OK");
  } else if (upper == "LED OFF") {
    writeLed(false);
    send("OK");
  } else if (upper == "LED TOGGLE") {
    writeLed(!ledState);
    send("OK");
  } else if (upper == "GO") {
    writeLed(true);
    armed = true;
    armedAt = millis();
  } else if (upper == "RESET") {
    armed = false;
    if (currentMode == "quickdraw") writeLed(false);
    send("OK");
  } else {
    send("ERR unknown " + upper);
  }
}

void readChar(char ch) {
  if (ch == '\n') { handle(line); line = ""; }
  else if (ch != '\r' && line.length() < 120) line += ch;
}

// ---------------------------------------------------------------- BLE
class ServerEvents : public BLEServerCallbacks {
  void onConnect(BLEServer*) override { connected = true; }
  void onDisconnect(BLEServer*) override { connected = false; dropped = true; }
};

class RxEvents : public BLECharacteristicCallbacks {
  void onWrite(BLECharacteristic* c) override {
    String v = c->getValue();
    for (unsigned int i = 0; i < v.length(); i++) {
      char ch = v[i];
      xQueueSend(rxQueue, &ch, 0);
    }
  }
};

void startLink() {
  rxQueue = xQueueCreate(256, sizeof(char));
  BLEDevice::init(DEVICE_NAME);
  BLEServer* bleServer = BLEDevice::createServer();
  bleServer->setCallbacks(new ServerEvents());
  BLEService* service = bleServer->createService(SERVICE_UUID);
  txChar = service->createCharacteristic(TX_UUID, BLECharacteristic::PROPERTY_NOTIFY);
#if defined(CONFIG_BLUEDROID_ENABLED)
  txChar->addDescriptor(new BLE2902());
#endif
  BLECharacteristic* rxChar = service->createCharacteristic(
      RX_UUID, BLECharacteristic::PROPERTY_WRITE | BLECharacteristic::PROPERTY_WRITE_NR);
  rxChar->setCallbacks(new RxEvents());
  service->start();

  BLEAdvertising* adv = BLEDevice::getAdvertising();
  adv->addServiceUUID(SERVICE_UUID);
  adv->setScanResponse(true);
  BLEDevice::startAdvertising();
  Serial.println("[BLE] Ready as esp32game (unified firmware for all arcade games)");
}

void pollLink() {
  if (dropped) {
    dropped = false;
    armed = false;
    streaming = false;
    currentMode = "menu";
    line = "";
    writeLed(false);
    BLEDevice::startAdvertising();
  }
  char ch;
  while (xQueueReceive(rxQueue, &ch, 0) == pdTRUE) readChar(ch);
}

// ---------------------------------------------------------------- main
void setup() {
  Serial.begin(115200);
  pinMode(LED_PIN, OUTPUT);
  if (EXT_LED_PIN >= 0) pinMode(EXT_LED_PIN, OUTPUT);
  if (BTN_PIN >= 0) pinMode(BTN_PIN, INPUT_PULLUP);
  if (ALT_BTN_PIN >= 0) pinMode(ALT_BTN_PIN, INPUT_PULLUP);
  if (BOOT_PIN >= 0) pinMode(BOOT_PIN, INPUT_PULLUP);
  writeLed(false);
  startSensors();
  startLink();
}

void loop() {
  unsigned long now = millis();
  pollLink();
  pollSensors(now);

  bool pressed = readAnyButton();
  if (pressed != lastBtnPressed && now - lastBtnChange > 25) {
    lastBtnChange = now;
    lastBtnPressed = pressed;
    if (pressed && armed) {
      hit();
    } else {
      if (pressed && !isSprayMode() && currentMode != "quickdraw") flashUntil = now + 70;
      send(pressed ? "BTN DOWN" : "BTN UP");
    }
  }

  updateStatusLed(now);
}
