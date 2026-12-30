"""Sandstone under the ends of the bridges, cut by the masons who built the tunnel portal.

`Abutment` carries the bearings of a girder on a seat between two parapets that hold the bank back
beside the deck. Wing walls spread from its corners and step down with the slope. `Lift` goes on
below it, three metres at a time, until the ground covers its foot. `Footing` is one course of the
dwarf wall under a timber bent. The plan and the steps
of the wings match src/world/abutment.ts.

It looks out over the bridge along -Y. The middle of the bearings is the origin, at rail top. The
vertex colours mean what they mean in portal.py.
"""
from math import atan2, exp, hypot

import bpy
from mathutils import Matrix, Vector, noise
from mathutils.bvhtree import BVHTree

import land
from land import clamp, dice, smooth
from portal import Masonry, courses

SEAT = -2.88
BASE = -6.3
LIFT = 3.
FRONT = -1.22
# The parapets clear the pan of the deck, 2.95 m from the middle, and its swing on a curve.
INNER, OUTER = 3.08, 3.82
BACK = 4.1
TOP = -.34
# Where a wing starts and ends, and its thickness.
CORNER, TIP = Vector((OUTER-.1, FRONT+.1)), Vector((7.3, 1.5))
THICK = .85
STEPS = 4
BUDGET = {"Abutment": (11000, 2600, 400), "Lift": (4600, 1100, 110), "Footing": (520, 110, 28)}


class Walls(Masonry):
    def turned(self, work, matrix):
        """Lay stones in a frame of their own: `work` builds a wall whose face looks along -Y."""
        first = len(self.points)
        work()
        for i in range(first, len(self.points)):
            self.points[i] = matrix @ self.points[i]

    def run(self, x0, x1, z0, z1, r, size=(.85, 1.5), first=0., proud=(.045, .1), back=.1):
        """One course of rock-faced stones between two uprights."""
        x = x0
        while x < x1-.01:
            wide = r.uniform(*size)*(.6 if x == x0 and first else 1)
            if x+wide > x1-.5:
                wide = x1-x
            a, b = x, x+wide
            self.face(lambda u, v: (a+(b-a)*u, z0+(z1-z0)*v), 0, r.uniform(*proud), r, back=back)
            x = b

    def backing(self, x0, x1, z0, z1, y=.05):
        """The mortar behind the joints."""
        self.count += 1
        self.patch([[(x0, y, z0), (x1, y, z0)], [(x0, y, z1), (x1, y, z1)]], (0, -1, 0))


def facing(x, y, way):
    """The frame of a wall that starts at `x`, `y` and runs along `way`, facing to its right."""
    along = Vector((*way, 0)).normalized()
    out = Vector((along.y, -along.x, 0))
    return Matrix(((along.x, -out.x, 0, x), (along.y, -out.y, 0, y), (0, 0, 1, 0), (0, 0, 0, 1)))


def face(m, r, start, end, z0, z1, rows=None, **more):
    """A coursed wall from one corner to the next, as you see it from outside, left to right."""
    way = (end[0]-start[0], end[1]-start[1])
    long = hypot(*way)

    def lay():
        m.backing(0, long, z0, z1)
        for i, (a, b) in enumerate(rows or courses(z0, z1, .6, r)):
            m.run(0, long, a, b, r, first=i % 2, **more)
    m.turned(lay, facing(*start, way))


