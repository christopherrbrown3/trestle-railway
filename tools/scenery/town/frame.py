"""Frame building: lapped clapboards, tin roofs that sag, and windows cased in boards.

The company houses share these, and so do the front of the store and the chapel.
"""
from math import cos, hypot, pi, sin

from mathutils import Vector

import joinery
from joinery import O, SIDES, X, Y, Z, beam, bench, block, board, corner, lathe, lod, tube
from shell import _clip, cover, pane, sash, seen
from trims import RECTS

LAP = .1512             # what shows of one clapboard: the sheet holds five in 756 mm
RECTS["clap"] = RECTS["board"]
joinery.PAINTED.add("clap")


def weather(top, *, dust=0.0):
    """Splash and coal dust at the foot, a clean band under the eave, streaks between."""
    def tone(u, v):
        low = max(0,1-v/1.0)
        blot = .5+.5*sin(u*2.3+v*.6)*sin(u*.71-v*1.1+.7)
        streak = max(0,sin(u*7.1+1.3*sin(u*2.9)))**6
        t = 1.02-.30*low-.10*blot-.07*streak*min(1,v/top)-dust*(1-.7*v/top)
        return (t,t*(1-.03*low),t*(1-.09*low))
    return tone


def clapboards(width, base, rows, holes=(), *, tone=None, span=None, top=None):
    """Boards lapped up a wall on the plane z = 0. `holes` are (left, right, low, high).

    `span(y)` gives half the width at a height, for gables. Close up every board is cut, tilted
    and butted by itself. Further off the wall is one sheet that shows the same laps.
    """
    top = top or base+rows*LAP
    tone = tone or weather(top)
    half = span or (lambda y: width/2)
    if not lod.full:
        xs = sorted({-width/2,width/2,*(x for h in holes for x in h[:2])})
        if span:
            cover([(-half(base),base),(half(base),base),(half(top),top),(-half(top),top)] if half(top)>.01 else
                  [(-half(base),base),(half(base),base),(0,top)],"clap",start=(-width/2,base),tone=tone)
            return
        for a,b in zip(xs,xs[1:]):
            low = base
            gaps = sorted((h[2],h[3]) for h in holes if h[0]<=a+1e-6 and h[1]>=b-1e-6)
            for lo,hi in [*gaps,(top,top)]:
                if lo-low>1e-6:
                    cover([(a,low),(b,low),(b,lo),(a,lo)],"clap",start=(-width/2,base),tone=tone)
                low = max(low,hi)
        return
    for j in range(rows):
        y0 = base+j*LAP
        y1 = min(y0+LAP,top)
        if half(y0)<.05:
            break
        cuts = [(-half(y0),half(y0))]
        for a,b,lo,hi in holes:
            if lo-.03<(y0+y1)/2<hi+.03:
                cuts = [c for l,r in cuts for c in ((l,min(r,a)),(max(l,b),r)) if c[1]-c[0]>.02]
        for left,right in cuts:
            # A wall is wider than most boards are long, so some courses are pieced.
            joints = [left,right]
            if right-left>2.6 and bench.rng.random()<.7:
                joints.insert(1,left+(right-left)*bench.rng.uniform(.25,.75))
            for a,b in zip(joints,joints[1:]):
                _clapboard(a,b,y0,y1,half,tone)


def _clapboard(a, b, y0, y1, half, tone):
    rect,(length,_) = board("siding")
    start = bench.rng.uniform(0,max(0,length-(b-a)))
    out = .021+bench.rng.uniform(-.002,.003)
    lift = bench.rng.uniform(-.0025,.0025)
    own = bench.rng.uniform(.93,1.04)
    n = max(1,round((b-a)/1.3))
    points,tints,faces,corners = [],[],[],[]
    for i in range(n+1):
        x = a+(b-a)*i/n
        t = half(y1)
        up = max(-t,min(t,x))
        shade = tone(x,y0)
        for k,(px,y,z) in enumerate(((x,y0+lift,.003),(x,y0+lift,out),(up,y1+.004,.005))):
            points.append(Vector((px,y,z)))
            s = own*(.45 if k==0 else 1)
            tints.append(tuple(c*s for c in shade))
    for i in range(n):
        p,q = 3*i,3*i+3
        s0,s1 = ((start+(b-a)*t/n)/length for t in (i,i+1))
        faces += [(p+1,q+1,q+2,p+2),(p,q,q+1,p+1)]
        corners += [(corner(rect,s0,1),corner(rect,s1,1),corner(rect,s1,0),corner(rect,s0,0)),
                    (corner(rect,s0,.98),corner(rect,s1,.98),corner(rect,s1,1),corner(rect,s0,1))]
    bench.surface(points,faces,corners,1.0,tints)


