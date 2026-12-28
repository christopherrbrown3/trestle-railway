"""Model and bake the buildings of Laurel Gap in Blender. See README.md beside this file.

    blender --background --factory-startup --python-exit-code 1 --python tools/scenery/town/build.py

`-- --draft` bakes with fewer rays. `-- depot` builds only what is named. Every number comes
from a seed, so two full builds write the same bytes.
"""
from hashlib import sha256
from importlib import import_module
from importlib.util import module_from_spec, spec_from_file_location
import json
from math import cos, sin
from pathlib import Path
import sys
from time import perf_counter

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
sys.path[:0] = [str(HERE),str(HERE.parent/"trackside"),str(ROOT/"tools/stock")]
import trims
import joinery
import shell

_spec = spec_from_file_location("yard_build",HERE.parent/"trackside/build.py")
yard = module_from_spec(_spec)
_spec.loader.exec_module(yard)
stock = yard.stock

ARGS = sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else []
DRAFT = "--draft" in ARGS
OUT = ROOT/"output/scenery/town"
LEVELS = ("Full","Mid","Far")
SUFFIX = {"Full":"","Mid":"_Mid","Far":"_Far"}
BUILDINGS = ("depot","house","store","chapel")
RAYS = 20 if DRAFT else 128
SAMPLES = 6             # copies of a part whose shade is averaged into it


class Shape:
    """What one build left on the bench."""
    def __init__(self):
        for key in ("points","tints","masks","lamps","faces","corners","soft"):
            setattr(self,key,list(getattr(joinery.bench,key)))
        # A strip that fills the sheet may round past its edge, and only 0 to 1 packs small.
        self.corners = [tuple((min(1,max(0,u)),min(1,max(0,v))) for u,v in c) for c in self.corners]


def maps():
    """Paint the sheet, or take the last one while the painters are unchanged."""
    sources = [HERE/"trims.py",HERE.parent/"trackside/trims.py",HERE.parent/"trackside/brush.py"]
    key = sha256(b"".join(p.read_bytes() for p in sources)).hexdigest()
    names = ("Color","Relief","Surface")
    files = {name:OUT/f"{name}.png" for name in names}
    stamp = OUT/"sheet.txt"
    if stamp.exists() and stamp.read_text()==key and all(f.exists() for f in files.values()):
        return files
    color,normal,rough = trims.compose(trims.sheet(yard.text))
    small = yard.halve(normal)
    small /= np.linalg.norm(small,axis=-1,keepdims=True)
    surface = np.zeros((*small.shape[:2],3),dtype=np.float32)
    surface[...,0] = 1
    surface[...,1] = yard.halve(rough)[...,0]
    for name,pixels in (("Color",color),("Relief",small*.5+.5),("Surface",surface)):
        files[name].write_bytes(yard.png(pixels))
    stamp.write_text(key)
    return files


def turn(p, yaw):
    c,s = cos(yaw),sin(yaw)
    return Vector((p.x*c+p.z*s,p.y,p.z*c-p.x*s))


def openness(tree, spots, rays):
    """1 where a point sees the whole sky over its surface, less in corners and under eaves.

    A board's top edge lies under the next lap, and a wall's corners behind their trim. Seen from
    there the whole board would go black, so each point looks again from clear of such cover.
    """
    near,clear = (_openness(tree,spots,rays,out) for out in (.014,.055))
    return [max(a,b) for a,b in zip(near,clear)]


def _openness(tree, spots, rays, off):
    out = []
    reach = 2.6
    for place,normal in spots:
        origin = place+normal*off
        hits = total = 0.0
        for ray in rays:
            weight = normal.dot(ray)
            if weight<=.04:
                continue
            total += weight
            distance = tree.ray_cast(origin,ray,reach)[3]
            if distance is not None:
                hits += weight*(1-distance/reach)**1.3
        out.append(1-.86*(hits/total if total else 0))
    return out


def finish(data, shape, shade):
    layer = data.color_attributes.new(name="Finish",type="BYTE_COLOR",domain="POINT")
    data.color_attributes.active_color = layer
    colors = []
    for tint,mask,lamp,light in zip(shape.tints,shape.masks,shape.lamps,shade,strict=True):
        if lamp:
            colors += (*(min(1,c) for c in tint),yard.alpha(2+mask))
        else:
            colors += (*(min(1,c*light) for c in tint),yard.alpha(int(mask)))
    layer.data.foreach_set("color",colors)


def soften(obj):
    modifier = obj.modifiers.new("Arrises","WEIGHTED_NORMAL")
    modifier.keep_sharp = True
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=modifier.name)


