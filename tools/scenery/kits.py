"""Build the land kits. Run in a factory-startup Blender background process.

    blender --background --factory-startup --python-exit-code 1 --python tools/scenery/kits.py -- rock

Add `--sheet` to render every piece to output/scenery/ for review.
"""
import sys
from importlib import import_module
from math import radians
from pathlib import Path

import bpy
from mathutils import Vector

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import land

KITS = ("rock", "portal", "undergrowth", "abutment", "trestle")


def studio(path, target, away, height, span, size=(1600, 800)):
    """A low warm sun over a cool sky, near enough to the game's opening hour."""
    scene = bpy.context.scene
    if not scene.world:
        sun = bpy.data.lights.new("Sun", "SUN")
        sun.energy, sun.angle, sun.color = 4.4, .01, (1, .8, .58)
        land.link("Sun", sun).rotation_euler = (radians(62), 0, radians(-50))
        scene.world = bpy.data.worlds.new("Sky")
        scene.world.use_nodes = True
        light = scene.world.node_tree.nodes["Background"].inputs
        light[0].default_value, light[1].default_value = (.34, .44, .66, 1), .5
        scene.camera = land.link("Camera", bpy.data.cameras.new("Camera"))
        scene.camera.data.type = "ORTHO"
        scene.render.engine = "BLENDER_EEVEE"
        scene.eevee.taa_render_samples = 16
        scene.view_settings.view_transform = "AgX"
    eye = Vector((target[0]+away*.35, -away, height))
    scene.camera.location = eye
    scene.camera.rotation_euler = (Vector(target)-eye).to_track_quat("-Z", "Y").to_euler()
    scene.camera.data.ortho_scale = span
    scene.render.resolution_x, scene.render.resolution_y = size
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)


def sheet(kit, module, objects):
    """One row per level, then the pieces laid as the game lays them, to judge the modelling
    before it goes on the board."""
    plants = kit == "undergrowth"
    land.review(objects, *([None] if plants else []))
    x = 0
    for name in [o.name for o in objects if not o.name.endswith(("_Mid", "_Far"))]:
        size = bpy.data.objects[name].dimensions
        for row, suffix in enumerate(land.SUFFIX):
            obj = bpy.data.objects.get(name+suffix)
            if obj:
                obj.location = (x+size.x/2, 0, row*2.1)
        x += size.x+.4
    if plants:
        studio(land.OUT/f"{kit}-levels.png", (x/2, 2.3, .35), 20, 8, x+.4, (2400, 1000))
    else:
        studio(land.OUT/f"{kit}-levels.png", (x/2, 0, 2.6), 20, 4, x+1, (2000, 700))
    if hasattr(module, "scene"):
        for obj in objects:
            obj.hide_render = True
        target, span = module.scene()
        studio(land.OUT/f"{kit}-scene.png", target, 14, 5, span, (1600, 1000))


def main():
    args = sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else []
    chosen = [a for a in args if not a.startswith("--")] or KITS
    land.OUT.mkdir(parents=True, exist_ok=True)
    for kit in chosen:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        module = import_module(kit)
        objects = module.build()
        for obj in objects:
            print(f"{obj.name:16} {land.triangles(obj):6} triangles")
        land.export(land.OUT/f"{kit}.glb", getattr(module, "UV", False))
        bpy.ops.wm.save_as_mainfile(filepath=str(land.OUT/f"{kit}.blend"))
        if "--sheet" in args:
            sheet(kit, module, objects)


if __name__ == "__main__":
    main()