def wing(m, r, side, z0, z1, tops=None):
    """A wing wall between two heights. With `tops` it steps down along them under copings."""
    a, b = CORNER, TIP
    along = (b-a).normalized()
    out = Vector((along.y, -along.x))
    long = (b-a).length
    cuts = [long*i/STEPS for i in range(STEPS+1)] if tops else [0, long]
    levels = tops or [z1]
    at = lambda q, back=0: tuple((a+along*q-out*back)*Vector((side, 1)))
    # On the left the wall reads from its tip to the corner.
    turn = lambda ends_: ends_[::-1] if side < 0 else ends_
    # Courses run through the whole wall up to its lowest step, and each one above stops at a step.
    low = levels[-1]
    rows = [(long, c) for c in courses(z0, low, .6, r)]
    for k in range(len(levels)-2, -1, -1):
        middle = (levels[k+1]+levels[k])/2
        rows += [(cuts[k+1], (levels[k+1], middle)), (cuts[k+1], (middle, levels[k]))]
    for i, (q, (lo, hi)) in enumerate(rows):
        start, end = turn([at(0), at(q)])
        def course(lo=lo, hi=hi, q=q, i=i):
            m.backing(0, q, lo, hi)
            m.run(0, q, lo, hi, r, first=i % 2)
        m.turned(course, facing(*start, (end[0]-start[0], end[1]-start[1])))
    for k, (q0, q1, top) in enumerate(zip(cuts, cuts[1:], levels)):
        rear = turn([at(q1, THICK), at(q0, THICK)])
        # The rear of each step, mostly in the ground.
        m.count += 1
        nx, ny = out
        m.patch([[(*rear[0], z), (*rear[1], z)] for z in (z0, top)], (-nx*side, -ny, 0))
        # The riser shows its end of every course, down to the next step, so that from along the
        # wing each coping stands on stone and not on a dark sheet. The last one is the tip.
        foot = levels[k+1] if k+1 < len(levels) else z0
        ends = [c for q, c in rows if c[0] >= foot-.001 and c[1] <= top+.001]
        face(m, r, *turn([at(q1), at(q1, THICK)]), foot, top, ends, proud=(.02, .045))
        if not tops:
            continue
        # One long stone copes each step.
        def coping(q0=q0, q1=q1, top=top):
            m.block(-.06, q1-q0+.06, -.13, THICK+.06, top, top+.26, r, .02, .03)
        way = (along.x*side, along.y) if side > 0 else (along.x, -along.y)
        begin = at(q0) if side > 0 else at(q1)
        m.turned(coping, facing(*begin, way))


def seat(m, r):
    """The bridge seat, its parapets and the wall that keeps the bank off the girders."""
    face(m, r, (-OUTER, FRONT), (OUTER, FRONT), BASE, SEAT-.42)
    # Dressed stones carry the bearings, on a course that stands proud of the wall.
    for a, b in courses(-OUTER-.1, OUTER+.1, 1.27, r):
        m.block(a, b, FRONT-.14, .9, SEAT-.42, SEAT, r, .02, 0, True, (a < -OUTER, b > OUTER))
    face(m, r, (-INNER, .86), (INNER, .86), SEAT, -.84)
    for side in (-1, 1):
        x0, x1 = sorted((side*INNER, side*OUTER))
        # The front pier of a parapet, with long and short quoins, and its cap.
        for row, (z0, z1) in enumerate(courses(SEAT, TOP, .5, r)):
            m.turned(lambda: m.face(lambda u, v: (x0+(x1-x0)*u, z0+(z1-z0)*v), 0, .08, r, .045, .2),
                     Matrix.Translation((0, FRONT, 0)))
        flank = [(side*OUTER, FRONT), (side*OUTER, BACK)]
        inside = [(side*INNER, BACK), (side*INNER, FRONT)]
        if side < 0:
            flank.reverse()
            inside.reverse()
        face(m, r, *flank, BASE, TOP)
        face(m, r, *inside, SEAT, TOP, proud=(.02, .04))
        for i, (a, b) in enumerate(courses(FRONT-.14, BACK, 1.25, r)):
            # Copings run back along the parapet. The first is a taller cap over the pier.
            lift = .16 if i == 0 else 0
            wide = .1 if i == 0 else .06
            m.turned(lambda: m.block(a, b, -wide, OUTER-INNER+wide, TOP, TOP+.2+lift, r, .02, 0, True, (i == 0, i == 0 or b >= BACK-.01)),
                     facing(side*OUTER, 0, (0, 1)) if side > 0 else
                     Matrix(((0, 1, 0, -OUTER), (-1, 0, 0, a+b), (0, 0, 1, 0), (0, 0, 0, 1))))
        wing(m, r, side, BASE, None, [-1.-.9*k for k in range(STEPS)])


