"""Sandstone for the cuts, the gorge and the river of Laurel Gap.

Ledges are single blocks of a bed, broken along its joints. The game lays them bed by bed on
every steep face, stretched a little to fit. Blocks lie at the foot of a face with rubble between
them, boulders stand in the river and cobbles line its bars.

The vertex colours are data for the game's ground shader: red is the light that reaches the
stone, green how readily litter and moss lie on it, and blue marks a ledge.
"""
from math import cos, pi, sin

import bmesh
import bpy
from mathutils import Vector, noise

import land
from land import clamp, dice, smooth

# Width along the face, height of the bed and depth into the hill, in metres.
LEDGES = {
    "LedgeA": (2.0, .50, 1.3),
    "LedgeB": (3.0, .62, 1.4),
    "LedgeC": (1.8, .90, 1.4),
    "LedgeD": (2.8, 1.0, 1.5),
    "LedgeE": (3.6, 1.3, 1.7),
    "LedgeF": (2.2, 1.4, 1.6),
}
# Across, deep and high. The rough ones broke off a face, the smooth ones rolled in the river.
BOULDERS = {
    "BlockA": (1.5, 1.1, .95, 0),
    "BlockB": (1.1, .9, .8, 0),
    "BoulderA": (1.7, 1.3, 1.0, .8),
    "BoulderB": (1.2, 1.0, .7, .9),
}
RUBBLE = {"RubbleA": 15, "RubbleB": 13}
COBBLE = {"CobbleA": 19, "CobbleB": 16}
BUDGET = {"Ledge": (700, 160, 40), "Block": (380, 110, 30), "Boulder": (420, 130, 36),
          "Rubble": (420, 170, 0), "Cobble": (620, 240, 60)}

# The light on the end of a ledge that has lost its neighbour, as a share of what an open face gets.
# The face is in the sun more often than the end, which is dark enough without help.
END = .98


def broken(p, size, tilt, seed, flat=1.):
    """Fracture planes: every cell of stone has split off along a tilt of its own.

    `flat` squashes the cells, since sandstone parts along its bedding far more readily than
    across it. The cells are boxy for the same reason.
    """
    q = Vector((p.x/size, p.y/size, p.z/size*flat))+Vector((seed*3.17, seed*1.93, seed*5.71))
    c = noise.voronoi(q, distance_metric="CHEBYCHEV" if flat > 1 else "DISTANCE")[1][0]
    lean = noise.cell_vector(c*9.73+Vector((.5, .5, .5)))-Vector((.5, .5, .5))
    step = noise.cell_vector(c*5.31+Vector((.5, .5, .5))).x-.5
    d = q-c
    return (d.x*lean.x+d.y*lean.y+d.z/flat*lean.z)*2*tilt*size+step*tilt*size*.5


def rough(p, size, seed):
    return noise.fractal(p/size+Vector((seed*7.7, seed*2.3, seed*4.1)), 1., 2., 3)


def flake(p, edge, away, along, cut, length):
    """Knock a flake off an edge: deepest at `edge`, running out within `length` each way."""
    d = away.dot(p-edge)+cut*(1-abs(along.dot(p-edge))/length)
    return p-away*d if d > 0 else p


SPURS = ("LedgeB", "LedgeD", "LedgeF")
"""Ledges that end in a broken spur. The game lays them where a run of a bed breaks off."""


