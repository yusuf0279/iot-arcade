#!/usr/bin/env python3
"""IoT Arcade + Spray Wall server with gallery and shared leaderboard APIs.

Serves the whole repository (arcade at /, Spray Wall at /spray/) and adds:
    POST /api/gallery    save a drawing {title, image: "data:image/png;base64,..."}
    GET  /api/gallery    list saved drawings, newest first
    POST /api/leaderboard  submit {game: circle|whack|pong, name, score, meta}
    GET  /api/leaderboard?game=...  top scores (omit game for all)
    GET  /spray/gallery (or /gallery)  gallery showcase page

Persistent data lives in DATA_DIR (default: this folder; in Docker: /data):
    gallery/<id>.png + gallery/index.json, leaderboards.json
"""
import argparse
import base64
import binascii
import json
import os
import re
import secrets
import threading
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.dirname(os.path.abspath(__file__))
SPRAY_DIR = os.path.join(ROOT, "spray")
DATA_DIR = os.environ.get("DATA_DIR") or ROOT
GALLERY_DIR = os.path.join(DATA_DIR, "gallery")
INDEX_FILE = os.path.join(GALLERY_DIR, "index.json")
LB_FILE = os.path.join(DATA_DIR, "leaderboards.json")
GALLERY_URL_PREFIX = "/spray/gallery/" if os.path.isdir(SPRAY_DIR) else "/gallery/"
GALLERY_PAGE = os.path.join(SPRAY_DIR, "gallery.html") if os.path.isdir(SPRAY_DIR) else os.path.join(ROOT, "gallery.html")

LB_GAMES = ("circle", "whack", "pong")
MAX_UPLOAD_BYTES = 15 * 1024 * 1024
MAX_TITLE_LEN = 40
PNG_MAGIC = b"\x89PNG\r\n\x1a\n"
DATA_URL_RE = re.compile(r"^data:image/png;base64,([A-Za-z0-9+/=\s]+)$")
_LOCK = threading.Lock()


def load_items():
    try:
        with open(INDEX_FILE, "r", encoding="utf-8") as fh:
            data = json.load(fh)
        if isinstance(data, list):
            return data
    except (OSError, ValueError):
        pass
    return []


def save_items(items):
    os.makedirs(GALLERY_DIR, exist_ok=True)
    tmp = INDEX_FILE + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(items, fh, indent=2)
    os.replace(tmp, INDEX_FILE)


def clean_text(raw, limit, fallback="Guest", allow_empty=False):
    if not isinstance(raw, str):
        raw = ""
    text = re.sub(r"[\x00-\x1f\x7f]+", " ", raw)
    text = re.sub(r"\s+", " ", text).strip()
    if not text:
        return "" if allow_empty else fallback
    return text[:limit]


def load_lb():
    try:
        with open(LB_FILE, "r", encoding="utf-8") as fh:
            data = json.load(fh)
        if isinstance(data, dict):
            return {g: data.get(g, []) if isinstance(data.get(g), list) else [] for g in LB_GAMES}
    except (OSError, ValueError):
        pass
    return {g: [] for g in LB_GAMES}


def save_lb(data):
    os.makedirs(DATA_DIR, exist_ok=True)
    tmp = LB_FILE + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(data, fh, indent=2)
    os.replace(tmp, LB_FILE)


