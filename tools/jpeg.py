"""Recode the shipped JPEGs without touching a pixel.

    python3 -m venv output/jpeg
    output/jpeg/bin/pip install mozjpeg-lossless-optimization==1.3.3 pillow==13.0.0
    output/jpeg/bin/python tools/jpeg.py

Keeps the same quantized coefficients in progressive scans with their own Huffman tables. The colour
profile stays, because browsers apply it; camera and editor tags go. A file is written only when it is
smaller and decodes to the same pixels under the same profile.
"""

from io import BytesIO
from pathlib import Path

from mozjpeg_lossless_optimization import COPY_MARKERS, optimize
from PIL import Image

PUBLIC = Path(__file__).resolve().parent.parent / "public"


def look(data):
    image = Image.open(BytesIO(data))
    turn = image.getexif().get(0x0112, 1)
    return image.mode, image.size, turn, image.info.get("icc_profile"), image.tobytes()


saved = 0
for path in sorted(PUBLIC.rglob("*.jpg")):
    before = path.read_bytes()
    after = optimize(before, copy=COPY_MARKERS.ICC)
    if len(after) >= len(before):
        continue
    if look(after) != look(before):
        raise SystemExit(f"{path.name} would change, so it was left alone")
    path.write_bytes(after)
    saved += len(before) - len(after)
    print(f"{path.relative_to(PUBLIC)} {len(before)} -> {len(after)}")
print(f"{saved} bytes saved")
