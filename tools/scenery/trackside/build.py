"""Model and bake the trackside pieces in Blender. See tools/scenery/README.md.

    blender --background --factory-startup --python-exit-code 1 \
      --python tools/scenery/trackside/build.py

`-- --draft` writes a quick preview with fewer occlusion rays to output/scenery/draft.
Every number comes from a seed, so two full builds write the same bytes.
"""
from hashlib import sha256
from importlib import import_module
from math import pi, sin, cos, sqrt, tau
from pathlib import Path
import struct
import sys
from tempfile import TemporaryDirectory
from time import perf_counter
import zlib

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
sys.path[:0] = [str(ROOT/"tools/stock"),str(HERE)]
import build as stock
from stock_levels import Export, Package
import joinery
import trims

ARGS = sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else []
DRAFT = "--draft" in ARGS
OUT = ROOT/"output/scenery"/("draft" if DRAFT else "")
FONT = ROOT/"node_modules/@fontsource-variable/oswald/files/oswald-latin-wght-normal.woff2"
LEVELS = ("Full","Mid","Far")
# Triangles for one piece at each level. The vertex caps of the plan bind Mid and Far together.
PIECES = {
    "tank": ("Tank",(52000,4400,1700)),
    "searchlight": ("Signal",(12000,900,320)),
    "crossbuck": ("Crossbuck",(3200,320,120)),
    "mailcart": ("Mailcart",(18000,850,110)),
}
RAYS = 24 if DRAFT else 192


def text(value, w, h, centre, height, width=None, weight=0.0):
    """Coverage of a line of Oswald capitals, set in Blender and filled at four samples a pixel."""
    font = bpy.data.fonts.load(str(FONT),check_existing=True)
    curve = bpy.data.curves.new("Line","FONT")
    curve.body,curve.font,curve.size,curve.offset = value,font,1,weight
    curve.resolution_u = 6
    obj = bpy.data.objects.new("Line",curve)
    bpy.context.scene.collection.objects.link(obj)
    bpy.context.view_layer.update()
    data = obj.to_mesh()
    data.calc_loop_triangles()
    xy = np.array([v.co[:2] for v in data.vertices],dtype=np.float64)
    triangles = np.array([t.vertices[:] for t in data.loop_triangles])
    obj.to_mesh_clear()
    bpy.data.objects.remove(obj)
    bpy.data.curves.remove(curve)
    lo,hi = xy.min(axis=0),xy.max(axis=0)
    ky = height/(hi[1]-lo[1])
    kx = ky if width is None else width/(hi[0]-lo[0])
    q = 4
    xy = np.stack(((xy[:,0]-(lo[0]+hi[0])/2)*kx+centre[0],centre[1]-(xy[:,1]-(lo[1]+hi[1])/2)*ky),axis=1)*q
    mask = np.zeros((h*q,w*q),dtype=bool)
    for ids in triangles:
        a,b,c = xy[ids]
        x0,y0 = np.maximum(np.floor(np.minimum(np.minimum(a,b),c)),0).astype(int)
        x1,y1 = np.ceil(np.maximum(np.maximum(a,b),c)).astype(int)+1
        x1,y1 = min(x1,w*q),min(y1,h*q)
        if x0>=x1 or y0>=y1:
            continue
        gx,gy = np.arange(x0,x1)+.5,(np.arange(y0,y1)+.5)[:,None]
        def side(p, r):
            return (r[0]-p[0])*(gy-p[1])-(r[1]-p[1])*(gx-p[0])
        s,t,u = side(a,b),side(b,c),side(c,a)
        mask[y0:y1,x0:x1] |= ((s>=0)&(t>=0)&(u>=0))|((s<=0)&(t<=0)&(u<=0))
    return mask.reshape(h,q,w,q).mean(axis=(1,3)).astype(np.float32)


