"""Shared bench for the land kits: rock, ground plants and the tunnel portal.

A kit is a list of named meshes at three levels of detail. They carry no textures: the game
shades them with the ground's own maps, so a block of sandstone matches the hill it lies in.
Work in metres with Blender's axes: X along the piece, Y away from the viewer, Z up.
"""
from math import cos, pi, sin, sqrt
from pathlib import Path
import random

import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT/"output/scenery"
SUFFIX = ("", "_Mid", "_Far")


def dice(name, *more):
    """The same random numbers for a piece on every machine and in every build."""
    return random.Random("/".join(str(v) for v in (name, *more)))


def clamp(x, lo=0., hi=1.):
    return max(lo, min(hi, x))


def smooth(a, b, x):
    t = clamp((x-a)/(b-a))
    return t*t*(3-2*t)


def lattice(xs, ys, zs, closed=False):
    """The outside of a block as a fine grid, front at the first y, open at the back unless `closed`.

    Returns vertices, quads and, for each vertex, its grid indices.
    """
    index, points, where, quads = {}, [], [], []
    nx, ny, nz = len(xs)-1, len(ys)-1, len(zs)-1

    def v(i, j, k):
        key = (i, j, k)
        if key not in index:
            index[key] = len(points)
            points.append(Vector((xs[i], ys[j], zs[k])))
            where.append(key)
        return index[key]
    for i in range(nx):
        for k in range(nz):
            quads.append((v(i,0,k), v(i+1,0,k), v(i+1,0,k+1), v(i,0,k+1)))
            if closed:
                quads.append((v(i+1,ny,k), v(i,ny,k), v(i,ny,k+1), v(i+1,ny,k+1)))
        for j in range(ny):
            quads.append((v(i,j,nz), v(i+1,j,nz), v(i+1,j+1,nz), v(i,j+1,nz)))
            quads.append((v(i,j+1,0), v(i+1,j+1,0), v(i+1,j,0), v(i,j,0)))
    for j in range(ny):
        for k in range(nz):
            quads.append((v(0,j+1,k), v(0,j,k), v(0,j,k+1), v(0,j+1,k+1)))
            quads.append((v(nx,j,k), v(nx,j+1,k), v(nx,j+1,k+1), v(nx,j,k+1)))
    return points, quads, where


def steps(lo, hi, size, extra=()):
    """Grid lines about `size` apart that pass through every value in `extra`."""
    fixed = sorted({round(v, 5) for v in (lo, hi, *extra) if lo <= v <= hi})
    lines = [fixed[0]]
    for a, b in zip(fixed, fixed[1:]):
        n = max(1, round((b-a)/size))
        lines.extend(a+(b-a)*i/n for i in range(1, n+1))
    return lines


def mesh(name, points, faces):
    data = bpy.data.meshes.new(name)
    data.from_pydata(points, [], faces)
    if data.validate(verbose=True):
        raise ValueError(f"Invalid topology in {name}")
    data.update()
    return data


def link(name, data):
    obj = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def apply(obj, name, kind, **settings):
    """Run one modifier and keep its result."""
    bpy.context.view_layer.objects.active = obj
    modifier = obj.modifiers.new(name, kind)
    for key, value in settings.items():
        setattr(modifier, key, value)
    bpy.ops.object.modifier_apply(modifier=modifier.name)


def triangles(obj):
    obj.data.calc_loop_triangles()
    return len(obj.data.loop_triangles)


def reduce(source, name, target, angle):
    """A copy of the sculpture cut down to `target` triangles with its broken edges crisp."""
    obj = link(name, source.data.copy())
    apply(obj, "Cut", "TRIANGULATE")
    have = triangles(obj)
    if have > target:
        apply(obj, "Reduce", "DECIMATE", ratio=target/have, use_collapse_triangulate=True)
    obj.data.set_sharp_from_angle(angle=angle)
    apply(obj, "Faces", "WEIGHTED_NORMAL", keep_sharp=True, weight=50)
    return obj


def rays(n):
    """Cosine-weighted directions over the upper half sphere."""
    out = []
    for i in range(n):
        r = sqrt((i+.5)/n)
        a = i*pi*(3-sqrt(5))
        out.append(Vector((r*cos(a), r*sin(a), sqrt(max(0, 1-r*r)))))
    return out


DOME = rays(96)


def solid(obj):
    return [v.co.copy() for v in obj.data.vertices], [tuple(p.vertices) for p in obj.data.polygons]