def ledge(name, width, height, depth):
    r = dice(name)
    seed = r.uniform(1, 9)
    w = width/2
    # A bed is itself laid down in thinner beds. They part in grooves and weather at their own rate.
    count = 1 if height < .7 else 2 if height < 1.15 else 3
    partings = []
    for i in range(count):
        z = height*(i+1+r.uniform(-.26, .26))/(count+1)
        partings.append((z, r.uniform(.03, .065), r.uniform(.011, .02)))
    setbacks = [r.uniform(-.05, .035) for _ in range(count+1)]
    setbacks[-1] = max(setbacks[-1], .01)
    cracks = []
    for i in range(1 if width < 2.5 else 2):
        x = -w+width*(i+1+r.uniform(-.3, .3))/(2 if width < 2.5 else 3)
        slab = r.randrange(count+1)
        cracks.append((x, slab, r.uniform(.03, .06), r.uniform(.01, .017), r.uniform(-.05, .05)))
    xs = land.steps(-w, w, .05, [x+o for x,_,_,h,_ in cracks for o in (-h, 0, h)])
    zs = land.steps(0, height, .045, [z+o for z,_,h in partings for o in (-h, 0, h)])
    ys = land.steps(0, .3, .05)+land.steps(.3, depth, .13)[1:]
    # Closed all round. On a spur or at the end of a face the bank falls away beside a block, and an
    # open back would show as a black hole.
    points, quads, where = land.lattice(xs, ys, zs, closed=True)
    nx, nz = len(xs)-1, len(zs)-1

    def slab(z):
        return sum(z > p[0] for p in partings)
    out = []
    for p, (i, j, k) in zip(points, where):
        x, y, z = p
        q = p.copy()
        near = 1-smooth(0, .28, y)
        if j == 0:
            level = slab(z+1e-6)
            front = setbacks[level]
            for cx, at, deep, half, step in cracks:
                if at != level:
                    continue
                front += step*smooth(-.01, .01, x-cx)
                front -= deep*clamp(1-abs(x-cx)/half)
            for pz, deep, half in partings:
                open_ = .35+.65*clamp(.5+1.1*noise.noise(Vector((x*1.3, pz*9, seed))))
                front -= deep*open_*clamp(1-abs(z-pz)/half)
            front += broken(p, .74, .13, seed, 2.6)+broken(p, .27, .11, seed+3, 2.2)
            front += .012*rough(p, .3, seed)
            # The foot of the bed stands on soft shale and has weathered back under it.
            front -= .06*(1-smooth(0, .11, z))*(.5+.5*noise.noise(Vector((x*1.7, 0, seed+8))))
            q.y -= front
        if k == nz:
            q.z += broken(p, .6, .06, seed+5)+.014*rough(p, .4, seed+2)-.05*near
        elif k == 0:
            q.z += .012*rough(p, .3, seed+4)
        if i in (0, nx):
            out_ = -1 if i == 0 else 1
            shift = setbacks[slab(z)]*.5+broken(p, .4, .1, seed+6, 1.8)-.012-.035*near
            q.x += out_*min(shift, .012)
        # The beds are never quite level.
        q.z += .016*sin(x*1.9+seed)*smooth(0, .1, z)*smooth(0, .1, height-z)
        out.append(q)

    up, forth, right = Vector((0, 0, 1)), Vector((0, -1, 0)), Vector((1, 0, 0))
    lip = max(setbacks)
    # Every free edge has lost its sharpness, and here and there a flake or a whole corner.
    worn = [((forth+up).normalized(), lambda p: Vector((p.x, -lip*.4, height-.05)), 7),
            ((forth+right).normalized(), lambda p: Vector((w-.03, -lip*.4, p.z)), 5),
            ((forth-right).normalized(), lambda p: Vector((-w+.03, -lip*.4, p.z)), 5)]
    for n, (away, edge, tone) in enumerate(worn):
        for i, p in enumerate(out):
            ease = .012+.05*clamp(.5+noise.noise(p*2.1+Vector((seed, tone, n))))**2
            d = away.dot(p-edge(p))+ease-.02
            if d > 0:
                out[i] = p-away*d
    flakes = []
    for _ in range(round(width*1.7)):
        flakes.append((Vector((r.uniform(-w, w), -lip*.5, height-.03)),
                       Vector((r.uniform(-.25, .25), -r.uniform(.5, 1), r.uniform(.4, 1))).normalized(),
                       right, r.uniform(.03, .1), r.uniform(.14, .42)))
    for s in (-1, 1):
        for _ in range(1+round(height*1.5)):
            flakes.append((Vector((s*w, -lip*.5, r.uniform(0, height))),
                           Vector((s*r.uniform(.4, 1), -1, r.uniform(-.3, .3))).normalized(),
                           up, r.uniform(.03, .1), r.uniform(.1, .34)))
    s = r.choice((-1, 1))
    flakes.append((Vector((s*w, 0, height)), Vector((s*.75, -.8, .55)).normalized(),
                   Vector((-s*.6, 0, .8)), r.uniform(.16, .3), 1.1))
    if height > .8:
        flakes.append((Vector((-s*w, 0, 0)), Vector((-s*.6, -.85, -.45)).normalized(),
                       Vector((s*.6, 0, .8)), r.uniform(.1, .22), .9))
    for edge, away, along, cut, length in flakes:
        out = [flake(p, edge, away, along, cut, length) for p in out]

    # A steep joint takes a shallow bite out of the face. Every other ledge is also a broken spur
    # that retreats obliquely at one end; the rest run flush into the next, or a course would
    # look like a row of teeth. Carry both cuts round the sides and over the lip.
    split = r.uniform(-.55, .55)
    rake = r.uniform(-.48, .48)
    broken_off = 1 if name in SPURS else .16
    retreat = r.uniform(.17, .42)*broken_off
    for p in out:
        u, v = p.x/w, clamp(p.z/height)
        lip = 1-smooth(0, depth, p.y)
        end = smooth(.18, 1.18, s*u+.48*v)
        groove = clamp(1-abs(u-split+rake*(v-.5))/.27)**2
        p.y += depth*lip*(retreat*end+groove*(.07+.09*v))
        p.z -= height*lip*v*v*(.19*end*broken_off+.11*groove)
    return out, quads