def png(pixels):
    a = np.clip(np.rint(np.asarray(pixels)*255),0,255).astype(np.uint8)
    h,w,_ = a.shape
    up = np.vstack((np.zeros((1,w*3),dtype=np.uint8),a.reshape(h,-1)[:-1]))
    rows = np.hstack((np.full((h,1),2,dtype=np.uint8),(a.reshape(h,-1)-up).astype(np.uint8)))

    def chunk(kind, data):
        return struct.pack(">I",len(data))+kind+data+struct.pack(">I",zlib.crc32(kind+data))
    return (b"\x89PNG\r\n\x1a\n"+chunk(b"IHDR",struct.pack(">IIBBBBB",w,h,8,2,0,0,0))
            +chunk(b"IDAT",zlib.compress(rows.tobytes(),6))+chunk(b"IEND",b""))


def halve(field):
    n = field.shape[0]//2
    return field.reshape(n,2,n,2,-1).mean(axis=(1,3))


def painted():
    """The sheet takes a while. A draft reuses the last one while the painters are unchanged."""
    if not DRAFT:
        return trims.compose(trims.sheet(text))
    key = sha256((HERE/"trims.py").read_bytes()+(HERE/"brush.py").read_bytes()).hexdigest()[:12]
    saved = OUT/f"sheet-{key}.npz"
    if saved.exists():
        with np.load(saved) as held:
            return held["color"],held["normal"],held["rough"]
    for old in OUT.glob("sheet-*.npz"):
        old.unlink()
    color,normal,rough = trims.compose(trims.sheet(text))
    np.savez(saved,color=color,normal=normal,rough=rough)
    return color,normal,rough


def maps(folder):
    """Colour at 2048, relief and roughness at 1024. Roughness sits in green, as glTF wants it."""
    color,normal,rough = painted()
    small = halve(normal)
    small /= np.linalg.norm(small,axis=-1,keepdims=True)
    surface = np.zeros((*small.shape[:2],3),dtype=np.float32)
    surface[...,0] = 1
    surface[...,1] = halve(rough)[...,0]
    files = {}
    for name,pixels in (("Color",color),("Relief",small*.5+.5),("Surface",surface)):
        path = folder/f"{name}.png"
        path.write_bytes(png(pixels))
        files[name] = path
    return files


def material(files):
    m = bpy.data.materials.new("Satin")
    m.use_backface_culling = True
    tree = m.node_tree
    bsdf = tree.nodes["Principled BSDF"]
    bsdf.inputs["Metallic"].default_value = 0
    bsdf.inputs["Roughness"].default_value = 1
    sheet = tree.nodes.new("ShaderNodeTexImage")
    sheet.image = bpy.data.images.load(str(files["Color"]),check_existing=True)
    tree.links.new(sheet.outputs[0],bsdf.inputs["Base Color"])
    return m


def editable(m, files):
    """The .blend shows the same relief, roughness and baked shade as the game."""
    tree = m.node_tree
    bsdf = tree.nodes["Principled BSDF"]
    base = bsdf.inputs["Base Color"]
    shade = tree.nodes.new("ShaderNodeVertexColor")
    shade.layer_name = "Finish"
    multiply = tree.nodes.new("ShaderNodeMix")
    multiply.data_type,multiply.blend_type = "RGBA","MULTIPLY"
    multiply.inputs[0].default_value = 1
    tree.links.new(base.links[0].from_socket,multiply.inputs[6])
    tree.links.new(shade.outputs[0],multiply.inputs[7])
    tree.links.new(multiply.outputs[2],base)
    for name,slot in (("Relief","Normal"),("Surface","Roughness")):
        node = tree.nodes.new("ShaderNodeTexImage")
        node.image = bpy.data.images.load(str(files[name]),check_existing=True)
        node.image.colorspace_settings.name = "Non-Color"
        if name=="Relief":
            bump = tree.nodes.new("ShaderNodeNormalMap")
            tree.links.new(node.outputs[0],bump.inputs["Color"])
            tree.links.new(bump.outputs[0],bsdf.inputs["Normal"])
        else:
            split = tree.nodes.new("ShaderNodeSeparateColor")
            tree.links.new(node.outputs[0],split.inputs[0])
            tree.links.new(split.outputs[1],bsdf.inputs["Roughness"])


