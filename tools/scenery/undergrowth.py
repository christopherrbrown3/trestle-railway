"""What grows and lies along the line at Laurel Gap in late October.

Broomsedge gone tawny, dry grass, goldenrod in seed, Christmas fern, a bramble turned red, a
scatter of fallen leaves, a few dead sticks, and the loose ballast that rolls off the shoulder of
the track. Every blade and leaf is geometry, so nothing shows the flat card of a texture up close.
Sedge and Grass are patches of sward 1.4 m across that close into a meadow laid side by side. A
Tuft is one plant of grass on its own.

The vertex colours are the plant's own colours. Alpha tells the game's shader what a vertex
belongs to: above zero it is the edge of a blade, alpha is half the blade's width in units of
WIDE, and the normal points across the blade, so a blade can keep to a pixel in the distance.
The broadest code (250) marks a whole distant tuft on a narrow, pointed blade.
Zero is a leaf with an ordinary normal, and one is a stone, which neither sways nor lets light
through.
"""
from math import cos, pi, radians, sin

import bmesh
import bpy
from mathutils import Matrix, Vector

import land
from land import clamp, dice

WIDE = .03
BUDGET = {"Sedge": (480, 130, 22), "Grass": (420, 96, 22), "Tuft": (130, 16, 0),
          "Seedhead": (330, 84, 18), "Fern": (330, 70, 14), "Bramble": (380, 96, 22),
          "Leaves": (240, 56, 0), "Sticks": (90, 36, 0), "Stones": (360, 100, 0)}
# How far a patch of sward reaches from its middle.
PATCH = .7
# The twelve corners of an icosahedron.
GOLD = (1+5**.5)/2
EVEN = [Vector(way).normalized() for a in (-1, 1) for b in (-GOLD, GOLD) for way in ((0, a, b), (a, b, 0), (b, 0, a))]


def linear(value):
    """A palette colour as light."""
    if isinstance(value, str):
        value = [int(value[i:i+2], 16)/255 for i in (0, 2, 4)]
        return Vector([(c/12.92 if c <= .04045 else ((c+.055)/1.055)**2.4) for c in value])
    return Vector(value)


def mixed(a, b, t):
    return linear(a).lerp(linear(b), clamp(t))


