"""Wintertal No. 241, a high-cab, short-nose mountain diesel."""
from math import cos, sin, tau

from chassis import bogie, steps
from electric import lamp
from freight import ENAMEL, MANGO, RUST, information_plate, undergear, vents
from geometry import (
    X, Y, Z, ALLOY, BLACK, CREAM, GOLD, NICKEL, PAINT, RUBBER, SLATE, STEEL,
    box, disk, frame, glass, marker, panel, part, pipe, place, plate, revolve,
    rod, shoulders,
)
from instruments import legend, panel_controls
from lettering import crest, word
from roof import barrel

CAB = 1.62
OFFSET = 1.225
SIDE = 1.272
MID = 2.921
GAP = 1.082


def radiator(x):
    """The six swept blades are visible through the concentric guard wires."""
    with place((x, 0, 2.815)):
        revolve((0, 0, 0), [(0, 0.603), (0.068, 0.595), (0.09, 0.573),
                            (0.09, 0.513), (0.016, 0.513)], SLATE, "Alloy", 24, False)
        disk((0, 0, 0.019), 0.527, "15191a", n=24)
        for i in range(6):
            a = tau * i / 6
            with place((0, 0, 0), X*cos(a)+Y*sin(a), Y*cos(a)-X*sin(a), Z):
                plate([(0.054, -0.028, 0.025), (0.464, -0.167, 0.024),
                       (0.498, 0.018, 0.042), (0.081, 0.067, 0.06)], "797973", "Alloy")
                rod((0, 0, 0.106), (0.535, 0, 0.087), 0.013, ALLOY, n=5, cap=False)
                disk((0.55, 0, 0.092), 0.019, NICKEL, "Alloy", 6)
        revolve((0, 0, 0), [(0.024, 0.128), (0.123, 0.111), (0.153, 0.074)],
                STEEL, "Alloy", 12)
        for radius in (0.186, 0.259, 0.332, 0.405, 0.478):
            revolve((0, 0, 0), [(0.094, radius+0.01), (0.104, radius-0.01)],
                    ALLOY, "Alloy", 24, False)


def engine():
    with place((0, 0, 0), X, -Z, Y):
        for x, span, top in ((-1.845, 4.55, 2.814), (3.488, 1.384, 2.119)):
            box((x, 0, (top+1.113)/2), (span, 1.758, top-1.113), PAINT, ENAMEL, 0.089, 3)
            box((x, 0, top-0.035), (span+0.029, 1.792, 0.099), PAINT,
                ENAMEL, 0.094, 3, 0.019)
            for yy, height, tint in ((1.94, 0.113, CREAM), (1.832, 0.021, MANGO)):
                box((x, 0, yy), (span+0.017, 1.778, height), tint, "Satin", 0.098, 3)
        for x in (-3.211, -1.881):
            radiator(x)
        # Hot stack, soot-black mouth and a flanged insulated pedestal.
        with place((-0.406, 0, 2.827)):
            box((0, 0, 0.033), (0.719, 0.724, 0.064), STEEL, "Alloy", 0.061)
            revolve((0, 0, 0), [(0.052, 0.317), (0.117, 0.286), (0.218, 0.251),
                                (0.237, 0.173), (0.711, 0.161), (0.754, 0.185),
                                (0.793, 0.185), (0.793, 0.156), (0.604, 0.156)],
                    "464442", "Alloy", 16, False)
            disk((0, 0, 0.609), 0.16, "111214", n=16)
            for h in (0.246, 0.603):
                revolve((0, 0, 0), [(h, 0.183), (h+0.037, 0.186)], RUST, "Alloy", 16, False)
            for i in range(8):
                a = tau*i/8
                disk((0.299*cos(a), 0.299*sin(a), 0.098), 0.023, NICKEL, n=6)
        for s in (-1, 1):
            box((-0.48, s*0.631, 2.844), (1.177, 0.362, 0.031), ALLOY, "Alloy", 0.061)
            for i in range(8):
                panel((-0.971+i*0.139, s*0.631, 2.862), (0.085, 0.317), STEEL)
        box((3.492, 0, 2.136), (0.942, 1.285, 0.034), PAINT, ENAMEL, 0.081)
        frame((3.492, 0, 2.155), (0.852, 1.217), 0.009, "bbbec1", "Alloy", 0.066)
        for s in (-1, 1):
            pipe([(3.331, s*0.476, 2.151), (3.331, s*0.476, 2.199),
                  (3.614, s*0.476, 2.199), (3.614, s*0.476, 2.151)], 0.013, NICKEL)
    for s in (-1, 1):
        with place((0, 0, 0), X*s, Y, Z*s):
            for center, w, y, h in ((-1.833*s, 4.396, 1.998, 1.479),
                                    (3.474*s, 1.293, 1.624, 0.791)):
                for j in (-1, 1):
                    box((center, y+j*h/2, 0.881), (w, 0.043, 0.044), "867e6e", "Alloy")
            for i in range(7):
                x = (-3.677+i*0.611)*s
                frame((x, 1.984, 0.893), (0.609, 1.401), 0.019, "283138", r=0.03, n=1)
                vents(x, 1.599, 0.897, 0.458, 0.272, 5, PAINT, ENAMEL)
                box((x+0.207*s, 1.373, 0.91), (0.074, 0.076, 0.033), ALLOY, "Alloy", 0.013, 1)
                for y in (1.513, 2.463):
                    box((x-0.286*s, y, 0.918), (0.051, 0.142, 0.046), NICKEL, "Alloy")
            for i in range(2):
                x = (-3.374+i*1.224)*s
                box((x, 2.368, 0.949), (1.177, 0.626, 0.071), "363c3c", "Alloy", 0.033)
                vents(x, 2.368, 0.989, 1.109, 0.565, 10, "727875")
                for xx in (-0.497, -0.174, 0.174, 0.497):
                    box((x+xx, 2.368, 1.016), (0.031, 0.593, 0.028), "978c7a", "Alloy")
            box((-0.623*s, 2.361, 0.933), (1.818, 0.497, 0.055), PAINT, ENAMEL, 0.039)
            word("TRESTLE", (-0.623*s, 2.362, 0.965), 0.23, CREAM, 3.2)
            for dy in (-0.187, 0.187):
                panel((-0.623*s, 2.362+dy, 0.964), (1.719, 0.013), GOLD)
            vents(3.483*s, 1.552, 0.887, 0.941, 0.409, 7, PAINT, ENAMEL)
            for a, b, count in ((-4.347, 0.339, 6), (2.922, 4.347, 2)):
                for i in range(count):
                    x = (a+i*(b-a)/(count-1))*s
                    box((x, 1.208, 1.208), (0.11, 0.192, 0.069), "646359", "Alloy")
                    rod((x, 1.22, 1.208), (x, 2.027, 1.208), 0.022, MANGO)
                for y in (1.53, 2.036):
                    rod((a*s, y, 1.208), (b*s, y, 1.208), 0.022, MANGO)
    for s, end, label in ((1, 4.18, "Front"), (-1, 4.12, "Rear")):
        with place((s*end, 0, 0), -Z*s, Y, X*s):
            for j in (-1, 1):
                lamp(j*0.606, 1.571, 0.02, 0.162, label)
                x = j*0.908
                pipe([(x, 1.133, 0.29), (x, 1.953, 0.29), (x*1.071, 2.034, 0.286),
                      (j*1.198, 2.034, 4.357-end)], 0.023, MANGO)
                box((j*0.835, 1.214, 0.085), (0.224, 0.086, 0.161), STEEL)
            word("241", (0, 1.447, 0.016), 0.242, CREAM, 1.5)
            crest((0, 1.717, 0.013), 0.22)
            if s == -1:
                lamp(0, 2.425, 0.018, 0.169, label)
                for j in (-1, 1):
                    vents(j*0.509, 2.378, 0.022, 0.504, 0.546, 8, ALLOY)


