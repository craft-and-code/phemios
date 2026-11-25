#!/usr/bin/env python3
"""Serve only synthetic HLS fixtures to the native AVPlayer regression on loopback."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import re
import subprocess
import sys
import threading

ROOT = Path("/tmp/phemios-presentation-encoding" + ("-" + sys.argv[2] if len(sys.argv) == 3 and sys.argv[2] in ("airplay", "audio") else "")).resolve()
RESOURCE = re.compile(r"/(?:(?:index|stream)\.m3u8|init\.mp4|segment-[0-9]+\.m4s)")


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def do_GET(self):
        self.respond(False)

    def do_HEAD(self):
        self.respond(True)

    def respond(self, head):
        # Like the production resource endpoint, Range may be answered with the full 200 body.
        data = None
        if RESOURCE.fullmatch(self.path):
            location = ROOT / self.path[1:]
            if location.resolve().parent == ROOT:
                try:
                    if location.stat().st_size <= 8 * 1024 * 1024:
                        data = location.read_bytes()
                except OSError:
                    pass
        self.send_response(200 if data is not None else 404)
        self.send_header("Content-Length", str(len(data) if data is not None else 0))
        self.send_header("Connection", "close")
        if data is not None:
            self.send_header("Content-Type", "application/vnd.apple.mpegurl" if self.path.endswith(".m3u8") else "video/mp4")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        self.close_connection = True
        if data is not None and not head:
            try:
                self.wfile.write(data)
            except (BrokenPipeError, ConnectionResetError):
                pass

    def log_message(self, *_):
        pass


def main():
    if len(sys.argv) not in (2, 3) or (len(sys.argv) == 3 and sys.argv[2] not in ("cast", "airplay", "audio")) or not (ROOT / "index.m3u8").is_file():
        print("Expected a native helper and freshly encoded presentation fixtures.", file=sys.stderr)
        return 2
    with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server:
        worker = threading.Thread(target=server.serve_forever, daemon=True)
        worker.start()
        try:
            url = f"http://127.0.0.1:{server.server_port}/index.m3u8"
            return subprocess.run([sys.argv[1], url, "audio"] if len(sys.argv) == 3 and sys.argv[2] == "audio" else [sys.argv[1], url], check=False, timeout=30).returncode
        except (OSError, subprocess.TimeoutExpired) as error:
            print(f"Native HLS reader could not complete: {error}", file=sys.stderr)
            return 1
        finally:
            server.shutdown()
            worker.join(timeout=3)


if __name__ == "__main__":
    raise SystemExit(main())
