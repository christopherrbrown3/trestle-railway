"""The sandstone portal of Laurel Gap's tunnel, stone by stone.

Rock-faced ashlar in courses, an arch ring with a keystone, quoined jambs, end piers, a string
course and a coping, with the year it opened over the crown. Sixty years of steam have blackened
the stone above the arch. The opening matches the bore in src/view/engineering.ts.

The vertex colours are data for the game's ground shader: red is the light that reaches the
stone, darkened by soot, green how readily moss and litter lie on it, blue marks dressed stone
and alpha is a number of its own for every block, which sets its colour.
"""
from math import cos, exp, pi, sin, sqrt

import bpy
from mathutils import Vector, noise
from mathutils.bvhtree import BVHTree

import land
from land import clamp, dice, smooth

RADIUS = 3.23
SPRING = 3.16
FOOT = -.62
WALL = -.72
HALF = 5.82
BUDGET = (24000, 5200, 900)
# How finely the broken faces are cut, in metres.
GRAIN = .055


def boss(wide, tall, proud, r):
    """How far the broken face of a stone stands out. The mason struck it off round the edge, so
    it is a boss cut by a few flat chips that fall away to the sides, with the odd scallop."""
    chips = []
    for k in range(r.randint(5, 8)):
        way = r.uniform(0, 2*pi)
        fall = r.uniform(.05, .42)*min(1, proud/.07)
        # Where this chip begins, on the far side of the middle from where it falls to.
        x = wide*(.5+r.uniform(-.16, .3)*cos(way))
        z = tall*(.5+r.uniform(-.16, .3)*sin(way))
        chips.append((x, z, -fall*cos(way), -fall*sin(way), proud*r.uniform(.78, 1.35)))
    scoops = [(wide*r.random(), tall*r.random(), r.uniform(.09, .2)) for _ in range(r.randint(1, 3))]
    seed = r.uniform(0, 90)

    def height(x, z):
        h = min(h_+gx*(x-px)+gz*(z-pz) for px, pz, gx, gz, h_ in chips)
        for px, pz, size in scoops:
            h -= proud*.55*max(0, 1-((x-px)**2+(z-pz)**2)/size**2)
        q = Vector((x+seed, seed, z))
        h += proud*(.2*noise.noise(q*7)+.1*noise.noise(q*17))
        rim = min(x, z, wide-x, tall-z)
        return max(.004, h*smooth(.0, .075, rim)+.008)
    return height


