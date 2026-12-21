#!/usr/bin/env bash
# Full pipeline: timeline -> audio mix -> frames -> MP4 (1080x1920, 30 fps, H.264 + AAC, -14 LUFS).
# Re-running skips frames that already exist (render.mjs --resume).
set -euo pipefail
cd "$(dirname "$0")"
python3 build_timeline.py
python3 mix_audio.py
[ "${SKIP_FRAMES:-0}" = 1 ] || node render.mjs --resume 1
ffmpeg -y -v error -framerate 30 -i out/frames/%05d.jpg -i out/mix.wav \
  -c:v libx264 -preset slow -crf 18 -pix_fmt yuv420p -movflags +faststart \
  -af "loudnorm=I=-14:TP=-1.5:LRA=11" -c:a aac -b:a 192k -ar 48000 -shortest \
  out/bapak-pulang.mp4
ffprobe -v error -show_entries stream=codec_name,width,height,r_frame_rate -show_entries format=duration -of compact out/bapak-pulang.mp4