def pane(x, width, z, outside=CREAM):
    size = (width, GAP)
    shoulders((x, MID, z), size, 0.099, outside, "Satin")
    glass((x, MID, z+0.004), size, 0.099)
    with place((x, MID, z-0.076), -X, Y, -Z):
        shoulders((0, 0, 0), size, 0.098, "817c69", "Satin")
        frame((0, 0, 0.006), size, 0.049, "656256", "Alloy", 0.095, 3, 0.053)
        frame((0, 0, 0.009), (width-0.062, GAP-0.062), 0.024, RUBBER, r=0.065, n=3)


def cabin():
    with place((CAB, 0, 0), X, -Z, Y):
        box((0, 0, 1.752), (OFFSET*2, SIDE*2, 1.26), PAINT, ENAMEL, 0.109, 3)
        for y, h, color in ((1.832, 0.021, MANGO), (1.94, 0.113, CREAM),
                            (2.322, 0.117, CREAM), (3.547, 0.171, CREAM)):
            box((0, 0, y), (OFFSET*2+0.012, SIDE*2+0.014, h), color, "Satin", 0.111, 3)
        box((0, 0, 3.625), (2.762, 2.688, 0.071), "424644", "Alloy", 0.094)
        for s in (-1, 1):
            for sign in (-1, 1):
                box((s*1.114, sign*1.153, MID), (0.222, 0.239, GAP), CREAM, "Satin", 0.067)
    with place((CAB, 0, 0)):
        barrel(1.356, 1.329, 3.654, 0.222)
    for s in (-1, 1):
        with place((CAB, 0, 0), -Z*s, Y, X*s):
            box((0, MID, OFFSET-0.04), (0.107, GAP, 0.08), CREAM)
            for side in (-1, 1):
                pane(0.544*side, 0.989, OFFSET)
                # A resting sweep arm and the bar of the lowered wiper blade.
                x = 0.523*side
                rod((x, 2.367, 1.253), (x+0.307, 2.651, 1.281), 0.012, "3b3b34")
                rod((x-0.012, 2.575, 1.283), (x+0.438, 2.682, 1.283), 0.016, BLACK)
                revolve((x, 2.361, 1.226), [(0, 0.041), (0.061, 0.033)], ALLOY, n=8)
            if s > 0:
                lamp(0, 3.594, 1.371, 0.15, "Front")
        with place((CAB, 0, 0), X*s, Y, Z*s):
            pane(-0.633*s, 0.671, SIDE)
            pane(0.408*s, 1.202, SIDE)
            box((-0.245*s, MID, SIDE-0.042), (0.113, GAP, 0.084), CREAM)
            box((-0.992*s, MID, SIDE-0.042), (0.058, GAP, 0.084), CREAM)
            box((0.263*s, MID, SIDE), (0.04, GAP-0.072, 0.037), NICKEL, "Alloy")
            frame((-0.634*s, 2.363, SIDE+0.016), (0.796, 2.302), 0.016, RUBBER, r=0.041)
            pipe([(-0.532*s, 2.139, 1.277), (-0.532*s, 2.139, 1.347),
                  (-0.359*s, 2.139, 1.347)], 0.019, NICKEL)
            word("241", (0.409*s, 1.641, SIDE+0.018), 0.291, CREAM, 2.7)
            information_plate(0.408*s, 1.342, SIDE+0.021)
            steps(-0.63*s, SIDE+0.017)
            box((0.404*s, 3.495, 1.297), (1.252, 0.036, 0.116), NICKEL, "Alloy")
            for h in (2.549, 3.201):
                pipe([(1.043*s, h, SIDE), (1.047*s, h, 1.431),
                      (1.11*s, h+0.047, 1.477)], 0.016, STEEL)
            box((1.106*s, 2.918, 1.477), (0.061, 0.742, 0.154), STEEL, "Alloy", 0.027)
            box((1.072*s, 2.918, 1.477), (0.018, 0.7, 0.136), ALLOY, "Alloy")
        # Twin air horns mounted beside an air intake on the cap.
        with place((2.008, 3.981, s*0.452), -Z, Y, X):
            box((0, -0.089, 0.014), (0.092, 0.164, 0.142), STEEL)
            revolve((0, 0, 0), [(-0.157, 0.053), (0.009, 0.053), (0.17, 0.026),
                                (0.362, 0.092), (0.376, 0.092), (0.369, 0.081),
                                (0.213, 0.026)], "998568", "Alloy", 12, False)
    box((0.944, 3.884, 0), (0.489, 0.114, 0.964), SLATE, "Alloy", 0.049)
    with place((0.944, 3.942, 0), X, -Z, Y):
        vents(0, 0, 0, 0.381, 0.861, 12, "6d736d")


