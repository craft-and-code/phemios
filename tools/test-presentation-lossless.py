#!/usr/bin/env python3
"""Verify production ALAC words/positions and the real muted Apple HTTP HLS reader."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import json
import struct
import subprocess
import sys
import tempfile
import threading

class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass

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
        if cast: assert int(audio["duration_ts"]) == frames, audio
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
        for name, mode in [("44100-2", "audio"), ("96000-6", "audio"), ("192000-2-video", "video"), ("cast-44100-2-24", "video"), ("transition", "audio-transition"), ("transition-video", "video-transition")]:
            if name.startswith("transition"):
                # This finite fixture must play through the two-second format boundary.
                playlist = root / name / "index.m3u8"
                playlist.write_text(playlist.read_text() + "#EXT-X-ENDLIST\n")
            url = f"http://127.0.0.1:{server.server_port}/{name}/index.m3u8"
            subprocess.run([sys.argv[2], url, mode], check=True, timeout=30)
    finally:
        server.shutdown()
        server.server_close()
        thread.join()
