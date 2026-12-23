"""Bake and export the Trestle workshops. Run inside Blender in background mode."""
import json
from functools import lru_cache
from math import cos, pi, sin, sqrt
from pathlib import Path
import sys
import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(HERE))
import timber
from geometry import FINISH, parts, markers, reset
from finish import WEATHERED, glaze, patina, unwrap, warm_light, warmth, weather_material

ARGS = sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else []
OUT = ROOT / "output/stock"
PUBLIC = ROOT / "public/stock"
RAW = OUT / ("preview/raw" if "--fast" in ARGS else "raw")
SAMPLES = 40
RAYS = []
for i in range(SAMPLES):
    z = 1-(2*i+1)/SAMPLES
    r = sqrt(1-z*z)
    phi = i*pi*(3-sqrt(5))
    RAYS.append(Vector((r*cos(phi),r*sin(phi),z)))


@lru_cache(maxsize=2048)
def linear(hex_value):
    rgb = [int(hex_value[i:i+2],16)/255 for i in (0,2,4)]
    return tuple(v/12.92 if v<0.04045 else ((v+0.055)/1.055)**2.4 for v in rgb)


def blender(p):
    return Vector((p.x,-p.z,p.y))


def material(name,paint):
    base,roughness,metalness,opacity = FINISH[name] if name in FINISH else timber.SURFACES[name]
    if name=="Enamel":
        base = paint
    m = bpy.data.materials.new(name)
    m.use_backface_culling = True
    m.diffuse_color = (*linear(base),opacity)
    bsdf = m.node_tree.nodes["Principled BSDF"]
    for slot,value in (("Base Color",m.diffuse_color),("Roughness",roughness),
                       ("Metallic",metalness),("Alpha",opacity)):
        bsdf.inputs[slot].default_value = value
    if opacity<1:
        m.surface_render_method = "BLENDED"
    return m


def editable_material(m):
    # Set up Blender's preview of the same colour product as glTF.
    tree = m.node_tree
    base = tree.nodes["Principled BSDF"].inputs["Base Color"]
    vc = tree.nodes.new("ShaderNodeVertexColor")
    vc.layer_name = "Finish"
    vc.location = (-640,300)
    multiply = tree.nodes.new("ShaderNodeMixRGB")
    multiply.blend_type = "MULTIPLY"
    multiply.inputs[0].default_value = 1
    if base.is_linked:
        tree.links.new(base.links[0].from_socket,multiply.inputs[1])
    else:
        multiply.inputs[1].default_value = base.default_value
    multiply.location = (-400,300)
    tree.links.new(vc.outputs[0],multiply.inputs[2])
    tree.links.new(multiply.outputs[0],base)


def add(name, position, parent=None, data=None):
    obj = bpy.data.objects.new(name,data)
    bpy.context.scene.collection.objects.link(obj)
    obj.parent = parent
    obj.location = blender(position)
    if data is None:
        obj.empty_display_size = 0.12
    return obj


def mesh(name, batch, m):
    data = bpy.data.meshes.new(name)
    data.from_pydata([blender(v) for v in batch.vertices], [], batch.faces, shade_flat=False)
    if data.validate(verbose=True):
        raise ValueError(f"Invalid topology in {name}")
    data.set_sharp_from_angle(angle=0.82)
    data.update()
    data.materials.append(m)
    return data


def occluders(meshes, swing=None):
    points,polys = [],[]
    for obj,_,finish in meshes:
        if swing and parts[obj.parent.name].swing not in (None,swing):
            continue
        if finish in ("Glass","DialGlass") or obj.name.startswith("Passengers"):
            continue
        matrix = obj.matrix_world
        offset = len(points)
        points.extend(matrix @ v.co for v in obj.data.vertices)
        polys.extend(tuple(offset+i for i in face.vertices) for face in obj.data.polygons)
    return BVHTree.FromPolygons(points,polys)


def occlusion(tree,p,n):
    # Cosine-weighted occlusion within 48 cm, softened by distance.
    origin = p+n*0.012
    hits,total = 0.0,0.0
    for ray in RAYS:
        weight = n.dot(ray)
        if weight<=0.05:
            continue
        total += weight
        distance = tree.ray_cast(origin,ray,0.48)[3]
        if distance is not None:
            hits += weight*(1-distance/0.48)
    return hits/total if total else 0


def bake(obj, colors, finish, tree):
    data = obj.data
    layer = data.color_attributes.new(name="Finish", type="BYTE_COLOR",domain="POINT")
    data.color_attributes.active_color = layer
    if finish=="Glass":
        glaze(data,layer)
        return
    if finish in WEATHERED:
        unwrap(data)
    elif finish in timber.SURFACES:
        timber.unwrap(data,finish)
    matrix = obj.matrix_world
    shade = tree is not None and finish not in ("DialGlass","Instruments") and not finish.endswith("Lights")
    for v,color in zip(data.vertices,colors,strict=True):
        r,g,b = linear(color)
        if shade:
            p = matrix @ v.co
            factor = 1-0.69*occlusion(tree,p,v.normal)
            # The running gear collects brown dust, and the roof has faint rain streaks.
            if p.z<1.21:
                dust = 0.014*(1.21-max(p.z,0))*(0.6+0.4*sin(71*p.x+3*p.z))
                r,g,b = r+dust,g+dust*0.62,b+dust*0.31
            if p.z>3.28 and finish=="Alloy":
                factor *= 0.96 + 0.036*sin(13*p.x+0.36*p.y)
            r,g,b = r*factor,g*factor,b*factor
        layer.data[v.index].color = (r,g,b,1)
    if finish=="Interior":
        warmth(data,layer)


