"""Export the two lightweights with shared pivots and optional detail meshes.

Append -- --raw to export the combined PNG-backed inputs for npm run stock:pack
using only Blender 5.2.1 LTS. Optionally name daycoach or observation.

The direct build uses Blender 5.2.1 LTS, Basis Universal
1.16.3, gltfpack 1.3.0. On Apple Silicon, from the repository root:

    mkdir -p output/encoder
    npm pack --ignore-scripts --pack-destination output/encoder @gpu-tex-enc/basis@1.16.4 gltfpack@1.3.0
    tar -C output/encoder -xzf output/encoder/gpu-tex-enc-basis-1.16.4.tgz package/bin/darwin-arm64/basisu
    tar -C output/encoder -xzf output/encoder/gltfpack-1.3.0.tgz
    /Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup \\
        --python-exit-code 1 --python tools/stock/passenger_levels.py

Alternatively set BASISU and GLTFPACK to the executables. Append -- --fast
for unbaked previews under output/stock/preview. No external art or fonts.
"""
from pathlib import Path
import sys
from tempfile import TemporaryDirectory

import numpy as np

sys.path.insert(0,str(Path(__file__).resolve().parent))
import build
from daycoach import CENTRES, LENGTH, RADIUS, SPACING, TILES, UV, artwork
from northern_parts import lod
from stock_levels import Export
from widecab import WideCabPackage, encode, raw_maps

CARS = {"daycoach": ((90000,40),2.75), "observation": ((100000,44),2.85)}


def skin():
    """Rolled steel roof, pressed panels, louvres and diamond plate."""
    rng = np.random.default_rng(1590)
    color = np.full((2048,2048,3),255,dtype=np.uint8)
    relief = np.zeros((1024,1024),dtype=np.float32)
    for name in ("roof","door","vent","step"):
        a,b,c,d = [round(t*1024) for t in TILES[name]]
        y,x = np.mgrid[b:d,a:c].astype(np.float32)
        u,v = (x-a)/(c-a),(y-b)/(d-b)
        if name=="roof":
            # Downhill soot wash across the curvature, restrained longitudinal
            # laps and regular recessed fasteners. No hard noise in the normals.
            lap = np.sin(5*np.pi*v)
            h = .62*np.exp(-(lap*14)**2)
            h += .71*np.exp(-((abs(lap)-.156)*24)**2-(np.sin(61*np.pi*u)*2.8)**2)
            line = rng.normal(0,1,c-a)
            soot = np.maximum(0,line-1.05)*(8+16*v)
            tint = 238-7*v-8*np.cos(5*np.pi*u+v)-soot-14*h
        elif name=="door":
            lip = np.minimum(np.minimum(x-a,c-x),np.minimum(y-b,d-y))
            h = 1.42*np.clip((lip-12)/7,0,1)-np.exp(-((lip-11)/3)**2)
            for edge,along in ((u,v),(v,u)):
                h += 1.3*np.exp(-((np.abs(edge-.5)-.432)*137)**2-(np.sin(8*np.pi*along)*6)**2)
            tint = 186+h*24+14*np.cos(2*np.pi*v)
        elif name=="vent":
            h = np.clip(((v*13)%1)*2.1,0,1.55)
            tint = 63+h*93
        else:
            pattern = abs(np.sin(20*np.pi*u+9*np.pi*v)*np.sin(20*np.pi*u-9*np.pi*v))
            h = 3.7*np.maximum(0,pattern-.57)
            tint = 169+h*51
        relief[b:d,a:c] = h
        grain = rng.normal(0,1.7,((d-b)*2,(c-a)*2))
        stain = tint.repeat(2,axis=0).repeat(2,axis=1)+grain
        color[2*b:2*d,2*a:2*c] = np.clip(stain[:,:,None]*[1,.988,.964],0,255)
    dy,dx = np.gradient(relief)
    normal = np.stack((-dx,dy,np.ones_like(dx)),axis=2)
    normal /= np.linalg.norm(normal,axis=2,keepdims=True)
    return color,np.rint(127.5*(normal+1)).astype(np.uint8)


