#!/bin/sh
# Films the demo and encodes it: demo/still-reading-demo.mp4 (720x1280, 30 fps). Needs Playwright, Chrome and ffmpeg.
set -e
cd "$(dirname "$0")"
node build/build.mjs
node scripts/demo.js
cd demo
rm -f scene-*.mp4 scenes.txt
for f in frames/*.txt; do
  n=$(basename "$f" .txt)
  ffmpeg -loglevel error -y -f concat -safe 0 -i "$f" -vf "fps=30,scale=720:1280:flags=lanczos,format=yuv420p" -c:v libx264 -crf 20 -preset veryfast -pix_fmt yuv420p "tmp-$n.mp4"
  mv "tmp-$n.mp4" "scene-$n.mp4"
  echo "file '$PWD/scene-$n.mp4'" >> scenes.txt
done
ffmpeg -loglevel error -y -f concat -safe 0 -i scenes.txt -c copy -movflags +faststart tmp-demo.mp4
mv tmp-demo.mp4 still-reading-demo.mp4
echo "wrote demo/still-reading-demo.mp4"