def shade_ledge(objects, high, width, height, depth):
    """Bake a ledge in place, between its neighbours and on a bed that stands proud of it. The
    game shades the top itself, as it alone knows how far back the next bed lies.

    An end is baked as if nothing stood beside it. Between two blocks only its front corner can be
    seen, but at the end of a course, or where a block has fallen out, all of it is open to the sky.
    """
    w = width/2
    stone, bed = land.solid(high), land.crate((-w-1.5, -.3, -1.2), (w+1.5, depth, -.015))
    between = land.tree(stone, bed,
                        land.crate((w+.02, .05, 0), (w+1.5, depth, height)),
                        land.crate((-w-1.5, .05, 0), (-w-.02, depth, height)))
    alone = land.tree(stone, bed)
    for obj in objects:
        ends = {tuple(v.co): 1-.86*(1-land.openness(alone, v.co, v.normal, .9)) for v in obj.data.vertices}
        def data(p, n, light):
            end = smooth(.45, .85, abs(n.x))
            light += (END*ends[tuple(p)]-light)*end if ends[tuple(p)]*END > light else 0
            return light, smooth(.35, .8, n.z)*smooth(.1, .55, p.y), 1
        land.bake(obj, between, .9, .86, data)
        obj["size"] = [width, height, depth]


def boulder(name, across, deep, high, round_):
    r = dice(name)
    seed = r.uniform(1, 9)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=2)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=17, use_grid_fill=True)
    planes = []
    for i in range(12 if round_ else 15):
        a = r.uniform(0, 2*pi)
        z = r.uniform(-.5, 1)
        n = Vector((cos(a), sin(a), z)).normalized()
        planes.append((n, r.uniform(.8, .97) if round_ else r.uniform(.66, .92)))
    size = Vector((across/2, deep/2, high/2))
    for v in bm.verts:
        p = v.co.copy()
        ball = p.normalized()
        # Between a box and a ball. A block keeps its bedding, a river stone has lost it.
        q = p.lerp(ball*1.18, .45+.5*round_)
        for n, d in planes:
            over = n.dot(q)-d
            if over > 0:
                q -= n*over*(.55 if round_ else 1)
        s = Vector(tuple(a*b for a, b in zip(q, size)))
        n = ball
        if round_:
            s += n*(.05*rough(s, .7, seed)+.012*rough(s, .2, seed+1))
        else:
            s += n*(broken(s, .5, .16, seed)+broken(s, .2, .12, seed+2)+.014*rough(s, .25, seed))
        v.co = s+Vector((0, 0, high/2))
    bm.normal_update()
    data = bpy.data.meshes.new(name)
    bm.to_mesh(data)
    bm.free()
    return data


