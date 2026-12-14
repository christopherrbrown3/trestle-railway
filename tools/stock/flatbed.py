"""Wintertal R 126, a timber bolster wagon carrying fourteen spruce trunks."""
from math import cos, sin, tau
from random import Random

from chassis import bogie
from freight import ENAMEL, MANGO, RUST, undergear, wagon_ends
from geometry import (
    X, Y, Z, ALLOY, CREAM, GOLD, NICKEL, PAINT, RUBBER, STEEL,
    box, disk, loft, marker, panel, part, pipe, place, plate, revolve, rod,
)
from lettering import word

BARK = ("936347", "845d46", "977052", "76513a", "b0845e", "825e46")
CUT = ("ffc578", "efcd92", "f2b875", "f6c784", "eeba82")
RADIUS = 0.224
FIRST = 1.545
PITCH = 0.442
RISE = 0.383
POSTS = (-3.76, -1.614, 1.614, 3.76)
BANDS = (-3.257, -1.136, 1.136, 3.257)


def trunk(random, y, z):
    """Loft a rough oval following the growth of the tree and face both cuts."""
    start, stop = -random.uniform(4.21, 4.704), random.uniform(4.257, 4.617)
    radius = RADIUS*random.uniform(0.989, 1.018)
    phase = random.uniform(-0.29, 0.29)
    angles = [tau*i/16+phase for i in range(16)]
    radii = [radius*random.uniform(0.976, 1.029) for _ in angles]
    taper = random.choice((-0.033, 0.033))
    with place((0, y, z), -Z, Y, X):
        rings = []
        for j in range(8):
            t = j/7
            cx, cy = random.uniform(-0.009, 0.009), random.uniform(-0.011, 0.011)
            d = start+(stop-start)*t
            ring = []
            for a, r in zip(angles, radii):
                size = r*(1+taper*(t-0.5)+random.uniform(-0.018, 0.019))
                ring.append((cx+size*cos(a), cy+size*sin(a), d))
            rings.append(ring)
        loft(rings, random.choice(BARK), "Bark")
        # A pale rim of sapwood, uneven growth rings and short radial checks.
        for side, ring in ((-1, rings[0]), (1, rings[-1])):
            d = ring[0][2]
            rim = [(x*0.934, y*0.934, d+side*0.003) for x, y, _ in ring]
            plate(rim[::side], random.choice(CUT), "Heartwood")
            for _ in range(random.randrange(1, 5)):
                a = random.uniform(0, tau)
                r = random.uniform(0.031, 0.143)
                cracks = [(r*cos(a+0.097), r*sin(a+0.097), d+side*0.006),
                          (0.193*cos(a-0.021), 0.193*sin(a-0.021), d+side*0.006),
                          (0.193*cos(a+0.021), 0.193*sin(a+0.021), d+side*0.006)]
                plate(cracks[::side], "72513c")
            if random.random() < 0.45:
                with place((0, 0, d+side*0.007), side*X, Y, side*Z):
                    disk((0.039, -0.051, 0), 0.027, "ba5127", n=8)
        # Flush branch stubs break up the bark silhouette and catch side light.
        for _ in range(4):
            a = random.uniform(0, tau)
            radial = X*cos(a)+Y*sin(a)
            along = X*sin(a)-Y*cos(a)
            with place((0, 0, random.uniform(-4, 4)), Z, along, radial):
                size = random.uniform(0.017, 0.047)
                revolve((0, 0, 0), [(0.191, size*1.71), (0.242, size)],
                        "60422e", "Satin", 7, False)
                disk((0, 0, 0.243), size, "ae7c50", n=7)


