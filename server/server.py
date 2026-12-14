"""Local FloodRoute server.

Serves the website and lets it use the C++ engine for routing.
Usage: python server/server.py   then open http://localhost:8000
Uses only the Python standard library.
"""
import json
import re
import subprocess
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

ROOT = Path(__file__).resolve().parent.parent
GRAPHS = ROOT / "data" / "graphs"
ENGINE = ROOT / "engine" / ("engine.exe" if sys.platform == "win32" else "engine")
SimpleHTTPRequestHandler.extensions_map[".js"] = "text/javascript"


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def reply(self, obj, code=200):
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        url = urlparse(self.path)
        if url.path == "/api/ping":
            ready = ENGINE.exists()
            return self.reply({"ok": ready, "engine": "c++"}, 200 if ready else 503)
        if url.path == "/api/route":
            return self.route(parse_qs(url.query))
        super().do_GET()

    def route(self, q):
        city = q.get("city", [""])[0]
        blocked = q.get("blocked", [""])[0]
        try:
            start = int(q.get("start", [""])[0])
            rain = float(q.get("rain", ["1"])[0])
        except ValueError:
            return self.reply({"error": "bad start or rain"}, 400)
        if not re.fullmatch(r"[a-z0-9-]+", city) or not (GRAPHS / f"{city}.graph").exists():
            return self.reply({"error": "unknown city"}, 404)
        if blocked and not re.fullmatch(r"\d+-\d+(,\d+-\d+)*", blocked):
            return self.reply({"error": "bad blocked list"}, 400)
        try:
            out = subprocess.run(
                [str(ENGINE), str(GRAPHS / f"{city}.graph"), str(start), str(rain), blocked],
                capture_output=True, text=True, timeout=5, check=True)
            self.reply(json.loads(out.stdout))
        except Exception as e:
            self.reply({"error": f"engine failed: {e}"}, 500)


if __name__ == "__main__":
    print("FloodRoute running at http://localhost:8000")
    ThreadingHTTPServer(("127.0.0.1", 8000), Handler).serve_forever()
