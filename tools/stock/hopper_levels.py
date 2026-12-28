"""Export one rig with three authored levels for both hopper load states.

Use Blender 5.2.1 LTS and the project's locked Node dependencies:

    /Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup \\
      --python-exit-code 1 --python tools/stock/build.py -- hopper
    npm run stock:pack -- hopper

For a preview under output/stock/preview, append --fast to the Blender
command and pass --preview to the packer.
"""
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import zlib

import bpy
import numpy as np

sys.path.insert(0,str(Path(__file__).resolve().parent))
import build
from hopper import (
    CAGE, CENTRES, END, LENGTH, OFFSET, PAINTED, PATCHES, POSTS, RADIUS, RIB, SIDE, SPACING,
    STENCILS, STEP, UV, artwork,
)
from hopper_marks import mark_sheet
from geometry import PAINT, parts
from northern_parts import lod
from stock_levels import Export, Package
from widecab import encode

LEVELS = (("full",(30000,16)),("middle",(10000,8)),("far",(2000,4)))


def display(rgb):
    """Linear light to sRGB bytes."""
    rgb = np.clip(rgb,0,1)
    return np.rint(255*np.where(rgb<.0031308,rgb*12.92,1.055*rgb**(1/2.4)-.055)).astype(np.uint8)


def skin():
    """Two separate long side sheets, scoured inner wall, coal and a neutral swatch.

    The sheets are what lies on the paint: chalk, road dust and rust in RGB, and
    in alpha how much of the livery still shows between them. The game adds the
    two (src/stock/finish.ts), so no livery can darken the dirt or the lettering.
    """
    rng = np.random.default_rng(3001)
    color = np.full((1024,1024,4),255,dtype=np.uint8)
    # A fitting reads the white swatch, which holds no livery.
    color[:,:,3] = 0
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

        # The outer 11 cm beside each post's middle are the post itself. Dirt settles
        # on its face, the recess behind it stays dark, and rust starts at the rivets,
        # under the rim and over the sill. Rain draws both down the sheets.
        distance = np.minimum.reduce([abs((2*u-1)*END-x0) for x0 in POSTS])
        post = np.clip((.112-distance)*90,0,1)
        edge = np.minimum(v,1-v)
        seams = np.exp(-((distance-.127)*30)**2)
        lip = np.exp(-edge*16)
        pits = noise(256,60)
        wash = noise(28,8)
        broad = noise(11,3)
        grain = rng.normal(0,1,x.shape)
        streaks = np.maximum(0,noise(560,3)-.9)
        runs = np.maximum(0,noise(230,2)-.35)
        rain = noise(150,1)+.6*noise(420,2)
        rgb = np.zeros((*x.shape,3))
        paint = np.ones_like(x)

        def lay(tone,cover):
            nonlocal rgb,paint
            cover = np.clip(cover,0,1)
            rgb = rgb+(np.array(tone)-rgb)*cover[:,:,None]
            paint = paint*(1-cover)

        # Sun-chalked paint, then coal dust from the top, road dust from below, rust last.
        lay((.240,.229,.212),.47+.07*broad+.05*wash+.075*rain*(1-post)+.022*grain+.10*post)
        lay((.045,.043,.043),.42*np.exp(-v*7)*(1+.5*wash)+.16*runs*(1-v))
        lay((.430,.370,.295),(.09+.30*v**3+.05*wash+.16*runs*v)*(.55+.75*post))
        rust = (.60*seams+.75*lip+.17*wash+.20*pits+.07*grain+.40*streaks+.12*runs
                +.24*post*np.exp(-(1-v)*5)+.12*v+.15*np.maximum(0,broad+.4*wash-.35)-.24)
        if i==2:
            rust = rust*.5+.42+.12*broad
        rust = np.clip(rust,0,.86)
        shade = np.clip(1+.16*pits+.07*grain,.5,1.5)
        lay((.350,.122,.046),rust*.74)
        lay((.125,.052,.030),np.clip(rust-.45,0,1)*.9)
        # Contact shade in the corner between a post and its sheet, and under the rim.
        contact = 1-.55*np.exp(-np.maximum(distance-.112,0)*17)*(1-post)
        contact *= 1-.38*np.exp(-v*22)
        rgb *= (contact*shade)[:,:,None]
        paint *= contact
        # The eye reads the grain in the dirt. Smooth alpha packs into a third of the bytes.
        paint = paint.reshape(51,4,248,4).mean(axis=(1,3)).repeat(4,axis=0).repeat(4,axis=1)
        rivets = np.exp(-((distance-.129)*50)**2-(np.sin(13*np.pi*v)*3)**2)
        h = .93*rivets+.63*seams-.68*lip
        start = 12+i*222
        color[start:start+204,16:1008,:3] = display(rgb)
        color[start:start+204,16:1008,3] = np.rint(255*paint)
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
    color[778:998,16:948,:3] = np.clip(light[:,:,None]*[.975,.986,1],40,255)
    relief[778:998,16:948] = .88*contact+2.32*slope
    small = relief.reshape(512,2,512,2).mean(axis=(1,3))
    dy,dx = np.gradient(small)
    normal = np.stack((-dx,dy,np.ones_like(dx)),axis=2)
    normal /= np.linalg.norm(normal,axis=2,keepdims=True)
    return color,np.rint(127.5*(normal+1)).astype(np.uint8)