def lining():
    # Reserve a narrow band of this atlas for the indirect lighting ramp from
    # finish.warmth. A second UV set keeps dimming independent of upholstery UVs.
    y,x = np.indices((1024,1024))
    seam = abs(y%112-56)
    flecks = np.random.default_rng(1501).normal(0,2.3,x.shape)
    wool = 241+flecks-19*np.exp(-seam*.61)-9*np.exp(-seam*.105)+3*np.cos(x*.46)
    color = np.clip(wool[:,:,None]*[1,.988,.956],0,255).astype(np.uint8)
    color[896:] = np.rint(np.linspace(0,255,1024))[None,:,None]
    return color


def lettering(kind):
    image = np.full((512,512,3),[19,21,20],dtype=np.uint8)
    labels = ("1501","1502") if kind=="daycoach" else ("1590","LAUREL GAP","crest")
    for label in labels:
        a,b,c,d = [round(t*512) for t in TILES[label]]
        y,x = np.mgrid[b:d,a:c]
        u,v = (x+.5-a)/(c-a),1-(y+.5-b)/(d-b)
        for path in artwork(label):
            ink = np.zeros_like(u,dtype=bool)
            for (i,j),(k,l) in zip(path,path[1:]+path[:1]):
                if j!=l:
                    ink ^= ((j>v)!=(l>v)) & (u<i+(v-j)*(k-i)/(l-j))
            image[b:d,a:c][ink] = [248,196,91]
    return image


def coordinates(source):
    """Use the door and roof registration points before gltfpack reorders vertices."""
    def read(index,n):
        item = source.data["accessors"][index]
        view = source.data["bufferViews"][item["bufferView"]]
        return np.frombuffer(source.bin,"<f4",n*item["count"],view.get("byteOffset",0)).reshape(-1,n)

    def uv(attrs,key,coords):
        raw = coords.astype("<f4").tobytes()
        views = source.data["bufferViews"]
        accessors = source.data["accessors"]
        attrs[key] = len(accessors)
        accessors.append(dict(bufferView=len(views),componentType=5126,count=len(coords),type="VEC2"))
        views.append(dict(buffer=0,byteOffset=len(source.bin),byteLength=len(raw),target=34962))
        source.bin += raw

    matched = set()
    for mesh in source.data["meshes"]:
        prim, = mesh["primitives"]
        attrs = prim["attributes"]
        old = attrs.pop("TEXCOORD_0",None)
        finish = source.finishes[prim["material"]]
        if finish=="Interior":
            p = read(attrs["POSITION"],3)
            axes = np.argmax(np.abs(read(attrs["NORMAL"],3)),axis=1)
            u = np.where(axes==0,p[:,2],p[:,0])
            v = np.where(axes==1,p[:,2],p[:,1])
            uv(attrs,"TEXCOORD_0",np.stack((u,.416-v*.116),axis=1))
            warm = read(old,2).copy()
            warm[:,0] = np.clip(warm[:,0],.012,.988)
            warm[:,1] = .9375
            uv(attrs,"TEXCOORD_1",warm)
        elif finish=="Satin" or (finish=="Instruments" and not lod.full):
            points = [tuple(p) for p in read(attrs["POSITION"],3).tolist()]
            matched.update(UV.keys() & set(points))
            uv(attrs,"TEXCOORD_0",np.array([UV.get(p,(.5,.5)) for p in points]))
    if matched!=UV.keys():
        raise ValueError(f"Lost {len(UV)-len(matched)} atlas corners")


class CarPackage(WideCabPackage):
    """B3 packaging, with the workshop's dimmable interior and lit drumhead."""
    def __init__(self, source, maps, rig, *, png=False):
        super().__init__(source,maps,rig,png=png)
        for m in self.doc["materials"]:
            if m["name"]=="Interior":
                m["emissiveTexture"] = dict(index=list(maps).index("Lining"),texCoord=1)
            if m["name"]=="Instruments":
                m["emissiveFactor"] = [.14,.092,.042]
                if rig and not png:
                    m["emissiveTexture"] = dict(index=list(maps).index("Boards"))


