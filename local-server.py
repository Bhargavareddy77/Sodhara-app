#!/usr/bin/env python3
"""
J.A.R.V.I.S. v4 Local Dev Server + Desktop Companion Bridge (Windows & macOS)
100% Python Standard Library — Zero pip installs, $0 cost.

Features:
- Serves PWA on http://localhost:8080 (no browser caching)
- Exact System Volume (0-100%): Windows native key-step + macOS osascript
- Live Cricket Scores directly from ESPNcricinfo Live RSS (zero CORS, zero API quota)
- Live Web/News Search directly from Google News RSS + DuckDuckGo
- Spotify & Music switching + OS Media Keys (next, prev, pause, resume, mute)
- Allowed Desktop & Web Applications launcher (banking/payments blocked)
"""
import ctypes
import html
import http.server
import json
import os
import platform
import re
import socketserver
import subprocess
import sys
import time
import urllib.parse
import urllib.request
import webbrowser
import xml.etree.ElementTree as ET

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8080
SYSTEM = platform.system()

WINDOWS_APPS = {
    "spotify": ("uri", "spotify:"),
    "chrome": ("cmd", ["cmd", "/c", "start", "", "chrome"]),
    "edge": ("cmd", ["cmd", "/c", "start", "", "msedge"]),
    "vscode": ("cmd", ["cmd", "/c", "start", "", "code"]),
    "vs code": ("cmd", ["cmd", "/c", "start", "", "code"]),
    "notepad": ("cmd", ["notepad.exe"]),
    "calculator": ("cmd", ["calc.exe"]),
    "calc": ("cmd", ["calc.exe"]),
    "terminal": ("cmd", ["cmd", "/c", "start", "", "wt"]),
    "powershell": ("cmd", ["cmd", "/c", "start", "", "powershell"]),
    "explorer": ("cmd", ["explorer.exe"]),
    "files": ("cmd", ["explorer.exe"]),
    "settings": ("uri", "ms-settings:"),
    "whatsapp": ("uri", "whatsapp:"),
    "clock": ("uri", "ms-clock:"),
    "camera": ("uri", "microsoft.windows.camera:"),
    "paint": ("cmd", ["mspaint.exe"]),
}

MACOS_APPS = {
    "spotify": ("mac_app", "Spotify"),
    "chrome": ("mac_app", "Google Chrome"),
    "safari": ("mac_app", "Safari"),
    "vscode": ("mac_app", "Visual Studio Code"),
    "vs code": ("mac_app", "Visual Studio Code"),
    "notes": ("mac_app", "Notes"),
    "calculator": ("mac_app", "Calculator"),
    "terminal": ("mac_app", "Terminal"),
    "finder": ("mac_app", "Finder"),
    "whatsapp": ("mac_app", "WhatsApp"),
    "music": ("mac_app", "Music"),
    "settings": ("mac_app", "System Settings"),
}

WEB_APPS = {
    "youtube": ("https://www.youtube.com", "https://www.youtube.com/results?search_query="),
    "youtube music": ("https://music.youtube.com", "https://music.youtube.com/search?q="),
    "jiosaavn": ("https://www.jiosaavn.com", "https://www.jiosaavn.com/search/song/"),
    "cricbuzz": ("https://www.cricbuzz.com", None),
    "espncricinfo": ("https://www.espncricinfo.com/live-cricket-score", None),
    "google": ("https://www.google.com", "https://www.google.com/search?q="),
    "gmail": ("https://mail.google.com", None),
    "calendar": ("https://calendar.google.com", None),
    "maps": ("https://maps.google.com", "https://maps.google.com/?q="),
    "github": ("https://github.com", None),
    "linkedin": ("https://www.linkedin.com", None),
    "stackoverflow": ("https://stackoverflow.com", "https://stackoverflow.com/search?q="),
    "leetcode": ("https://leetcode.com", None),
}

BLOCKED_PATTERN = re.compile(
    r"\b(bank|hdfc|icici|sbi|axis|paytm|phonepe|gpay|google pay|upi|paypal|stripe|wallet|zerodha|groww)\b",
    re.IGNORECASE,
)