def hemisphere(n):
    rays = []
    for i in range(n):
        z = 1-(2*i+1)/n
        r = sqrt(1-z*z)
        a = i*pi*(3-sqrt(5))
        rays.append(Vector((r*cos(a),r*sin(a),z)))
    return rays


def solid(label, piece, m):
    data = bpy.data.meshes.new(label)
    data.from_pydata([stock.blender(Vector(round(c*2048)/2048 for c in p)) for p in piece.points],[],
                     piece.faces,shade_flat=False)
    if data.validate(verbose=True):
        raise ValueError(f"Invalid topology in {label}")
    layer = data.uv_layers.new(name="Sheet")
    flat = [c for face in piece.corners for u,v in face for c in (u,1-v)]
    layer.uv.foreach_set("vector",flat)
    data.set_sharp_from_angle(angle=1.12)
    for polygon,soft in zip(data.polygons,piece.soft,strict=True):
        if soft:
            for loop in polygon.loop_indices:
                data.edges[data.loops[loop].edge_index].use_edge_sharp = False
    data.update()
    data.materials.append(m)
    return data


def sight(points, tree, lamp):
    """How openly these points lie in view of the piece's own work lamp, with soft edges."""
    place,aim,reach = stock.blender(Vector(lamp[0])),stock.blender(Vector(lamp[1])),lamp[2]
    side = aim.orthogonal().normalized()
    other = aim.cross(side)
    clear = 0
    for origin in points:
        for i in range(6):
            a = tau*i/6
            to = place+side*(.10*cos(a))+other*(.10*sin(a))-origin
            # The lamp's own dome does not count as something in the way.
            clear += to.length<reach and tree.ray_cast(origin,to.normalized(),max(to.length-.24,.001))[3] is None
    return clear/6/max(len(points),1)


def alpha(kind, seen=0.0):
    """Two bits say what a surface is: bare, painted, a lamp, or a lamp in the placement's colour.
    Painted surfaces take the placement's own shade. Six bits hold its sight of the work lamp."""
    return (64*kind+round(63*seen))/255


def shade(data, piece, tree, reach, lamp):
    """Bake occlusion into colour, and kind and sight of the work lamp into alpha. The game works
    out the lamplight itself. Lamps keep their colour as data."""
    layer = data.color_attributes.new(name="Finish",type="BYTE_COLOR",domain="POINT")
    data.color_attributes.active_color = layer
    rays = hemisphere(RAYS)
    # Read every normal before writing any colour. Each write makes Blender work them all out again.
    spots = [(v.co.copy(),v.normal.copy()) for v in data.vertices]
    # A corner of a long face speaks for the half of it that it colours, not for its own point.
    # Faces turned from the lamp get none of its light in any case.
    views = [[] for _ in spots]
    if lamp:
        bulb = stock.blender(Vector(lamp[0]))
        for face in data.polygons:
            for v in face.vertices:
                if face.normal.dot(bulb-spots[v][0])>0:
                    views[v] += [spots[v][0].lerp(face.center,t)+face.normal*.014 for t in (.04,.35,.7)]
    colors = []
    for (place,normal),view,tint,mask,lens in zip(spots,views,piece.tints,piece.masks,piece.lamps,strict=True):
        if lens:
            colors += (*tint,alpha(2+mask))
            continue
        origin = place+normal*.014
        hits = total = 0.0
        for ray in rays:
            weight = normal.dot(ray)
            if weight<=.04:
                continue
            total += weight
            distance = tree.ray_cast(origin,ray,reach)[3]
            if distance is not None:
                hits += weight*(1-distance/reach)**1.3
        dark = 1-.80*(hits/total if total else 0)
        colors += (tint[0]*dark,tint[1]*dark,tint[2]*dark,alpha(int(mask),sight(view,tree,lamp) if view else 0))
    layer.data.foreach_set("color",colors)


def ground():
    r = 9
    return [Vector((-r,-r,0)),Vector((r,-r,0)),Vector((r,r,0)),Vector((-r,r,0))]


