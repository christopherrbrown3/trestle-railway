"""Common fittings for 917 and its tank. Dimensions in metres at rail scale."""
from math import cos, pi, sin
from mathutils import Vector

from geometry import (
    X, Y, Z, NICKEL, PAINT, STEEL, box, disk, loft, marker,
    panel, parts, pipe, place, plate, revolve, rod, surface,
)
from lettering import OUTLINES

# 1950 plan and transverse sections, Virginia DHR 128-6479 p.27:
# https://www.dhr.virginia.gov/wp-content/uploads/2023/12/128-6479_NW_611_Locomotive_2023_NRHP_FINAL.pdf
# NW Mechanical Department elevation, ASME landmark 94 p.5:
# https://www.asme.org/getmedia/785c442b-2de0-4011-8945-041860df277e/94-norfolk-western-611-class-j-steam-locomoti.pdf
# Preserved finish, cylinder jacket, step wells, crankpin and cab sash:
# https://hawkinsrails.net/preservation/vsr/vsr_limited2.html
# https://blinspirations.com/norfolk-and-western-class-j-steam-locomotive-611/
# All geometry and artwork generated here. No reference images embedded.
JET = "202327"
IRON = "36383a"
SEAM = "111315"
TRIM = "55585a"
EDGE = "96958c"
GOLD = "f8c45b"
BRASS = "c49042"
SILVER = "d9d7cb"
CENTRE = 2.58
BELT = 0.66
SIDE = 1.62


class Detail:
    """Keep all three views on the same stations, outlines and animation rig."""
    def select(self, name):
        self.index = ("full", "middle", "far").index(name)
        self.full = self.index == 0
        self.near = self.index != 2

    def __call__(self, full, middle, far):
        return (full, middle, far)[self.index]


lod = Detail()
lod.select("full")


def simplify_fittings():
    """Batch fixed fittings only. Never join across a pivot or into Chassis."""
    if lod.full:
        return
    body = parts["Body"].batches
    if not lod.near:
        # From a distance the light and stripe still respond independently.
        # Leave the windows open and omit the fittings hidden inside the cab.
        for finish in ("Glass","DialGlass","Instruments","CeilingLights","Interior","Firebox"):
            body.pop(finish,None)
        groups = {"Alloy":"Satin"}
    else:
        # Keep the moving needles, water level, controls and all axles working.
        # The lining joins the dials, which their panel lamps light by day as well.
        groups = {"Alloy":"Satin","DialGlass":"Glass","Interior":"Instruments"}
    for source,target in groups.items():
        detail = body.pop(source)
        batch = body[target]
        offset = len(batch.vertices)
        batch.vertices.extend(detail.vertices)
        batch.colors.extend(detail.colors)
        batch.faces.extend(tuple(i+offset for i in face) for face in detail.faces)


def outline(points):
    pts = list(points)
    if sum(a*d-b*c for (a,b),(c,d) in zip(pts,pts[1:]+pts[:1])) < 0:
        pts.reverse()
    return pts


def slab(profile, a, b, color, finish="Satin"):
    pts = outline(profile)
    loft([[(x,y,z) for x,y in pts] for z in (a,b)],color,finish)


def sheet(line1, line2, color, finish="Satin"):
    """Paired points describe an open ribbon. First path is its lower edge."""
    surface([p for pair in zip(line1,line2,strict=True) for p in pair],
            [(i,i+2,i+3,i+1) for i in range(0,2*len(line1)-2,2)],color,finish)


def angles(n):
    return (i*2*pi/n for i in range(n))


def bolt(x, y, z, r=0.016, color=EDGE, finish="Alloy"):
    # Conical shoulder and hex head. Only the visible surfaces are needed.
    revolve((x,y,z),[(0,r),(r*0.59,r*0.84)],color,finish,6,False)
    disk((x,y,z+0.59*r),r*0.84,color,finish,6)


def studs(p, radius, count, r=0.012, color=EDGE, finish="Alloy"):
    x,y,z = p
    for a in angles(count):
        bolt(x+radius*cos(a),y+radius*sin(a),z,r,color,finish)


