"""Lightweight local server for Web/PWA Prototype 1."""

from __future__ import annotations

import argparse
import functools
import http.server
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from tools.build import build_repository


class PrototypeHandler(http.server.SimpleHTTPRequestHandler):
    """Serves repo root so /web/, /dist/, and /overlays/ resolve cleanly."""

    def do_GET(self) -> None:
        if self.path in ("/", ""):
            self.send_response(302)
            self.send_header("Location", "/web/")
            self.end_headers()
            return
        super().do_GET()

    def end_headers(self) -> None:
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Serve the Everyday World Mechanism Graph Web/PWA Prototype."
    )
    parser.add_argument("--host", default="127.0.0.1", help="Bind host (default 127.0.0.1)")
    parser.add_argument("--port", type=int, default=8080, help="Bind port (default 8080)")
    args = parser.parse_args(argv)

    if not (REPO_ROOT / "dist" / "all.json").exists():
        print("dist/all.json not found — running tools/build.py first...")
        report, _ = build_repository(REPO_ROOT)
        if not report.ok:
            return 1

    handler = functools.partial(PrototypeHandler, directory=str(REPO_ROOT))
    server = http.server.ThreadingHTTPServer((args.host, args.port), handler)
    url = f"http://{args.host}:{args.port}/web/"
    print(f"Serving Everyday Mechanism Graph Prototype at {url}")
    print("Press Ctrl+C to stop.")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nServer stopped.")
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
