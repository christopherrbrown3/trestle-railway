"""Small lofting tools. Author in track metres, use Blender's Z up in the .blend file."""
from contextlib import contextmanager
from functools import lru_cache
from math import cos, pi, sin
from mathutils import Matrix, Vector

X, Y, Z = (Vector(v) for v in ((1, 0, 0), (0, 1, 0), (0, 0, 1)))
ORIGIN = Vector()
CREAM = "f6dfad"
GOLD = "c6954c"
NICKEL = "bcb7a9"
ALLOY = "848584"
SLATE = "465055"
RUBBER = "1d2021"
STEEL = "393b3c"
BLACK = "262725"
PAINT = "ffffff"
GLASS = "b6d4d9"
# Each part is an independent pivot. Each finish becomes one draw call per part.
# Base colour, roughness, metalness, opacity. Colours in sRGB.
FINISH = {
    "Enamel": ("b72724", 0.305, 0.19, 1),
    "Satin": ("ffffff", 0.51, 0.15, 1),
    "Alloy": ("ffffff", 0.375, 0.58, 1),
    "Chassis": ("ffffff", 0.48, 0.43, 1),
    "Glass": ("ffffff", 0.145, 0.3, 0.41),
    "Instruments": ("ffffff", 0.48, 0.04, 1),
    "PilotLights": ("ffffff", 0.23, 0.08, 1),
    "DialGlass": ("ffffff", 0.088, 0.61, 0.29),
    "Interior": ("ffffff", 0.61, 0, 1),
    "CeilingLights": ("ffffff", 0.27, 0.15, 1),
    "FrontLights": ("ffffff", 0.22, 0.26, 1),
    "RearLights": ("ffffff", 0.22, 0.26, 1),
    "Firebox": ("ffffff", 0.54, 0.04, 1),
    "Coal": ("ffffff", 0.78, 0.12, 1),
}

class Batch:
    def __init__(self):
        self.vertices = []
        self.colors = []
        self.faces = []

    def surface(self, vertices, faces, color):
        i = len(self.vertices)
        self.vertices.extend(_frame @ Vector(p) for p in vertices)
        self.colors.extend([color] * len(vertices))
        self.faces.extend(tuple(v+i for v in f) for f in faces)


class Part:
    def __init__(self, pivot, parent):
        self.pivot = Vector(pivot)
        self.parent = parent
        self.basis = None
        # Parts of different swings pass each other in motion, so they take no baked shade
        # from one another in the pose they rest in.
        self.swing = None
        self.batches = {}


parts = {}
markers = {}
_part = None
_frame = Matrix.Identity(4)


def reset():
    parts.clear()
    markers.clear()


@contextmanager
def part(name, pivot=ORIGIN, parent=None):
    global _part
    previous = _part
    _part = parts[name] = Part(pivot, parent)
    yield
    _part = previous


@contextmanager
def local_part(name, point, parent):
    """An articulated pivot whose axes inherit the current drawing plane."""
    global _frame
    previous = _frame
    with part(name,previous @ Vector(point),parent):
        _part.basis = previous.to_3x3().normalized()
        _frame = Matrix.Identity(4)
        yield
        _frame = previous


@contextmanager
def place(at, right=X, up=Y, normal=Z):
    """Nested drawing plane. Local X,Y lie on the front, +Z faces the observer."""
    global _frame
    previous = _frame
    basis = Matrix((right, up, normal)).transposed().to_4x4()
    basis.translation = Vector(at)
    _frame = previous @ basis
    yield
    _frame = previous


def marker(name, p):
    markers[name] = _frame @ Vector(p)


def batch(finish):
    if finish not in _part.batches:
        _part.batches[finish] = Batch()
    return _part.batches[finish]


def surface(points, faces, color, finish="Satin"):
    batch(finish).surface(points, faces, color)


def plate(points, color, finish="Satin"):
    surface(points, [tuple(range(len(points)))], color, finish)


def bridge(n, segments):
    for start in range(0, n*segments, n):
        for i in range(n):
            j = (i+1) % n
            yield start+i, start+j, start+n+j, start+n+i


def loft(rings, color, finish="Satin", cap=True):
    """Join matching counter-clockwise sections in increasing local Z."""
    n = len(rings[0])
    last = (len(rings)-1)*n
    faces = list(bridge(n, len(rings)-1))
    if cap:
        faces.extend([tuple(reversed(range(n))), tuple(range(last, last+n))])
    surface([v for ring in rings for v in ring], faces, color, finish)


