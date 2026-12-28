"""What the town's buildings have in common: walls, roofs, windows, turned and bent work.

`bench` and the cutting of boards come from the trackside pieces. A building is one shell plus
parts. A part (a window, a bracket, a bay of canopy) is modelled once and set down many times
with `place`. The file holds it once, and the game puts the copies together when it loads.
"""
from math import atan2, cos, hypot, pi, sin, sqrt, tau

from mathutils import Vector

import joinery
from joinery import (O, SIDES, X, Y, Z, beam, bench, block, bolt, board, corner, lathe, lod, slab,
                     tube)
from trims import BOARDS, COURSE, COURSES, PANE, RECTS, RUN

joinery.BOARDS.clear()
joinery.BOARDS.update(BOARDS)
joinery.PAINTED.clear()
joinery.PAINTED.update({"coat","siding"})

PARTS = {}              # name: (builder, light)
PLACES = []             # (name, origin, yaw, room)


def place(name, build, at=O, yaw=0.0, *, room=0, lit=False, light=None):
    """Set down a copy of a part in the current frame. `room` picks what its windows show.

    `light` is (middle, facing or None, half width, area) of what glows after dark, in the
    part's own frame. A window throws light only where its room is lit.
    """
    PARTS.setdefault(name,(build,light))
    origin = bench.frame @ Vector(at)
    ahead = bench.frame.to_3x3() @ Vector((sin(yaw),0,cos(yaw)))
    PLACES.append((name,origin,atan2(ahead.x,ahead.z),room+(PANE if lit else 0)))


def around(w, d):
    """Frames for the four walls of a w by d box: front, right, back, left, each facing +Z."""
    for i,(length,out) in enumerate(((w,d),(d,w),(w,d),(d,w))):
        with bench.turned(i*pi/2):
            with bench.at((0,0,out/2)):
                yield i,length


# ---- Surfaces that repeat -------------------------------------------------------------------

def seen():
    """The sides of a frame worth drawing: its face and its edges, or from afar the face alone."""
    return (0,1,3) if lod.near else (0,)


def _clip(poly, axis, limit, sign):
    out = []
    for i,p in enumerate(poly):
        q = poly[(i+1)%len(poly)]
        a,b = (p[axis]-limit)*sign,(q[axis]-limit)*sign
        if a>=-1e-7:
            out.append(p)
        if (a>1e-7 and b<-1e-7) or (a<-1e-7 and b>1e-7):
            t = a/(a-b)
            out.append(tuple(p[k]+(q[k]-p[k])*t for k in (0,1)))
    return out


