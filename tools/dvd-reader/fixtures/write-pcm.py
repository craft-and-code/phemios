"""Original deterministic 24-bit PCM; distinct speakers and active low bits, no third-party media."""
import sys, wave
bits = int(sys.argv[4]) if len(sys.argv) > 4 else 24
assert bits in (16, 24)
path, rate, channels = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
with wave.open(path, 'wb') as output:
    output.setnchannels(channels)
    output.setsampwidth(bits // 8)
    output.setframerate(rate)
    for start in range(0, rate * 10, 4096):
        data = bytearray()
        for frame in range(start, min(start + 4096, rate * 10)):
            for channel in range(channels):
                word = (1 << (12 if bits == 16 else 20)) + (channel << (10 if bits == 16 else 16)) + ((frame * 97 + channel * 31) % (4096 if bits == 16 else 65536))
                if channel % 2:
                    word = -word
                data.extend(word.to_bytes(bits // 8, 'little', signed=True))
        output.writeframesraw(data)