def repeat_bogie(obj,parent=None):
    copy = obj.copy()
    copy.name = obj.name.replace("Front","Rear")
    bpy.context.scene.collection.objects.link(copy)
    copy.parent = parent
    if parent is None:
        copy.location.x *= -1
    for child in obj.children:
        repeat_bogie(child,copy)


def export(kind, destination, scenes):
    paint = {"diesel":"19466a", "boxcar":"534338", "flatbed":"455746",
             "northern":"6f2a20", "northerntender":"6f2a20", "daycoach":"6f2a20",
             "observation":"6f2a20", "widecab":"1d1e20", "hopper":"1d1e20"}.get(kind,"b72724")
    mats = {name:material(name,paint) for name in FINISH}
    image = patina()
    if kind in ("coach","daycoach","observation"):
        warm_light(mats["Interior"])
    for name in sorted(WEATHERED):
        weather_material(mats[name],image)
    finishes = {name for part in parts.values() for name in part.batches}
    for name in sorted(timber.SURFACES.keys() & finishes):
        mats[name] = material(name,paint)
        weather_material(mats[name],timber.texture(name))
    groups,meshes = {},[]
    for name,part in parts.items():
        group = groups[name] = add(name,part.pivot,groups.get(part.parent))
        if part.basis is not None:
            swap = Matrix(((1,0,0),(0,0,-1),(0,1,0)))
            group.rotation_mode = "QUATERNION"
            group.rotation_quaternion = (swap @ part.basis @ swap.transposed()).to_quaternion()
        for finish,batch in part.batches.items():
            label = f"{name}_{finish}"
            data = mesh(label,batch,mats[finish])
            obj = add(label,Vector(),group,data)
            meshes.append((obj,batch.colors,finish))
    repeat_bogie(groups["FrontBogie"])
    # Joint markers are local to moving parts. Plain marker names stay on Body.
    for key,p in markers.items():
        parent,name = key if isinstance(key,tuple) else ("Body",key)
        add(name,p,groups[parent])
    bpy.context.view_layer.update()
    # The bogie copied under a new name rests like every fixed part.
    swings = {obj:parts[obj.parent.name].swing for obj,_,_ in meshes}
    trees = {} if "--fast" in ARGS else {
        swing:occluders(meshes,swing) for swing in dict.fromkeys([None,*swings.values()])}
    for obj,colors,finish in meshes:
        bake(obj,colors,finish,trees.get(swings[obj]))
    for group in groups:
        tris = sum(len(obj.data.loop_triangles) for obj in groups[group].children if obj.type=="MESH")
        print(f"{kind:10} {group:14} {tris:6} triangles")
    filename = destination / (kind+".glb")
    bpy.ops.export_scene.gltf(filepath=str(filename),export_format="GLB",export_yup=True,
                              export_vertex_color="ACTIVE",export_all_vertex_colors=False,
                              export_animations=False,export_cameras=False,export_lights=False,
                              export_extras=False,export_texcoords=True)
    # glTF's vertex colours multiply the PBR factor. Keep that visible when editing, too.
    for m in mats.values():
        editable_material(m)
    if "--fast" not in ARGS:
        bpy.ops.wm.save_as_mainfile(filepath=str(scenes/(kind+".blend")))
    buf = filename.read_bytes()
    gltf = json.loads(buf[20:20+int.from_bytes(buf[12:16],"little")])
    paint = next(m for m in gltf["materials"] if m["name"]=="Enamel")
    assert "baseColorFactor" in paint["pbrMetallicRoughness"]
    for m in gltf["meshes"]:
        for prim in m["primitives"]:
            assert "COLOR_0" in prim["attributes"], m["name"]
    print(f"{filename.name} {len(buf)/1048576:.2f} MiB, {len(gltf['meshes'])} unique meshes")


def selected(names):
    requested = {arg for arg in ARGS if not arg.startswith("--")}
    unknown = requested-set(names)
    if unknown:
        raise ValueError(f"Unknown stock: {sorted(unknown)}")
    return [name for name in names if not requested or name in requested]


def run(kinds=None, destination=None, scenes=None):
    """Build one level. Older workshop callers set PUBLIC and OUT per level."""
    import electric, coach, diesel, boxcar, flatbed
    import northern, northerntender, daycoach, observation, widecab, hopper
    destination = destination or PUBLIC
    scenes = scenes or OUT
    destination.mkdir(parents=True,exist_ok=True)
    scenes.mkdir(parents=True,exist_ok=True)
    models = {"electric":electric.build, "coach":coach.build, "diesel":diesel.build,
              "boxcar":boxcar.build, "flatbed":flatbed.build,
              "northern":northern.build, "northerntender":northerntender.build,
              "daycoach":daycoach.build, "observation":observation.build,
              "widecab":widecab.build, "hopper":hopper.build}
    for name in selected(models) if kinds is None else kinds:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        reset()
        models[name]()
        export(name,destination,scenes)


def main():
    """Only complete three-level inputs belong in the Node packer's raw folder."""
    import northern_levels, passenger_levels, widecab, hopper_levels
    single = ("electric","coach","diesel","boxcar","flatbed")
    kinds = selected([*single,*northern_levels.BUDGETS,*passenger_levels.CARS,"widecab","hopper"])
    plain = [kind for kind in kinds if kind in single]
    if plain:
        run(plain,RAW.parent/"single")
    for author,names in ((northern_levels,northern_levels.BUDGETS),
                         (passenger_levels,passenger_levels.CARS)):
        group = [kind for kind in kinds if kind in names]
        if group:
            author.run(group,raw=True)
    if "widecab" in kinds:
        widecab.run(raw=True)
    if "hopper" in kinds:
        hopper_levels.run()


if __name__=="__main__":
    # The level authors import the workshop by name. Share the CLI's state.
    sys.modules["build"] = sys.modules[__name__]
    main()
