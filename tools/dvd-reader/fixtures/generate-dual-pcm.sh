#!/usr/bin/env bash
# Two independent original LPCM programmes for native audio-track switching.
set -euo pipefail
fixtures="$(cd "$(dirname "$0")" && pwd)"
output="${1:?Supply a new disposable directory}"
bash "$fixtures/generate-pcm.sh" "$output" 48000 2 16
python3 "$fixtures/write-pcm.py" "$output/alternate.wav" 96000 2 24
cd "$output"
ffmpeg -hide_banner -loglevel error -f lavfi -i 'color=c=green:s=720x576:r=25' -i source.wav -i alternate.wav \
  -map 0:v -map 1:a -map 2:a -t 11 -target pal-dvd -b:v 300k -aspect 4:3 -c:a pcm_dvd \
  -ar:a:0 48000 -ar:a:1 96000 -ac:a 2 -sample_fmt:a:0 s16 -sample_fmt:a:1 s32 -y title-dual.mpg
python3 "$fixtures/fix-lpcm-pes.py" title-dual.mpg 0xa0
python3 "$fixtures/fix-lpcm-pes.py" title-dual.mpg 0xa1
python3 - <<'XML'
from pathlib import Path
text = Path("dvd.xml").read_text()
assert text.count('dest="disc"') == 1
assert text.count('<audio format="pcm" quant="16bps"/>') == 1
assert text.count('file="title.mpg"') == 1
text = text.replace('dest="disc"', 'dest="dual-disc"')
text = text.replace('<audio format="pcm" quant="16bps"/>', '<audio format="pcm" quant="16bps"/><audio format="pcm" quant="24bps"/>')
text = text.replace('file="title.mpg"', 'file="title-dual.mpg"')
Path("dvd-dual.xml").write_text(text)
XML
"${DVDAUTHOR:-dvdauthor}" -x dvd-dual.xml
