"""Build the two base GLBs, their detail libraries and six editable scenes.

Append -- --raw to export the combined PNG-backed inputs for npm run stock:pack
using only Blender 5.2.1 LTS. Optionally name northern or northerntender.

The direct build also uses Basis Universal 1.16.3. Set BASISU to the executable
if it isn't on PATH. One way to obtain that encoder on an Apple Silicon Mac:

    mkdir -p output/encoder
    npm pack --ignore-scripts --pack-destination output/encoder @gpu-tex-enc/basis@1.16.4
    tar -C output/encoder -xzf output/encoder/gpu-tex-enc-basis-1.16.4.tgz package/bin/darwin-arm64/basisu
    export BASISU="$PWD/output/encoder/package/bin/darwin-arm64/basisu"
    /Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup \\
      --python-exit-code 1 --python tools/stock/northern_levels.py

Append -- --fast for unbaked previews in output/stock/preview only.
"""
import os
from pathlib import Path
import shutil
import sys
from tempfile import TemporaryDirectory

sys.path.insert(0,str(Path(__file__).resolve().parent))
import build
from northern_parts import lod
from stock_levels import assemble, finish_map

BUDGETS = {
    "northern": (((300000,96),(46000,42),(10000,16)),12),
    "northerntender": (((80000,32),(14000,14),(3000,6)),11),
}


def run(kinds=None, *, raw=False):
    kinds = kinds or build.selected(BUDGETS)
    basisu = None if raw else shutil.which(os.environ.get("BASISU","basisu"))
    if not raw and not basisu:
        raise RuntimeError("Set BASISU to the Basis Universal encoder. See northern_levels.py.")
    fast = "--fast" in build.ARGS
    out = build.OUT
    root = build.RAW if raw else (out/"preview" if fast else build.PUBLIC)
    out.mkdir(exist_ok=True,parents=True)
    with TemporaryDirectory(dir=out) as temp:
        paths = {kind:[] for kind in kinds}
        for level in ("full","middle","far"):
            lod.select(level)
            destination = Path(temp)/level
            build.run(kinds,destination,out if lod.full else out/level)
            for kind in paths:
                paths[kind].append(destination/f"{kind}.glb")

        texture = finish_map(basisu,Path(temp))
        products = {}
        for kind,files in paths.items():
            products.update(assemble(kind,files,texture,*BUDGETS[kind],raw=raw))

        # Publish only after the exporter and all rig and budget checks pass.
        root.mkdir(exist_ok=True,parents=True)
        for name,data in products.items():
            print(f"{name}: {len(data):,} bytes")
            stage = Path(temp)/name
            stage.write_bytes(data)
            stage.replace(root/name)


if __name__=="__main__":
    run(raw="--raw" in build.ARGS)
