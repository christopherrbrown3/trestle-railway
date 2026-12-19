"""Build the loaded/empty hopper pair after any general stock export.

Use Blender 5.2.1 LTS, gltfpack 1.3.0 and Basis Universal 1.16.3. Follow the
encoder setup in passenger_levels.py or set BASISU and GLTFPACK. On macOS:

    /Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup \
      --python-exit-code 1 --python tools/stock/hopper_levels.py

Use -- --fast for an unbaked preview in output/stock/preview only.
"""
from copy import deepcopy
from pathlib import Path
import sys
from tempfile import TemporaryDirectory

import bpy
import numpy as np

sys.path.insert(0,str(Path(__file__).resolve().parent))
import build
from hopper import (
    CENTRES, END, LENGTH, OFFSET, POSTS, RADIUS, SIDE, SPACING, STENCILS, UV, artwork,
)
from northern_parts import lod
from stock_levels import Export
from widecab import WideCabPackage, encode

LEVELS = (("full",(30000,16)),("middle",(10000,8)),("far",(2000,4)))


def skin():
    """Two separate long side sheets, scoured inner wall, coal and a neutral swatch."""
    rng = np.random.default_rng(3001)
    color = np.full((1024,1024,3),255,dtype=np.uint8)
    relief = np.zeros((1024,1024),dtype=np.float32)
    for i in range(3):
        y,x = np.indices((204,992),dtype=np.float32)
        u,v = (x+.5)/992,(y+.5)/204

        def noise(width,height):
            field = rng.standard_normal((height+1,width+1))
            a,b = (u*width).astype(int),(v*height).astype(int)
            f,g = u*width-a,v*height-b
            lo = (1-f)*field[b,a]+f*field[b,a+1]
            hi = (1-f)*field[b+1,a]+f*field[b+1,a+1]
            return lo*(1-g)+hi*g

        # Dirt follows the vertical rivet lines and collects behind the feet
        # of the posts. Water from the rim leaves long, broken orange trails.
        distance = np.minimum.reduce([abs((2*u-1)*END-x0) for x0 in POSTS])
        edge = np.minimum(v,1-v)
        seams = np.exp(-((distance-.116)*26)**2)
        lip = np.exp(-edge*16)
        pits = noise(256,60)
        wash = noise(28,8)
        grain = rng.normal(0,1,x.shape)
        streaks = np.maximum(0,noise(560,3)-1.04)
        wet = np.maximum(0,noise(115,2)+.24*wash)
        rust = .21*wash+.24*pits+.1*grain+.37*wet+.45*streaks
        rust += .92*seams+.88*lip+.15*v
        rust = np.clip((rust-.54)*1.17,0,1)
        if i==2:
            rust = np.clip(rust*.42+.35*v+.09*wash,0,1)
        iron = np.array([36,37,39])+(
            3.7*grain+4*wash+3*pits+7*v-6*wet-13*lip)[:,:,None]
        oxide = np.array([132,73,43])+(11*grain+11*pits+9*wash)[:,:,None]
        rgb = iron+(oxide-iron)*rust[:,:,None]
        rivets = np.exp(-((distance-.129)*50)**2-(np.sin(13*np.pi*v)*3)**2)
        h = .93*rivets+.63*seams-.68*lip
        start = 12+i*222
        color[start:start+204,16:1008] = np.clip(rgb,10,255)
        relief[start:start+204,16:1008] = h
    # Fractures in the coal. Give each stone its own cleavage plane and
    # leave a dark seam where two stones meet.
    y,x = np.indices((220,932),dtype=np.float32)
    u,v = x/8,y/7
    i,j = u.astype(int),v.astype(int)
    cell = rng.random((35,120,5))
    first,second = np.full_like(u,10),np.full_like(u,10)
    slope = np.zeros_like(u)
    value = np.zeros_like(u)
    for dx in (-1,0,1):
        for dy in (-1,0,1):
            a,b,tone,p,q = cell[j+dy+1,i+dx+1].transpose(2,0,1)
            du,dv = i+a+dx-u,j+b+dy-v
            dist = du**2+dv**2
            closer = dist<first
            second = np.minimum(second,np.maximum(first,dist))
            first = np.minimum(first,dist)
            slope = np.where(closer,du*(p-.5)+dv*(q-.5),slope)
            value = np.where(closer,tone,value)
    contact = np.clip((second-first)*5,0,1)
    light = 65+55*value+105*contact+90*slope+rng.normal(0,12,u.shape)
    color[778:998,16:948] = np.clip(light[:,:,None]*[.975,.986,1],40,255)
    relief[778:998,16:948] = .88*contact+2.32*slope
    small = relief.reshape(512,2,512,2).mean(axis=(1,3))
    dy,dx = np.gradient(small)
    normal = np.stack((-dx,dy,np.ones_like(dx)),axis=2)
    normal /= np.linalg.norm(normal,axis=2,keepdims=True)
    return color,np.rint(127.5*(normal+1)).astype(np.uint8)