class Masonry:
    """Stones collected as patches, each with the number of the stone it belongs to."""
    def __init__(self):
        self.points, self.faces, self.stone, self.flat = [], [], [], []
        self.count = 0

    def patch(self, rows, toward, flat=0.):
        """A grid of points, turned to face `toward`. `flat` is how much of it lies level."""
        offset = len(self.points)
        n = len(rows[0])
        faces = [(offset+j*n+i, offset+j*n+i+1, offset+(j+1)*n+i+1, offset+(j+1)*n+i)
                 for j in range(len(rows)-1) for i in range(n-1)]
        points = [Vector(p) for row in rows for p in row]
        normal = Vector()
        for a, b, c, d in faces:
            p, q, r, s = (points[k-offset] for k in (a, b, c, d))
            normal += (r-p).cross(s-q)
        if normal.dot(Vector(toward)) < 0:
            faces = [tuple(reversed(f)) for f in faces]
        self.points += points
        self.faces += faces
        self.stone += [self.count]*len(points)
        self.flat += [flat]*len(points)

    def face(self, shape, front, proud, r, margin=.035, back=.1, joint=.011):
        """One rock-faced stone. `shape` maps the unit square to (x, z) on the wall."""
        self.count += 1
        corners = [Vector(shape(u, v)) for u, v in ((0, 0), (1, 0), (1, 1), (0, 1))]
        wide = ((corners[1]-corners[0]).length+(corners[2]-corners[3]).length)/2
        tall = ((corners[3]-corners[0]).length+(corners[2]-corners[1]).length)/2
        ju, jv = joint/max(wide, .1), joint/max(tall, .1)
        mu, mv = min(.3, margin/max(wide, .1)), min(.3, margin/max(tall, .1))
        nu, nv = max(3, round(wide/GRAIN)), max(3, round(tall/GRAIN))
        us = [ju, ju+mu]+[ju+mu+(1-2*ju-2*mu)*i/(nu-1) for i in range(1, nu-1)]+[1-ju-mu, 1-ju]
        vs = [jv, jv+mv]+[jv+mv+(1-2*jv-2*mv)*i/(nv-1) for i in range(1, nv-1)]+[1-jv-mv, 1-jv]
        rough = boss(wide, tall, proud, r)
        rows, last = [], (len(us)-1, len(vs)-1)
        for j, v in enumerate(vs):
            row = []
            for i, u in enumerate(us):
                x, z = shape(u, v)
                edge = min(i, j, last[0]-i, last[1]-j)
                # A pitched arris round the edge, then the broken face stands proud of it.
                if edge == 0:
                    y = front+.024
                elif edge == 1:
                    y = front-.01*r.uniform(.3, 1.4)
                else:
                    y = front-rough(u*wide, v*tall)
                row.append((x, y, z))
            rows.append(row)
        self.patch(rows, (0, -1, 0))
        # The sides of the joint.
        ring = [rows[0], [r_[-1] for r_ in rows], rows[-1][::-1], [r_[0] for r_ in rows][::-1]]
        middle = sum((Vector(p) for r_ in rows for p in r_), Vector())/(len(rows)*len(rows[0]))
        for side in ring:
            a, b = side[0], side[-1]
            out = (Vector(a)+Vector(b))/2-middle
            self.patch([[a, b], [(a[0], front+back, a[2]), (b[0], front+back, b[2])]], (out.x, 0, out.z))

    def block(self, x0, x1, y0, y1, z0, z1, r, proud=.03, slope=0., under=True, ends=(True, True)):
        """A stone seen from more than one side: a coping, a cap or a string course."""
        self.face(lambda u, v: (x0+(x1-x0)*u, z0+(z1-z0)*v), y0, proud, r, .03, .05, .006)
        lift = lambda x, y: z1+slope*clamp((y-y0)/(y1-y0))+.012*noise.noise(Vector((x*2, y*2, z1)))
        xs = [x0+.006+(x1-x0-.012)*i/3 for i in range(4)]
        ys = [y0+.024+(y1-y0-.024)*j/3 for j in range(4)]
        self.patch([[(x, y, lift(x, y)) for x in xs] for y in ys], (0, 0, 1), 1.)
        if under:
            self.patch([[(xs[0], ys[0], z0), (xs[-1], ys[0], z0)],
                        [(xs[0], ys[-1], z0), (xs[-1], ys[-1], z0)]], (0, 0, -1))
        self.patch([[(xs[0], y1, z0), (xs[-1], y1, z0)],
                    [(xs[0], y1, lift(xs[0], y1)), (xs[-1], y1, lift(xs[-1], y1))]], (0, 1, 0))
        for use, x, out in zip(ends, (xs[0], xs[-1]), (-1, 1)):
            if use:
                self.patch([[(x, y, z0) for y in ys], [(x, y, lift(x, y)) for y in ys]], (out, 0, 0))


def extrados(j, count):
    """The ring stones run long and short in turn, and the keystone tallest."""
    middle = count//2
    return 1.06 if j == middle else .84 if j % 2 == middle % 2 else .7


def courses(lo, hi, size, r):
    n = round((hi-lo)/size)
    cuts = [lo+(hi-lo)*(i+(r.uniform(-.12, .12) if 0 < i < n else 0))/n for i in range(n+1)]
    return list(zip(cuts, cuts[1:]))


def wall(m, r):
    """The spandrels: level courses that stop against the arch ring."""
    outer = RADIUS+.66

    def arch(z):
        """Half the width of the ring at a height."""
        if z < SPRING:
            return outer+.02
        rise = z-SPRING
        return sqrt(outer*outer-rise*rise) if rise < outer else 0
    edge = HALF-1.02
    for row, (z0, z1) in enumerate(courses(FOOT, 7.72, .6, r)):
        for side in (-1, 1):
            start = max(arch(z0), arch(z1)) if z1 > SPRING+outer*.86 else arch(z0)
            closed = arch(z1) < .9 and z1 > SPRING
            x = edge
            first = True
            while True:
                size = r.uniform(.85, 1.5)*(.62 if first and row % 2 else 1)
                first = False
                inner = x-size
                stop = 0 if closed else min(arch(z0), arch(z1))
                last = inner < stop+.45
                a, b = (stop if last else inner), x

                def shape(u, v, a=a, b=b, last=last):
                    z = z0+(z1-z0)*v
                    left = max(a, arch(z)) if last and not closed else a
                    x_ = left+(b-left)*(1-u if side < 0 else u)
                    if closed and SPRING+sqrt(max(0, outer*outer-min(x_, outer)**2)) > z0:
                        low = SPRING+sqrt(max(0, outer*outer-min(x_, outer)**2))
                        z = min(z1, max(z0, low))+(z1-max(z0, min(z1, low)))*v
                    return side*x_, z
                m.face(shape, WALL, r.uniform(.045, .1), r)
                if last:
                    break
                x = inner