def crate(lo, hi):
    """A plain box for the neighbours that shade a piece once it is laid."""
    x, y, z = zip(lo, hi)
    points = [Vector((x[i], y[j], z[k])) for k in (0,1) for j in (0,1) for i in (0,1)]
    return points, [(0,2,3,1), (4,5,7,6), (0,1,5,4), (2,6,7,3), (0,4,6,2), (1,3,7,5)]


def tree(*solids):
    points, polygons = [], []
    for p, f in solids:
        offset = len(points)
        points.extend(p)
        polygons.extend(tuple(i+offset for i in face) for face in f)
    return BVHTree.FromPolygons(points, polygons)


def openness(bvh, p, n, reach):
    """How much of the sky a point sees past everything within `reach`, 0 to 1."""
    side = n.orthogonal().normalized()
    basis = Matrix((side, n.cross(side), n)).transposed()
    start = p+n*.012
    shut = 0
    for d in DOME:
        hit = bvh.ray_cast(start, basis @ d, reach)
        if hit[0] is not None:
            shut += 1-hit[3]/reach*.7
    return 1-shut/len(DOME)


def bake(obj, bvh, reach, depth=.8, tint=None):
    """Write the light that reaches each vertex into its colour, or whatever `tint` makes of it."""
    data = obj.data
    layer = data.color_attributes.new(name="Shade", type="FLOAT_COLOR", domain="POINT")
    data.color_attributes.active_color = layer
    for v in data.vertices:
        light = 1-depth*(1-openness(bvh, v.co, v.normal, reach))
        r, g, b, *a = tint(v.co, v.normal, light) if tint else (light,)*3
        layer.data[v.index].color = (clamp(r), clamp(g), clamp(b), clamp(a[0]) if a else 1)


def snap(obj):
    """Drop noise below half a millimetre, so every build writes the same bytes."""
    for v in obj.data.vertices:
        v.co = tuple(round(c*2048)/2048 for c in v.co)
    obj.data.update()


def material(name, color=(.6, .5, .38, 1), roughness=.95, alpha=False):
    """A stand-in for the workshop. `alpha` keeps the fourth channel of the colours on export."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes["Principled BSDF"]
    shade = m.node_tree.nodes.new("ShaderNodeVertexColor")
    shade.layer_name = "Shade"
    bsdf.inputs["Roughness"].default_value = roughness
    m.node_tree.links.new(shade.outputs["Color"], bsdf.inputs["Base Color"])
    if alpha:
        m.node_tree.links.new(shade.outputs["Alpha"], bsdf.inputs["Alpha"])
    m.diffuse_color = color
    return m


def review(objects, color=(.62, .47, .3)):
    """Paint the pieces for the contact sheet. In the file a stone's colours are data for the game.
    Without a `color` the piece shows its own."""
    m = bpy.data.materials.new("Review")
    m.use_nodes = True
    nodes, link_ = m.node_tree.nodes, m.node_tree.links.new
    shade = nodes.new("ShaderNodeVertexColor")
    shade.layer_name = "Shade"
    nodes["Principled BSDF"].inputs["Roughness"].default_value = .95
    for obj in objects:
        obj.data.materials.clear()
        obj.data.materials.append(m)
    if color is None:
        link_(shade.outputs["Color"], nodes["Principled BSDF"].inputs["Base Color"])
        return
    split = nodes.new("ShaderNodeSeparateColor")
    tone = nodes.new("ShaderNodeMapRange")
    tone.inputs["To Min"].default_value, tone.inputs["To Max"].default_value = .7, 1.25
    light = nodes.new("ShaderNodeMath")
    light.operation = "MULTIPLY"
    paint = nodes.new("ShaderNodeVectorMath")
    paint.operation = "SCALE"
    paint.inputs[0].default_value = color
    link_(shade.outputs["Color"], split.inputs[0])
    link_(shade.outputs["Alpha"], tone.inputs["Value"])
    link_(split.outputs[0], light.inputs[0])
    link_(tone.outputs[0], light.inputs[1])
    link_(light.outputs[0], paint.inputs["Scale"])
    link_(paint.outputs[0], nodes["Principled BSDF"].inputs["Base Color"])


def export(path, uv=False):
    bpy.ops.export_scene.gltf(filepath=str(path), export_format="GLB", export_yup=True,
                              export_vertex_color="ACTIVE", export_all_vertex_colors=False,
                              export_animations=False, export_cameras=False, export_lights=False,
                              export_extras=True, export_texcoords=uv, export_materials="EXPORT")