class Plant:
    def __init__(self, name, level):
        self.name, self.level = name, level
        self.r = dice(name, level)
        self.points, self.faces, self.normals, self.colors = [], [], [], []

    def vertex(self, p, n, color, alpha=0.):
        self.points.append(Vector(p))
        self.normals.append(Vector(n))
        self.colors.append((*color, alpha))
        return len(self.points)-1

    def blade(self, spine, widths, colors):
        """A strip along `spine`, two edges wide and one point at the tip."""
        along = (spine[-1]-spine[0])
        flat = Vector((along.y, -along.x, 0))
        if flat.length < .02:
            a = self.r.uniform(0, 2*pi)
            flat = Vector((cos(a), sin(a), 0))
        # A blade twists a little, so a clump never lines up edge on.
        side = (Matrix.Rotation(self.r.uniform(-.9, .9), 3, "Z") @ flat.normalized())
        last = None
        for p, w, c in zip(spine[:-1], widths, colors, strict=False):
            pair = [self.vertex(p+side*w*s, side*s, c, clamp(w/WIDE, 2/255, 250/255)) for s in (-1, 1)]
            if last:
                self.faces.append((last[0], last[1], pair[1], pair[0]))
            last = pair
        tip = self.vertex(spine[-1], side, colors[len(spine)-1], 1/255)
        self.faces.append((last[0], last[1], tip))

    def brush(self, root, top, colors):
        """A tuft spreads out with distance. Even the coarsest level can pass close to the lens."""
        a = self.r.uniform(0, 2*pi)
        side = Vector((cos(a), sin(a), 0))
        pair = [self.vertex(root+side*.005*s, side*s, colors[0], 250/255) for s in (-1, 1)]
        tip = self.vertex(top*self.r.uniform(.93, 1.15), side, colors[1], 1/255)
        self.faces.append((pair[0], pair[1], tip))

    def leaf(self, at, along, up, length, width, color, points=2):
        """A folded leaf. More points give it lobes."""
        along = along.normalized()
        side = along.cross(up)
        side = side.normalized() if side.length > 1e-3 else Vector((1, 0, 0))
        up = side.cross(along).normalized()
        fold = self.r.uniform(.12, .5)
        tones = [color*self.r.uniform(.8, 1.15) for _ in range(2)]
        base = at
        for s, tone in zip((-1, 1), tones):
            n = (up-side*s*fold).normalized()
            spine = [self.vertex(base, n, tone*.72), self.vertex(base+along*length+up*length*.05, n, tone)]
            if points == 2:
                wing = [self.vertex(base+along*length*.46+side*s*width/2+up*fold*width*.5, n, tone*1.06)]
            else:
                wing = []
                for k in range(points):
                    t = (k+.6)/(points+.2)
                    lobe = width/2*(1.0 if k % 2 == 0 else .52)*sin(pi*(t*.84+.1))**.6
                    wing.append(self.vertex(base+along*length*t+side*s*lobe+up*fold*lobe, n,
                                            tone*self.r.uniform(.92, 1.12)))
            ring = [spine[0], *wing, spine[1]]
            # A fan from the base of the leaf, one half to each side of its rib.
            for a, b in zip(ring[1:], ring[2:]):
                self.faces.append((ring[0], a, b) if s > 0 else (ring[0], b, a))

    def finish(self):
        name = self.name+land.SUFFIX[self.level]
        data = land.mesh(name, self.points, self.faces)
        data.shade_smooth()
        data.normals_split_custom_set_from_vertices(self.normals)
        layer = data.color_attributes.new(name="Shade", type="FLOAT_COLOR", domain="POINT")
        data.color_attributes.active_color = layer
        for i, c in enumerate(self.colors):
            layer.data[i].color = tuple(clamp(v) for v in c)
        obj = land.link(name, data)
        count = land.triangles(obj)
        limit = BUDGET[self.name][self.level]
        if count > limit:
            raise ValueError(f"{name}: {count} triangles, more than {limit}")
        return obj


def arc(root, turn, rise, bend, length, n):
    """A stem that leaves the root at `rise` and bows over by `bend` on its way."""
    out = Vector((cos(turn), sin(turn), 0))
    p, points = Vector(root), [Vector(root)]
    for i in range(n):
        lean = rise-bend*((i+.5)/n)**1.4
        p = p+(out*cos(lean)+Vector((0, 0, sin(lean))))*length/n
        points.append(p.copy())
    return points


def shades(root, tip, n, r, spread=.16, floor=.42):
    """Dark in the shade at the root, bright where the sun gets at it."""
    glow = 1+r.uniform(-spread, spread)
    return [mixed(root, tip, (i/(n-1))**.8)*glow*(floor+(1-floor)*min(1, 1.7*i/(n-1))) for i in range(n)]


def strewn(count, r):
    """`count` spots over a patch, evenly spread with a ragged rim, so patches close up."""
    turn = r.uniform(0, 2*pi)
    for i in range(count):
        d = PATCH*((i+r.random())/count)**.56
        a = turn+i*2.399963+r.uniform(-.35, .35)
        yield cos(a)*d, sin(a)*d


STRAW = ("c98f4e", "b97c3e", "d0a262", "a87040", "d8b47a")


def plume(p, spine, count, spread, width):
    """Fine sprays spiral up the last joint, tapering into the straw-coloured tip."""
    r = p.r
    tip = spine[-1]
    axis = (tip-spine[-2]).normalized()
    start = tip-axis*min((tip-spine[-2]).length, r.uniform(.105, .16))
    turn = r.uniform(0, 2*pi)
    for k in range(count):
        t = (k+r.uniform(.1, .9))/count
        turn += 2.4
        foot = start.lerp(tip, t)
        out = Vector((cos(turn), sin(turn), 0))*spread*(1-.65*t)
        end = foot+(out+axis*r.uniform(.048, .085))*r.uniform(.72, 1.15)
        p.blade([foot, end], [width*(1-.45*t)], shades("b9894b", "e2bc77", 2, r, .12, .75))