def print_atlas(color):
    """Keep the number boards in register when the detail file arrives."""
    image = color.copy()
    scale = len(image)//512
    image[334*scale:384*scale] = [32,32,32]
    if scale==1:
        # The bed has its own colour map at this level.
        image[384:,:477] = 255
    for label,tile in STENCILS.items():
        a,b,c,d = [q*scale for q in tile]
        y,x = np.mgrid[b:d,a:c]
        u,v = (x+.5-a)/(c-a),1-(y+.5-b)/(d-b)
        for path in artwork(label):
            ink = np.zeros_like(u,dtype=bool)
            for (i,j),(k,l) in zip(path,path[1:]+path[:1]):
                if j!=l:
                    ink ^= ((j>v)!=(l>v)) & (u<i+(v-j)*(k-i)/(l-j))
            image[b:d,a:c][ink] = [238,233,217]
    return image


def maps(folder):
    full,mid = {},{}
    for name,texture in zip(("Tinplate","Relief"),skin(),strict=True):
        n = len(texture)//2
        half = np.rint(texture.reshape(n,2,n,2,3).mean(axis=(1,3))).astype(np.uint8)
        full[name] = encode(folder,name,print_atlas(texture) if name=="Tinplate" else texture,
                            name=="Relief")
        mid[name] = encode(folder,name,half,name=="Relief")
        if name=="Tinplate":
            mid["Boards"] = encode(folder,"Boards",print_atlas(half))
    return full,mid


def coordinates(point,finish):
    """Project the side and slope sheets. Unmapped fittings sample white."""
    x,y,z = point
    if finish=="Coal":
        return .468+x*.063,.867+z*.065
    if point in UV:
        return UV[point]
    if abs(abs(x)-END)<.0001 and min(abs(y-1.199),abs(y-3.765))<.0001:
        strip = (0 if z>0 else 1) if abs(abs(z)-SIDE)<.0001 else 2
        return (512+492*x/END)/1024,(15+strip*222+198*(3.765-y)/2.566)/1024
    if abs(abs(z)-1.446)<.0001 and abs(x)>4.2:
        return .5+.103*x/abs(x)+z*.094,.447+(3.472-y)*.085
    if ((abs(y-1.24)<.0001 and abs(abs(z)-SIDE)<.0001) or
            (abs(y-.344)<.0001 and abs(abs(z)-1.051)<.0001)):
        return .5+x*.099+z*.016,.532+(1.24-y)*.048+z*.043
    return .97,.873