def check_rig(kind, full, mid, far):
    """Catch mismatched pivots and changes to the direct child mesh envelope."""
    if not full.rig==mid.rig==far.rig:
        raise ValueError(f"A {kind} pivot or marker moved between levels")
    if not (len(full.finishes)<=11 and set(far.finishes)<=set(mid.finishes)==set(full.finishes)):
        raise ValueError(f"Unexpected {kind} finishes")
    if set(far.finishes) & {"Satin","Interior","Instruments"}:
        raise ValueError(f"{kind} has a distant texture binding")

    def check(name, parent, point=None):
        actual,node = full.rig[name]
        xyz = node.get("translation",[0,0,0])
        if actual!=parent or (point is not None and not np.allclose(xyz,point,rtol=0,atol=1e-5)):
            raise ValueError(f"{kind}: {name} on {actual} at {xyz}")

    check("Body",None,(0,0,0))
    for marker in ("Eye","PassengersA","PassengersB"):
        check(marker,"Body")
    if kind=="observation":
        for suffix in "TLR":
            check("RearLamp"+suffix,"Body")
    for s,end in ((1,"Front"),(-1,"Rear")):
        check(end+"Bogie",None,(s*CENTRES/2,0,0))
        check(end+"Coupler","Body",(s*LENGTH/2,.876,0))
        for sign,letter in ((1,"A"),(-1,"B")):
            check(end+"Axle"+letter,end+"Bogie",(sign*SPACING/2,RADIUS,0))

    def bounds(level):
        groups = {}
        for parent,finish,index in level.draws:
            if (finish=="Chassis")!=parent.startswith(("Front","Rear")):
                raise ValueError(f"{kind}: unexpected {finish} on {parent}")
            prim, = level.data["meshes"][index]["primitives"]
            a = level.data["accessors"][prim["attributes"]["POSITION"]]
            groups.setdefault(parent,[]).extend((a["min"],a["max"]))
        return {p:np.array([np.min(v,axis=0),np.max(v,axis=0)]) for p,v in groups.items()}

    reference = bounds(full)
    for level,tolerance in ((mid,.02),(far,.10)):
        boxes = bounds(level)
        required = set(reference) if level is mid else {"Body","FrontBogie","RearBogie"}
        if not required<=boxes.keys():
            raise ValueError(f"{kind}: missing meshes on {required-boxes.keys()}")
        for name,box in boxes.items():
            error = np.max(abs(reference[name]-box))
            if error>tolerance:
                raise ValueError(f"{kind}: {name} bounds differ by {error:.5f} m")


def run(kinds=None, *, raw=False):
    kinds = kinds or build.selected(CARS)
    fast = "--fast" in build.ARGS
    out = build.OUT
    root = build.RAW if raw else (out/"preview" if fast else build.PUBLIC)
    out.mkdir(exist_ok=True,parents=True)
    with TemporaryDirectory(dir=out) as tmp:
        folder = Path(tmp)
        exports = {}
        for kind in kinds:
            budget,_ = CARS[kind]
            levels = []
            for level,limit in (("full",budget),("middle",(18000,16)),("far",(4000,6))):
                lod.select(level)
                build.run([kind],folder/level,out if lod.full else out/level)
                source = Export(folder/level/f"{kind}.glb",limit)
                coordinates(source)
                levels.append(source)
            check_rig(kind,*levels)
            exports[kind] = levels

        color,normal = skin()
        if raw:
            lining_map = lining()
            for kind,(full,mid,far) in exports.items():
                maps = raw_maps(folder,color,lining_map,normal,lettering(kind))
                scene = CarPackage(full,maps,True,png=True)
                (folder/f"{kind}.glb").write_bytes(scene.combined(full,mid,far))
            root.mkdir(exist_ok=True,parents=True)
            for kind in exports:
                (folder/f"{kind}.glb").replace(root/f"{kind}.glb")
            return

        # The direct build embeds a filtered half-size copy in each base file.
        high,low = {},{}
        for name,image in (("Tinplate",color),("Lining",lining()),("Relief",normal)):
            n = len(image)//2
            small = np.rint(image.reshape(n,2,n,2,3).mean(axis=(1,3))).astype(np.uint8)
            high[name] = encode(folder,name,image,name=="Relief")
            low[name] = encode(folder,name,small,name=="Relief")
        products = []
        for kind,(full,mid,far) in exports.items():
            low["Boards"] = encode(folder,kind+"-lettering",lettering(kind))
            base = CarPackage(full,low,True)
            base.add(mid,"_Mid")
            base.add(far,"_Far")
            detail = CarPackage(full,high,False)
            detail.add(full,"")
            products.append(base.pack(folder,kind+".glb",.95))
            products.append(detail.pack(folder,kind+"-detail.glb",CARS[kind][1]))
        root.mkdir(exist_ok=True,parents=True)
        for path in products:
            path.replace(root/path.name)


if __name__=="__main__":
    run(raw="--raw" in build.ARGS)