def steel(color,s,u,v,w,h,width,height):
    """Sample the wall behind the ink, including a two-texel filtering margin."""
    y,x = np.mgrid[-2:height+2,-2:width+2]
    x = u-.5+s*((x+.5)/width-.5)*w
    y = v-.5+((y+.5)/height-.5)*h+(222 if s<0 else 0)
    i,j = x.astype(int),y.astype(int)
    a,b = (x-i)[:,:,None],(y-j)[:,:,None]
    top = (1-a)*color[j,i]+a*color[j,i+1]
    bottom = (1-a)*color[j+1,i]+a*color[j+1,i+1]
    return np.rint((1-b)*top+b*bottom).astype(np.uint8)


def print_atlas(color):
    """Register the last digit and the two marks per side on the same serial step."""
    image = color.copy()
    # The stencilled panels match the sheet they stand on.
    image[668:768] = np.median(
        image[100:160,244:276].reshape(-1,4),axis=0)*(.88,.88,.88,.95)
    for label,tile in STENCILS.items():
        a,b,c,d = tile
        y,x = np.mgrid[b:d,a:c]
        u,v = (x+.5-a)/(c-a),1-(y+.5-b)/(d-b)
        if label.startswith("0"):
            u = .5+.5*u
        for path in artwork(label):
            ink = np.zeros_like(u,dtype=bool)
            for (i,j),(k,l) in zip(path,path[1:]+path[:1]):
                if j!=l:
                    ink ^= ((j>v)!=(l>v)) & (u<i+(v-j)*(k-i)/(l-j))
            image[b:d,a:c][ink] = [238,233,217,0]
    for s,patches in PATCHES.items():
        impressions = [bytearray() for _ in range(6)]
        for spot,(u,v,w,h,turn,(a,b,c,d)) in enumerate(patches):
            width,height = (d-b,c-a) if turn else (c-a,d-b)
            blank = steel(color,s,u,v,w,h,width,height)
            for i,impression in enumerate(impressions):
                left = a+i*STEP
                target = image[b-2:d+2,left-2:c+i*STEP+2]
                if turn:
                    target = np.rot90(target,-1)
                target[:] = blank
                mark_sheet(target[2:-2,2:-2],3001+i,s,spot)
                # Compare the shapes, ignoring ink colour and the underlying steel.
                impression.extend(np.any(target!=blank,axis=2).tobytes())
        if not all(map(any,impressions)) or len(set(map(bytes,impressions)))!=6:
            raise ValueError("Each hopper needs different marks on both sides")
    return image


def save(folder,name,image):
    """Write RGBA bytes as they are. Blender would divide the colour by its alpha."""
    size = len(image)
    rows = b"".join(b"\0"+row.tobytes() for row in image)

    def chunk(kind,data):
        return (len(data).to_bytes(4,"big")+kind+data
                +zlib.crc32(kind+data).to_bytes(4,"big"))
    head = size.to_bytes(4,"big")*2+bytes((8,6,0,0,0))
    data = (b"\x89PNG\r\n\x1a\n"+chunk(b"IHDR",head)+chunk(b"sRGB",b"\0")
            +chunk(b"IDAT",zlib.compress(rows,9))+chunk(b"IEND",b""))
    (folder/f"{name}-{size}.png").write_bytes(data)
    return data


def maps(folder):
    """Save both editable scenes' PNGs. The packer resizes the shared originals."""
    textures = {}
    for name,texture in zip(("Tinplate","Relief"),skin(),strict=True):
        if name=="Tinplate":
            texture = print_atlas(texture)
        n = len(texture)//2
        half = np.rint(texture.reshape(n,2,n,2,-1).mean(axis=(1,3))).astype(np.uint8)
        if name=="Relief":
            textures[name] = encode(folder,name,texture,True,png=True)
            encode(folder,name,half,True,png=True)
            continue
        textures[name] = save(folder,name,texture)
        save(folder,name,half)
        textures["Boards"] = save(folder,"Boards",half)
    return textures


