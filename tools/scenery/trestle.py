"""The timbers of a framed trestle, the water barrel on its deck, and the post at a track's end.

A framed bent is squared timber with drift bolts, sway braces of three-inch plank and cast ogee
washers, as Foster drew it in 1891. The bumping post follows the Ellis pattern of American branch
lines: one stout oak post behind the last tie, held forward by two bent rails and propped behind.
src/view/bridges/timber.ts frames the bents to fit the ground and sets these pieces in them. A
timber lies along X and may be drawn up to a half longer or shorter, so nothing on it may look
wrong when stretched.

The vertex colours are data for the shader in src/view/bridges/kit.ts: red is the light that
reaches the wood, green how pale it is, blue what it is (0 wood, a quarter flaking whitewash,
1 iron) and alpha the way the grain runs, in the game's axes (0 along X, a half up, 1 along Z).
"""
from math import cos, pi, sin

from mathutils import Matrix, Vector

import bpy
import land
from land import clamp, dice, smooth

X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))
WOOD, WASH, IRON = 0., .25, 1.
RAIL = 1.435/2+.035


class Yard:
    """Points, faces and what each point is, for one model at one level."""
    def __init__(self, name, level):
        self.points, self.faces, self.tints = [], [], []
        self.level = level
        self.r = dice("trestle", name)

    def lod(self, *values):
        return values[self.level]

    def loft(self, rings, tint, closed=(True, True), wrap=True):
        """Skin between rings of equal length. `tint(i, j)` gives the colour of a point."""
        n = len(rings[0])
        base = len(self.points)
        for i, ring in enumerate(rings):
            for j, p in enumerate(ring):
                self.points.append(Vector(p))
                self.tints.append(tint(i, j))
        for i in range(len(rings)-1):
            for j in range(n if wrap else n-1):
                k = (j+1) % n
                self.faces.append((base+i*n+j, base+i*n+k, base+(i+1)*n+k, base+(i+1)*n+j))
        for use, i, back in ((closed[0], 0, True), (closed[1], len(rings)-1, False)):
            if not use:
                continue
            ring = rings[i]
            if n == 4:
                start = len(self.points)
                self.points += [Vector(p) for p in ring]
                self.tints += [tint(i, j) for j in range(n)]
                self.faces.append(tuple(range(start, start+4)))
                continue
            middle = sum((Vector(p) for p in ring), Vector())/n
            start = len(self.points)
            self.points += [Vector(p) for p in ring]+[middle]
            shade = [tint(i, j) for j in range(n)]
            self.tints += shade+[tuple(sum(c[k] for c in shade)/n for k in range(4))]
            for j in range(n):
                a, b = start+j, start+(j+1) % n
                self.faces.append((b, a, start+n) if back else (a, b, start+n))

    def stick(self, a, b, up, w, h, light=None, pale=.5, code=WOOD, wane=1., checks=2, step=.6, grain=None, hewn=False):
        """A squared timber from `a` to `b`, `w` across and `h` along `up`.

        Its arrises are worn unevenly, and long drying checks run in from its ends.
        """
        a, b, r = Vector(a), Vector(b), self.r
        along = (b-a).normalized()
        side = along.cross(Vector(up)).normalized()
        up = side.cross(along)
        long = (b-a).length
        if grain is None:
            reach = [abs(along.x), abs(along.z), abs(along.y)]
            grain = reach.index(max(reach))/2
        near = self.level == 0
        n = max(1, round(long/step)) if near else 1
        spots = [i/n for i in range(n+1)]
        if self.level == 1 and light and light is not lying and long > 2:
            # Shade that gathers at the ends must not darken the whole of a coarse timber.
            n, spots = 3, [0, .12, .88, 1]
        checks = checks if near else 0
        # Where each check opens: the face, how far across it, its two ends and its depth.
        cuts = []
        for f in r.sample(range(4), checks):
            start = r.choice((0, r.uniform(.1, .35)))
            cuts.append((f, r.uniform(-.22, .22), start, r.uniform(.55, .8) if start == 0 else 1.01,
                         min(w, h)*r.uniform(.12, .22)))
        # One arris or two still carry the round of the log, and wander with it.
        wild = [r.choice((1, 1, 2.2, 3)) if near and hewn else 1 for _ in range(4)]
        chips = [[wild[k]*r.uniform(.5, 1.5) if near else 1 for k in range(4)] for _ in range(n+1)]
        sway = .009 if hewn else .0035
        lean = [r.uniform(-sway, sway) if near and 0 < i < n else 0 for i in range(n+1)]
        rings, tones = [], []
        for i in range(n+1):
            t = spots[i]
            middle = a.lerp(b, t)+side*lean[i]+up*lean[i]*.7
            ring, tone = [], []
            hw, hh = w/2, h/2
            # Right, top, left, bottom, each seen from outside with its first corner first.
            for f, (out, across, d, half) in enumerate(((side, up, hw, hh), (up, -side, hh, hw),
                                                       (-side, -up, hw, hh), (-up, side, hh, hw))):
                c0 = min(.034, min(w, h)*.12)*wane*chips[i][f]
                c1 = min(.034, min(w, h)*.12)*wane*chips[i][(f+1) % 4]
                if self.level == 2:
                    ring.append(middle+out*d-across*half)
                    tone.append((f, 1, 0))
                    continue
                ring.append(middle+out*d-across*(half-c0))
                tone.append((f, 1, .25))
                for g, at, t0, t1, deep in cuts:
                    if g != f:
                        continue
                    open_ = smooth(t0-.02, t0+.12, t) if t0 else 1
                    open_ *= smooth(t1, t1-.3, t)
                    s = at*2*half
                    gap = .002+.009*open_
                    ring += [middle+out*d+across*(s-gap), middle+out*(d-deep*open_)+across*s,
                             middle+out*d+across*(s+gap)]
                    tone += [(f, 1, 0), (f, 1-.82*open_, 0), (f, 1, 0)]
                ring.append(middle+out*d+across*(half-c1))
                tone.append((f, 1, .25))
            rings.append(ring)
            tones.append(tone)
        shade = light or (lambda t, f: 1)

        def tint(i, j):
            f, deep, worn = tones[i][j]
            t = spots[i] if self.level < 2 else .3
            return (clamp(shade(t, f)*deep), clamp(pale+worn), code, grain)
        self.loft(rings, tint)

    def lathe(self, spots, n, frame, tint, closed=(True, True)):
        """Turn a profile of (distance along, radius) about the X axis of `frame`."""
        rings = [[frame @ Vector((x, q*cos(2*pi*j/n), q*sin(2*pi*j/n))) for j in range(n)] for x, q in spots]
        self.loft(rings, tint if callable(tint) else lambda i, j: tint, closed)

    def object(self, name):
        data = land.mesh(name, self.points, self.faces)
        obj = land.link(name, data)
        land.apply(obj, "Cut", "TRIANGULATE")
        data = obj.data
        # Turn every closed solid outward.
        import bmesh
        bm = bmesh.new()
        bm.from_mesh(data)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(data)
        bm.free()
        layer = data.color_attributes.new(name="Shade", type="FLOAT_COLOR", domain="POINT")
        data.color_attributes.active_color = layer
        for i, tint in enumerate(self.tints):
            layer.data[i].color = tint
        data.set_sharp_from_angle(angle=.5)
        land.apply(obj, "Faces", "WEIGHTED_NORMAL", keep_sharp=True, weight=50)
        land.snap(obj)
        return obj


