"""Bake the Laurel Gap tipple. Run in a factory-startup Blender background process."""
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

import bpy

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parent/"stock"), str(HERE)]
import build as stock
from finish import weather_material
import geometry as g
from stock_levels import Export, Package
import sheet
import tipple


OUT = stock.ROOT/"output/scenery"
# The smaller levels have local guardrails inside B6's 14k/8 cap.
LEVELS = {"Full": (14000,8), "Mid": (7000,5), "Far": (3000,4)}


def export(level, directory, image):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    g.reset()
    sheet.patches.clear()
    tipple.build(level)
    g.FINISH["Glow"] = ("ffffff",.31,.05,1)
    g.FINISH["Satin"] = ("ffffff",.68,.21,1)
    texture = bpy.data.images.load(str(image))
    texture.pack()
    pivot = stock.add("Tipple",g.ORIGIN)
    meshes = []
    for finish,batch in g.parts["Tipple"].batches.items():
        label = "Tipple_"+finish
        material = stock.material(finish,None)
        weather_material(material,texture)
        if finish=="Glow":
            bsdf = material.node_tree.nodes["Principled BSDF"]
            bsdf.inputs["Emission Color"].default_value = (1,.46,.12,1)
            bsdf.inputs["Emission Strength"].default_value = .12
        mesh = stock.mesh(label,batch,material)
        # Preserve float metres. Snap away sub-millimetre construction noise
        # before calculating normals and baking contact shadows.
        for v in mesh.vertices:
            v.co = tuple(round(x*2048)/2048 for x in v.co)
        mesh.update()
        meshes.append((stock.add(label,g.ORIGIN,pivot,mesh),batch.colors,finish))

    bpy.context.view_layer.update()
    tree = stock.occluders(meshes)
    for obj,colors,finish in meshes:
        stock.bake(obj,colors,finish,tree if finish!="Glow" else None)
        sheet.unwrap(obj.data,finish)
        if finish=="Satin":
            # Give the broad faces priority at the hand-cut bevels.
            normals = obj.modifiers.new("Mill edges","WEIGHTED_NORMAL")
            normals.keep_sharp = True
            bpy.context.view_layer.objects.active = obj
            bpy.ops.object.modifier_apply(modifier=normals.name)

    path = directory/(level+".glb")
    bpy.ops.export_scene.gltf(filepath=str(path), export_format="GLB", export_yup=True,
                              export_vertex_color="ACTIVE", export_all_vertex_colors=False,
                              export_animations=False, export_cameras=False, export_lights=False,
                              export_extras=False, export_texcoords=True)
    if level=="Full":
        for obj,_,_ in meshes:
            stock.editable_material(obj.data.materials[0])
        bpy.ops.wm.save_as_mainfile(filepath=str(OUT/"tipple.blend"))
    return Export(path,LEVELS[level])


def main():
    OUT.mkdir(parents=True,exist_ok=True)
    with TemporaryDirectory(dir=OUT) as tmp:
        folder = Path(tmp)
        png = folder/"Mill.png"
        atlas = sheet.paint()
        atlas.filepath_raw = str(png)
        atlas.file_format = "PNG"
        atlas.save()
        levels = [export(level,folder,png) for level in LEVELS]
        full = levels[0]
        if any(m.rig!=full.rig or set(m.finishes)!=set(full.finishes) for m in levels):
            raise ValueError("Tipple pivot or finishes changed between levels")
        scene = Package(full,png.read_bytes(),True,png=True)
        scene.doc["images"][0]["name"] = "Mill"
        # The same dimmer controls work lights and a few banks of glazing.
        # Use the window bars in the colour map as the mask for their light.
        glow = next(m for m in scene.doc["materials"] if m["name"]=="Glow")
        glow["emissiveTexture"] = {"index":0}
        (OUT/"tipple.glb").write_bytes(scene.combined(*levels))


if __name__=="__main__":
    main()
