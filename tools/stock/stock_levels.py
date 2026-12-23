"""Assemble stock exports without welding vertices across pivots or finishes.

The raw scene owns one rig and all three sets of pivot-local meshes. The
original direct builds can also produce the separate packed mesh libraries.
"""
from copy import deepcopy
import json
import struct
import subprocess

import bpy
import numpy as np
from io_scene_gltf2.io.exp.meshopt import MeshoptEncoder

BASIS = "KHR_texture_basisu"
MESHOPT = "EXT_meshopt_compression"


def finish_map(basisu, folder):
    """Keep the workshop's gravity-aligned UVs and add fine rolled metal grain."""
    image = bpy.data.images["Tinplate"].copy()
    image.scale(1024,1024)
    pixels = np.empty((1024,1024,4),dtype=np.float32)
    image.pixels.foreach_get(pixels.ravel())
    rng = np.random.default_rng(917)
    # A worn mill finish with fine scratches. Wrap at the edges of the tile.
    dust = rng.normal(0,0.006,(1024,1024))
    streaks = np.maximum(rng.standard_normal((1024,1024))-3.6,0)
    for n in (1,2,4,8,16,32):
        streaks += np.roll(streaks,n,axis=0)*0.95
    pixels[:,:,:3] -= (dust+streaks*0.086)[:,:,None]
    image.pixels.foreach_set(np.clip(pixels,0,1).ravel())
    source = folder/"tinplate.png"
    dest = folder/"tinplate.ktx2"
    image.filepath_raw = str(source)
    image.file_format = "PNG"
    image.save()
    bpy.data.images.remove(image)
    if basisu is None:
        return source.read_bytes()
    subprocess.run([basisu,"-ktx2","-no_multithreading","-mipmap","-mip_srgb",
                    "-no_alpha","-q","180","-file",str(source),"-output_file",str(dest)],
                   check=True)
    data = dest.read_bytes()
    if data[:12]!=b"\xabKTX 20\xbb\r\n\x1a\n" or struct.unpack_from("<II",data,20)!=(1024,1024):
        raise ValueError("Expected a 1024 square KTX2")
    return data


class Export:
    """Read one Blender export. Require a named, single-finish mesh per draw."""
    def __init__(self, path, budget):
        blob = path.read_bytes()
        end = 20+int.from_bytes(blob[12:16],"little")
        self.data = json.loads(blob[20:end])
        self.bin = blob[end+8:]
        nodes = self.data["nodes"]
        parents = {child:n["name"] for n in nodes for child in n.get("children",[])}
        self.rig = {}
        self.draws = []
        self.finishes = [m["name"] for m in self.data["materials"]]
        triangles = 0
        if len({n["name"] for n in nodes})!=len(nodes):
            raise ValueError(f"Duplicate node in {path}")
        for i,node in enumerate(nodes):
            parent = parents.get(i)
            if "mesh" not in node:
                self.rig[node["name"]] = (parent,{k:v for k,v in node.items() if k!="children"})
                continue
            index = node["mesh"]
            prim, = self.data["meshes"][index]["primitives"]
            triangles += self.data["accessors"][prim["indices"]]["count"]//3
            finish = self.finishes[prim["material"]]
            if node!={"mesh":index,"name":f"{parent}_{finish}"}:
                raise ValueError(f"Expected an identity mesh child under {parent}: {node}")
            if "COLOR_0" not in prim["attributes"]:
                raise ValueError(f"No vertex colour on {node['name']}")
            self.draws.append((parent,finish,index))
        for parent,finish,index in self.draws:
            if finish=="Chassis":
                z = self.rig[parent][1].get("translation",(0,0,0))[2]
                if z!=0 or not parent.startswith(("Body","Driver","Front","Rear","Pilot","Trailing",
                                                         "ReverseYoke","ReachRod")):
                    raise ValueError(f"Chassis attached to {parent} at z={z}")
        calls = len(self.draws)
        print(f"{path.name} {path.parent.name}: {triangles:,} triangles, {calls} draws")
        if triangles>budget[0] or calls>budget[1]:
            raise ValueError(f"{path} exceeds {budget}")