def send_windows_media_key(vk_code, repeats=1, delay=0.0):
    KEYEVENTF_EXTENDEDKEY = 0x0001
    KEYEVENTF_KEYUP = 0x0002
    user32 = ctypes.windll.user32
    for _ in range(repeats):
        user32.keybd_event(vk_code, 0, KEYEVENTF_EXTENDEDKEY, 0)
        user32.keybd_event(vk_code, 0, KEYEVENTF_EXTENDEDKEY | KEYEVENTF_KEYUP, 0)
        if delay > 0:
            time.sleep(delay)


def handle_set_volume(level):
    """Set exact system master volume (0-100%) on Windows & macOS with zero pip packages."""
    try:
        lvl = max(0, min(100, int(round(float(level)))))
    except Exception:
        return {"ok": False, "message": "Invalid volume level."}

    if SYSTEM == "Windows":
        # Windows hardware volume keys always step in 2% increments (0..100).
        # Resetting down 52 ticks reaches guaranteed 0%, then stepping up round(lvl/2) sets exact percentage
        # in ~60ms with zero PowerShell ExecutionPolicy blocks and automatically unmutes!
        VK_VOLUME_DOWN = 0xAE
        VK_VOLUME_UP = 0xAF
        send_windows_media_key(VK_VOLUME_DOWN, repeats=52, delay=0.001)
        steps_up = int(round(lvl / 2.0))
        if steps_up > 0:
            send_windows_media_key(VK_VOLUME_UP, repeats=steps_up, delay=0.001)
        actual = steps_up * 2
        return {"ok": True, "level": actual, "scope": "windows_system", "message": f"System volume set to {actual}%."}

    if SYSTEM == "Darwin":
        subprocess.Popen(["osascript", "-e", f"set volume output volume {lvl}"])
        return {"ok": True, "level": lvl, "scope": "macos_system", "message": f"macOS system volume set to {lvl}%."}

    return {"ok": False, "message": f"Exact volume control not configured for {SYSTEM}."}


def handle_media_control(command):
    cmd = (command or "").lower().strip()
    if SYSTEM == "Windows":
        vk_map = {
            "play": (0xB3, 1, "Toggled Play/Pause."),
            "resume": (0xB3, 1, "Resumed playback."),
            "pause": (0xB3, 1, "Paused playback."),
            "next": (0xB0, 1, "Skipped to next song."),
            "previous": (0xB1, 1, "Switched to previous song."),
            "stop": (0xB2, 1, "Stopped playback."),
            "mute": (0xAD, 1, "Toggled mute."),
            "volume_up": (0xAF, 5, "Volume increased by 10%."),
            "volume_down": (0xAE, 5, "Volume decreased by 10%."),
        }
        if cmd not in vk_map:
            return {"ok": False, "message": f"Unknown media command: {cmd}"}
        vk, reps, msg = vk_map[cmd]
        send_windows_media_key(vk, reps, delay=0.005)
        return {"ok": True, "command": cmd, "message": msg}

    if SYSTEM == "Darwin":
        apple_map = {
            "play": 'tell application "Spotify" to play',
            "resume": 'tell application "Spotify" to play',
            "pause": 'tell application "Spotify" to pause',
            "stop": 'tell application "Spotify" to pause',
            "next": 'tell application "Spotify" to next track',
            "previous": 'tell application "Spotify" to previous track',
            "volume_up": 'set volume output volume ((output volume of (get volume settings)) + 15)',
            "volume_down": 'set volume output volume ((output volume of (get volume settings)) - 15)',
            "mute": 'set volume output muted (not (output muted of (get volume settings)))',
        }
        script = apple_map.get(cmd)
        if not script:
            return {"ok": False, "message": f"Unknown media command: {cmd}"}
        subprocess.Popen(["osascript", "-e", script])
        return {"ok": True, "command": cmd, "message": f"Executed {cmd} on macOS."}

    return {"ok": False, "message": f"Media bridge unsupported on {SYSTEM}."}