def finish_scene(folder,path,fast):
    """Fit the actual sheet and load maps to the editable scene before packing."""
    size = 1024 if lod.full else 512

    def image(tree,name):
        n = size//2 if name=="Relief" else size
        file = folder/f"{name}-{n}.png"
        texture = tree.nodes.new("ShaderNodeTexImage")
        texture.image = bpy.data.images.load(str(file),check_existing=True)
        if not texture.image.packed_file:
            if name=="Relief":
                texture.image.colorspace_settings.name = "Non-Color"
            texture.image.pack()
        return texture

    for finish in ("Enamel","Coal","Chassis"):
        m = bpy.data.materials[finish]
        tree = m.node_tree
        bsdf = tree.nodes["Principled BSDF"]
        for node in list(tree.nodes):
            if node.type not in ("BSDF_PRINCIPLED","OUTPUT_MATERIAL"):
                tree.nodes.remove(node)
        m.diffuse_color = (1,1,1,1)
        bsdf.inputs["Base Color"].default_value = m.diffuse_color
        if finish=="Enamel":
            bsdf.inputs["Roughness"].default_value = .57
        if lod.near and finish!="Chassis":
            albedo = image(tree,"Tinplate" if lod.full or finish=="Coal" else "Boards")
            albedo.location = (-1030,400)
            tree.links.new(albedo.outputs[0],bsdf.inputs["Base Color"])
            normal = tree.nodes.new("ShaderNodeNormalMap")
            normal.location = (-440,-230)
            normal.inputs["Strength"].default_value = .88
            relief = image(tree,"Relief")
            relief.location = (-1030,-230)
            tree.links.new(relief.outputs[0],normal.inputs["Color"])
            tree.links.new(normal.outputs[0],bsdf.inputs["Normal"])

    found = set()
    for mesh in bpy.data.meshes:
        finish = mesh.materials[0].name
        for layer in list(mesh.uv_layers):
            mesh.uv_layers.remove(layer)
        if finish=="Chassis" or not lod.near:
            continue
        points = [(v.co.x,v.co.z,-v.co.y) for v in mesh.vertices]
        found.update(UV.keys() & set(points))
        uv = [coordinates(p,finish) for p in points]
        layer = mesh.uv_layers.new(name="Sheet")
        for loop in mesh.loops:
            u,v = uv[loop.vertex_index]
            layer.uv[loop.index].vector = (u,1-v)
    if found!=UV.keys():
        raise ValueError("A stencil moved off its registration points")

    bpy.ops.export_scene.gltf(filepath=str(path),export_format="GLB",export_yup=True,
                              export_vertex_color="ACTIVE",export_all_vertex_colors=False,
                              export_animations=False,export_cameras=False,export_lights=False,
                              export_extras=False,export_texcoords=True)
    if not fast:
        for finish in ("Enamel","Coal","Chassis"):
            build.editable_material(bpy.data.materials[finish])
        bpy.ops.wm.save_as_mainfile(filepath=str(build.OUT/"hopper.blend"))


class HopperPackage(WideCabPackage):
    def __init__(self, source, textures, rig):
        super().__init__(source,textures,rig)
        for m in self.doc["materials"]:
            paint = m["pbrMetallicRoughness"]
            if m["name"]=="Chassis":
                continue
            # The skin and its reporting marks share one draw. Middle uses
            # the printed copy, full uses the original with cut letters.
            key = "Boards" if rig and m["name"]=="Enamel" else "Tinplate"
            m["normalTexture"] = dict(index=list(textures).index("Relief"),scale=.88)
            paint["baseColorTexture"] = dict(index=list(textures).index(key))

    def distant(self, source):
        # Plain vertex-coloured variants keep the far draws free of maps and UVs.
        first = len(self.doc["meshes"])
        self.add(source,"_Far")
        materials = self.doc["materials"]
        for mesh in self.doc["meshes"][first:]:
            prim, = mesh["primitives"]
            m = deepcopy(materials[prim["material"]])
            if m["name"]!="Chassis":
                m.pop("normalTexture",None)
                del m["pbrMetallicRoughness"]["baseColorTexture"]
                prim["material"] = len(materials)
                materials.append(m)