def export(level, folder, files, wanted):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    joinery.lod.select(level)
    satin = material(files)
    report = []
    for module,(pivot_name,budget) in PIECES.items():
        if module not in wanted:
            continue
        source = import_module(module)
        piece = joinery.bench
        piece.clear(source.SEED)
        source.build()
        pivot = stock.add(pivot_name,Vector())
        for label,(place,aim) in getattr(source,"MARKERS",{}).items():
            mark = stock.add(label,Vector(place),pivot)
            mark.rotation_mode = "QUATERNION"       # glTF's +Z, which is -Y here, looks along the beam
            mark.rotation_quaternion = Vector((0,-1,0)).rotation_difference(stock.blender(Vector(aim)))
        label = f"{pivot_name}_Satin"
        obj = stock.add(label,Vector(),pivot,solid(label,piece,satin))
        bpy.context.view_layer.update()
        floor = ground()
        tree = BVHTree.FromPolygons(
            floor+[v.co.copy() for v in obj.data.vertices],
            [(0,1,2,3)]+[tuple(len(floor)+i for i in face.vertices) for face in obj.data.polygons])
        # Fail before the slow part.
        triangles = sum(len(face)-2 for face in piece.faces)
        limit = budget[LEVELS.index(level)]
        report.append(f"{pivot_name:10}{level:5}{triangles:7} of {limit}")
        if triangles>limit:
            raise ValueError(f"{pivot_name} {level} has {triangles} triangles, over {limit}")
        started = perf_counter()
        shade(obj.data,piece,tree,source.REACH,getattr(source,"LAMP",None))
        soften = obj.modifiers.new("Arrises","WEIGHTED_NORMAL")
        soften.keep_sharp = True
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=soften.name)
        print(f"{pivot_name} {level}: baked in {perf_counter()-started:.0f} s",flush=True)
    print("\n".join(report))
    path = folder/f"{level}.glb"
    bpy.ops.export_scene.gltf(filepath=str(path),export_format="GLB",export_yup=True,
                              export_vertex_color="ACTIVE",export_all_vertex_colors=False,
                              export_animations=False,export_cameras=False,export_lights=False,
                              export_extras=False,export_texcoords=True,export_image_format="NONE")
    if level=="Full" and not DRAFT:
        editable(satin,files)
        for image in bpy.data.images:
            if image.filepath:
                image.pack()
        bpy.ops.wm.save_as_mainfile(filepath=str(OUT/"trackside.blend"))
    return Export(path,(120000,12))


def main():
    wanted = [a for a in ARGS if not a.startswith("--")] or list(PIECES)
    if set(wanted)-set(PIECES):
        raise ValueError(f"Unknown piece in {wanted}")
    OUT.mkdir(parents=True,exist_ok=True)
    with TemporaryDirectory(dir=OUT) as tmp:
        folder = Path(tmp)
        files = maps(folder)
        levels = [export(level,folder,files,wanted) for level in LEVELS]
        if any(set(level.rig)!=set(levels[0].rig) for level in levels):
            raise ValueError("A pivot changed between levels")
        # The maps are attached here, not by the exporter, so every level shares one copy.
        levels[0].data["samplers"] = [{"magFilter":9729,"minFilter":9987}]
        scene = Package(levels[0],files["Color"].read_bytes(),True,png=True)
        scene.doc["images"][0]["name"] = "Color"
        for name in ("Relief","Surface"):
            scene.add_image(name,files[name].read_bytes())
        for m in scene.doc["materials"]:
            paint = m["pbrMetallicRoughness"]
            paint["baseColorTexture"] = {"index":0}
            paint.pop("baseColorFactor",None)
            m["normalTexture"] = {"index":1}
            paint["metallicRoughnessTexture"] = {"index":2}
            paint["metallicFactor"],paint["roughnessFactor"] = 0,1
        (OUT/"trackside.glb").write_bytes(scene.combined(*levels))


if __name__=="__main__":
    main()