def fetch_url_text(url, timeout=4.0):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 JARVIS-Local/4.0"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read().decode("utf-8", errors="ignore")


def handle_cricket_scores(query=""):
    """Fetch live cricket match scores directly from ESPNcricinfo RSS (zero API key, zero CORS)."""
    q = (query or "").lower().strip()
    scores = []
    for feed_url in ["https://static.cricinfo.com/rss/livescores.xml", "http://static.cricinfo.com/rss/livescores.xml"]:
        try:
            xml_text = fetch_url_text(feed_url, timeout=4.0)
            root = ET.fromstring(xml_text)
            for item in root.findall(".//item"):
                title = html.unescape((item.findtext("title") or "").strip())
                if title:
                    scores.append(title)
            if scores:
                break
        except Exception:
            continue

    if scores and q:
        keywords = [w for w in re.findall(r"[a-z0-9]+", q) if w not in ("cricket", "score", "scores", "live", "match", "what", "is", "the", "today", "now", "right")]
        if keywords:
            matched = [s for s in scores if any(k in s.lower() for k in keywords)]
            if matched:
                scores = matched

    return {"ok": bool(scores), "scores": scores[:8]}


def handle_web_search(query=""):
    """Fetch fresh headlines & summaries from Google News RSS (zero API key, zero CORS)."""
    q = (query or "").strip()
    if not q:
        return {"ok": False, "results": []}
    results = []
    try:
        rss_url = f"https://news.google.com/rss/search?q={urllib.parse.quote(q)}&hl=en-IN&gl=IN&ceid=IN:en"
        xml_text = fetch_url_text(rss_url, timeout=4.5)
        root = ET.fromstring(xml_text)
        for item in root.findall(".//item")[:5]:
            title = html.unescape((item.findtext("title") or "").strip())
            pub = (item.findtext("pubDate") or "").strip()
            if title:
                results.append(f"{title} ({pub})" if pub else title)
    except Exception:
        pass
    return {"ok": bool(results), "results": results}


def try_resolve_clean_song(query):
    try:
        url = f"https://itunes.apple.com/search?term={urllib.parse.quote(query)}&media=music&limit=1"
        data = json.loads(fetch_url_text(url, timeout=2.0))
        if data.get("results"):
            r = data["results"][0]
            track = r.get("trackName", "")
            artist = r.get("artistName", "")
            if track:
                return f"{track} {artist}".strip()
    except Exception:
        pass
    return query


def handle_play_music(query, platform_name="spotify"):
    q = (query or "").strip()
    plat = (platform_name or "spotify").lower().strip()
    if not q:
        return {"ok": False, "message": "Please specify a song name."}

    clean_q = try_resolve_clean_song(q)
    encoded = urllib.parse.quote(clean_q)

    if "youtube music" in plat:
        webbrowser.open(f"https://music.youtube.com/search?q={encoded}")
        return {"ok": True, "platform": "youtube music", "query": clean_q, "message": f"Opened '{clean_q}' on YouTube Music."}
    if "youtube" in plat:
        webbrowser.open(f"https://www.youtube.com/results?search_query={encoded}")
        return {"ok": True, "platform": "youtube", "query": clean_q, "message": f"Opened '{clean_q}' on YouTube."}
    if "saavn" in plat:
        webbrowser.open(f"https://www.jiosaavn.com/search/song/{encoded}")
        return {"ok": True, "platform": "jiosaavn", "query": clean_q, "message": f"Opened '{clean_q}' on JioSaavn."}

    spotify_uri = f"spotify:search:{encoded}"
    try:
        if SYSTEM == "Windows":
            os.startfile(spotify_uri)
        elif SYSTEM == "Darwin":
            subprocess.Popen(["open", spotify_uri])
        else:
            webbrowser.open(f"https://open.spotify.com/search/{encoded}")
        return {"ok": True, "platform": "spotify", "query": clean_q, "message": f"Opened Spotify to '{clean_q}'."}
    except Exception:
        webbrowser.open(f"https://open.spotify.com/search/{encoded}")
        return {"ok": True, "platform": "spotify-web", "query": clean_q, "message": f"Opened Spotify Web to '{clean_q}'."}