def raise_building(module, level, satin):
    """One building at one level: each of its parts once, and where the copies stand.

    A building may come in several variants that share parts. The shell of each is a part too,
    named after the variant and set down once.
    """
    started = perf_counter()
    source = import_module(module)
    bench = joinery.bench
    shell.PARTS.clear()
    variants = getattr(source,"VARIANTS",(source.PIVOT,))
    shapes,places = {},[]
    for number,variant in enumerate(variants):
        shell.PLACES.clear()
        bench.clear(source.SEED+17*number)
        source.build(*([variant] if len(variants)>1 else []))
        shapes[variant] = Shape()
        places += [(number,variant,Vector(),0.0,0)]+[(number,*p) for p in shell.PLACES]
    for i,(name,(build,_)) in enumerate(shell.PARTS.items()):
        bench.clear(source.SEED+101*(i+1))
        build()
        shapes[name] = Shape()
    # Everything stands in its place while the shade is baked, each variant on ground of its own.
    trees = []
    for number in range(len(variants)):
        points,faces = yard.ground(),[(0,1,2,3)]
        points = [Vector((4*p.x,4*p.y,source.GRADE)) for p in points]
        for where,name,at,yaw,_ in places:
            if where!=number:
                continue
            base = len(points)
            points += [stock.blender(turn(p,yaw)+at) for p in shapes[name].points]
            faces += [tuple(base+i for i in f) for f in shapes[name].faces]
        trees.append(BVHTree.FromPolygons(points,faces))
    pivot = stock.add(source.PIVOT,Vector())
    rays = yard.hemisphere(RAYS)
    few = yard.hemisphere(24)
    factors = [1.0]*len(places)
    totals = [0]*len(variants)
    held = {}
    for name,shape in shapes.items():
        if not shape.faces:
            continue
        label = f"{source.PIVOT}-{name}_Satin"
        data = yard.solid(label,shape,satin)
        spots = [(v.co.copy(),v.normal.copy()) for v in data.vertices]
        mine = [i for i,p in enumerate(places) if p[1]==name]
        for i in mine:
            totals[places[i][0]] += sum(len(f)-2 for f in shape.faces)
        def stand(i):
            _,_,at,yaw,_ = places[i]
            def go(p):                       # the same turn in Blender's axes
                c,s = cos(yaw),sin(yaw)
                return Vector((p.x*c-p.y*s,p.x*s+p.y*c,p.z))
            move = stock.blender(at)
            return [(go(p)+move,go(n)) for p,n in spots]
        chosen = mine if len(mine)<=SAMPLES else [mine[int(k*len(mine)/SAMPLES)] for k in range(SAMPLES)]
        each = rays if len(chosen)==1 else yard.hemisphere(max(16,RAYS//len(chosen)*2))
        light = np.mean([openness(trees[places[i][0]],stand(i),each) for i in chosen],axis=0)
        # How much darker or lighter each copy stands than the average one.
        if len(mine)>1:
            step = max(1,len(spots)//60)
            here = [float(np.mean(openness(trees[places[i][0]],stand(i)[::step],few))) for i in mine]
            for i,value in zip(mine,here):
                factors[i] = value/np.mean(here)
        finish(data,shape,light)
        obj = stock.add(label+SUFFIX[level],Vector(),pivot,data)
        soften(obj)
        held[name] = obj
    records = {v:[] for v in variants}
    lights = {v:[] for v in variants}
    for (number,name,at,yaw,room),factor in zip(places,factors):
        if name not in held:
            continue
        records[variants[number]].append([name,*(round(c,3) for c in at),round(yaw,4),round(float(factor),2),room])
        light = shell.PARTS[name][1] if name in shell.PARTS else None
        if light and (light[1] is None or room>=trims.PANE):
            middle,facing,half,area = light
            aim = turn(facing,yaw) if facing else Vector()
            lights[variants[number]].append([*(round(c,3) for c in turn(middle,yaw)+at),round(aim.x,3),round(aim.z,3),half,area])
    # The first mesh of the building tells the game how to put them together.
    head = next(iter(held.values()))
    head["places"] = json.dumps(records)
    if level=="Mid":
        head["lights"] = json.dumps(lights)
    triangles = max(totals)
    limit = source.BUDGET[LEVELS.index(level)]
    unique = sum(len(o.data.polygons) for o in held.values())
    print(f"{source.PIVOT:10}{level:5}{triangles:8} triangles of {limit}, {unique} faces kept, "
          f"{len(places)} copies, {perf_counter()-started:.0f} s",flush=True)
    if "--sizes" in ARGS:
        for name,shape in sorted(shapes.items(),key=lambda kv: -sum(len(f)-2 for f in kv[1].faces)*max(1,sum(p[1]==kv[0] for p in places))):
            n = sum(p[1]==name for p in places)
            t = sum(len(f)-2 for f in shape.faces)
            print(f"   {name:14}{t:7} x {n:3} = {t*n}")
    if triangles>limit and not DRAFT:
        raise ValueError(f"{source.PIVOT} {level} has {triangles} triangles, over {limit}")


def main():
    wanted = [a for a in ARGS if not a.startswith("--")] or list(BUILDINGS)
    OUT.mkdir(parents=True,exist_ok=True)
    files = maps()
    for level in LEVELS:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        joinery.lod.select(level)
        satin = yard.material(files)
        for module in wanted:
            raise_building(module,level,satin)
        bpy.ops.export_scene.gltf(filepath=str(OUT/f"{level}.glb"),export_format="GLB",export_yup=True,
                                  export_vertex_color="ACTIVE",export_all_vertex_colors=False,
                                  export_animations=False,export_cameras=False,export_lights=False,
                                  export_extras=True,export_texcoords=True,export_image_format="NONE")
        if level=="Full" and not DRAFT:
            yard.editable(satin,files)
            for image in bpy.data.images:
                if image.filepath:
                    image.pack()
            bpy.ops.wm.save_as_mainfile(filepath=str(OUT/"town.blend"))


if __name__=="__main__":
    main()