@lru_cache(maxsize=2048)
def rect(w, h, r=0, n=2):
    a, b = w/2, h/2
    if r == 0:
        return ((a, b), (-a, b), (-a, -b), (a, -b))
    assert 0 < r < min(a, b), (w, h, r)
    corners = [(a-r,b-r), (r-a,b-r), (r-a,r-b), (a-r,r-b)]
    return tuple((x+r*cos((j+i/n)*pi/2), y+r*sin((j+i/n)*pi/2))
                 for j,(x,y) in enumerate(corners) for i in range(n+1))


def section(p, w, h, r=0, n=2):
    x,y,z = p
    return [(x+a,y+b,z) for a,b in rect(w,h,r,n)]


def box(p, size, color, finish="Satin", r=0, n=2, bevel=0):
    x,y,z = p
    w,h,d = size
    steps = [(0,-d/2),(0,d/2)]
    if bevel:
        assert 2*bevel < min(w,h,d), (p, size)
        steps = [(bevel,-d/2),(0,-d/2+bevel),(0,d/2-bevel),(bevel,d/2)]
    loft([section((x,y,z+t), w-2*u,h-2*u,max(0.001,r-u) if r else 0,n)
          for u,t in steps], color, finish)


def panel(p, size, color, finish="Satin", r=0, n=2):
    plate(section(p,*size,r,n), color, finish)


def frame(p, size, edge, color, finish="Satin", r=0.1, n=2, depth=0):
    """Bezel with an open hole and optional reveal returning into the opening."""
    x,y,z = p
    w,h = size
    outside = section(p,w,h,r,n)
    inside = section(p,w-edge*2,h-edge*2,max(r-edge,0.005) if r else 0,n)
    rings = [outside, inside]
    if depth:
        rings = [[(a,b,z-depth) for a,b,_ in outside], *rings,
                 [(a,b,z-depth) for a,b,_ in inside]]
    loft(rings,color,finish,False)


def disk(p, radius, color, finish="Satin", n=12):
    x,y,z = p
    plate([(x+radius*cos(i*2*pi/n),y+radius*sin(i*2*pi/n),z) for i in range(n)], color, finish)


def revolve(p, profile, color, finish="Alloy", n=12, cap=True):
    x,y,z = p
    loft([[(x+r*cos(i*2*pi/n), y+r*sin(i*2*pi/n), z+d) for i in range(n)]
          for d,r in profile],color,finish,cap)


def rod(a, b, radius, color, finish="Alloy", n=6, cap=True):
    a,b = Vector(a),Vector(b)
    axis = b-a
    ez = axis.normalized()
    ex = (Y if abs(ez.y)<0.85 else Z).cross(ez).normalized()
    with place(a, ex, ez.cross(ex), ez):
        revolve(ORIGIN,[(0,radius),(axis.length,radius)],color,finish,n,cap)


def pipe(points, radius, color, finish="Alloy", n=6):
    """Mitred pipe through the specified knots, with a continuous normal field."""
    points = [Vector(p) for p in points]
    axes = [(b-a).normalized() for a,b in zip(points,points[1:])]
    ex = (Y if abs(axes[0].y)<0.85 else Z).cross(axes[0]).normalized()
    rings = []
    for j,p in enumerate(points):
        ez = (axes[max(j-1,0)] + axes[min(j,len(axes)-1)]).normalized()
        ey = ez.cross(ex).normalized()
        ex = ey.cross(ez)
        rings.append([p+radius*(ex*cos(i*2*pi/n)+ey*sin(i*2*pi/n)) for i in range(n)])
    loft(rings,color,finish)


def glass(p, size, r=0.09, n=3):
    """Fitted glazing with a metal surround, rubber gasket and a dark reveal."""
    x,y,z = p
    w,h = size
    frame((x,y,z+0.02),size,0.025,NICKEL,"Alloy",r,n,0.04)
    frame((x,y,z+0.025),(w-0.044,h-0.044),0.032,RUBBER,"Satin",r-0.022,n,0.059)
    panel((x,y,z-0.013),(w-0.095,h-0.095),GLASS,"Glass",max(r-0.048,0.01),n)


def shoulders(p,size,r,color=PAINT,finish="Enamel",n=3):
    """Fill the spaces left by a rounded window in a rectangular aperture."""
    x,y,z = p
    w,h = size
    outline = rect(w,h,r,n)
    for i,(a,b) in enumerate(rect(w,h)):
        corner = outline[i*(n+1):(i+1)*(n+1)]
        plate([(x+a,y+b,z)]+[(x+u,y+v,z) for u,v in reversed(corner)],color,finish)