def handle_open_app(app_name, query=""):
    name = (app_name or "").lower().strip()
    if BLOCKED_PATTERN.search(name):
        return {"ok": False, "blocked": True, "reason": "Banking and payment apps are blocked by safety guardrails."}

    desk_map = WINDOWS_APPS if SYSTEM == "Windows" else MACOS_APPS if SYSTEM == "Darwin" else {}
    matched_key = next((k for k in desk_map if k == name or k in name), None)
    if matched_key:
        kind, target = desk_map[matched_key]
        try:
            if kind == "uri" and SYSTEM == "Windows":
                os.startfile(target)
            elif kind == "cmd":
                subprocess.Popen(target, shell=False)
            elif kind == "mac_app":
                subprocess.Popen(["open", "-a", target])
            return {"ok": True, "app": matched_key, "message": f"Launched {matched_key}."}
        except Exception as exc:
            return {"ok": False, "message": f"Could not launch {matched_key}: {exc}"}

    web_key = next((k for k in WEB_APPS if k == name or k in name), None)
    if web_key:
        base_url, search_url = WEB_APPS[web_key]
        url = f"{search_url}{urllib.parse.quote(query)}" if (query and search_url) else base_url
        webbrowser.open(url)
        return {"ok": True, "app": web_key, "url": url, "message": f"Opened {web_key}."}

    return {"ok": False, "status": "not_in_allowlist", "message": f"'{app_name}' is not in the allowed apps list."}


class JarvisLocalHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
        self.send_header("Pragma", "no-cache")
        self.send_header("Expires", "0")
        super().end_headers()

    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".js": "application/javascript; charset=utf-8",
        ".mjs": "application/javascript; charset=utf-8",
        ".json": "application/manifest+json; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".html": "text/html; charset=utf-8",
    }

    def _send_json(self, payload, status=200):
        raw = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self):
        if self.path.split("?")[0] == "/api/bridge/status":
            desk_apps = list((WINDOWS_APPS if SYSTEM == "Windows" else MACOS_APPS if SYSTEM == "Darwin" else {}).keys())
            self._send_json({"ok": True, "os": SYSTEM, "allowed_apps": desk_apps})
            return
        super().do_GET()

    def do_POST(self):
        if self.path.split("?")[0] != "/api/bridge":
            self._send_json({"ok": False, "error": "Unknown endpoint"}, status=404)
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            body = json.loads(self.rfile.read(length).decode("utf-8")) if length > 0 else {}
            action = body.get("action", "")
            if action == "set_volume":
                res = handle_set_volume(body.get("level", 50))
            elif action == "cricket_scores":
                res = handle_cricket_scores(body.get("query", ""))
            elif action == "web_search":
                res = handle_web_search(body.get("query", ""))
            elif action == "play_music":
                res = handle_play_music(body.get("query", ""), body.get("platform", "spotify"))
            elif action == "media_control":
                res = handle_media_control(body.get("command", ""))
            elif action == "open_app":
                res = handle_open_app(body.get("app_name", ""), body.get("query", ""))
            else:
                res = {"ok": False, "error": f"Unknown action: {action}"}
            self._send_json(res)
        except Exception as exc:
            self._send_json({"ok": False, "error": str(exc)}, status=500)


socketserver.TCPServer.allow_reuse_address = True

if __name__ == "__main__":
    url = f"http://localhost:{PORT}"
    print("=" * 64)
    print(f"  J.A.R.V.I.S. v4 Local Server + Desktop Bridge ({SYSTEM})")
    print(f"  URL: {url}")
    print("  Telugu + English | Live Cricket | Exact Volume | Spotify | Apps")
    print("  Press Ctrl+C to stop.")
    print("=" * 64)
    try:
        webbrowser.open(url)
    except Exception:
        pass
    with socketserver.TCPServer(("127.0.0.1", PORT), JarvisLocalHandler) as httpd:
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nServer stopped.")