def rubble(name, count):
    """What frost breaks off a ledge: a patch of small angular stones, half sunk in the soil."""
    r = dice(name)
    points, faces, fine = [], [], []
    for i in range(count):
        a, d = r.uniform(0, 2*pi), r.uniform(0, 1)**.6*.85
        size = r.uniform(.05, .12) if i > 3 else r.uniform(.14, .24)
        centre = Vector((cos(a)*d*1.1, sin(a)*d*.8, size*r.uniform(.05, .3)))
        shape = Vector((r.uniform(.8, 1.4), r.uniform(.7, 1.1), r.uniform(.45, .8)))
        turn = r.uniform(0, 2*pi)
        bm = bmesh.new()
        for _ in range(13):
            v = Vector((r.gauss(0, 1), r.gauss(0, 1), r.gauss(0, 1))).normalized()
            v = Vector(tuple(a*b*size for a, b in zip(v, shape)))
            v.rotate(land.Matrix.Rotation(turn, 3, "Z") @ land.Matrix.Rotation(r.uniform(-.1, .1), 3, "X"))
            bm.verts.new(v+centre)
        hull = bmesh.ops.convex_hull(bm, input=bm.verts[:])
        bmesh.ops.delete(bm, geom=[v for v in hull["geom_interior"] if isinstance(v, bmesh.types.BMVert)],
                         context="VERTS")
        bmesh.ops.triangulate(bm, faces=bm.faces[:])
        bm.normal_update()
        bm.verts.index_update()
        offset = len(points)
        points.extend(v.co.copy() for v in bm.verts)
        faces.extend(tuple(offset+v.index for v in f.verts) for f in bm.faces)
        if i < 7:
            fine.append((offset, len(bm.verts), len(faces)))
        bm.free()
    last = fine[-1]
    return (points, faces), (points[:last[0]+last[1]], faces[:last[2]])


def cobbles(name, count, level):
    """River stones on a bar: rolled smooth, the big ones bedded deep among the small."""
    r = dice(name)
    points, faces = [], []
    for i in range(count):
        a, d = r.uniform(0, 2*pi), r.uniform(0, 1)**.55*.95
        size = r.uniform(.17, .3) if i < 4 else r.uniform(.055, .14)
        shape = Vector((1, r.uniform(.66, .95), r.uniform(.42, .7)))*size
        centre = Vector((cos(a)*d*1.15, sin(a)*d*.85, shape.z*r.uniform(.1, .5)))
        turn = land.Matrix.Rotation(r.uniform(0, 2*pi), 3, "Z") @ land.Matrix.Rotation(r.uniform(-.22, .22), 3, "X")
        seed = r.uniform(0, 50)
        # The small ones go first with distance, and the big ones lose their roundness last.
        if i >= (count, 9, 4)[level]:
            continue
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=2 if i < 4 and level == 0 else 1, radius=1)
        if level == 2:
            bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.calc_center_median().z < -.2], context="FACES")
        for v in bm.verts:
            q = v.co*(1+.16*noise.noise(v.co*1.1+Vector((seed, 0, 0))))
            v.co = centre+turn @ Vector((q.x*shape.x, q.y*shape.y, q.z*shape.z))
        # What lies in the ground is never seen.
        under = [f for f in bm.faces if max(v.co.z for v in f.verts) < -.004]
        bmesh.ops.delete(bm, geom=under, context="FACES")
        bm.verts.index_update()
        offset = len(points)
        points.extend(v.co.copy() for v in bm.verts)
        faces.extend(tuple(offset+v.index for v in f.verts) for f in bm.faces)
        bm.free()
    return points, faces


