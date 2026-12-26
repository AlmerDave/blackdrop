"""Blackdrop browser preview. Dev only: lives outside app/ui, so it never ships in the exe.

Serves app/ui under /app/ with a fake Tauri bridge injected before the page's script (stub.js, controls-stub.js),
the preview shell at /, and your own wallpaper at /wallpaper.
Run: C:\\Softwares\\python-3.15.3\\python.exe preview\\serve.py [port]
"""
import http.server
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
UI = ROOT / "app" / "ui"
PREVIEW = ROOT / "preview"
WALLPAPER = Path(os.environ.get("APPDATA", "")) / "Microsoft" / "Windows" / "Themes" / "TranscodedWallpaper"
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 5178
# Same policy as tauri.conf.json, so anything the real app would block also breaks here.
CSP = ("default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
       "img-src 'self' data:; connect-src 'self' ipc: http://ipc.localhost")
# The page's own script, and the stand-in for the app that goes in front of it.
STUBS = {"index.html": ('<script src="goo.js"></script>', "stub.js"), "controls.html": ('<script src="controls.js"></script>', "controls-stub.js")}
TYPES = {".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
         ".css": "text/css; charset=utf-8", ".woff2": "font/woff2", ".png": "image/png",
         ".jpg": "image/jpeg", ".ogg": "audio/ogg", ".json": "application/json", ".svg": "image/svg+xml", ".txt": "text/plain; charset=utf-8"}


def inside(base: Path, rel: str) -> Path | None:
    """The file under base for a URL path, or None if it escapes base or does not exist."""
    target = (base / rel).resolve()
    return target if target.is_file() and target.is_relative_to(base) else None


class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        path = self.path.split("?", 1)[0]
        if path == "/":
            return self.send_file(PREVIEW / "index.html")
        if path == "/wallpaper":
            return self.send_file(WALLPAPER if WALLPAPER.is_file() else None, "image/jpeg")
        if path.startswith("/preview/"):
            return self.send_file(inside(PREVIEW, path[len("/preview/"):]))
        if path in ("/app", "/app/"):
            path = "/app/index.html"
        if path.startswith("/app/"):
            file = inside(UI, path[len("/app/"):])
            if file and file.name in STUBS:
                return self.send_page(file)
            return self.send_file(file)
        self.send_error(404)

    def send_page(self, file: Path):
        html = file.read_text(encoding="utf-8")
        marker, stub = STUBS[file.name]
        if marker not in html:
            return self.send_error(500, f"preview: {marker} not found in {file.name}")
        html = html.replace(marker, f'<script src="/preview/{stub}"></script>\n{marker}')
        self.send_bytes(html.encode("utf-8"), TYPES[".html"], CSP)

    def send_file(self, file: Path | None, ctype: str | None = None):
        if not file:
            return self.send_error(404)
        self.send_bytes(file.read_bytes(), ctype or TYPES.get(file.suffix.lower(), "application/octet-stream"))

    def send_bytes(self, body: bytes, ctype: str, csp: str | None = None):
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        if csp:
            self.send_header("Content-Security-Policy", csp)
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, fmt, *args):
        pass  # keep the console quiet; errors still go through send_error


if __name__ == "__main__":
    print(f"Blackdrop preview on http://127.0.0.1:{PORT}/", flush=True)
    http.server.ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