def ring(m, r):
    count = 21
    for j in range(count):
        a, b = pi*j/count, pi*(j+1)/count
        long_ = extrados(j, count)
        key = j == count//2
        front = WALL-(.4 if key else .29)
        m.face(lambda u, v: (-cos(a+(b-a)*u)*(RADIUS+long_*v), SPRING+sin(a+(b-a)*u)*(RADIUS+long_*v)),
               front, .13 if key else .085, r, .045, .36)
        # The soffit, dressed smooth. It meets the arris of the face, or light would show between.
        cut = [a+.0035+(b-a-.007)*i/2 for i in range(3)]
        m.patch([[(-cos(t)*q, y, SPRING+sin(t)*q) for t in cut]
                 for y, q in ((front+.024, RADIUS+.011), (front+.05, RADIUS), (-.4, RADIUS), (.15, RADIUS), (.7, RADIUS))],
                (cos((a+b)/2), 0, -sin((a+b)/2)))
    # Quoined jambs under it, and an impost the arch springs from.
    for side in (-1, 1):
        for row, (z0, z1) in enumerate(courses(FOOT, SPRING-.24, .54, r)):
            size = 1.0 if row % 2 else .74
            x0, x1 = sorted((side*RADIUS, side*(RADIUS+size)))
            m.face(lambda u, v: (x0+(x1-x0)*u, z0+(z1-z0)*v), WALL-.27, .09, r, .045, .34)
            m.patch([[(side*RADIUS, y, z) for y in (WALL-.25, -.4, .15, .7)]
                     for z in (z0+.006, z1-.006)], (-side, 0, 0))
        x0, x1 = sorted((side*(RADIUS-.05), side*(RADIUS+1.08)))
        m.block(x0, x1, WALL-.37, .7, SPRING-.24, SPRING, r, .012)


def crown(m, r):
    """The string course, parapet, coping and end piers."""
    x = -HALF+1.0
    pieces = 7
    width = 2*(HALF-1)/pieces
    for i in range(pieces):
        m.block(x+i*width, x+(i+1)*width, WALL-.2, WALL+.2, 7.72, 7.98, r, .02, .05, True, (False, False))
    for lo, hi in ((-HALF+.98, -1.5), (1.5, HALF-.98)):
        for a, b in courses(lo, hi, 1.2, r):
            m.face(lambda u, v: (a+(b-a)*u, 8+(.82)*v), WALL-.02, .08, r)
    for a, b in courses(-HALF+.95, HALF-.95, 1.18, r):
        m.block(a, b, WALL-.2, .28, 8.82, 9.06, r, .018, .035)
    for side in (-1, 1):
        x0, x1 = sorted((side*(HALF-1.04), side*HALF))
        for row, (z0, z1) in enumerate(courses(FOOT, 8.98, .58, r)):
            foot = .1 if row < 2 else 0
            split = x0+(x1-x0)*(.62 if row % 2 else .38)
            for a, b in ((x0, split), (split, x1)):
                m.face(lambda u, v: (a+(b-a)*u, z0+(z1-z0)*v), WALL-.34-foot, .085, r, .04, .3+foot)
            # The pier's flanks.
            for x_, out in ((x0, -1), (x1, 1)):
                m.patch([[(x_, WALL-.33-foot, z), (x_, WALL+.05 if out*side < 0 else .3, z)]
                         for z in (z0+.006, z1-.006)], (out, 0, 0))
        m.block(x0-.13, x1+.13, WALL-.47, .4, 8.98, 9.26, r, .02, 0)
        # A weathered cap in two falls.
        top = [(x0+.02, WALL-.34, 9.26), (x1-.02, WALL-.34, 9.26), (x1-.02, .27, 9.26), (x0+.02, .27, 9.26)]
        ridge = [((x0+x1)/2, -.3, 9.52), ((x0+x1)/2, -.12, 9.52)]
        m.count += 1
        m.patch([[top[0], top[1]], [ridge[0], ridge[0]]], (0, -1, 1), .4)
        m.patch([[top[1], top[2]], [ridge[0], ridge[1]]], (1, 0, 1), .4)
        m.patch([[top[2], top[3]], [ridge[1], ridge[1]]], (0, 1, 1), .4)
        m.patch([[top[3], top[0]], [ridge[1], ridge[0]]], (-1, 0, 1), .4)


