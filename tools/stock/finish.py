"""Deterministic tinplate grain, oxide stains and window shading for the glTF export."""
import bpy
import numpy as np

WEATHERED = {"Satin","Alloy","Enamel","Chassis"}


def patina():
    """A tileable wash shared by all exposed surfaces. No external images or fonts."""
    size = 256
    random = np.random.default_rng(614)
    y,x = np.indices((size,size))

    def noise(cols,rows):
        # Bilinear value noise with independent wrapping on each axis.
        field = random.standard_normal((rows,cols))
        u,v = x*cols/size,y*rows/size
        i,j = u.astype(int),v.astype(int)
        du,dv = u-i,v-j
        a,b = (i+1)%cols,(j+1)%rows
        lo = field[j,i]*(1-du)+field[j,a]*du
        hi = field[b,i]*(1-du)+field[b,a]*du
        return lo*(1-dv)+hi*dv

    # Rain trails, low-contrast broad oxidation blooms and occasional rubbed spots.
    streak = np.maximum(noise(218,9)-1.04,0)
    wash = noise(13,7)*0.024 + noise(64,24)*0.021 + noise(256,256)*0.017
    pits = np.maximum(noise(256,256)-2.22,0)
    stain = np.clip(0.056+wash+streak*0.092+pits*0.195,0,0.42)
    pixels = np.ones((size,size,4),dtype=np.float32)
    pixels[:,:,:3] -= stain[:,:,None] * [0.89,1.0,1.14]
    image = bpy.data.images.new("Tinplate",size,size,alpha=False,float_buffer=False)
    image.colorspace_settings.name = "sRGB"
    # Byte-backed images accept encoded values.
    pixels[:,:,:3] = 1.055*pixels[:,:,:3]**(1/2.4)-0.055
    image.pixels.foreach_set(pixels.ravel())
    image.update()
    image.pack()
    return image


def weather_material(m,image):
    tree = m.node_tree
    base = tree.nodes["Principled BSDF"].inputs["Base Color"]
    texture = tree.nodes.new("ShaderNodeTexImage")
    texture.image = image
    texture.location = (-1100,40)
    multiply = tree.nodes.new("ShaderNodeMix")
    multiply.data_type = "RGBA"
    multiply.blend_type = "MULTIPLY"
    multiply.inputs[0].default_value = 1
    multiply.inputs[6].default_value = base.default_value
    multiply.location = (-700,100)
    tree.links.new(texture.outputs[0],multiply.inputs[7])
    tree.links.new(multiply.outputs[2],base)


def unwrap(data):
    """Planar projection on the dominant face, with gravity-aligned drip trails."""
    layer = data.uv_layers.new(name="Patina")
    texels = []
    for polygon in data.polygons:
        x,y,z = map(abs,polygon.normal)
        for i in polygon.vertices:
            p = data.vertices[i].co
            if z>=max(x,y):
                uv = (p.x,p.y)
            elif x>y:
                uv = (p.y,p.z)
            else:
                uv = (p.x,p.z)
            texels.extend((uv[0]/1.76,uv[1]/1.88))
    layer.uv.foreach_set("vector",texels)


def glaze(data,layer):
    """Tint the upper lights and soften the horizon reflected by slightly bowed plate glass."""
    normals = [(v.normal.x,v.normal.y,v.normal.z) for v in data.vertices]
    for face in data.polygons:
        low = min(data.vertices[i].co.z for i in face.vertices)
        high = max(data.vertices[i].co.z for i in face.vertices)
        for i in face.vertices:
            v = data.vertices[i]
            t = (v.co.z-low)/(high-low)
            layer.data[i].color = (0.095+0.168*t,0.166+0.216*t,0.184+0.279*t,1)
            normal = face.normal.copy()
            normal.z += (t-0.5)*0.127
            normals[i] = tuple(normal.normalized())
    data.normals_split_custom_set_from_vertices(normals)


def warm_light(m):
    """An embedded grey ramp lets one dimmer preserve the coach's baked indirect light."""
    ramp = bpy.data.images.new("Filament",256,1,alpha=False,float_buffer=False)
    pixels = np.ones((256,4),dtype=np.float32)
    pixels[:,:3] = np.linspace(0,1,256)[:,None]
    ramp.pixels.foreach_set(pixels.ravel())
    ramp.update()
    ramp.pack()
    tree = m.node_tree
    texture = tree.nodes.new("ShaderNodeTexImage")
    texture.image = ramp
    texture.location = (-620,-80)
    bsdf = tree.nodes["Principled BSDF"]
    tree.links.new(texture.outputs[0],bsdf.inputs["Emission Color"])
    bsdf.inputs["Emission Strength"].default_value = 0.08


def warmth(data,layer):
    # Per-corner exposure to the central row of lights. Upward and inward faces
    # catch light, while backs of seats, coat folds and the floor stay in shade.
    uvs = data.uv_layers.new(name="Warmth")
    values = []
    for polygon in data.polygons:
        for i in polygon.vertices:
            p = data.vertices[i].co
            normal = polygon.normal
            r,g,b,_ = layer.data[i].color
            luma = 0.55*r+0.36*g+0.09*b
            inward = -normal.y*(1 if p.y>0 else -1)
            incidence = 0.55+0.43*normal.z+0.30*inward
            luminance = min(1,max(0.008,luma*incidence*(1.12+0.56*(p.z-1.83))))
            values.extend((0.998*luminance**(1/2.2),0.5))
    uvs.uv.foreach_set("vector",values)