def coordinates(point,finish,color):
    """Project the side and slope sheets. Unmapped fittings sample white."""
    x,y,z = point
    if finish=="Coal":
        return .468+x*.063,.867+z*.065
    if abs(abs(x)-END)<.0001 and min(abs(y-1.199),abs(y-3.765))<.0001:
        strip = (0 if z>0 else 1) if abs(abs(z)-SIDE)<.0001 else 2
        return (512+492*x/END)/1024,(15+strip*222+198*(3.765-y)/2.566)/1024
    if abs(abs(z)-1.446)<.0001 and abs(x)>4.2:
        return .5+.103*x/abs(x)+z*.094,.447+(3.472-y)*.085
    if ((abs(y-1.24)<.0001 and abs(abs(z)-SIDE)<.0001) or
            (abs(y-.344)<.0001 and abs(abs(z)-1.051)<.0001)):
        return .5+x*.099+z*.016,.532+(1.24-y)*.048+z*.043
    if color in PAINTED:
        # Ribs, sills and ends carry on the dirt of the sheet they stand on.
        strip = 0 if color!=CAGE and z>0 else 1
        along = z/END*2 if color==CAGE else min(max(x/END,-1),1)
        down = min(max((3.765-y)/2.566,.005),.995)
        return (512+492*along)/1024,(15+strip*222+198*down)/1024
    return .97,.873


def dirt():
    """The mean rib and the mean sheet, for the distant car that has no map."""
    color = skin()[0][12:216,16:1008]/255
    light = np.where(color<.04045,color/12.92,((color+.055)/1.055)**2.4)
    light[:,:,3] = color[:,:,3]
    x = (2*(np.arange(992)+.5)/992-1)*END
    post = np.minimum.reduce([abs(x-x0) for x0 in POSTS])<.1
    return light[:,post].mean(axis=(0,1)),light[:,~post].mean(axis=(0,1))


def weather():
    """Say in the vertex alpha how much livery a surface shows, before its map is read."""
    rib,sheet = (None,None) if lod.near else dirt()
    for name,p in parts.items():
        if "Enamel" not in p.batches:
            continue
        layer = bpy.data.objects[f"{name}_Enamel"].data.color_attributes["Finish"]
        for spot,color in zip(layer.data,p.batches["Enamel"].colors,strict=True):
            r,g,b,_ = spot.color
            if color not in PAINTED:
                spot.color = (r,g,b,0)
            elif lod.near:
                spot.color = (r,g,b,g)
            else:
                tone = sheet if color==PAINT else rib
                spot.color = (r*tone[0],g*tone[1],b*tone[2],g*tone[3])


def finish_scene(folder,path,scenes,fast):
    """Fit the actual sheet and load maps to the editable scene before packing."""
    size = 1024 if lod.full else 512
    colors = {name:p.batches["Enamel"].colors for name,p in parts.items()
              if "Enamel" in p.batches}
    weather()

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
            bsdf.inputs["Roughness"].default_value = .84
            bsdf.inputs["Metallic"].default_value = .02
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
        paint = colors[mesh.name.split("_")[0]] if finish=="Enamel" else [None]*len(points)
        uv = [coordinates(p,finish,color) for p,color in zip(points,paint,strict=True)]
        if finish=="Enamel":
            for index,(point,coord) in UV.items():
                uv[index] = coord
                if points[index]==point:
                    found.add(index)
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
        bpy.ops.wm.save_as_mainfile(filepath=str(scenes/"hopper.blend"))


def combined(levels,textures):
    # Each raw finish is shared with a UV-free Far mesh. As with the coaches'
    # number boards, keep the PNGs unbound until the Node packer splits levels.
    scene = Package(levels[0],textures["Tinplate"],True,png=True)
    for name in ("Boards","Relief"):
        scene.add_image(name,textures[name])
    for material in scene.doc["materials"]:
        if material["name"]!="Chassis":
            del material["normalTexture"]
            del material["pbrMetallicRoughness"]["baseColorTexture"]
    return scene.combined(*levels)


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
    out.mkdir(exist_ok=True,parents=True)
    with TemporaryDirectory(dir=out) as tmp:
        folder = Path(tmp)
        textures = maps(folder)
        levels = []
        for level,budget in LEVELS:
            lod.select(level)
            scenes = out if lod.full else out/level
            build.run(["hopper"],folder/level,scenes)
            path = folder/level/"hopper.glb"
            finish_scene(folder,path,scenes,fast)
            levels.append(Export(path,budget))
        check(levels)
        stage = folder/"hopper.glb"
        stage.write_bytes(combined(levels,textures))
        build.RAW.mkdir(exist_ok=True,parents=True)
        stage.replace(build.RAW/stage.name)


if __name__=="__main__":
    run()
