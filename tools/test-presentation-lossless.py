#!/usr/bin/env python3
"""Verify production ALAC words/positions and the real muted Apple HTTP HLS reader."""
from datetime import datetime
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import json
import struct
import subprocess
import sys
import tempfile
import threading
import time

class QuietHandler(SimpleHTTPRequestHandler):
    progressive_path = None
    progressive_start = None
    progressive_counts = []
    progressive_lock = threading.Lock()

    def do_GET(self):
        if self.path != type(self).progressive_path:
            return super().do_GET()
        lines = Path(self.translate_path(self.path)).read_text().splitlines()
        durations = [float(line.split(":", 1)[1].rstrip(",")) for line in lines if line.startswith("#EXTINF:")]
        with type(self).progressive_lock:
            now = time.monotonic()
            if type(self).progressive_start is None:
                type(self).progressive_start = now
            available = durations[0] + now - type(self).progressive_start
            count, total = 0, 0.0
            for duration in durations:
                if total + duration > available + 0.000001:
                    break
                count, total = count + 1, total + duration
            type(self).progressive_counts.append(count)
        body, segments = [], 0
        for line in lines:
            if line.startswith("#EXTINF:"):
                if segments == count:
                    break
                segments += 1
            body.append(line)
        data = ("\n".join(body) + "\n").encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/vnd.apple.mpegurl")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        try:
            self.wfile.write(data)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def log_message(self, *_args):
        pass

def timescale(initialization):
    box = initialization.index(b"mdhd")
    return struct.unpack_from(">I", initialization, box + (24 if initialization[box + 4] else 16))[0]


def cast_clock_origins(stream, playlist, initialization):
    media_scale = timescale((stream / initialization).read_bytes())
    dates = []
    stamp = None
    for line in (stream / playlist).read_text().splitlines():
        if line.startswith("#EXT-X-PROGRAM-DATE-TIME:"):
            stamp = datetime.fromisoformat(line.split(":", 1)[1].replace("Z", "+00:00")).timestamp()
        elif line.endswith(".m4s"):
            assert stamp is not None, f"Missing time anchor for {line}"
            fragment = (stream / line).read_bytes()
            box = fragment.index(b"tfdt")
            decode_tick = struct.unpack_from(">Q" if fragment[box + 4] else ">I", fragment, box + 8)[0]
            dates.append(stamp - decode_tick / media_scale)
            stamp = None
    assert len(dates) > 1, playlist
    return dates