def lift(m, r):
    face(m, r, (-OUTER, FRONT), (OUTER, FRONT), -LIFT, 0)
    for side in (-1, 1):
        wing(m, r, side, -LIFT, 0)


def footing(m, r):
    """One course, 6.4 m by 1.1 m, its top at the origin and its foot 0.52 m below."""
    half, deep, z0 = 3.2, .55, -.52
    face(m, r, (-half, -deep), (half, -deep), z0, 0, [(z0, 0)], size=(.8, 1.45))
    face(m, r, (half, deep), (-half, deep), z0, 0, [(z0, 0)], size=(.8, 1.45))
    for side in (-1, 1):
        ends = [(side*half, -deep*side), (side*half, deep*side)]
        face(m, r, *ends, z0, 0, [(z0, 0)], size=(1.2, 1.3))
    m.count += 1
    xs = [-half+.02+(2*half-.04)*i/6 for i in range(7)]
    m.patch([[(x, y, .008*noise.noise(Vector((x*2, y*3, 1)))) for x in xs] for y in (-deep+.02, 0, deep-.02)], (0, 0, 1), 1.)


def finish(name, m, material, reach, stain):
    """The three levels of one model, with its light and its weather in the vertices."""
    data = land.mesh(name, m.points, m.faces)
    tones = [dice("stone", name, i).random() for i in range(m.count+2)]
    high = land.link(name+"_Sculpt", data)
    bvh = land.tree(land.solid(high))
    near = BVHTree.FromPolygons(m.points, m.faces)
    objects = []
    for suffix, budget in zip(land.SUFFIX, BUDGET[name]):
        obj = land.reduce(high, name+suffix, budget, .6)
        land.snap(obj)

        def tint(p, n, light):
            corner = m.faces[near.find_nearest(p+n*.002)[2]][0]
            level = m.flat[corner]*smooth(.6, .9, n.z)
            return light*(1-stain(p, n)), level*.8, .5, tones[m.stone[corner]]
        land.bake(obj, bvh, reach, .85, tint)
        obj.data.materials.clear()
        obj.data.materials.append(material)
        objects.append(obj)
    bpy.data.objects.remove(high)
    return objects


def weep(p, n):
    """Rust and soot wash down from the bearings, and rain runs from every coping."""
    streak = .5+.5*noise.noise(Vector((p.x*2.7, p.y*2.7, p.z*.14+4)))
    below = max(0, SEAT-p.z)
    bearing = exp(-((abs(p.x)-1.64)/.7)**2)*exp(-below/3)*(p.y < 0)
    return clamp(.55*bearing*smooth(.25, .75, streak)+.3*smooth(.5, .8, streak)*exp(-below/2.5), 0, .7)*(n.z < .7)


def build():
    material = land.material("Masonry", (.55, .46, .34, 1), .95, True)
    objects = []
    for name, lay, reach, stain in (("Abutment", seat, .8, weep), ("LiftA", lift, .5, None), ("LiftB", lift, .5, None),
                                    ("Footing", footing, .4, None)):
        m = Walls()
        lay(m, dice("abutment", name))
        BUDGET.setdefault(name, BUDGET.get(name[:-1]))
        damp = lambda p, n: .22*smooth(.5, .85, .5+.5*noise.noise(Vector((p.x*2.7, p.y*2.7, p.z*.14))))
        objects += finish(name, m, material, reach, stain or damp)
    return objects


def scene():
    """An abutment on one lift, seen from under the bridge."""
    for name, z in (("Abutment", 0), ("LiftA", BASE)):
        obj = bpy.data.objects[name]
        obj.hide_render = False
        obj.location = (0, 0, z)
    return (0, 0, -4), 17
