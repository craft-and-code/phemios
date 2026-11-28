#!/usr/bin/env bash
# Original synthetic media only. Requires FFmpeg, dvdauthor and spumux on PATH.
set -euo pipefail
fixtures="$(cd "$(dirname "$0")" && pwd)"
output="${1:?Supply a new disposable output directory}"
mkdir "$output"
cp "$fixtures"/*.png "$fixtures"/*.xml "$output/"
cd "$output"
ffmpeg -hide_banner -loglevel error -f lavfi -i 'color=c=black:s=720x576:r=25' -f lavfi -i 'anullsrc=r=48000:cl=stereo' -t 2 -target pal-dvd -aspect 4:3 -y menu.mpg
ffmpeg -hide_banner -loglevel error -f lavfi -i 'color=c=green:s=720x576:r=25' -f lavfi -i 'sine=frequency=440:sample_rate=48000' -t 10 -target pal-dvd -aspect 4:3 -ac 2 -y title.mpg
"${SPUMUX:-spumux}" spu.xml < menu.mpg > menu-buttons.mpg
"${DVDAUTHOR:-dvdauthor}" -x dvd.xml