def tube(points, radius, color=TRIM, finish="Alloy"):
    pipe(points,radius,color,finish,lod(8,5,4))


def rail(a, b, radius=0.018, color=EDGE, finish="Alloy"):
    rod(a,b,radius,color,finish,lod(8,6,4))


def baluster(points, radius=0.018, color=EDGE, finish="Alloy"):
    """Ease the corners of a bent handrail without rounding its end sockets."""
    v = [Vector(p) for p in points]
    knots = [v[0]]
    for a,b,c in zip(v,v[1:],v[2:]):
        d = min(radius*3,(a-b).length*0.44,(c-b).length*0.44)
        left,right = (a-b).normalized()*d,(c-b).normalized()*d
        # Two consecutive square bends can align the transported normal with
        # the next tangent. Keep intermediate knots even in the smaller meshes.
        knots += [b+left,b+(left+right)*0.25,b+right] if lod.near else [b+left,b+right]
    tube(knots+[v[-1]],radius,color,finish)


# Additional outlines for the workshop alphabet. No font or decal dependency.
LETTERS = {
    " ": (),
    "K": ("0,0 0,10 1.8,10 1.8,5.65 5.02,10 7.2,10 3.75,5.5 7.4,0 5.25,0 2.5,4.09 1.8,3.26 1.8,0",),
    "I": ("0.9,0 6.1,0 6.1,1.5 4.4,1.5 4.4,8.5 6.1,8.5 6.1,10 .9,10 .9,8.5 2.6,8.5 2.6,1.5 .9,1.5",),
    "D": ("0,0 0,10 4,10 5.6,9.6 6.7,8.3 7,7 7,3 6.7,1.7 5.6,.4 4,0 1.81,0 1.81,1.6 3.8,1.6 4.65,2 5.15,3 5.15,7 4.65,8 3.8,8.4 1.8,8.4 1.8,0",),
    "O": ("0,5 0,7.6 .65,9.1 2.2,10 4.8,10 6.35,9.1 7,7.6 7,2.4 6.35,.9 4.8,0 2.2,0 .65,.9 0,2.4 0,4.99 1.8,4.99 1.8,2.7 2.55,1.6 4.45,1.6 5.2,2.7 5.2,7.3 4.45,8.4 2.55,8.4 1.8,7.3 1.8,5",),
    "W": ("-.6,10 1,10 1.94,3.8 2.8,8 4.23,8 5.1,3.8 6,10 7.6,10 6,.0 4.45,0 3.5,4.7 2.55,0 1,0",),
    "9": ("0,7.9 .8,9.3 2,10 5,10 6.3,9.3 7,7.9 7,2.2 6.2,.8 4.9,0 2,0 .45,.85 0,2.55 1.9,2.55 2.55,1.62 4.4,1.62 5.18,2.35 5.18,4.6 4.2,4 2,4 .8,4.7 0,6.1 0,7 1.8,7 1.8,6.2 2.6,5.5 4.4,5.5 5.18,6.2 5.18,7.8 4.4,8.5 2.6,8.5 1.8,7.8 1.8,7.01 0,7.01",),
    "7": ("0,10 7,10 7,8.6 3.24,0 1.16,0 4.92,8.35 0,8.35",),
    "&": ("7.8,0 5.8,0 .75,6.4 .36,7.6 .9,9.1 2.4,10 4.42,10 5.7,9.1 6.1,7.8 5.62,6.5 1.82,3 1.82,2.1 2.5,1.5 3.84,1.5 6.19,4.72 7.9,4.72 5.18,.72 4,0 1.9,0 .4,.92 0,2.45 .4,3.9 4.2,7.3 4.2,8.1 3.68,8.65 2.7,8.65 2.1,7.98 2.35,7.1",),
}


def sign(value, p, height, color=GOLD, tracking=2.3, width=1, finish="Satin"):
    x,y,z = p
    start = -((7+tracking)*len(value)-tracking)/2
    for i,char in enumerate(value):
        for path in (LETTERS[char] if char in LETTERS else OUTLINES[char]):
            pts = [tuple(map(float,pt.split(","))) for pt in path.split()]
            u = start+i*(7+tracking)
            plate([(x+(u+a)*width*height/10,y+(b-5)*height/10,z)
                   for a,b in outline(pts)],color,finish)