def check(levels):
    """Check the empty car separately so the coal cannot mask an oversize body."""
    full,mid,far = levels
    if not full.rig==mid.rig==far.rig:
        raise ValueError("A pivot or marker moved between levels")
    reference = {}
    for level,limit in zip(levels,(0,.02,.10),strict=True):
        if set(level.finishes)!={"Enamel","Coal","Chassis"}:
            raise ValueError("Unexpected hopper finishes")
        required = {"Body","Load","FrontBogie","RearBogie"}
        if level is not far:
            required.update(end+"Axle"+letter for end in ("Front","Rear") for letter in "AB")
        if sorted(d[0] for d in level.draws)!=sorted(required):
            raise ValueError("Expected one draw per visible hopper part")
        for parent,finish,index in level.draws:
            expected = {"Body":"Enamel","Load":"Coal"}.get(parent,"Chassis")
            if finish!=expected:
                raise ValueError(f"{finish} on {parent}, expected {expected}")
            prim, = level.data["meshes"][index]["primitives"]
            attrs = prim["attributes"]
            if ("TEXCOORD_0" in attrs)!=(level is not far and finish!="Chassis"):
                raise ValueError(f"Unexpected UV layout on {parent}")
            a = level.data["accessors"][attrs["POSITION"]]
            box = np.array([a["min"],a["max"]])
            if np.max(abs(box-reference.setdefault(parent,box)))>limit:
                raise ValueError(f"{parent} exceeds the {limit} m silhouette limit")
            if abs(box[:,2]).max()>1.6:
                raise ValueError(f"{parent} exceeds 3.20 m width")
            if parent=="Body" and (box[1,1]>3.85 or
                    not np.allclose(box[:,0],[-LENGTH/2-OFFSET,LENGTH/2-OFFSET],atol=.002,rtol=0)):
                raise ValueError("Empty hopper outside the plan envelope")
            if parent=="Load" and not 3.85<box[1,1]<=4.15:
                raise ValueError("Coal crest outside the plan envelope")

    def pivot(part,parent,p):
        actual,node = full.rig[part]
        pos = node.get("translation",[0,0,0])
        if actual!=parent or not np.allclose(p,pos,atol=.00001,rtol=0):
            raise ValueError(f"{part} under {actual} at {pos}")

    pivot("Body",None,(0,0,0))
    pivot("Load","Body",(0,0,0))
    for s,end in ((1,"Front"),(-1,"Rear")):
        pivot(end+"Coupler","Body",(s*LENGTH/2-OFFSET,.876,0))
        pivot(end+"Bogie",None,(s*CENTRES/2,0,0))
        for d,letter in ((1,"A"),(-1,"B")):
            pivot(end+"Axle"+letter,end+"Bogie",(d*SPACING/2,RADIUS,0))


def run():
    fast = "--fast" in build.ARGS
    out = build.OUT
    root = out/"preview" if fast else build.PUBLIC
    out.mkdir(exist_ok=True,parents=True)
    build.ARGS = ["hopper"]+(["--fast"] if fast else [])
    with TemporaryDirectory(dir=out) as tmp:
        folder = Path(tmp)
        high,low = maps(folder)
        levels = []
        for level,budget in LEVELS:
            lod.select(level)
            build.OUT = out if lod.full else out/level
            build.PUBLIC = folder/level
            build.run()
            path = build.PUBLIC/"hopper.glb"
            finish_scene(folder,path,fast)
            levels.append(Export(path,budget))
        check(levels)
        full,mid,far = levels
        base = HopperPackage(full,low,True)
        base.add(mid,"_Mid")
        base.distant(far)
        detail = HopperPackage(full,high,False)
        detail.add(full,"")
        products = (base.pack(folder,"hopper.glb",.45),detail.pack(folder,"hopper-detail.glb",.85))
        root.mkdir(exist_ok=True,parents=True)
        for path in products:
            path.replace(root/path.name)


if __name__=="__main__":
    run()
