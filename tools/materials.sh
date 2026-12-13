#!/bin/bash
# Fetch original CC0 surfaces, retain 1K detail where it reads from the cab.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p output/raw public/materials
pack() {
  local id=$1 name=$2 size=$3 quality=$4
  local src="output/raw/${id}_1K-JPG"
  if [ ! -f "$src.zip" ]; then
    curl -fsSL --retry 2 "https://ambientcg.com/get?file=${id}_1K-JPG.zip" -o "$src.zip"
  fi
  unzip -qo "$src.zip" '*_Color.jpg' '*_NormalGL.jpg' -d output/raw
  sips -Z "$size" -s format jpeg -s formatOptions "$quality" "${src}_Color.jpg" --out "public/materials/$name.jpg"
  if [ -n "${5-}" ]; then
    sips -Z "$5" -s format jpeg -s formatOptions 84 "${src}_NormalGL.jpg" --out "public/materials/$name-n.jpg"
  fi
}
pack Rock028 rock 1024 87 1024
pack Grass004 grass 1024 85
pack Ground037 scrub 512 80
pack Gravel024 ballast 1024 86 512
pack Bricks108A masonry 1024 86 1024
pack Wood042 oak 512 85
if [ ! -f output/raw/alps_field.jpg ]; then
  curl -fsSL --retry 2 'https://dl.polyhaven.org/file/ph-assets/HDRIs/extra/Tonemapped%20JPG/alps_field.jpg' -o output/raw/alps_field.jpg
fi
sips -Z 3072 -s format jpeg -s formatOptions 85 output/raw/alps_field.jpg --out public/materials/alps.jpg
