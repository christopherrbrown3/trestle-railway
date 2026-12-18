"""Build 917 and its tender at all viewing distances with the stock exporter.

Blender --background --factory-startup --python-exit-code 1 \
  --python tools/stock/northern_levels.py

Append -- --fast for unbaked previews only.
"""
import json
from pathlib import Path
import sys

sys.path.insert(0,str(Path(__file__).resolve().parent))
import build
from northern_parts import lod


KINDS = ("northern","northerntender")


def signature(path):
    """No detail switch may move or remove a rig point or change its parent."""
    data = path.read_bytes()
    gltf = json.loads(data[20:20+int.from_bytes(data[12:16],"little")])
    nodes = gltf["nodes"]
    parents = {i:node for node in nodes for i in node.get("children",[])}
    rig = {}
    for i,node in enumerate(nodes):
        name = node["name"]
        if name in rig:
            raise ValueError(f"Duplicate node {name} in {path}")
        parent = parents.get(i,{})
        finishes = ()
        if "mesh" in node:
            mesh = gltf["meshes"][node["mesh"]]
            finishes = tuple(gltf["materials"][p["material"]]["name"] for p in mesh["primitives"])
        rig[name] = (parent.get("name"),node.get("translation"),node.get("rotation"),
                     node.get("scale"),finishes)
        if "Chassis" in finishes:
            anchor = parent["name"]
            z = parent.get("translation",(0,0,0))[2]
            if z!=0 or not anchor.startswith(("Body","Driver","Front","Rear","Pilot","Trailing")):
                raise ValueError(f"Chassis attached to {anchor} at z={z} in {path}")
    return rig


def run():
    root,out = build.PUBLIC,build.OUT
    build.ARGS = [*KINDS]+(["--fast"] if "--fast" in build.ARGS else [])
    rigs = {}
    for level in ("full","middle","far"):
        lod.select(level)
        build.OUT = out if lod.full else out / level
        build.PUBLIC = build.OUT
        build.run()
        for kind in KINDS:
            model = build.OUT / f"{kind}.glb"
            actual = signature(model)
            if lod.full:
                rigs[kind] = actual
            elif actual!=rigs[kind]:
                other = rigs[kind]
                diff = [k for k in actual.keys()|other.keys() if actual.get(k)!=other.get(k)]
                raise ValueError(f"{kind} {level} rig differs at {sorted(diff)}")
    root.mkdir(exist_ok=True,parents=True)
    for folder,suffix in ((out,""),(out/"middle","-middle"),(out/"far","-far")):
        for kind in KINDS:
            (folder/f"{kind}.glb").replace(root/f"{kind}{suffix}.glb")


if __name__=="__main__":
    run()