def ends(depth=.5, reach=.12):
    """Shade gathers where a post meets the cap above and the sill below it."""
    return lambda t, f: 1-depth*max(smooth(reach, 0, t), smooth(1-reach, 1, t))


def lying(t, f):
    """A cap or a sill: dark below, and open to the sky on top."""
    return (.82, 1, .82, .6)[f]


def post(y):
    y.stick((-2.2, 0, 0), (2.2, 0, 0), Z, .34, .34, ends(.42), .42, checks=3, step=.5, hewn=True)


def cap(y):
    y.stick((-3.2, 0, 0), (3.2, 0, 0), Z, .36, .34, lying, .5, checks=3, step=.7, hewn=True)


def brace(y):
    y.stick((-2.6, 0, 0), (2.6, 0, 0), Z, .076, .25, None, .5, checks=2, step=1.1)


def girt(y):
    y.stick((-2.5, 0, 0), (2.5, 0, 0), Z, .1, .2, None, .5, checks=2, step=1.1)


def stake(y):
    """A post of the walkway fence, with its head sawn to shed the rain."""
    y.stick((-.76, 0, 0), (.72, 0, 0), Z, .128, .128, ends(.3, .2), .62, checks=2, step=.5)
    if y.level < 2:
        y.stick((.72, 0, 0), (.765, 0, 0), Z, .1, .1, None, .9, checks=0)