class Handler(SimpleHTTPRequestHandler):
    server_version = "AusIotArcade/1.0"

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def end_headers(self):
        path = self.path.split("?", 1)[0]
        if path.startswith("/api/"):
            self.send_header("Cache-Control", "no-store")
        elif path.endswith(("/", ".html", ".js", ".css")) or path in ("/gallery", "/spray/gallery"):
            self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def _send_json(self, status, payload):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _serve_gallery_page(self):
        try:
            with open(GALLERY_PAGE, "rb") as fh:
                body = fh.read()
        except OSError:
            self.send_error(404, "gallery.html not found")
            return
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = self.path.split("?", 1)[0]
        if path == "/api/gallery":
            with _LOCK:
                items = load_items()
            items.sort(key=lambda it: it.get("created", 0), reverse=True)
            self._send_json(200, {"items": items})
            return
        if path == "/api/leaderboard":
            query = self.path.split("?", 1)[1] if "?" in self.path else ""
            params = {}
            for pair in query.split("&"):
                if "=" in pair:
                    k, v = pair.split("=", 1)
                    params[k] = v
            game = params.get("game", "")
            with _LOCK:
                data = load_lb()
            if game and game not in LB_GAMES:
                self._send_json(400, {"error": "Unknown game"})
                return
            games = [game] if game else list(LB_GAMES)
            payload = {}
            for g in games:
                rows = sorted(data.get(g, []), key=lambda it: (-float(it.get("score", 0)), it.get("ts", 0)))
                payload[g] = rows[:50]
            if game:
                self._send_json(200, {"game": game, "items": payload[game]})
            else:
                self._send_json(200, {"games": payload})
            return
        if path in ("/gallery", "/gallery/", "/spray/gallery", "/spray/gallery/"):
            self._serve_gallery_page()
            return
        if path.startswith(GALLERY_URL_PREFIX):
            name = path[len(GALLERY_URL_PREFIX):]
            if not re.fullmatch(r"[A-Za-z0-9._-]+\.png", name):
                self.send_error(404, "Not found")
                return
            file_path = os.path.join(GALLERY_DIR, name)
            if not os.path.isfile(file_path):
                self.send_error(404, "Not found")
                return
            try:
                with open(file_path, "rb") as fh:
                    body = fh.read()
            except OSError:
                self.send_error(404, "Not found")
                return
            self.send_response(200)
            self.send_header("Content-Type", "image/png")
            self.send_header("Cache-Control", "public, max-age=3600")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        if path in ("/gallery/index.json", "/spray/gallery/index.json") or path.startswith("/data/"):
            self.send_error(404, "Not found")
            return
        super().do_GET()

    def _handle_leaderboard_post(self, raw):
        try:
            payload = json.loads(raw.decode("utf-8"))
        except (ValueError, UnicodeDecodeError):
            self._send_json(400, {"error": "Invalid JSON"})
            return
        if not isinstance(payload, dict):
            self._send_json(400, {"error": "JSON body must be an object"})
            return
        game = payload.get("game")
        if game not in LB_GAMES:
            self._send_json(400, {"error": "Unknown game"})
            return
        try:
            score = float(payload.get("score"))
        except (TypeError, ValueError):
            self._send_json(400, {"error": "score must be a number"})
            return
        if score != score or score in (float("inf"), float("-inf")) or score < 0 or score > 100000:
            self._send_json(400, {"error": "score out of range"})
            return
        score = int(round(score))
        name = clean_text(payload.get("name", "Guest"), 20)
        meta = clean_text(payload.get("meta", ""), 60, allow_empty=True)
        entry = {"name": name, "score": score, "meta": meta, "ts": int(time.time() * 1000)}
        with _LOCK:
            data = load_lb()
            data.setdefault(game, []).append(entry)
            data[game].sort(key=lambda it: (-float(it.get("score", 0)), it.get("ts", 0)))
            data[game] = data[game][:500]
            save_lb(data)
            rank = next((i + 1 for i, it in enumerate(data[game]) if it is entry), None)
        print("[leaderboard] %s %s %d (rank %s)" % (game, name, score, rank), flush=True)
        self._send_json(201, {"ok": True, "game": game, "rank": rank, **entry})

    def do_POST(self):
        path = self.path.split("?", 1)[0]
        if path not in ("/api/gallery", "/api/leaderboard"):
            self._send_json(404, {"error": "Not found"})
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            length = 0
        if length <= 0:
            self._send_json(411, {"error": "Missing body"})
            return
        if length > MAX_UPLOAD_BYTES:
            self._send_json(413, {"error": "Payload too large (max 15 MB)"})
            return
        raw = self.rfile.read(length)
        if path == "/api/leaderboard":
            self._handle_leaderboard_post(raw)
            return
        ctype = (self.headers.get("Content-Type") or "").split(";", 1)[0].strip().lower()
        try:
            if ctype == "application/json":
                payload = json.loads(raw.decode("utf-8"))
                if not isinstance(payload, dict):
                    raise ValueError("JSON body must be an object")
                title = clean_text(payload.get("title", "Guest"), MAX_TITLE_LEN)
                image = payload.get("image", "")
                if not isinstance(image, str):
                    raise ValueError("image must be a PNG data URL")
                match = DATA_URL_RE.match(image)
                if not match:
                    raise ValueError("image must be data:image/png;base64,...")
                png = base64.b64decode(match.group(1), validate=False)
            elif ctype in ("image/png", "application/octet-stream"):
                title = "Guest"
                png = raw
            else:
                raise ValueError("Unsupported Content-Type; send JSON or image/png")
        except (ValueError, UnicodeDecodeError, binascii.Error) as exc:
            self._send_json(400, {"error": str(exc)})
            return
        if not png.startswith(PNG_MAGIC):
            self._send_json(400, {"error": "Not a PNG image"})
            return
        if len(png) > MAX_UPLOAD_BYTES:
            self._send_json(413, {"error": "Drawing is too large (max 15 MB)"})
            return
        os.makedirs(GALLERY_DIR, exist_ok=True)
        item_id = time.strftime("%Y%m%d-%H%M%S") + "-" + secrets.token_hex(3)
        with _LOCK:
            with open(os.path.join(GALLERY_DIR, item_id + ".png"), "wb") as fh:
                fh.write(png)
            item = {
                "id": item_id,
                "title": title,
                "created": int(time.time() * 1000),
                "url": GALLERY_URL_PREFIX + item_id + ".png",
            }
            items = load_items()
            items.insert(0, item)
            save_items(items)
        print("[gallery] saved %s (%s, %d bytes)" % (item_id, title, len(png)), flush=True)
        self._send_json(201, {"ok": True, **item})

    def log_message(self, fmt, *args):
        if self.path.startswith("/api/"):
            super().log_message(fmt, *args)


def main():
    parser = argparse.ArgumentParser(description="IoT Arcade + Spray Wall server")
    parser.add_argument("--port", type=int, default=int(os.environ.get("PORT", "8000")))
    parser.add_argument("--host", default=os.environ.get("HOST", "0.0.0.0"))
    args = parser.parse_args()
    os.makedirs(GALLERY_DIR, exist_ok=True)
    httpd = ThreadingHTTPServer((args.host, args.port), Handler)
    print("IoT Arcade:  http://localhost:%d/" % args.port)
    print("Spray Wall:  http://localhost:%d/spray/" % args.port)
    print("Gallery:     http://localhost:%d/spray/gallery" % args.port)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")


if __name__ == "__main__":
    main()