class Package:
    """Small glTF writer for the indexed, unskinned stock exporter."""
    def __init__(self, source, texture, rig, *, png=False, compress=True):
        self.bin = bytearray()
        self.png = png
        self.compress = compress and not png
        self.settings = {"gltf_meshopt_extension":MESHOPT}
        self.doc = dict(asset=source.data["asset"],scene=0,scenes=[{"nodes":[]}],
                        meshes=[],nodes=[],accessors=[],bufferViews=[],buffers=[{"byteLength":0}],
                        materials=deepcopy(source.data["materials"]),samplers=source.data["samplers"],
                        images=[],textures=[])
        if not png:
            extensions = [BASIS]
            if self.compress:
                extensions.append(MESHOPT)
                self.doc["buffers"].append({"byteLength":0,"extensions":{MESHOPT:{"fallback":True}}})
            self.doc["extensionsUsed"] = self.doc["extensionsRequired"] = extensions
        self.add_image("Tinplate",texture)
        for material in self.doc["materials"]:
            paint = material["pbrMetallicRoughness"]
            if "baseColorTexture" in paint:
                paint["baseColorTexture"] = {"index":0}
        self.finishes = source.finishes
        self.pivots = {}
        if rig:
            for name,(_,node) in source.rig.items():
                self.pivots[name] = len(self.doc["nodes"])
                self.doc["nodes"].append(dict(node))
            for name,(parent,_) in source.rig.items():
                self.attach(parent,self.pivots[name])

    def add_image(self, name, data):
        index = len(self.doc["images"])
        texture = {"sampler":0}
        if self.png:
            texture["source"] = index
        else:
            texture["extensions"] = {BASIS:{"source":index}}
        self.doc["textures"].append(texture)
        self.doc["images"].append(dict(name=name,mimeType="image/png" if self.png else "image/ktx2",
                                       bufferView=len(self.doc["bufferViews"])))
        self.doc["bufferViews"].append(self.append(data))

    def attach(self, parent, index):
        if parent is None or not self.pivots:
            self.doc["scenes"][0]["nodes"].append(index)
        else:
            self.doc["nodes"][self.pivots[parent]].setdefault("children",[]).append(index)

    def append(self, data):
        self.bin.extend(b"\0"*(-len(self.bin)%4))
        entry = {"buffer":0,"byteOffset":len(self.bin),"byteLength":len(data)}
        self.bin.extend(data)
        return entry

    def accessor(self, source, index, attribute):
        a = dict(source.data["accessors"][index])
        view = source.data["bufferViews"][a["bufferView"]]
        start = view.get("byteOffset",0)
        raw = source.bin[start:start+view["byteLength"]]
        count = a["count"]
        stride = len(raw)//count
        if a.get("byteOffset",0) or "byteStride" in view or len(raw)!=stride*count:
            raise ValueError("Expected one tightly packed accessor per stock buffer view")
        if not self.compress:
            out = self.append(raw)
        else:
            out = self.compressed_view(raw,a,attribute,stride)
        out["target"] = view["target"]
        a["bufferView"] = len(self.doc["bufferViews"])
        self.doc["bufferViews"].append(out)
        self.doc["accessors"].append(a)
        return len(self.doc["accessors"])-1

    def compressed_view(self, raw, a, attribute, stride):
        count = a["count"]
        filter_name = None
        indices = attribute=="indices"
        if indices:
            values = np.frombuffer(raw,dtype={5123:"<u2",5125:"<u4"}[a["componentType"]])
            encoded,_ = MeshoptEncoder.encode_index_buffer(values,self.settings)
        else:
            # Leave positions and baked colours exact. Normal components move
            # by at most 1/8192, UVs by at most 1/32 of one 1024 px texel.
            stream = raw
            if attribute in ("NORMAL","TEXCOORD_0"):
                # EXT_meshopt_compression filter 3, one constant exponent per
                # stream. Blender's default filter would also round positions.
                bits = 12 if attribute=="NORMAL" else 14
                mantissa = np.rint(np.frombuffer(raw,dtype="<f4")*(1<<bits)).astype("<i4")
                if mantissa.min()<-(1<<23) or mantissa.max()>=(1<<23):
                    raise ValueError(f"Out of range {attribute}")
                stream = ((mantissa & 0xffffff) | (-bits<<24)).tobytes()
                filter_name = "EXPONENTIAL"
            values = np.frombuffer(stream,dtype=np.uint8).reshape(count,stride)
            encoded,_ = MeshoptEncoder.encode_attribute("RAW",values,stride,self.settings)
        if len(encoded)<len(raw):
            extension = self.append(encoded)
            extension.update(count=count,byteStride=stride,mode="TRIANGLES" if indices else "ATTRIBUTES")
            if filter_name:
                extension["filter"] = filter_name
            fallback = self.doc["buffers"][1]
            out = dict(buffer=1,byteOffset=fallback["byteLength"],byteLength=len(raw),
                       extensions={MESHOPT:extension})
            fallback["byteLength"] += (len(raw)+3)//4*4
        else:
            out = self.append(raw)
        return out

    def add(self, source, suffix):
        # Front and rear instances of the same truck still share one geometry.
        seen = {}
        for parent,finish,index in source.draws:
            name = f"{parent}_{finish}{suffix}"
            if index not in seen:
                prim, = source.data["meshes"][index]["primitives"]
                attrs = {key:self.accessor(source,i,key) for key,i in prim["attributes"].items()}
                primitive = dict(attributes=attrs,indices=self.accessor(source,prim["indices"],"indices"),
                                 material=self.finishes.index(finish))
                seen[index] = len(self.doc["meshes"])
                self.doc["meshes"].append(dict(name=name,primitives=[primitive]))
            self.attach(parent,len(self.doc["nodes"]))
            self.doc["nodes"].append(dict(name=name,mesh=seen[index]))

    def combined(self, full, mid, far):
        """All source levels have already passed their author's rig and budget checks."""
        self.add(full,"")
        self.add(mid,"_Mid")
        self.add(far,"_Far")
        return self.encode()

    def encode(self):
        self.doc["buffers"][0]["byteLength"] = len(self.bin)
        header = json.dumps(self.doc,separators=(",",":"),allow_nan=False).encode()
        header += b" "*(-len(header)%4)
        self.bin.extend(b"\0"*(-len(self.bin)%4))
        length = 28+len(header)+len(self.bin)
        return (struct.pack("<4sIII4s",b"glTF",2,length,len(header),b"JSON")+header+
                struct.pack("<I4s",len(self.bin),b"BIN\0")+self.bin)


def assemble(kind, files, texture, budgets, material_limit, *, raw=False):
    full,mid,far = [Export(path,b) for path,b in zip(files,budgets,strict=True)]
    if not full.rig==mid.rig==far.rig:
        raise ValueError(f"{kind} changed a pivot, marker or parent between levels")
    # The Northern's middle level hangs its cab lining on the dials' draw, and nothing else.
    folded = {"Interior"} if kind=="northern" else set()
    if not (set(full.finishes)-folded<=set(mid.finishes)<=set(full.finishes)
            and set(far.finishes)<=set(mid.finishes)):
        raise ValueError(f"{kind} changes finishes between packages")
    if len(full.finishes)>material_limit:
        raise ValueError(f"{kind} exceeds {material_limit} materials")
    if raw:
        scene = Package(full,texture,True,png=True)
        return {f"{kind}.glb":scene.combined(full,mid,far)}
    base = Package(full,texture,True)
    base.add(mid,"_Mid")
    base.add(far,"_Far")
    detail = Package(full,texture,False)
    detail.add(full,"")
    return {f"{kind}.glb":base.encode(),f"{kind}-detail.glb":detail.encode()}