def sedge(level):
    """A drift of broomsedge: stiff, coppery stems in clumps, with pale tufts of seed on them."""
    p = Plant("Sedge", level)
    r = p.r
    count, n, fat = ((13, 2, 1.25), (4, 2, 2.3), (1, 1, 5.6))[level]
    # The same clumps at every level, so a drift keeps its shape as it comes nearer.
    where = dice("Sedge clumps")
    for x, y in strewn(8, where):
        high = where.uniform(.62, 1.02)
        tone = where.choice(STRAW)
        lean = where.uniform(0, 2*pi)
        for i in range(count):
            a, d = r.uniform(0, 2*pi), .1*r.random()**.6
            spine = arc((x+cos(a)*d, y+sin(a)*d, -.02), a+.5*sin(lean-a), radians(r.uniform(70, 88)),
                        radians(r.uniform(6, 40)), high*r.uniform(.6, 1.06), n)
            width = r.uniform(.0036, .0058)*fat
            other = tone if r.random() < .7 else r.choice(STRAW)
            if level < 2:
                if i < 2-level:
                    # Give the spray a stem all the way to the root.
                    spine = arc(spine[0], a, radians(84), radians(r.uniform(6, 21)), high, n)
                    width = .0025*fat
                    plume(p, spine, (7, 3)[level], .022, .0016*fat)
                p.blade(spine, [width, width*.86], shades("6e4c26", other, n+1, r, .16, (.34, .46)[level]))
        if level == 2:
            for tall in (1, .8):
                a = lean+r.uniform(-1.2, 1.2)
                p.brush(Vector((x, y, -.02)), Vector((x+cos(a)*.08, y+sin(a)*.08, high*.92*tall)),
                        shades("8a6234", tone, 2, r, .14, .62))
    return p.finish()


HAY = ("a8965a", "b09a5c", "c0a868", "9a8a4f", "b39a62", "b99c66", "8c8648")


def grass(level):
    """A patch of dead grass, matted and leaning every way, still green at the heart."""
    p = Plant("Grass", level)
    r = p.r
    count, fat = ((270, 1), (94, 1.9), (10, 5.4))[level]
    where = dice("Grass heights")
    rise = [(where.uniform(-.6, .6), where.uniform(-.6, .6), where.uniform(.7, 1.25)) for _ in range(5)]
    for i, (x, y) in enumerate(strewn(count, r)):
        high = min(rise, key=lambda q: (q[0]-x)**2+(q[1]-y)**2)[2]
        a = r.uniform(0, 2*pi)
        tone = r.choice(HAY)
        n = 2 if level == 0 and i % 4 == 0 else 1
        long_ = high*r.uniform(.2, .48)
        spine = arc((x, y, -.02), a, radians(r.uniform(50, 86)), radians(r.uniform(14, 80)), long_, n)
        width = r.uniform(.0034, .0056)*fat
        shade = shades("56522a" if n > 1 else "7c6a3c", tone, n+1, r, .16, (.36, .5, .66)[level])
        if level < 2:
            p.blade(spine, [width, width*.8][:n], shade)
        else:
            for tall in (.95, .7):
                b = a+r.uniform(-1.5, 1.5)
                p.brush(Vector((x, y, -.02)), Vector((x+.07*cos(b), y+.07*sin(b), long_*tall)), shade)
    return p.finish()