def herald(p, size):
    with place(p,X*size,Y*size,Z*size):
        box((0,0,-0.052),(1,1,0.10),BRASS,"Alloy",0.15,1)
        panel((0,0,0),(0.937,0.937),SEAM,r=0.133,n=1)
        for s in (-1,1):
            top = 0.35 if s<0 else 0.268
            for i in range(4):
                w = 0.09+i*0.097
                lo,hi = 0.048+(top-0.048)*(3-i)/4,0.048+(top-0.048)*(4-i)/4
                panel((s*0.19,(lo+hi)/2,0.009),(w,hi-lo),GOLD)
        path = [(x/40,0.028*sin(x*0.4)-0.079,0.01) for x in range(-15,16)]
        sheet(path,[(x,y+0.044,z) for x,y,z in path],GOLD)
        sign("R&H",(0,-0.264,0.012),0.203,GOLD,2,1.25)
        if lod.full:
            for s in (-1,1):
                for t in (-1,1):
                    bolt(s*0.36,t*0.37,0.008,0.021,GOLD)


def belt(stations):
    """Each station gives the lower and upper edge of the swept valance."""
    for s in (-1,1):
        edges = []
        for f in (0,0.045,0.955,1):
            edges.append([(x+(u-x)*f,y+(v-y)*f,s*SIDE)
                          for (x,y),(u,v) in stations[::s]])
        for a,b,c,m in zip(edges,edges[1:],(GOLD,PAINT,GOLD),("Satin","Enamel","Satin")):
            sheet(a,b,c,m)
        # Return to the inner skirt at each edge. There is no second skin
        # immediately beneath the paint to flicker at long viewing distances.
        for edge in (edges[0],edges[-1][::-1]):
            sheet([(x,y,s*(SIDE-0.07)) for x,y,z in edge],edge,JET)


def coupler(length, direction, offset=0):
    """One drawbar joint and one working face per vehicle, at rail coupling height."""
    for s,end in ((1,"Front"),(-1,"Rear")):
        p = (s*length/2-offset,0.876,0)
        marker(end+"Coupler",p)
        with place(p,X*s,Y,Z*s):
            box((-0.76,0,0),(0.46,0.34,0.47),IRON)
            box((-0.46,0,0),(0.68,0.155,0.20),STEEL)
            if s!=direction:
                box((-0.12,0,0),(0.24,0.12,0.26),STEEL,r=0.039)
                rail((-0.085,-0.12,0),(-0.085,0.12,0),0.079,TRIM)
                continue
            with place((0,0,0),X,-Z,Y):
                slab([(0,0.138),(-0.067,0.18),(-0.246,0.119),(-0.27,-0.096),
                      (-0.1,-0.186),(-0.071,-0.139),(-0.153,-0.018),
                      (-0.106,0.04),(-0.028,0.02),(0,0.054)],-0.128,0.128,"624f40")
                tube([(-0.13,0.08,-0.1),(-0.13,0.08,-0.26),(-0.18,0.2,-0.32)],0.015,"9e856b")
                if lod.near:
                    revolve((-0.13,0.082,0.127),[(0,0.038),(0.025,0.038)],TRIM,"Alloy",10)
                    for z in (-0.101,0.101):
                        box((-0.225,0,z),(0.21,0.24,0.03),"766452",r=0.044)


def handwheel(p, radius, color, finish="Alloy"):
    """Local Z spindle, rounded rim and five relieved spokes."""
    x,y,z = p
    r = 0.097*radius
    n = lod(17,10,6)
    revolve(p,[(-r,radius),(0,radius+r),(r,radius),(r*0.5,radius-r),
               (-r*0.5,radius-r),(-r,radius)],color,finish,n,False)
    for a in angles(5):
        rod((x,y,z-r*1.9),(x+radius*cos(a),y+radius*sin(a),z),r*0.69,color,finish,5)
    revolve(p,[(-r*3,r*2),(r,r*2)],color,finish,8)
    bolt(x,y,z+r,r*1.25,NICKEL,finish)