def cover(poly, name, spot=lambda u,v: Vector((u,v,0)), *, start=(0,0), step=None, tone=None, soft=False):
    """Lay a repeating strip over a flat outline given in metres, V running down the strip.

    The outline is cut where the strip starts again, and every `step` metres so occlusion and
    grime have points to sit on. `spot` puts (u, v) in space with v up.
    """
    rect,(width,height) = RECTS[name] if name not in BOARDS else board(name)
    step = step or lod(1.0,2.4,40)
    us,vs = [p[0] for p in poly],[p[1] for p in poly]
    def cuts(lo, hi, period, offset):
        k,out = int((lo-offset)//period),[]
        while offset+k*period<hi-1e-6:
            a = offset+k*period
            n = max(1,int(round(period/step)))
            out += [(a+period*i/n,a+period*(i+1)/n,a) for i in range(n)]
            k += 1
        return [c for c in out if c[1]>lo+1e-6 and c[0]<hi-1e-6]
    points,index,faces,corners,tints = [],{},[],[],[]
    for a,b,left in cuts(min(us),max(us),width,start[0]):
        column = _clip(_clip(poly,0,a,1),0,b,-1)
        if len(column)<3:
            continue
        for c,d,foot in cuts(min(vs),max(vs),height,start[1]):
            cell = _clip(_clip(column,1,c,1),1,d,-1)
            clean = []
            for p in cell:
                if not clean or hypot(p[0]-clean[-1][0],p[1]-clean[-1][1])>1e-5:
                    clean.append(p)
            if len(clean)>1 and hypot(clean[0][0]-clean[-1][0],clean[0][1]-clean[-1][1])<1e-5:
                clean.pop()
            area = sum(p[0]*q[1]-p[1]*q[0] for p,q in zip(clean,clean[1:]+clean[:1]))/2
            if len(clean)<3 or abs(area)<1e-6:
                continue
            ids = []
            for u,v in clean:
                key = (round(u,5),round(v,5))
                if key not in index:
                    index[key] = len(points)
                    points.append(spot(u,v))
                    tints.append(tone(u,v) if tone else (1,1,1))
                ids.append(index[key])
            faces.append(tuple(ids))
            corners.append(tuple(corner(rect,(u-left)/width,1-(v-foot)/height) for u,v in clean))
    bench.surface(points,faces,corners,joinery.painted(name),tints,soft)


def grime(height, foot=.55, soot=.35, base=0.0):
    """Splashed dirt at the foot of a wall and a smoky band under the eave."""
    def tone(u, v):
        low = max(0,1-(v-base)/foot) if foot else 0
        high = max(0,1-(height-v)/.9) if soot else 0
        blot = .5+.5*sin(u*1.93+v*.7)*sin(u*.61-v*1.3+1.1)
        t = 1.03-.34*low-soot*high-.10*blot
        return (t,t*(1-.03*low),t*(1-.08*low))
    return tone


def wall(width, base, top, holes=(), skin="brick", *, tone=None, start=None):
    """A wall on the plane z = 0, centred on x, with openings (left, right, low, high) cut out."""
    xs = sorted({-width/2,width/2,*(x for h in holes for x in h[:2])})
    tone = tone or grime(top)
    start = start or (-width/2,0)
    for a,b in zip(xs,xs[1:]):
        gaps = sorted((h[2],h[3]) for h in holes if h[0]<=a+1e-6 and h[1]>=b-1e-6)
        low = base
        for lo,hi in [*gaps,(top,top)]:
            if lo-low>1e-6:
                cover([(a,low),(b,low),(b,lo),(a,lo)],skin,start=start,tone=tone)
            low = max(low,hi)


def slope(eave, ridge, rise, run, name="slate", *, base=0.0, shift=(0,0)):
    """One roof plane falling toward +Z: eave and ridge are (left, right), run is its plan depth."""
    long_ = hypot(rise,run)
    rect,(width,height) = RECTS[name] if name not in BOARDS else board(name)
    def spot(u, v):
        t = v/long_
        return Vector((u,base+rise*t,run*(1-t)))
    n = max(1,round(long_/height))
    outline = [(eave[0],0),(eave[1],0)]+([(ridge[0],long_)] if abs(ridge[1]-ridge[0])<1e-4 else
                                       [(ridge[1],long_),(ridge[0],long_)])
    def tone(u, v):
        t = .93+.10*sin(u*.83+shift[0])*sin(v*1.7+u*.4)
        return (t*1.03,t*.95,t*.82) if name=="slate" else (t,t,t)      # the open sky blues it enough
    cover(outline,name,spot,start=shift,tone=tone)
    return n


def hip(w, d, rise, base, *, skin="slate", cap=(.30,.33,.31)):
    """A hipped roof over a w by d eave with rolled metal on its ridge and hips."""
    run,ridge = d/2,(w-d)/2
    for i,(half,top) in enumerate(((w/2,ridge),(d/2,0),(w/2,ridge),(d/2,0))):
        with bench.turned(i*pi/2):
            if i%2:
                with bench.at((0,0,ridge)):
                    slope((-half,half),(0,0),rise,run,skin,base=base,shift=(i*.7,0))
            else:
                slope((-half,half),(-top,top),rise,run,skin,base=base,shift=(i*.7,0))
    with bench.shaded(*cap):
        lift = Vector((0,.018,0))
        for s in SIDES:
            for t in SIDES:
                a,b = Vector((s*w/2,base,t*run)),Vector((s*ridge,base+rise,0))
                roll(a+lift,b+lift,.062,.05)
        roll(Vector((-ridge-.05,base+rise,0))+lift,Vector((ridge+.05,base+rise,0))+lift,.075,.09)
        if lod.near:
            for s in SIDES:                 # a turned finial at each end of the ridge
                with bench.at((s*ridge,base+rise+.03,0)):
                    lathe([(0,.09),(.04,.075),(.08,.040),(.12,.036),(.15,.062),(.20,.066),(.24,.034),(.325,.010)],
                          lod(9,5,4),"iron",caps=(False,True))


def roll(a, b, r, drop=.030):
    """A rolled metal cap along a ridge or a hip: half a tube, its skirts `drop` lower to meet the roof."""
    a,b = Vector(a),Vector(b)
    axis = (b-a).normalized()
    side = axis.cross(Y).normalized()
    up = side.cross(axis)
    n = lod(6,3,2)
    rect,(width,height) = board("tin",0)
    points,faces,corners = [],[],[]
    wide = r*2.4
    ring = [(-wide,-drop)]+[(-r*cos(pi*i/n),r*sin(pi*i/n)) for i in range(n+1)]+[(wide,-drop)]
    length = (b-a).length
    m = max(1,int(length/lod(1.6,6,50)))
    for j in range(m+1):
        p = a.lerp(b,j/m)
        points += [p+side*q+up*h for q,h in ring]
    k = len(ring)
    for j in range(m):
        s0,s1 = (joinery.bounce(length*t/m/width) for t in (j,j+1))
        for i in range(k-1):
            faces.append((j*k+i+1,j*k+i,(j+1)*k+i,(j+1)*k+i+1))
            t0,t1 = i/(k-1),(i+1)/(k-1)
            corners.append((corner(rect,s0,t1),corner(rect,s0,t0),corner(rect,s1,t0),corner(rect,s1,t1)))
    _face(points,faces,corners,up)
    bench.surface(points,faces,corners,0,soft=True)


def _face(points, faces, corners, way):
    """Wind an open sheet so it looks along `way`."""
    total = Vector()
    for f in faces:
        total += joinery._normal([points[i] for i in f])
    if total.dot(way)<0:
        faces[:] = [tuple(reversed(f)) for f in faces]
        corners[:] = [tuple(reversed(c)) for c in corners]


def moulding(profile, length, skin="paint", *, ends=True, at=O, index=None, rings=None):
    """A run of moulding along X. The profile is (out, up) points from the wall round to the wall."""
    rect,(width,height) = board(skin,index)
    n = max(1,rings or int(length/lod(1.8,8,99)))
    begin = bench.rng.uniform(0,max(width-length,0)) if length<width else 0
    points,faces,corners = [],[],[]
    reach = [0]
    for (a,b),(c,d) in zip(profile,profile[1:]):
        reach.append(reach[-1]+hypot(c-a,d-b))
    k = len(profile)
    for j in range(n+1):
        points += [Vector((at[0]-length/2+length*j/n,at[1]+u,at[2]+o)) for o,u in profile]
    for j in range(n):
        s0,s1 = (joinery.bounce((begin+length*t/n)/width) for t in (j,j+1))
        for i in range(k-1):
            t0,t1 = (joinery.bounce(.06+q/height*.9) for q in (reach[i],reach[i+1]))
            faces.append((j*k+i,j*k+i+1,(j+1)*k+i+1,(j+1)*k+i))
            corners.append((corner(rect,s0,t0),corner(rect,s0,t1),corner(rect,s1,t1),corner(rect,s1,t0)))
    middle = sum((p[0] for p in profile),0)/k,sum((p[1] for p in profile),0)/k
    # The profile goes round its own middle, so the first face decides for all.
    (a,b),(c,d) = profile[0],profile[1]
    out = Vector((0,(b+d)/2-middle[1],(a+c)/2-middle[0]))
    if joinery._normal([points[i] for i in faces[0]]).dot(out)<0:
        faces = [tuple(reversed(f)) for f in faces]
        corners = [tuple(reversed(c)) for c in corners]
    bench.surface(points,faces,corners,joinery.painted(skin))
    if ends:
        for j,way in ((0,-X),(n,X)):
            loop = points[j*k:(j+1)*k]
            ids = list(range(k))
            uv = [corner(rect,.02+.9*(p.z-at[2]-profile[0][0])/width,.1+.8*min(1,abs(p.y-at[1])/height)) for p in loop]
            if joinery._normal(loop).dot(way)<0:
                ids.reverse()
                uv.reverse()
            bench.surface(loop,[tuple(ids)],[tuple(uv)],joinery.painted(skin))


def bent(knots, width, depth, skin="coat", *, face=X, bevel=.012, caps=(True,True)):
    """A squared stick that follows a curve, its grain with it. `face` is square to the curve."""
    knots = [Vector(p) for p in knots]
    face = Vector(face).normalized()
    c = min(bevel,width*.24,depth*.24) if lod.full else 0
    w,d = width/2,depth/2
    ring = ([(-w+c,d),(w-c,d),(w,d-c),(w,-d+c),(w-c,-d),(-w+c,-d),(-w,-d+c),(-w,d-c)] if c else
            [(-w,d),(w,d),(w,-d),(-w,-d)])
    k = len(ring)
    sides = [board(skin) for _ in range(4)]
    run = sides[0][1][0]
    travel = bench.rng.uniform(0,run*.5)
    points,faces,corners,station = [],[],[],[]
    for j,p in enumerate(knots):
        before = (p-knots[j-1]).normalized() if j else None
        after = (knots[j+1]-p).normalized() if j<len(knots)-1 else None
        along = ((before or after)+(after or before)).normalized()
        lean = max(.6,along.dot(before or after))
        out = along.cross(face).normalized()/lean
        points += [p+face*a+out*b for a,b in ring]
        if j:
            travel += (p-knots[j-1]).length
        station.append(joinery.bounce(travel/run))
    for j in range(len(knots)-1):
        for i in range(k):
            m = (i+1)%k
            if c:
                rect,(t0,t1) = (sides[i//2][0],((.08,.92) if i%2==0 else (.93,1.0)))
            else:
                rect,(t0,t1) = sides[i][0],(.04,.96)
            faces.append((j*k+i,j*k+m,(j+1)*k+m,(j+1)*k+i))
            corners.append((corner(rect,station[j],t0),corner(rect,station[j],t1),
                            corner(rect,station[j+1],t1),corner(rect,station[j+1],t0)))
    first = [points[i] for i in faces[0]]
    middle = sum((points[i] for i in range(k)),Vector())/k
    if joinery._normal(first).dot((first[0]+first[1])/2-middle)<0:
        faces = [tuple(reversed(f)) for f in faces]
        corners = [tuple(reversed(c)) for c in corners]
    bench.surface(points,faces,corners,joinery.painted(skin))
    rect = RECTS["ends"][0]
    for want,j,way in ((caps[0],0,knots[0]-knots[1]),(caps[1],len(knots)-1,knots[-1]-knots[-2])):
        if want:
            loop = points[j*k:(j+1)*k]
            uv = [corner(rect,.5+a/max(width,depth)*.8,.5+b/max(width,depth)*.8) for a,b in ring]
            ids = list(range(k))
            if joinery._normal(loop).dot(way)<0:
                ids.reverse()
                uv.reverse()
            bench.surface(loop,[tuple(ids)],[tuple(uv)],joinery.painted(skin))


def arc(centre, r, a, b, n, plane=(Z,Y)):
    p,q = plane
    return [Vector(centre)+p*(r*cos(a+(b-a)*i/n))+q*(r*sin(a+(b-a)*i/n)) for i in range(n+1)]


def ashlar(length, height, depth, courses, *, skin="stone", proud=.035, seed=None):
    """Quarry-faced blocks in courses on the plane z = 0, over a bed of mortar just behind them."""
    if not lod.near:
        cover([(-length/2,0),(length/2,0),(length/2,height),(-length/2,height)],skin)
        return
    with bench.shaded(.42):
        cover([(-length/2,0),(length/2,0),(length/2,height),(-length/2,height)],"slag",step=9)
    rise = height/courses
    for j in range(courses):
        x = -length/2
        turn = (j%2)*.5
        while x<length/2-1e-4:
            w = bench.rng.uniform(.52,.95)*(1-.3*turn)
            turn = 0
            if length/2-x-w<.34:
                w = length/2-x
            tone = bench.rng.uniform(.70,1.08)
            warm = bench.rng.uniform(-.05,.05)
            foot = .80 if j==0 else 1
            g = .007
            with bench.shaded(tone*foot*(1+warm),tone*foot,tone*foot*(1-1.4*warm)):
                _pitched((x+g,j*rise+g),(x+w-g,(j+1)*rise-g),proud*bench.rng.uniform(.6,1.25),skin)
            x += w


def _pitched(lo, hi, proud, skin):
    """A block with a drafted margin and a rough face that stands out from it."""
    (a,b),(c,d) = lo,hi
    spot = joinery.patchwork(skin)
    if not lod.full:
        points = [Vector((x,y,proud*.7)) for x,y in ((a,b),(c,b),(c,d),(a,d))]
        faces = [(0,1,2,3)]
    else:
        m = min(.045,(d-b)*.22)
        r = bench.rng
        points = [Vector((x,y,0)) for x,y in ((a,b),(c,b),(c,d),(a,d))]
        points += [Vector((x,y,.012)) for x,y in ((a+.004,b+.004),(c-.004,b+.004),(c-.004,d-.004),(a+.004,d-.004))]
        points += [Vector((x+r.uniform(-.012,.012),y+r.uniform(-.008,.008),proud*r.uniform(.6,1.15)))
                   for x,y in ((a+m,b+m),(c-m,b+m),(c-m,d-m),(a+m,d-m))]
        points.append(Vector(((a+c)/2+r.uniform(-.1,.1)*(c-a),(b+d)/2,proud*r.uniform(1.1,1.7))))
        faces = [(i,(i+1)%4,4+(i+1)%4,4+i) for i in range(4)]
        faces += [(4+i,4+(i+1)%4,8+(i+1)%4,8+i) for i in range(4)]
        faces += [(8+i,8+(i+1)%4,12) for i in range(4)]
    bench.surface(points,faces,[tuple(spot(points[i].x-a,points[i].y-b+points[i].z) for i in f) for f in faces])


# ---- Windows ---------------------------------------------------------------------------------

def glass(points, uv):
    """A pane. The game adds what it mirrors and, after dark, the lamp in the room."""
    rect = RECTS["room"][0]
    with bench.lit():
        outer,bench.tint = bench.tint,(0,1,1)
        bench.surface(points,[tuple(range(len(points)))],
                      [tuple(corner(rect,(.06+.88*u)/PANE,.02+.96*(1-v)) for u,v in uv)],1.0)
        bench.tint = outer


def pane(x0, x1, y0, y1, z, span):
    a,b,c,d = span
    pts = [(x0,y0),(x1,y0),(x1,y1),(x0,y1)]
    glass([Vector((x,y,z)) for x,y in pts],[((x-a)/(b-a),(y-c)/(d-c)) for x,y in pts])


def sash(x0, x1, y0, y1, z, columns, rows, span, *, skin="paint", stile=.052, foot=None):
    """One sash with its glass set back behind the bars."""
    foot = foot or stile
    deep = .038
    sides = (0,1,3) if lod.full else (0,)
    pane(x0+stile*.6,x1-stile*.6,y0+foot*.6,y1-stile*.6,z-.016,span)
    for x in (x0+stile/2,x1-stile/2):
        beam((x,y0,z),(x,y1,z),stile,deep,skin,face=Z,bevel=.007,ends=None,keep=sides)
    for y,h in ((y0+foot/2,foot),(y1-stile/2,stile)):
        beam((x0+stile,y,z),(x1-stile,y,z),h,deep,skin,face=Z,bevel=.007,ends=None,keep=sides)
    if lod.near:
        thin = lod(.021,.024,.03)
        for i in range(1,columns):
            x = x0+stile+(x1-x0-2*stile)*i/columns
            beam((x,y0+foot,z-.002),(x,y1-stile,z-.002),thin,.026,skin,face=Z,bevel=.007,ends=None,keep=(0,))
        for i in range(1,rows):
            y = y0+foot+(y1-y0-foot-stile)*i/rows
            beam((x0+stile,y,z-.002),(x1-stile,y,z-.002),thin,.026,skin,face=Z,bevel=.007,ends=None,keep=(0,))


def curve_of(half, spring, rise):
    """The points and angles of a segmental arch."""
    radius = (half*half+rise*rise)/(2*rise)
    reach = atan2(half,radius-rise)
    def at(a, out=0.0, z=0.0):
        return Vector(((radius+out)*sin(a),spring+rise-radius+(radius+out)*cos(a),z))
    return reach,at


def arch(half, spring, rise, depth, *, bricks=17, key=True):
    """Everything a brick arch needs: soffit, spandrel and a ring of rowlocks standing proud."""
    reach,at = curve_of(half,spring,rise)
    n = lod(12,6,3)
    rect,(width,height) = RECTS["brick"]
    top = spring+rise
    for i in range(n):
        a,b = (reach*(2*k/n-1) for k in (i,i+1))
        p,q = at(a),at(b)
        # The wall between the curve and the flat head of its opening.
        cover([(p.x,p.y),(q.x,q.y),(q.x,top+1e-4),(p.x,top+1e-4)],"brick",start=(-RUN*.31,0),step=9)
    points = [at(reach*(1-2*i/n),0,z) for i in range(n+1) for z in (0,-depth)]
    faces,corners = [],[]
    for i in range(n):
        faces.append((2*i+2,2*i+3,2*i+1,2*i))
        s = [.1+.016*(i+k) for k in (0,1)]
        corners.append((corner(rect,s[1],.06),corner(rect,s[1],.22),corner(rect,s[0],.22),corner(rect,s[0],.06)))
    with bench.shaded(.72):
        bench.surface(points,faces,corners,soft=True)
    count = lod(bricks,1,1)
    tall = .215
    with bench.shaded(.62 if lod.full else .95):                 # the mortar the ring is bedded in
        m = lod(bricks,6,4)
        pts = [at(reach*(2*i/m-1)*1.02,o,.008) for i in range(m+1) for o in (0,tall)]
        spot = joinery.patchwork("brick" if not lod.full else "slag")
        fs = [(2*i,2*i+2,2*i+3,2*i+1) for i in range(m)]
        bench.surface(pts,fs,[tuple(spot(pts[k].x+2,pts[k].y) for k in f) for f in fs])
    if not lod.full:
        if lod.near and key:
            with bench.shaded(1.02):
                slab([(-.085,spring+rise-.02),(.085,spring+rise-.02),(.115,spring+rise+.30),(-.115,spring+rise+.30)],
                     0,.055,"lime",rear=False)
        return
    for i in range(count):
        a,b = (reach*(2*k/count-1) for k in (i,i+1))
        middle = key and i==count//2
        gap = .0042/((half*half+rise*rise)/(2*rise))
        out = tall+(.085 if middle else bench.rng.uniform(-.003,.003))
        z = .058 if middle else .020+bench.rng.uniform(-.003,.003)
        wide = .016 if middle else 0
        loop = [at(a+gap-wide,-.006),at(b-gap+wide,-.006),at(b-gap+wide*2,out),at(a+gap-wide*2,out)]
        tone = 1.0 if middle else bench.rng.uniform(.74,1.12)
        burnt = not middle and bench.rng.random()<.2
        with bench.shaded(*((tone,)*3 if middle else (tone*(.62 if burnt else 1),tone*(.62 if burnt else .96),tone*(.7 if burnt else .94)))):
            slab([(p.x,p.y) for p in loop],0,z,"lime" if middle else "clay",rear=False)


# One brick's face, so a single brick never shows a joint.
# Paving without the half joints at its top and bottom, which would meet as one wide one.
RECTS["walk"] = ((1024,1490,1016,300),(3.52,1.039))
RECTS["clay"] = ((675,152,58,15),(.20,.052))


def opening(half, base, spring, rise, *, cols=3, upper=2, lower=1, skin="paint", reveal=.20):
    """A segmental window in a brick wall, sill to keystone, in a frame at the back of its reveal."""
    arch(half,spring,rise,reveal)
    rect = RECTS["brick"][0]
    with bench.shaded(.80):
        for s in SIDES:
            v0,v1 = base/(COURSE*COURSES),spring/(COURSE*COURSES)
            lo = [(base,min(spring,COURSE*COURSES*(int(v0)+1)))]
            while lo[-1][1]<spring-1e-6:
                lo.append((lo[-1][1],min(spring,lo[-1][1]+COURSE*COURSES)))
            for y0,y1 in lo:
                k = int(y0/(COURSE*COURSES)+1e-6)
                uv = [(0,y0),(1,y0),(1,y1),(0,y1)]
                pts = [Vector((s*half,y,-reveal*u if s<0 else -reveal*(1-u))) for u,y in uv]
                bench.surface(pts,[(0,1,2,3)],
                              [tuple(corner(rect,.2+.031*u,1-(y/(COURSE*COURSES)-k)) for u,y in uv)])
    back = -reveal+.03
    frame = .058
    top = spring
    if not lod.near:
        _distant(half,base,spring,rise,back,skin)
        sill(half*2+.36,base,reveal)
        return
    # Frame: brick mould, meeting rails and a fixed light that fills the head.
    for s in SIDES:
        beam((s*(half-frame/2),base,back+.02),(s*(half-frame/2),top+.03,back+.02),frame,.075,skin,face=Z,bevel=.009,
             ends=None,keep=seen())
    beam((-half+frame,top-.02,back+.022),(half-frame,top-.02,back+.022),.085,.08,skin,face=Z,bevel=.009,ends=None,
         keep=seen())
    reach,at = curve_of(half,spring,rise)
    n = lod(10,5,3)
    head = [at(reach*(1-2*i/n),-.020,back) for i in range(n+1)]
    span = (-half,half,base,spring+rise)
    ring = [Vector((-half+.03,top,back)),Vector((half-.03,top,back))]+[p for p in head if p.y>top+.01]
    glass(ring,[((p.x-span[0])/(span[1]-span[0]),(p.y-span[2])/(span[3]-span[2])) for p in ring])
    if lod.near:
        bent([at(reach*(2*i/n-1),-.030,back+.02) for i in range(n+1)],.07,.060,skin,face=Z,caps=(False,False))
        for a in (-.36,0,.36):
            beam((half*a*.7,top+.02,back+.012),at(a*reach,-.03,back+.012),.022,.026,skin,face=Z,bevel=.006,ends=None,
                 keep=seen())
    middle = base+(top-base)*.50
    inner = half-frame
    sash(-inner,inner,middle-.02,top-.06,back,cols,upper,span,skin=skin)
    sash(-inner,inner,base-.004,middle+.025,back+.020,1 if lower==1 else lower,1,span,skin=skin,foot=.085)
    sill(half*2+.36,base,reveal)


def _distant(half, base, spring, rise, back, skin):
    """The same window from across the valley: one pane with bars laid on it."""
    reach,at = curve_of(half,spring,rise)
    ring = [Vector((-half,base,back)),Vector((half,base,back)),at(reach,0,back),at(0,0,back),at(-reach,0,back)]
    glass(ring,[((p.x+half)/(2*half),(p.y-base)/(spring+rise-base)) for p in ring])
    for a,b,w in (((-half+.05,base),(-half+.05,spring),.13),((half-.05,base),(half-.05,spring),.13),
                  ((-half,spring-.02),(half,spring-.02),.11),((-half,(base+spring)/2),(half,(base+spring)/2),.08),
                  ((-half,base+.05),(half,base+.05),.10)):
        beam((*a,back+.02),(*b,back+.02),w,.03,skin,face=Z,bevel=0,ends=None,keep=(0,))


def sill(width, y, reveal, *, skin="lime"):
    """A sawn stone sill, weathered to throw water, with a drip and a little stain."""
    z = .085
    h = .135
    if not lod.near:
        moulding([(-reveal,0),(z,-.03),(z,-h)],width,skin,at=(0,y,0),ends=False)
        return
    moulding([(-reveal,0.0),(-reveal*.2,-.004),(z-.008,-.026),(z,-.036),(z,-h+.012),(z-.012,-h),(0,-h)],
             width,skin,at=(0,y,0))


def lintelled(half, base, top):
    """A flat-headed sash in a brick wall, under a stone lintel."""
    back = -.15
    with bench.shaded(.80):
        cover([(0,base),(.17,base),(.17,top),(0,top)],"brick",lambda u,v: Vector((-half,v,-u)))
        cover([(0,base),(.17,base),(.17,top),(0,top)],"brick",lambda u,v: Vector((half,v,-.17+u)))
    for s in SIDES:
        beam((s*(half-.025),base,back+.02),(s*(half-.025),top,back+.02),.055,.07,"paint",face=Z,bevel=.009,ends=None,
             keep=seen())
    beam((-half,top-.03,back+.02),(half,top-.03,back+.02),.07,.07,"paint",face=Z,bevel=.009,ends=None,keep=seen())
    middle,inner = (base+top)/2,half-.05
    span = (-half,half,base,top)
    sash(-inner,inner,middle-.02,top-.06,back,3,2,span)
    sash(-inner,inner,base-.004,middle+.025,back+.022,1,1,span,foot=.08)
    sill(half*2+.30,base,.17)
    block((0,top+.125,-.055),(half*2+.42,.25,.24),"lime",bevel=.012,omit=("-z",))


def dentils(length):
    """The head of a brick wall steps out in three courses, with a gap-toothed one between."""
    b = COURSE
    with bench.shaded(.92):
        cover([(-length/2,-2*b),(length/2,-2*b),(length/2,0),(-length/2,0)],"brick",lambda u,v: Vector((u,v,.105)),
              start=(0,2*b),step=1.2)
        with bench.shaded(.5):
            cover([(0,0),(length,0),(length,.105),(0,.105)],"brick",lambda u,v: Vector((u-length/2,-2*b,v)),step=9)
    if not lod.near:
        return
    pitch = .22
    n = round(length/pitch)
    for i in range(n):
        x = -length/2+(i+.5)*length/n
        with bench.shaded(bench.rng.uniform(.72,1.04)):
            block((x,-2*b-.075,.034),(.108,.15,.068),"clay",bevel=.004,omit=("-z","y") if lod.full else ("-z","y","-y"))
    with bench.shaded(.80):
        moulding([(0,-2*b-.15),(.034,-2*b-.15),(.034,-2*b-.15-b),(0,-2*b-.15-b)],length,"clay",ends=False,rings=lod(16,3,1))


def panelled(x0, x1, y0, y1, z, rows, skin="coat"):
    """A framed door leaf: stiles, rails and raised panels. `rows` are (low, high, glazed) shares."""
    w = .105
    deep = .045
    for x in (x0+w/2,x1-w/2):
        beam((x,y0,z),(x,y1,z),w,deep,skin,face=Z,bevel=.006,ends=None,keep=seen())
    height = y1-y0
    edges = [0]+[v for r in rows for v in r[:2]]+[1]
    for a,b in zip(edges[::2],edges[1::2]):
        beam((x0+w,y0+height*(a+b)/2,z),(x1-w,y0+height*(a+b)/2,z),max(.05,height*(b-a)),deep,skin,face=Z,bevel=.006,
             ends=None,keep=seen())
    for a,b,glazed in rows:
        lo,hi = y0+height*a,y0+height*b
        if glazed:
            pane(x0+w,x1-w,lo,hi,z-.012,(x0,x1,y0,y1))
        else:
            m = .05 if lod.full else 0
            block(((x0+x1)/2,(lo+hi)/2,z-.004),(x1-x0-2*w-m,hi-lo-m,.030),skin,bevel=.014,omit=("-z",))
            if m:
                block(((x0+x1)/2,(lo+hi)/2,z-.016),(x1-x0-2*w,hi-lo,.02),skin,bevel=0,omit=("-z","x","-x","y","-y"))


# ---- Small things that several buildings use ---------------------------------------------------

def shade_lamp(drop=.0, arm=0.0):
    """An enamelled barn shade over a bulb. The bulb hangs at the origin."""
    n = lod(16,7,4)
    with bench.shaded(.13,.20,.16):
        lathe([(-.005,.205),(.015,.20),(.055,.15),(.095,.085),(.125,.050),(.19,.044),(.21,.02)] if lod.full else
              [(-.005,.205),(.055,.15),(.125,.050),(.21,.02)] if lod.near else [(-.005,.205),(.18,.03)],n,"enamel",
              caps=(False,lod.full))
    if lod.near:
        lathe([(-.005,.203),(.012,.192),(.050,.142),(.088,.07)][::lod(1,3,1)],n,"enamel",inside=True)
    with bench.lit():
        outer,bench.tint = bench.tint,(.055,1.0,.86)
        lathe([(-.065,0),(-.058,.024),(-.030,.036),(.01,.030),(.05,.018)] if lod.full else [(-.065,0),(-.030,.036),(.05,.018)],
              lod(10,5,3),"bulb",caps=(False,False))
        bench.tint = outer
    if drop and lod.near:
        tube([(0,.2,0),(0,drop,0)],.014,lod(8,4,3),"iron",caps=(False,False))
    if arm and lod.near:                                  # a gooseneck off the wall behind
        with bench.shaded(.35,.42,.38):
            knots = [Vector((0,.2,0))]+arc((0,.2,-arm/2),arm/2,0,pi,lod(9,4,3))[1:]+[Vector((0,.06,-arm))]
            tube(knots,.013,lod(8,4,3),"iron",caps=(False,False))
            block((0,.06,-arm-.004),(.11,.16,.02),"iron",bevel=.006,omit=("-z",))


GLOW = (Vector((0,-.02,0)),None,0,0)


def words(line, height, width, depth, skin="brass", *, size=None):
    """Letters cut from sheet and set off the board behind them. Close up only."""
    import bpy
    from pathlib import Path
    font = Path(__file__).resolve().parents[3]/"node_modules/@fontsource-variable/oswald/files/oswald-latin-wght-normal.woff2"
    curve = bpy.data.curves.new("Line","FONT")
    curve.body,curve.font,curve.size = line,bpy.data.fonts.load(str(font),check_existing=True),1
    curve.resolution_u,curve.extrude,curve.offset = 2,.5,.012
    obj = bpy.data.objects.new("Line",curve)
    bpy.context.scene.collection.objects.link(obj)
    bpy.context.view_layer.update()
    data = obj.to_mesh()
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(data)
    bmesh.ops.remove_doubles(bm,verts=bm.verts,dist=1e-5)
    bmesh.ops.delete(bm,geom=[f for f in bm.faces if f.normal.z<-.9],context="FACES")
    bmesh.ops.dissolve_limit(bm,angle_limit=.01,verts=bm.verts,edges=bm.edges)
    bmesh.ops.triangulate(bm,faces=[f for f in bm.faces if len(f.verts)>4])
    points = [v.co.copy() for v in bm.verts]
    bm.verts.index_update()
    faces = [tuple(v.index for v in f.verts) for f in bm.faces]
    bm.free()
    obj.to_mesh_clear()
    bpy.data.objects.remove(obj)
    bpy.data.curves.remove(curve)
    xs,ys = [p.x for p in points],[p.y for p in points]
    kx,ky = width/(max(xs)-min(xs)),height/(max(ys)-min(ys))
    mx,my = (max(xs)+min(xs))/2,(max(ys)+min(ys))/2
    points = [Vector(((p.x-mx)*kx,(p.y-my)*ky,(p.z+.5)*depth)) for p in points]
    spot = joinery.patchwork(skin)
    bench.surface(points,faces,[tuple(spot(points[i].x+points[i].z,points[i].y) for i in f) for f in faces])