def tuft(level):
    """One plant of low dead grass."""
    p = Plant("Tuft", level)
    r = p.r
    count, n, fat = ((42, 2, 1), (14, 1, 2.6))[level]
    for _ in range(count):
        a, d = r.uniform(0, 2*pi), .2*r.random()**.7
        spine = arc((cos(a)*d, sin(a)*d, -.02), a+r.uniform(-.8, .8), radians(r.uniform(40, 82)),
                    radians(r.uniform(20, 84)), r.uniform(.17, .42), n)
        width = r.uniform(.0032, .0056)*fat
        p.blade(spine, [width, width*.8][:n], shades("56522a", r.choice(HAY), n+1, r))
    return p.finish()


def seedhead(level):
    """Goldenrod gone to seed: brown stems, curled leaves and branching plumes."""
    p = Plant("Seedhead", level)
    r = p.r
    for i in range((7, 5, 4)[level]):
        a, d = r.uniform(0, 2*pi), r.uniform(.02, .16)
        long_ = r.uniform(.6, 1.05)
        n = (4, 2, 1)[level]
        spine = arc((cos(a)*d, sin(a)*d, -.02), a, radians(r.uniform(72, 88)), radians(r.uniform(6, 34)), long_, n)
        fat = (1, 1.7, 3.2)[level]
        p.blade(spine, [.0042*fat]*n, shades("4e3a22", "7a5d3a", n+1, r))
        if level < 2:
            for k in range((8, 3)[level]):
                t = r.uniform(.15, .8)*n
                q = spine[int(t)].lerp(spine[int(t)+1], t-int(t))
                b = r.uniform(0, 2*pi)
                way = Vector((cos(b), sin(b), r.uniform(-.7, .3)))
                p.leaf(q, way, Vector((0, 0, 1)), r.uniform(.05, .1)*(1, 1.7)[level], .018*(1, 1.9)[level],
                       mixed("5a4a26", "8a7440", r.random()))
        plume(p, spine, (14, 5, 2)[level], .053, .0023*fat)
    return p.finish()


def fern(level):
    """Christmas fern, evergreen, its fronds laid nearly flat by the first frost."""
    p = Plant("Fern", level)
    r = p.r
    count = (9, 7, 5)[level]
    for i in range(count):
        a = 2*pi*(i+r.uniform(-.3, .3))/count
        long_ = r.uniform(.4, .66)
        n = (9, 4, 2)[level]
        spine = arc((cos(a)*.03, sin(a)*.03, .0), a, radians(r.uniform(38, 66)), radians(r.uniform(50, 92)), long_, n)
        side = Vector((-sin(a), cos(a), 0))
        tone = mixed("3b5531", "5d6e3a", r.random()) if r.random() < .8 else mixed("8a6a34", "a2763a", r.random())
        if level == 2:
            for s in (-1, 1):
                n_ = Vector((0, 0, 1))
                k = [p.vertex(q, n_, tone*(.5+.6*j/2)) for j, q in enumerate(spine)]
                k.append(p.vertex(spine[1]+side*s*.09, n_, tone))
                p.faces.append((k[0], k[3], k[2]) if s > 0 else (k[0], k[2], k[3]))
            continue
        for j in range(1, n+1):
            q, before = spine[j], spine[j-1]
            t = j/n
            wide = .105*sin(pi*(.12+.86*t)**.8)*(1 if level == 0 else 1.15)
            ahead = (q-before).normalized()
            up = side.cross(ahead)
            up = up if up.z > 0 else -up
            for s in (-1, 1):
                tip = q+side*s*wide+ahead*wide*.38-up*wide*.14
                c = tone*r.uniform(.82, 1.14)*(.5+.55*t)
                nrm = (up+side*s*.25).normalized()
                v = [p.vertex(before.lerp(q, .1), nrm, c*.7), p.vertex(tip, nrm, c*1.12), p.vertex(q, nrm, c*.8)]
                p.faces.append((v[0], v[1], v[2]) if s < 0 else (v[0], v[2], v[1]))
    return p.finish()