def desk():
    marker("Eye", (1.66, 2.972, 0.48))
    box((1.641, 3.473, 0), (2.175, 0.023, 2.34), "bab69c")
    box((1.527, 3.456, 0), (0.488, 0.033, 0.29), "fff0cb", "CeilingLights")
    for s in (-1, 1):
        z = 0.522*s
        box((1.362, 2.507, z), (0.134, 0.616, 0.487), "573e31", r=0.051)
        box((1.359, 2.837, z), (0.161, 0.148, 0.372), "624633", r=0.051)
        box((1.73, 2.379, 1.184*s), (1.878, 0.079, 0.134), "7c6144")
    box((2.463, 2.341, 0), (0.659, 0.104, 2.298), "527065", r=0.032)
    box((2.65, 2.529, 0.386), (0.304, 0.241, 1.405), "39473e", r=0.014)
    box((2.326, 2.396, 0.371), (0.281, 0.031, 1.494), "313b33")
    with place((2.45, 2.562, 0.388), Z, Y*0.92+X*0.392, X*(-0.92)+Y*0.392):
        panel_controls(True)
    with place((2.439, 2.541, -0.576), Z, Y*0.92+X*0.392, X*(-0.92)+Y*0.392):
        box((0, 0, -0.022), (0.379, 0.21, 0.058), "1e2828", "Satin", 0.022)
        frame((0, 0, 0.008), (0.353, 0.186), 0.007, GOLD, "Alloy", 0.014, 2)
        legend("DIESEL", 0, 0.041, 0.01, 0.033)
        legend("241", 0, -0.035, 0.01, 0.068)
    with place((2.245, 2.398, -0.342), X, -Z, Y):
        revolve((0, 0, 0), [(0, 0.139), (0.091, 0.117), (0.139, 0.104)], STEEL, n=14)
        disk((0, 0, 0.141), 0.09, GOLD, "Alloy", 14)
        rod((0, 0, 0.157), (-0.186, 0.106, 0.192), 0.021, GOLD)
        rod((-0.186, 0.106, 0.171), (-0.186, 0.106, 0.301), 0.034, "843d26", n=10)
    pipe([(2.469, 2.428, 1.098), (2.473, 2.621, 1.096),
          (2.434, 2.646, 1.096), (2.207, 2.646, 1.096), (2.151, 2.448, 1.096)], 0.018, GOLD)


def build():
    with part("Body"):
        undergear(5, True)
        engine()
        cabin()
        desk()
    bogie(2.7, 1.814, 0.434)
