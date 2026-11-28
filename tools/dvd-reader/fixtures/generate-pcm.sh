#!/usr/bin/env bash
# Native-clock DVD fixtures, with original deterministic PCM24 and real interactive menus.
set -euo pipefail
fixtures="$(cd "$(dirname "$0")" && pwd)"
output="${1:?Supply a new disposable directory}"
rate="${2:-96000}"
channels="${3:-2}"
bits="${4:-24}"
case "$bits" in 16) sample_fmt=s16;; 24) sample_fmt=s32;; *) exit 1;; esac
mkdir "$output"
cp "$fixtures"/*.png "$fixtures/spu.xml" "$output/"
python3 "$fixtures/write-pcm.py" "$output/source.wav" "$rate" "$channels" "$bits"
cd "$output"
ffmpeg -hide_banner -loglevel error -f lavfi -i 'color=c=black:s=720x576:r=25' -f lavfi -i 'anullsrc=r=48000:cl=stereo' -t 2 -target pal-dvd -aspect 4:3 -y menu.mpg
ffmpeg -hide_banner -loglevel error -f lavfi -i 'color=c=green:s=720x576:r=25' -i source.wav -t 11 -target pal-dvd -b:v 300k -aspect 4:3 -c:a pcm_dvd -ar "$rate" -ac "$channels" -sample_fmt "$sample_fmt" -y title.mpg
python3 "$fixtures/fix-lpcm-pes.py" title.mpg
"${SPUMUX:-spumux}" spu.xml < menu.mpg > menu-buttons.mpg
cat > dvd.xml <<XML
<dvdauthor dest="disc"><vmgm><menus><video format="pal" aspect="4:3"/><pgc entry="title"><vob file="menu-buttons.mpg" pause="inf"/><button name="play">jump title 1;</button></pgc></menus></vmgm><titleset><titles><video format="pal" aspect="4:3"/><audio format="pcm" quant="${bits}bps"/><pgc><vob file="title.mpg" chapters="0,00:00:03,00:00:06"/><post>call vmgm menu 1;</post></pgc></titles></titleset></dvdauthor>
XML
"${DVDAUTHOR:-dvdauthor}" -x dvd.xml