def build():
    """Every piece at every level, as Blender objects."""
    m = land.material("Sandstone")
    objects = []
    for name, (width, height, depth) in LEDGES.items():
        points, quads = ledge(name, width, height, depth)
        high = land.link(name+"_Sculpt", land.mesh(name, points, quads))
        high.data.shade_smooth()
        levels = [land.reduce(high, name+suffix, budget, .38)
                  for suffix, budget in zip(land.SUFFIX, BUDGET["Ledge"])]
        for obj in levels:
            land.snap(obj)
        shade_ledge(levels, high, width, height, depth)
        bpy.data.objects.remove(high)
        objects += levels
    for name, (across, deep, tall, round_) in BOULDERS.items():
        high = land.link(name+"_Sculpt", boulder(name, across, deep, tall, round_))
        kind = "Boulder" if round_ else "Block"
        levels = [land.reduce(high, name+suffix, budget, .95 if round_ else .4)
                  for suffix, budget in zip(land.SUFFIX, BUDGET[kind])]
        # Sunk by a fifth of its height into whatever it lies on.
        bvh = land.tree(land.solid(high), land.crate((-4, -4, -1), (4, 4, tall*.2)))
        for obj in levels:
            land.snap(obj)
            land.bake(obj, bvh, .9, .8, lambda _, n, light: (light, .5*smooth(.55, .95, n.z), 0))
        bpy.data.objects.remove(high)
        objects += levels
    for name, count in RUBBLE.items():
        pair = [land.link(name+suffix, land.mesh(name+suffix, *part))
                for suffix, part in zip(land.SUFFIX, rubble(name, count))]
        bvh = land.tree(land.solid(pair[0]), land.crate((-3, -3, -1), (3, 3, .005)))
        for obj in pair:
            obj.data.set_sharp_from_angle(angle=.5)
            land.snap(obj)
            land.bake(obj, bvh, .3, .8, lambda _, n, light: (light, 0, 0))
        objects += pair
    for name, count in COBBLE.items():
        for level, suffix in enumerate(land.SUFFIX):
            obj = land.link(name+suffix, land.mesh(name+suffix, *cobbles(name, count, level)))
            obj.data.shade_smooth()
            have = land.triangles(obj)
            if have > BUDGET["Cobble"][level]:
                raise ValueError(f"{obj.name}: {have} triangles")
            land.snap(obj)
            bvh = land.tree(land.solid(obj), land.crate((-3, -3, -1), (3, 3, .005)))
            land.bake(obj, bvh, .3, .85, lambda _, n, light: (light, 0, 0))
            objects.append(obj)
    for obj in objects:
        obj.data.materials.clear()
        obj.data.materials.append(m)
    return objects


def scene():
    """A face laid the way the game lays it, to judge how the blocks work together."""
    r = dice("face")
    names = list(LEDGES)
    z, back = 0, 0
    for _ in range(6):
        tall = r.choice((.5, .6, .8, .9, 1.1, 1.3))
        x = -6+r.uniform(-1, 0)
        long_ = r.uniform(1.7, 3.4)
        while x < 6:
            width = long_*r.uniform(.9, 1.1)
            name = min(names, key=lambda n: abs(LEDGES[n][0]/LEDGES[n][1]-width/tall)+r.uniform(0, .6))
            w, h, _ = LEDGES[name]
            obj = land.link("Laid", bpy.data.objects[name].data)
            obj.location = (x+width/2, back+r.uniform(-.1, .1), z)
            obj.scale = (width*.97/w, 1, tall/h)
            x += width
        z += tall
        back += tall*.42+r.uniform(-.05, .15)
    for i in range(9):
        obj = land.link("Fallen", bpy.data.objects[r.choice(("BlockA", "BlockB", "RubbleA", "RubbleB"))].data)
        obj.location = (r.uniform(-6, 6), r.uniform(-1.9, -.5), -.15 if "Block" in obj.data.name else 0)
        obj.rotation_euler.z = r.uniform(0, 6.3)
    points, faces = land.crate((-30, -30, -1), (30, 30, 0))
    ground = land.link("Ground", land.mesh("Ground", points, faces))
    ground.data.materials.append(land.material("Soil"))
    land.bake(ground, land.tree((points, faces)), .1, 1)
    return (0, 0, 2.2), 12.5