# Seven-segment thinking, stonecutter's hand: strokes as (x0, z0, x1, z1) on a 0..1 by 0..1.6 cell.
STROKES = {
    "1": [(.5, 0, .5, 1.6), (.5, 1.6, .24, 1.3), (.24, 0, .76, 0)],
    "9": [(.86, .5, .86, 1.2), (.86, 1.2, .62, 1.6), (.62, 1.6, .3, 1.6), (.3, 1.6, .1, 1.3),
          (.1, 1.3, .1, 1.05), (.1, 1.05, .3, .76), (.3, .76, .86, .8), (.86, .5, .6, .06),
          (.6, .06, .18, 0)],
}


def date(m, r, year="1911"):
    """A panel let into the parapet with the year in raised figures. Returns the stones of the
    panel and those of the figures, which the soot treats apart."""
    front = WALL-.085
    first = m.count+1
    m.count += 1
    m.block(-1.5, 1.5, front, WALL+.1, 8, 8.82, r, .004)
    panel = range(first, m.count+1)
    pen, high = .078, .5
    wide = .46
    x = -1.11
    for digit in year:
        m.count += 1
        for x0, z0, x1, z1 in STROKES[digit]:
            a, b = Vector((x+x0*wide, 0, 8.16+z0*high/1.6)), Vector((x+x1*wide, 0, 8.16+z1*high/1.6))
            along = (b-a).normalized()
            across = Vector((-along.z, 0, along.x))*pen/2
            a, b = a-along*pen*.35, b+along*pen*.35
            y = Vector((0, front-.06, 0))
            back = Vector((0, front+.01, 0))
            m.patch([[a-across+y, b-across+y], [a+across+y, b+across+y]], (0, -1, 0))
            for s in (-1, 1):
                m.patch([[a+across*s+y, b+across*s+y], [a+across*s*1.5+back, b+across*s*1.5+back]],
                        across*s)
            for p, s in ((a, -1), (b, 1)):
                m.patch([[p-across+y, p+across+y], [p-across+back, p+across+back]], along*s)
        x += .587
    return panel, range(panel.stop, m.count+1)


def plain(m):
    """The mortar behind the joints, and the returns that run back into the hill."""
    m.count += 1
    behind = WALL+.05
    outer = RADIUS+.5
    count = 24
    for j in range(count):
        a, b = pi*j/count, pi*(j+1)/count
        pa, pb = [(-cos(t)*outer, SPRING+sin(t)*outer) for t in (a, b)]
        m.patch([[(pa[0], behind, pa[1]), (pb[0], behind, pb[1])],
                 [(pa[0], behind, 8.9), (pb[0], behind, 8.9)]], (0, -1, 0))
        # Behind the joints of the ring, which stands proud of the wall.
        lip, rim = [[(-cos(t)*q, WALL-.2, SPRING+sin(t)*q) for t in (a, b)] for q in (RADIUS+.004, RADIUS+.66)]
        m.patch([lip, rim], (0, -1, 0))
        # And behind the joints of the soffit.
        inner = [(-cos(t)*(RADIUS+.012), SPRING+sin(t)*(RADIUS+.012)) for t in (a, b)]
        m.patch([[(x, y, z) for x, z in inner] for y in (WALL-.26, .7)], (cos((a+b)/2), 0, -sin((a+b)/2)))
    for side in (-1, 1):
        m.patch([[(side*(RADIUS+.012), y, z) for y in (WALL-.24, .7)] for z in (FOOT-1, SPRING)], (-side, 0, 0))
        x0, x1 = sorted((side*(RADIUS+.004), side*(RADIUS+.7)))
        m.patch([[(x0, WALL-.18, z), (x1, WALL-.18, z)] for z in (FOOT-1, SPRING-.1)], (0, -1, 0))
        x0, x1 = sorted((side*outer, side*(HALF-.02)))
        m.patch([[(x0, behind, FOOT-1), (x1, behind, FOOT-1)], [(x0, behind, 8.9), (x1, behind, 8.9)]],
                (0, -1, 0))
        m.patch([[(side*(HALF-.02), WALL, FOOT-1), (side*7.5, 4, FOOT-1)],
                 [(side*(HALF-.02), WALL, 8.98), (side*7.5, 4, 11)]], (side, -.4, 0))