with tempfile.TemporaryDirectory(prefix="phemios-native-alac-") as folder:
    root = Path(folder)
    subprocess.run([sys.argv[1], folder], check=True)
    layouts = {1: "mono", 2: "stereo", 3: "3.0", 4: "4.0", 5: "5.0", 6: "5.1", 8: "7.1"}
    for movie in sorted(root.glob("*.mp4")):
        if movie.stem.startswith("cast-") and movie.stem.endswith("-video"): continue
        streams = json.loads(subprocess.check_output(["ffprobe", "-v", "error", "-show_streams", "-of", "json", str(movie)]))["streams"]
        audio = next(stream for stream in streams if stream["codec_type"] == "audio")
        rate, channels = int(audio["sample_rate"]), int(audio["channels"])
        cast = movie.stem.startswith("cast-")
        if movie.stem.startswith("airplay-aac-"):
            assert audio["codec_name"] == "aac" and audio["profile"] == "LC", audio
            expected_rate, expected_channels = map(int, movie.stem.split("-")[2:4])
            assert (rate, channels) == (expected_rate, expected_channels), audio
            if movie.stem.endswith("-video"):
                video = next(stream for stream in streams if stream["codec_type"] == "video")
                assert (video["width"], video["height"]) == (1920, 1080), video
            raw = subprocess.check_output(["ffmpeg", "-v", "error", "-i", str(movie), "-map", "0:a", "-f", "s16le", "-"])
            assert len(raw) >= rate * channels * 2 * 3 and any(raw), movie.name
            print(f"Decoded AirPlay AAC-LC: {rate} Hz, {channels} channels")
            continue
        bits = int(movie.stem.split("-")[-1]) if cast else 32
        assert audio["codec_name"] == ("flac" if cast else "alac") and int(audio["bits_per_raw_sample"]) == bits, audio
        assert audio["channel_layout"] == ({4:"quad", 5:"5.0(side)", 6:"5.1(side)"}.get(channels, layouts[channels]) if cast else layouts[channels]), audio
        raw = subprocess.check_output(["ffmpeg", "-v", "error", "-i", str(movie), "-map", "0:a", "-f", "s32le", "-acodec", "pcm_s32le", "-"])
        frames = rate * (2 if movie.stem.startswith("transition-") else 4)
        expected = bytearray(frames * channels * 4)
        for frame in range(frames):
            for channel in range(channels):
                word = (channel + 1) * 0x1000001 + (frame % 10007) * 19
                if bits == 24: word &= ~255
                word *= -1 if frame % 2 else 1
                if frame % 997 < 8:
                    edges = [-(1 << 31), (1 << 31) - 1, 1, -1, 0, 0x7fffff00, -0x7fffff00, 257]
                    word = edges[(frame + channel) % len(edges)]
                    if bits == 24: word &= ~255
                struct.pack_into("<i", expected, (frame * channels + channel) * 4, word)
        if cast:
            assert int(audio["duration_ts"]) == frames, audio
            stream = root / movie.stem
            init = (stream / "audio-init.mp4").read_bytes()
            origins = cast_clock_origins(stream, "audio.m3u8", "audio-init.mp4")
            origins += cast_clock_origins(stream, "stream.m3u8", "init.mp4")
            assert max(origins) - min(origins) < 0.002, (movie.name, origins)
            sample_entry = init.index(b"fLaC")
            assert struct.unpack_from(">H", init, sample_entry + 22)[0] == bits, movie.name
        assert raw == expected, f"PCM words or frame count changed: {movie.name}"
        if "video" in movie.stem or cast:
            video_streams = json.loads(subprocess.check_output(["ffprobe", "-v", "error", "-show_streams", "-of", "json", str(movie.with_name(movie.stem + "-video.mp4"))]))["streams"] if cast else streams
            video = next(stream for stream in video_streams if stream["codec_type"] == "video")
            assert (video["width"], video["height"]) == (1920, 1080)
        print(f"Exact {audio['codec_name']} PCM{bits}: {rate} Hz, {channels} speakers, {frames} complete frames")
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(QuietHandler, directory=folder))
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        for name, mode in [("44100-2", "audio"), ("airplay-aac-44100-2", "audio"), ("airplay-aac-48000-2-video", "video"), ("96000-6", "audio"), ("192000-2-video", "video"), ("cast-44100-2-24", "video"), ("transition", "audio-transition"), ("transition-video", "video-transition")]:
            if name.startswith("transition"):
                # This finite fixture must play through the two-second format boundary.
                playlist = root / name / "index.m3u8"
                playlist.write_text(playlist.read_text() + "#EXT-X-ENDLIST\n")
            url = f"http://127.0.0.1:{server.server_port}/{name}/index.m3u8"
            subprocess.run([sys.argv[2], url, mode], check=True, timeout=30)
        for name, mode in [("44100-2", "audio"), ("192000-2-video", "video")]:
            QuietHandler.progressive_path = f"/{name}/index.m3u8"
            QuietHandler.progressive_start = None
            QuietHandler.progressive_counts = []
            url = f"http://127.0.0.1:{server.server_port}/{name}/index.m3u8"
            subprocess.run([sys.argv[2], url, mode], check=True, timeout=30)
            assert QuietHandler.progressive_counts[0] == 1, QuietHandler.progressive_counts
            assert max(QuietHandler.progressive_counts) > 1, QuietHandler.progressive_counts
            print(f"AVPlayer loaded growing {mode} ALAC HLS from one initial fragment")
        QuietHandler.progressive_path = None
    finally:
        server.shutdown()
        server.server_close()
        thread.join()