def bramble(level):
    """Blackberry canes with the leaves that go last: wine red, rust and a little green."""
    p = Plant("Bramble", level)
    r = p.r
    canes = (8, 6, 0)[level]
    spots = []
    for i in range(canes or 6):
        a = 2*pi*(i+r.uniform(-.4, .4))/(canes or 6)
        n = (5, 3, 2)[level]
        spine = arc((cos(a)*.08, sin(a)*.08, -.02), a, radians(r.uniform(62, 86)), radians(r.uniform(60, 130)), r.uniform(1, 1.7), n)
        if canes:
            p.blade(spine, [.0062*(1, 1.8)[level]]*n, shades("4a2a20", "8a4a38", n+1, r))
        spots += [(spine[j].lerp(spine[j+1], r.random()), a) for j in range(n) for _ in range(3) if j or r.random() < .5]
    r.shuffle(spots)
    for q, a in spots[:(62, 21, 9)[level]]:
        b = a+r.uniform(-1.6, 1.6)
        size = r.uniform(.07, .125)*(1, 1.75, 3)[level]
        pick = r.random()
        tone = (mixed("6d2424", "8e2f26", r.random()) if pick < .45 else mixed("a5482a", "b9672f", r.random())
                if pick < .8 else mixed("4d5a2c", "6d7434", r.random()))
        lit = .55+.5*clamp(q.z/.8)
        p.leaf(q, Vector((cos(b), sin(b), r.uniform(-.6, .25))), Vector((0, 0, 1)), size, size*.72, tone*lit)
    return p.finish()


def leaves(level):
    """Oak, maple and poplar leaves as they came down, curled and tipped every way."""
    p = Plant("Leaves", level)
    r = p.r
    for i in range((20, 14)[level]):
        a, d = r.uniform(0, 2*pi), .75*r.random()**.6
        size = r.uniform(.085, .15)*(1, 1.25)[level]
        tone = linear(r.choice(("b4552a", "d09a3c", "7d3a22", "8a5a2b", "c9762f", "a4662f", "93402a", "b98a46")))
        way = r.uniform(0, 2*pi)
        tilt = r.uniform(-.35, .45)
        up = Vector((r.gauss(0, .3), r.gauss(0, .3), 1)).normalized()
        p.leaf(Vector((cos(a)*d, sin(a)*d, r.uniform(.006, .035))), Vector((cos(way), sin(way), tilt*.6)), up,
               size, size*r.uniform(.7, 1), tone, (5, 2)[level])
    return p.finish()


def sticks(level):
    p = Plant("Sticks", level)
    r = p.r
    for i in range((4, 3)[level]):
        a = r.uniform(0, pi)
        way = Vector((cos(a), sin(a), r.uniform(-.02, .1)))
        long_ = r.uniform(.5, 1.3)
        at = Vector((r.uniform(-.3, .3), r.uniform(-.3, .3), .02))-way*long_/2
        n = (3, 1)[level]
        thick = r.uniform(.011, .024)
        rings = []
        for j in range(n+1):
            q = at+way*long_*j/n+Vector((r.uniform(-1, 1), r.uniform(-1, 1), 0))*(.035 if 0 < j < n else 0)
            q.z = max(.012, q.z)
            side = Vector((-way.y, way.x, 0)).normalized()
            ring = []
            for k in range(3):
                b = 2*pi*k/3+.5
                n_ = side*cos(b)+Vector((0, 0, 1))*sin(b)
                tone = mixed("4b4238", "8a7d6c", .5+.5*n_.z)*r.uniform(.85, 1.1)
                ring.append(p.vertex(q+n_*thick*(1-.6*j/n), n_, tone*(.6 if n_.z < 0 else 1)))
            rings.append(ring)
        for u, v in zip(rings, rings[1:]):
            for k in range(3):
                p.faces.append((u[k], v[k], v[(k+1) % 3], u[(k+1) % 3]))
    return p.finish()


