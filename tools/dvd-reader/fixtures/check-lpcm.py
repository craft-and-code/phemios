#!/usr/bin/env python3
"""Check the shipped DVD LPCM extractor with exact signed words and UBSan.

Usage: python3 check-lpcm.py /path/to/unmodified/vlc-3.0.24
Requires a C compiler supporting -fsanitize=undefined; never opens an audio device.
"""
import os
from pathlib import Path
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[3]
HARNESS = r"""
#include <assert.h>
#include <stdint.h>
#include <stddef.h>
#include <string.h>
#include <unistd.h>
typedef struct { uint8_t *p_buffer; size_t i_buffer; } block_t;
EXTRACTOR
int main(void) {
    for (unsigned bits = 20; bits <= 24; bits += 4) {
        for (unsigned channels = 1; channels <= 6; channels = channels == 1 ? 2 : channels + 4) {
            uint8_t packed[12] = {0x80, 1, 0xff, 2, 0x7f, 3, 1, 4, 5, 6, 7, 8};
            uint32_t expected[4] = {0x80010500u, 0xff020600u, 0x7f030700u, 0x01040800u};
            size_t size = 12, words = 4;
            if (bits == 20) {
                packed[8] = 0x56; packed[9] = 0x78; size = 10;
                expected[0] = 0x80015000u; expected[1] = 0xff026000u;
                expected[2] = 0x7f037000u; expected[3] = 0x01048000u;
            }
            if (channels == 1) {
                packed[4] = bits == 24 ? 5 : 0x56; packed[5] = 6;
                size = bits == 24 ? 6 : 5; words = 2;
            }
            uint32_t actual[5] = {0, 0, 0, 0, 0xdeadbeefu};
            block_t in = {packed, size}, out = {(uint8_t *)actual, words * 4};
            VobExtract(&out, &in, bits, channels);
            assert(memcmp(actual, expected, words * 4) == 0);
            assert(actual[4] == 0xdeadbeefu);
            assert(in.i_buffer == 0);
        }
    }
    return 0;
}
"""

with tempfile.TemporaryDirectory(prefix="phemios-lpcm-check-") as temporary:
    directory = Path(temporary)
    source = directory / "modules/codec/lpcm.c"
    source.parent.mkdir(parents=True)
    source.write_bytes((Path(sys.argv[1]) / "modules/codec/lpcm.c").read_bytes())
    subprocess.run(["patch", "--batch", "--fuzz=0", "-p1", "-i",
                    str(ROOT / "crates/phemios-dvd/native/lpcm-packing.patch")],
                   cwd=directory, check=True)
    code = source.read_text()
    extractor = code[code.rindex("static void VobExtract("):code.index("\nstatic void AobExtract(", code.rindex("static void VobExtract("))]
    harness = directory / "check.c"
    harness.write_text(HARNESS.replace("EXTRACTOR", extractor))
    binary = directory / "check"
    subprocess.run([os.environ.get("CC", "cc"), "-std=gnu11", "-O2",
                    "-fsanitize=undefined", "-fno-sanitize-recover=undefined",
                    str(harness), "-o", str(binary)], check=True)
    subprocess.run([str(binary)], check=True)
print("DVD LPCM: six signed-word/precision cases passed with UBSan")