def tin(poly, spot, *, wide=.52, seams=True, rust=1.0):
    """Standing-seam roofing over a flat outline. U runs along the eave and V up the slope."""
    us,vs = [p[0] for p in poly],[p[1] for p in poly]
    left,right,top,foot = min(us),max(us),max(vs),min(vs)
    n = max(1,round((right-left)/wide/lod(1,1,2)))
    m = max(1,round((top-foot)/lod(.7,1.4,9)))
    for i in range(n):
        a,b = left+(right-left)*i/n,left+(right-left)*(i+1)/n
        strip = _clip(_clip(poly,0,a,1),0,b,-1)
        if len(strip)<3:
            continue
        rect,(run,_) = board("tin")
        slide = bench.rng.uniform(0,max(0,run-(top-foot))*.5)
        light = bench.rng.uniform(.88,1.05)
        with bench.shaded(light,light*bench.rng.uniform(.95,1.02),light*bench.rng.uniform(.92,1.0)):
            points,faces,corners,index = [],[],[],{}
            for k in range(m):
                lo,hi = foot+(top-foot)*k/m,foot+(top-foot)*(k+1)/m
                cell = [p for j,p in enumerate(_clip(_clip(strip,1,lo,1),1,hi,-1))]
                clean = [p for j,p in enumerate(cell) if hypot(p[0]-cell[j-1][0],p[1]-cell[j-1][1])>1e-5]
                if len(clean)<3:
                    continue
                ids = []
                for p in clean:
                    key = (round(p[0],5),round(p[1],5))
                    if key not in index:
                        index[key] = len(points)
                        points.append(spot(*p))
                    ids.append(index[key])
                faces.append(tuple(ids))
                corners.append(tuple(corner(rect,min(1,(slide+top-v)/run),.02+.96*(u-a)/(b-a)) for u,v in clean))
            bench.surface(points,faces,corners)
            if seams and lod.near and i:
                here = [p[1] for p in strip if abs(p[0]-a)<1e-4]
                if len(here)>1 and max(here)-min(here)>.1:
                    lo,hi = min(here),max(here)
                    parts = lod(3,1,1)
                    normal = (spot(a+.01,lo)-spot(a,lo)).cross(spot(a,lo+.01)-spot(a,lo)).normalized()
                    for k in range(parts):
                        p,q = (spot(a,lo+(hi-lo)*t/parts)+normal*.013 for t in (k,k+1))
                        beam(p,q,.016,.028,"tin",face=normal,bevel=0,ends="iron" if lod.full and k==0 else None,cap=(True,False),keep=(0,1,3))


def underside(poly, spot, drop, skin="plank"):
    """The boards one sees looking up under a roof."""
    flip = [(-u,v) for u,v in reversed(poly)]
    with bench.shaded(.62):
        cover(flip,skin,lambda u,v: spot(-u,v)-Y*drop,step=9 if not lod.full else 1.4)


def cased(half, low, high, *, cols=2, rows=1, skin="paint", casing=.115, crown=True):
    """A double-hung window in a frame wall: hole edges, casing, drip cap, sill and apron."""
    if not lod.near:
        pane(-half,half,low,high,-.01,(-half,half,low,high))
        for a,b,w in (((-half-.03,low),(-half-.03,high),.16),((half+.03,low),(half+.03,high),.16),
                      ((-half-.1,high+.04),(half+.1,high+.04),.16),((-half,(low+high)/2),(half,(low+high)/2),.07),
                      ((-half-.12,low-.02),(half+.12,low-.02),.09)):
            beam((*a,.035),(*b,.035),w,.03,skin,face=Z,bevel=0,ends=None,keep=(0,))
        return
    for s in SIDES:
        beam((s*(half-.012),low,-.015),(s*(half-.012),high,-.015),.030,.11,skin,face=Z,bevel=0,ends=None,keep=(0,1,3))
        beam((s*(half+casing/2-.004),low-.02,.028),(s*(half+casing/2-.004),high+.005,.028),casing,.030,skin,face=Z,
             bevel=.004,ends=None,keep=seen())
    beam((-half,high-.012,-.015),(half,high-.012,-.015),.030,.11,skin,face=Z,bevel=0,ends=None,keep=(0,1,3))
    beam((-half,low+.004,-.020),(half,low+.004,-.020),.11,.012,skin,face=Y,bevel=0,ends=None,keep=(0,))
    beam((-half-casing,high+casing/2,.030),(half+casing,high+casing/2,.030),casing+.01,.034,skin,face=Z,bevel=.004)
    if crown:
        block((0,high+casing+.016,.040),(2*(half+casing)+.06,.030,.085),skin,bevel=.007,omit=("-z",))
    block((0,low-.022,.040),(2*(half+casing)+.07,.044,.125),skin,bevel=.008,omit=("-z",))
    beam((-half-casing+.01,low-.092,.026),(half+casing-.01,low-.092,.026),.095,.026,skin,face=Z,bevel=.004)
    middle = (low+high)/2
    span = (-half,half,low,high)
    inner = half-.026
    sash(-inner,inner,middle-.02,high-.026,-.052,cols,rows,span,skin=skin,stile=.044)
    sash(-inner,inner,low+.004,middle+.022,-.030,cols,rows,span,skin=skin,stile=.044,foot=.066)
