"""Correct synthetic LPCM PES timing/access pointers without changing encoded audio.

FFmpeg's MPEG muxer writes fixed LPCM frame-count/pointer placeholders. Real seek
verification needs each packet's actual first 1/600-second DVD audio access unit.
An optional substream ID selects an independent LPCM programme (default 0xa0).
"""
import sys
from pathlib import Path

assert len(sys.argv) in (2, 3)
stream_id = int(sys.argv[2], 0) if len(sys.argv) == 3 else 0xa0
assert 0xa0 <= stream_id <= 0xa7
path = Path(sys.argv[1])
assert path.stat().st_size < 128_000_000
content = bytearray(path.read_bytes())
position = 0
payload_bytes = 0
base = None
stream_format = None

def timestamp(data):
    return ((data[0] >> 1 & 7) << 30) | (data[1] << 22) | ((data[2] >> 1) << 15) | (data[3] << 7) | (data[4] >> 1)

def set_timestamp(offset, value):
    assert 0 <= value < 1 << 33
    content[offset:offset + 5] = bytes([
        (content[offset] & 0xf0) | ((value >> 30 & 7) << 1) | 1,
        value >> 22 & 255, ((value >> 15 & 127) << 1) | 1,
        value >> 7 & 255, ((value & 127) << 1) | 1,
    ])

while True:
    start = content.find(b'\x00\x00\x01\xbd', position)
    if start < 0:
        break
    end = start + 6 + int.from_bytes(content[start + 4:start + 6], 'big')
    assert start + 9 <= end <= len(content)
    position = end
    payload = start + 9 + content[start + 8]
    if content[payload] != stream_id:
        continue
    header = payload + 1
    data = payload + 7
    assert data < end
    bits = 16 + (content[header + 4] >> 6) * 4
    rate = (48000, 96000, 44100, 32000)[content[header + 4] >> 4 & 3]
    channels = (content[header + 4] & 7) + 1
    assert rate in (48000, 96000) and bits in (16, 24)
    current = (rate, channels, bits)
    if stream_format is None:
        stream_format = current
    assert stream_format == current
    unit_bytes = rate // 600 * channels * bits // 8
    prefix = (-payload_bytes) % unit_bytes
    first_unit = (payload_bytes + prefix) // unit_bytes
    count = 0 if prefix >= end - data else 1 + (end - data - prefix - 1) // unit_bytes
    assert count < 256
    content[header] = count
    content[header + 1:header + 3] = (prefix + 4).to_bytes(2, 'big')
    if content[start + 7] & 0x80:
        if base is None:
            assert payload_bytes == 0
            base = timestamp(content[start + 9:start + 14])
        set_timestamp(start + 9, base + first_unit * 150)
        if content[start + 7] & 0x40:
            set_timestamp(start + 14, base + first_unit * 150)
    payload_bytes += end - data
assert stream_format is not None and base is not None
path.write_bytes(content)