def stones(level):
    """Crushed limestone, a few centimetres across, tumbled from the ballast. No two break alike."""
    p = Plant("Stones", level)
    r = p.r
    for i in range((30, 11)[level]):
        a, d = r.uniform(0, 2*pi), .54*r.random()**.55
        size = r.uniform(.019, .038)*(1, 1.5)[level]*(1.35 if r.random() < .12 else 1)
        shape = Vector((r.uniform(1, 1.35), r.uniform(.75, 1.05), r.uniform(.6, .9)))*size
        turn = Matrix.Rotation(r.uniform(0, 2*pi), 3, "Z") @ Matrix.Rotation(r.uniform(-.5, .5), 3, "X")
        at = Vector((cos(a)*d, sin(a)*d*.9, shape.z*r.uniform(.15, .65)))
        roll = Matrix.Rotation(r.uniform(0, 2*pi), 3, "X") @ Matrix.Rotation(r.uniform(0, 2*pi), 3, "Z")
        bm = bmesh.new()
        # Corners in even directions at uneven depths, so a stone is angular but never a splinter.
        for way in r.sample(EVEN, (9, 7)[level]):
            v = (roll @ way)*r.uniform(.7, 1.12)
            bm.verts.new(at+turn @ Vector((v.x*shape.x, v.y*shape.y, v.z*shape.z)))
        bmesh.ops.convex_hull(bm, input=bm.verts[:])
        bmesh.ops.triangulate(bm, faces=bm.faces[:])
        bm.normal_update()
        tone = linear(r.choice(("8a857c", "9b968c", "7d7a74", "918b81", "a8a297", "6e6a64", "8d7c68")))*r.uniform(.72, 1)
        for face in bm.faces:
            corners = [v.co.copy() for v in face.verts]
            # What lies in the ballast is never seen.
            if max(c.z for c in corners) < .004 or face.normal.z < -.75:
                continue
            shade = tone*r.uniform(.86, 1.14)
            p.faces.append(tuple(p.vertex(c, face.normal, shade*(.45+.55*clamp((c.z-at.z)/shape.z+.8)), 1)
                                 for c in corners))
        bm.free()
    return p.finish()


def build():
    m = land.material("Plants", (.6, .5, .3, 1), 1, True)
    objects = []
    for name, make in (("Sedge", sedge), ("Grass", grass), ("Tuft", tuft), ("Seedhead", seedhead),
                       ("Fern", fern), ("Bramble", bramble), ("Leaves", leaves), ("Sticks", sticks),
                       ("Stones", stones)):
        for level in range(3):
            if not BUDGET[name][level]:
                continue
            obj = make(level)
            obj.data.materials.append(m)
            objects.append(obj)
    return objects


def scene():
    """A meadow laid as the game lays it, with a verge in front, to judge the plants together."""
    r = dice("verge")

    def lay(name, x, y):
        obj = land.link("Laid", bpy.data.objects[name].data)
        obj.location = (x, y, 0)
        obj.rotation_euler.z = r.uniform(0, 6.3)
        obj.scale = (r.uniform(.85, 1.2),)*3
    for i in range(-5, 6):
        for j in range(-1, 7):
            x, y = (i+r.uniform(-.4, .4))*1.15, (j+r.uniform(-.4, .4))*1.15
            lay("Sedge" if x > .4+.5*sin(y*1.7) else "Grass", x, y)
    for name, count in (("Tuft", 16), ("Seedhead", 9), ("Fern", 7), ("Bramble", 5), ("Leaves", 30),
                        ("Sticks", 3), ("Stones", 7)):
        for _ in range(count):
            low = name in ("Stones", "Leaves", "Sticks", "Tuft")
            lay(name, r.uniform(-4, 4), r.uniform(-2.4, .2 if low else 4))
    points, faces = land.crate((-30, -30, -1), (30, 30, 0))
    ground = land.link("Ground", land.mesh("Ground", points, faces))
    soil = bpy.data.materials.new("Soil")
    soil.use_nodes = True
    soil.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (.14, .1, .055, 1)
    ground.data.materials.append(soil)
    return (0, 0, .5), 5.2
