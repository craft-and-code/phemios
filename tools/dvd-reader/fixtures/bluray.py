#!/usr/bin/env python3
"""Author a decrypted Blu-ray folder: one programme over two clips, one over a trimmed clip.

Usage: bluray.py NEW-DIRECTORY. Needs FFmpeg with libx264; every signal is synthetic.
"""
import struct
import subprocess
import sys
from pathlib import Path

SECONDS = 40
# FFmpeg's transport muxer places the first picture here with a one-second preload.
CLOCK = 45_000


def block(data):
    return bytes([len(data)]) + data


def item(clip, start, end):
    video = block(struct.pack(">BH6x", 1, 0x1011)) + block(b"\x1b\x62\0\0\0")
    audio = block(struct.pack(">BH6x", 1, 0x1100)) + block(b"\x80\x31eng")
    table = bytes([0, 0, 0, 0, 1, 1]) + bytes(10) + video + audio
    data = clip + b"M2TS\0\x01\0" + struct.pack(">II", start, end) + bytes(12) + table
    return struct.pack(">H", len(data)) + data


def playlist(items, marks):
    body = b"".join(item(*entry) for entry in items)
    body = struct.pack(">6xHH", len(items), 0) + body
    entries = b"".join(struct.pack(">BBHIHI", 0, 1, i, at, 0xFFFF, 0) for i, at in marks)
    head = b"MPLS0200" + struct.pack(">II", 40, 40 + len(body)) + bytes(24)
    return head + body + struct.pack(">4xH", len(marks)) + entries


def description(start, end):
    clock = struct.pack(">HIII", 0x1001, 0, start, end)
    table = struct.pack(">IBBIBB", 6 + len(clock) + 2, 0, 1, 0, 1, 0) + clock
    return b"HDMV0200" + struct.pack(">I", 40) + bytes(28) + table


disc = Path(sys.argv[1]) / "BDMV"
for folder in ("STREAM", "PLAYLIST", "CLIPINF"):
    (disc / folder).mkdir(parents=True)
times = {}
for name, tone in (("00001", 330), ("00002", 550)):
    clip = disc / "STREAM" / f"{name}.m2ts"
    subprocess.run(
        ["ffmpeg", "-v", "error", "-f", "lavfi", "-i", f"testsrc2=s=1280x720:r=25:d={SECONDS}",
         "-f", "lavfi", "-i", f"aevalsrc=0.2*sin(2*PI*{tone}*t)|0.1*sin(2*PI*{tone}*t):s=48000:d={SECONDS}",
         "-c:v", "libx264", "-pix_fmt", "yuv420p", "-g", "25", "-preset", "veryfast",
         "-c:a", "pcm_bluray", "-sample_fmt", "s32", "-streamid", "0:4113", "-streamid", "1:4352",
         "-mpegts_m2ts_mode", "1", "-f", "mpegts", str(clip)],
        check=True,
    )
    probe = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=start_time", "-of", "csv=p=0", str(clip)],
        check=True, capture_output=True, text=True,
    )
    start = round(float(probe.stdout) * CLOCK)
    times[name] = start
    end = start + SECONDS * CLOCK
    (disc / "CLIPINF" / f"{name}.clpi").write_bytes(description(start, end))
one, two = times["00001"], times["00002"]
whole = SECONDS * CLOCK
(disc / "PLAYLIST/00000.mpls").write_bytes(
    playlist([(b"00001", one, one + whole), (b"00002", two, two + whole)],
             [(0, one), (0, one + whole // 2), (1, two), (1, two + whole // 2)]))
(disc / "PLAYLIST/00001.mpls").write_bytes(
    playlist([(b"00001", one + 5 * CLOCK, one + 35 * CLOCK), (b"00002", two, two + 31 * CLOCK)],
             [(0, one + 5 * CLOCK), (1, two)]))