def soot(p):
    """What the locomotives left: a plume from the crown of the arch, thinning up the wall."""
    x, y, z = p
    dirt = .5+.5*noise.fractal(Vector((x*1.1, 3.3, z*.55)), 1, 2, 3)
    crown_ = SPRING+RADIUS
    # Outside, it has licked up from the arch, mostly over the middle.
    up = max(0, z-(SPRING+sqrt(max(0, RADIUS**2-min(abs(x), RADIUS)**2))))
    plume = exp(-up/1.35)*smooth(2.9, .4, abs(x))*(.62+.6*dirt)
    if y > WALL-.1 and (x*x+(z-SPRING)**2 < (RADIUS+.1)**2 or z < SPRING):
        # Inside, the whole soffit is black.
        plume = max(plume, .82*smooth(0, crown_, z)+.1)
    return clamp(plume, 0, .92)


def build():
    r = dice("portal")
    m = Masonry()
    plain(m)
    wall(m, r)
    ring(m, r)
    crown(m, r)
    panel, figures = date(m, r)
    data = land.mesh("Portal", m.points, m.faces)
    tones = [dice("stone", i).random() for i in range(m.count+2)]
    # The section gang keeps the date legible: pale figures on a grey ground, both rubbed clean.
    for i in panel:
        tones[i] = .03
    for i in figures:
        tones[i] = .4
    high = land.link("Portal_Sculpt", data)
    material = land.material("Masonry", (.55, .46, .34, 1), .95, True)
    points, faces = land.crate((-9, -8, -2), (9, WALL+.3, -.55))
    bvh = land.tree(land.solid(high), (points, faces))
    near = BVHTree.FromPolygons(m.points, m.faces)
    objects = []
    for suffix, budget in zip(land.SUFFIX, BUDGET):
        obj = land.reduce(high, "Portal"+suffix, budget, .6)
        land.snap(obj)

        def tint(p, n, light, obj=obj):
            # Read the stone and how level it lies back from the sculpture.
            _, _, face, _ = near.find_nearest(p+n*.002)
            corner = m.faces[face][0]
            stone = m.stone[corner]
            if stone in figures:
                return max(.9, light), 0, .5, tones[stone]
            streak = .5+.5*noise.noise(Vector((p.x*3.1, 9.7, p.z*.12)))
            run = .34*smooth(.45, .8, streak)*exp(-max(0, 7.7-p.z)/2.6)*(p.z < 7.72)
            shelter = m.flat[corner]*smooth(.6, .9, n.z)*(.35+.65*smooth(WALL-.2, .1, p.y))
            # The recess of the panel holds its dirt evenly, so the figures stand out against it.
            grime = .3 if stone in panel else soot(p)
            return light*(1-grime)*(1-run), shelter, .5, tones[stone]
        land.bake(obj, bvh, .8, .85, tint)
        obj.data.materials.clear()
        obj.data.materials.append(material)
        objects.append(obj)
    bpy.data.objects.remove(high)
    return objects


def scene():
    """The portal in its hill, seen from the ballast."""
    obj = bpy.data.objects["Portal"]
    obj.hide_render = False
    obj.location = (0, 0, 0)
    points, faces = land.crate((-30, -30, -2), (30, 30, -.55))
    ground = land.link("Ground", land.mesh("Ground", points, faces))
    ground.data.materials.append(land.material("Soil"))
    land.bake(ground, land.tree((points, faces)), .1, 1)
    return (0, 0, 4.4), 14