def bolt(y):
    """A cast ogee washer under a square nut, standing out along Z of the game."""
    out = Matrix(((0, 0, 1), (-1, 0, 0), (0, -1, 0))).to_4x4()
    n = y.lod(14, 6)
    iron = lambda pale: (1, pale, IRON, 0)
    profile = y.lod([(-.01, .062), (.007, .062), (.013, .052), (.017, .036), (.024, .032)], [(-.01, .06), (.02, .036)])
    y.lathe(profile, n, out, lambda i, j: (.55+.45*(i > 0), .35+.1*i, IRON, 0), (False, True))
    turn = Matrix.Rotation(.3, 4, "Z")
    if y.level:
        return
    y.stick(Vector((0, -.02, 0)), Vector((0, -.05, 0)), turn @ Z, .056, .056, None, .62, IRON, .7, 0)
    if y.level == 0:
        y.lathe([(.045, .014), (.066, .014), (.07, .01)], 8, out, iron(.75), (False, True))


def barrel(y):
    """A fire barrel of oak staves with four hoops, under a boarded lid. It stands along X."""
    n = y.lod(40, 20, 9)
    bulge = lambda t: .268+.052*(1-(2*t-1)**2)
    tall = .78
    r = y.r
    staves = [(r.uniform(.8, 1), r.uniform(.8, 1)) for _ in range(n)]
    up = Matrix.Identity(4)
    rows = y.lod((0, .06, .2, .36, .5, .64, .8, .94, 1), (0, .25, .5, .75, 1), (0, .5, 1))

    def wood(i, j):
        light, pale = staves[(j//2 if y.level == 0 else j) % n]
        joint = .45 if y.level == 0 and j % 2 else 1
        return (light*joint*(.6+.4*smooth(0, .3, rows[i])), pale, WOOD, 0)
    rings = []
    for t in rows:
        ring = []
        for j in range(n):
            # Every second line of points lies in the joint between two staves.
            q = bulge(t)-(.006 if y.level == 0 and j % 2 else 0)
            ring.append((t*tall, q*cos(2*pi*j/n), q*sin(2*pi*j/n)))
        rings.append(ring)
    y.loft(rings, wood)
    if y.level < 2:
        for t in (.07, .3, .7, .93):
            w = .021
            spots = [((t*tall)-w, bulge(t-w)-.004), ((t*tall)-w, bulge(t)+.006), ((t*tall)+w, bulge(t)+.006), ((t*tall)+w, bulge(t+w)-.004)]
            y.lathe(spots, y.lod(28, 12), up, lambda i, j: (.6+.4*(0 < i < 3), .3+.25*(i > 1), IRON, 0), (False, False))
    # The lid: five boards and two battens across them.
    if y.level == 2:
        return
    boards = 5
    for k in range(boards):
        z = (k-(boards-1)/2)*.108
        half = max(.12, (.29**2-min(abs(z)+.054, .28)**2)**.5)
        y.stick((tall+.012, -half, z), (tall+.012, half, z), X, .1, .026, None, r.uniform(.5, .95), WOOD, .5, 0, grain=1.)
    for q in (-.13, .13):
        y.stick((tall+.038, q, -.24), (tall+.038, q, .24), X, .07, .026, None, .75, WOOD, .5, 0, grain=.5)
    if y.level == 0:
        grip = [(tall+.05, -.07, 0), (tall+.10, -.055, 0), (tall+.10, .055, 0), (tall+.05, .07, 0)]
        for a, b in zip(grip, grip[1:]):
            y.stick(a, b, Z, .02, .02, None, .5, IRON, .6, 0)


def rail(y, spots, pale=.4):
    """A length of old rail bent through `spots`, foot down."""
    web = y.lod([(-.062, -.07), (.062, -.07), (.062, -.055), (.012, -.04), (.012, .03), (.032, .04), (.032, .068),
                 (-.032, .068), (-.032, .04), (-.012, .03), (-.012, -.04), (-.062, -.055)],
                [(-.062, -.07), (.062, -.07), (.012, -.035), (.032, .068), (-.032, .068), (-.012, -.035)],
                [(-.045, -.07), (.045, -.07), (.032, .068), (-.032, .068)])
    rings = []
    spots = [Vector(p) for p in spots]
    for i, p in enumerate(spots):
        along = (spots[min(i+1, len(spots)-1)]-spots[max(i-1, 0)]).normalized()
        side = along.cross(Z).normalized()
        up = side.cross(along)
        rings.append([p+side*u+up*v for u, v in web])
    y.loft(rings, lambda i, j: (1 if web[j][1] > 0 else .7, pale+.25*(web[j][1] > .05), IRON, 0))


def bumper(y):
    """The bumping post. The train comes from -Y, the last tie ends at 0 and rail top is at 0."""
    strike = .88
    # The oak post, whitewashed above the ballast once, and long ago.
    y.stick((0, .34, -1.4), (0, .34, .2), Y, .38, .38, lambda t, f: 1-.55*smooth(.7, .45, t), .4, WOOD, 1.1, y.lod(2, 0, 0))
    y.stick((0, .34, .2), (0, .34, 1.4), Y, .38, .38, None, .55, WASH, 1.1, 3 if y.level == 0 else 0, .3)
    # Its iron cap, turned down over the edges.
    y.stick((0, .34, 1.385), (0, .34, 1.425), Y, .43, .43, None, .5, IRON, .5, 0)
    # The headblock and the cast striking face on its spring.
    y.stick((-.52, .02, strike), (.52, .02, strike), Z, .26, .34, lying, .55, WASH, 1.2, y.lod(2, 0, 0), .35)
    face = Matrix.Translation((0, -.11, strike)) @ Matrix(((0, 1, 0), (-1, 0, 0), (0, 0, 1))).to_4x4()
    n = y.lod(24, 12, 8)
    disc = y.lod([(0, .115), (.03, .115), (.03, .082), (.05, .092), (.07, .082), (.09, .092), (.1, .2), (.125, .215), (.15, .205), (.162, .15), (.166, .05)],
                 [(0, .1), (.095, .1), (.1, .205), (.15, .205), (.165, .1)],
                 [(0, .1), (.1, .2), (.16, .2)])
    y.lathe(disc, n, face, lambda i, j: (.55 if i < len(disc)*.55 else 1, .3+.5*(i > len(disc)*.7), IRON, 0), (False, True))
    for s in (-1, 1):
        # Two old rails hold it forward. They grip the running rails and rise past the headblock.
        far = RAIL+.115
        path = [(s*far, -2.3, -.075), (s*far, -1.95, -.07), (s*(far-.02), -1.7, .02), (s*.45, -.62, .68), (s*.262, .1, 1.1), (s*.258, .56, 1.2)]
        rail(y, path if y.level < 2 else [path[0], path[2], path[5]])
        if y.level < 2:
            # The clamps on the running rail and the bolts through the post.
            for q in (-2.2, -1.98):
                y.stick((s*(RAIL-.1), q, -.085), (s*(far+.075), q, -.085), Z, .06, .09, None, .45, IRON, .6, 0)
            y.lathe([(0, .03), (.06, .03)], 6, Matrix.Translation((s*.29, .36, 1.16)) @ Matrix.Diagonal((s, 1, 1, 1)), (1, .6, IRON, 0))
            y.stick((s*.4, .16, strike), (s*.4, .2, strike), Z, .1, .1, None, .5, IRON, .5, 0)
    if y.level < 2:
        # A strap round the post at the height of the blow.
        for h in (.62, 1.16):
            y.stick((0, .34, h-.035), (0, .34, h+.035), Y, .404, .404, None, .42, IRON, .4, 0)
    # The prop behind it, footed on a sleeper sunk in the bank.
    y.stick((0, .50, .98), (0, 1.86, -.62), Vector((0, 1, 1)), .26, .26, None, .5, WOOD, 1, y.lod(3, 0, 0), .45, .5)
    y.stick((-.85, 1.9, -.62), (.85, 1.9, -.62), Z, .28, .28, lying, .55, WOOD, 1.2, y.lod(2, 0, 0))
    y.stick((-1.3, .06, -.3), (1.3, .06, -.3), Z, .23, .2, lying, .5, WOOD, 1.2, y.lod(2, 0, 0))


# Each model with how many levels it has and the most triangles each may take.
MODELS = {
    "Post": (post, (460, 72, 14)),
    "Cap": (cap, (520, 48, 14)),
    "Brace": (brace, (260, 48, 14)),
    "Girt": (girt, (260, 48, 14)),
    "Stake": (stake, (260, 110, 14)),
    "Bolt": (bolt, (260, 24)),
    "Barrel": (barrel, (2200, 760, 60)),
    "Bumper": (bumper, (4200, 900, 260)),
}


def build():
    material = land.material("Timber", (.36, .28, .2, 1), .9, True)
    objects = []
    for name, (make, budget) in MODELS.items():
        for level, limit in enumerate(budget):
            y = Yard(name, level)
            make(y)
            obj = y.object(name+land.SUFFIX[level])
            if land.triangles(obj) > limit:
                raise ValueError(f"{obj.name}: {land.triangles(obj)} triangles")
            obj.data.materials.append(material)
            objects.append(obj)
    return objects


def scene():
    """The post at the end of a track, seen from the train."""
    obj = bpy.data.objects["Bumper"]
    obj.hide_render = False
    obj.location = (0, 0, 0)
    return (0, 0, .5), 5