def assembly(x):
    """A hardwood bolster, steel shoes, side stakes and triangular chocks."""
    box((x, 1.269, 0), (0.226, 0.121, 2.373), "99704d", "Larch")
    for sign in (-1, 1):
        with place((x, 0, 0), sign*X, Y, sign*Z):
            box((0, 1.783, 1.17), (0.132, 1.523, 0.106), PAINT, ENAMEL)
            box((0, 1.843, 1.222), (0.058, 1.369, 0.034), "706352", "Alloy")
            for h in (2.364, 2.483):
                box((0, h, 1.173), (0.136, 0.061, 0.133), "e2c482")
            box((0, 2.554, 1.17), (0.153, 0.036, 0.138), RUST, "Alloy")
            box((0, 1.212, 1.209), (0.278, 0.364, 0.146), STEEL, "Alloy")
            for xx in (-0.084, 0.084):
                for h in (1.12, 1.31):
                    disk((xx, h, 1.287), 0.024, NICKEL, "Alloy", 6)
            with place((0, 0, 0), Z, Y, -X):
                loft([[(0.887, 1.321, d), (1.133, 1.321, d), (1.133, 1.493, d)]
                      for d in (-0.105, 0.105)], "c28d59", "Larch")


def strap(x):
    """Follow the common external tangents of the bottom and crown trunks."""
    # Coordinates across the stack and above the rails, ordered left to right.
    shoulder = [(1.269, 1.08), (1.119, FIRST+0.021), (1.091, FIRST+0.117),
                (0.429, FIRST+3*RISE+0.116), (0.362, FIRST+3*RISE+0.193),
                (0.294, FIRST+3*RISE+0.222), (0.219, FIRST+3*RISE+0.234)]
    knots = [(-z, h) for z, h in shoulder]+shoulder[::-1]
    for (z0, h0), (z1, h1) in zip(knots, knots[1:]):
        # Webbing and two woven edge lines on the upward-facing surface.
        dz, dy = z1-z0, h1-h0
        length = (dz*dz+dy*dy)**0.5
        with place((x, (h0+h1)/2, (z0+z1)/2), -X, (dy*Y+dz*Z)/length,
                   (dz*Y-dy*Z)/length):
            box((0, 0, 0), (0.122, length+0.003, 0.014), "cc7a2d")
            for side in (-1, 1):
                panel((0.043*side, 0, 0.008), (0.011, length), "f2bc64")
    for s in (-1, 1):
        with place((x, 0, 0), s*X, Y, s*Z):
            # A pawl, ratchet spindle and bail around the solebar.
            pipe([(-0.137, 1.028, 1.263), (-0.137, 1.028, 1.368),
                  (0.137, 1.028, 1.368), (0.137, 1.028, 1.263)], 0.022, ALLOY)
            for dx in (-0.077, 0.077):
                box((dx, 1.206, 1.274), (0.028, 0.277, 0.105), NICKEL, "Alloy")
            rod((-0.126, 1.198, 1.282), (0.126, 1.198, 1.282), 0.044, "997346", n=8)
            box((0, 1.294, 1.331), (0.168, 0.054, 0.052), STEEL, "Alloy")


def deck():
    for i in range(14):
        z = (i-6.5)*0.175
        box((0, 1.172, z), (9.904, 0.086, 0.17), ("8f6b4a", "936b4d", "ae875c")[i%3], "Larch")
    for x in POSTS:
        assembly(x)
    for sign in (-1, 1):
        with place((0, 0, 0), sign*X, Y, sign*Z):
            for x in (-4.496, 4.496):
                box((x, 1.01, 1.286), (0.698, 0.162, 0.041), PAINT, ENAMEL)
                word("R126", (x, 1.01, 1.312), 0.108, CREAM, 2.5)
            box((0, 1.014, 1.313), (1.547, 0.229, 0.047), PAINT, ENAMEL, 0.026, 1)
            word("TRESTLE", (0, 1.011, 1.342), 0.146, CREAM, 4.6)
            for x in (-2.578, 2.578):
                panel((x, 1.019, 1.296), (0.511, 0.073), MANGO)


def build():
    random = Random(126)
    with part("Body"):
        marker("Eye", (4.871, 2.743, 0))
        undergear(5.5)
        wagon_ends(5.5)
        deck()
        for level in range(4):
            count = 5-level
            for i in range(count):
                trunk(random, FIRST+level*RISE, (i-(count-1)/2)*PITCH)
        for x in BANDS:
            strap(x)
    bogie(3.2, 1.692, 0.387, True)
