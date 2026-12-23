"""Solid parts that carry their own measured UVs.

Prototype metres, +X right, +Y up, +Z toward the track. Every part names the strip
of the sheet it is cut from, so grain runs along a beam, rust runs down a wall and
nothing is stretched to fit. Three levels come from the same drawings: `lod`
chooses the count of sides, rings and fittings.
"""
from contextlib import contextmanager
from math import atan2, ceil, cos, floor, hypot, pi, sin, tau

import numpy as np
from mathutils import Matrix, Vector

from trims import RECTS, SIZE, strips

X, Y, Z = Vector((1,0,0)),Vector((0,1,0)),Vector((0,0,1))
O = Vector((0,0,0))
SIDES = (-1,1)
# Strips that hold several boards. Everything else is one rectangle.
BOARDS = {"timber":4,"planks":3,"bar":2}
# Painted surfaces take a little of each placement's own colour at run time.
PAINTED = {"staves","name","railroad","crossing","post","mast","case","side","green","sill","red",
           "canvas","pouch","trunk","roof"}
# Strips whose long edges meet, for pipe that is seen all the way round.
SEAMLESS = {"mast"}


class Level:
    """Full for close-ups, middle for the platform across the yard, far for the ridge."""
    def select(self, name):
        self.index = ("Full","Mid","Far").index(name)
        self.full = self.index==0
        self.near = self.index<2

    def __call__(self, full, middle, far):
        return (full,middle,far)[self.index]


lod = Level()
lod.select("Full")


class Bench:
    """One piece on its way to one draw call: positions, faces, sheet coordinates and, for each
    point, its tint, whether it takes the placement's own colour and whether it is a lamp."""
    def __init__(self):
        self.clear(1)

    def clear(self, seed):
        self.points,self.tints,self.masks,self.lamps = [],[],[],[]
        self.faces,self.corners,self.soft = [],[],[]
        self.lamp = False
        self.frame = Matrix.Identity(4)
        self.tint = (1.0,1.0,1.0)
        self.rng = np.random.default_rng(seed)

    @contextmanager
    def at(self, origin, right=X, up=Y, out=None):
        outer = self.frame
        out = Vector(right).cross(Vector(up)) if out is None else Vector(out)
        basis = Matrix((Vector(right),Vector(up),out)).transposed().to_4x4()
        basis.translation = Vector(origin)
        self.frame = outer @ basis
        yield
        self.frame = outer

    @contextmanager
    def turned(self, angle, origin=O, axis="Y"):
        outer = self.frame
        self.frame = outer @ Matrix.Translation(Vector(origin)) @ Matrix.Rotation(angle,4,axis)
        yield
        self.frame = outer

    @contextmanager
    def shaded(self, r, g=None, b=None):
        outer = self.tint
        g,b = (r if g is None else g),(r if b is None else b)
        self.tint = (outer[0]*r,outer[1]*g,outer[2]*b)
        yield
        self.tint = outer

    @contextmanager
    def lit(self):
        outer,self.lamp = self.lamp,True
        yield
        self.lamp = outer

    def surface(self, points, faces, corners, mask=0.0, tints=None, soft=False):
        """Add faces to the piece. `tints` gives single points their own shade.

        `soft` faces share one normal at every corner, however sharp the fold. That keeps
        round parts round, and cheap, at the levels that have few sides to spend.
        """
        base = len(self.points)
        self.points.extend(self.frame @ Vector(p) for p in points)
        if tints:
            self.tints.extend(tuple(a*b for a,b in zip(self.tint,t)) for t in tints)
        else:
            self.tints.extend([self.tint]*len(points))
        self.masks.extend([mask>=.5]*len(points))
        self.lamps.extend([self.lamp]*len(points))
        self.faces.extend(tuple(base+i for i in face) for face in faces)
        self.corners.extend(corners)
        self.soft.extend([soft]*len(faces))


bench = Bench()


def board(name, index=None):
    """The rectangle of one strip, and its real length and height."""
    if name in BOARDS:
        options = strips(name,BOARDS[name])
        pick = bench.rng.integers(len(options)) if index is None else index
        return options[pick%len(options)]
    return RECTS[name]


def corner(rect, s, t):
    left,top,w,h = rect
    # A sixteenth of a texel is an exact binary fraction, which packs well.
    return (round((left+s*w)*16)/(16*SIZE),round((top+t*h)*16)/(16*SIZE))


def fuller(sides):
    """How much wider a many-sided ring must be drawn to hold the outline of a true round one."""
    return 1+(1-cos(pi/sides))/2


def bounce(value):
    """Reflect a coordinate that runs off the end of its strip."""
    value = value%2
    return 2-value if value>1 else value


def painted(name):
    return 1.0 if name in PAINTED else 0.0


def beam(a, b, width, depth, skin="timber", *, face=None, start=None, bevel=.014, ends="ends",
         rings=None, wear=.35, faces=None, sag=0.0, cap=(True,True), keep=(0,1,2,3)):
    """A squared length from a to b. `face` is the direction its width-by-length side looks.

    `keep` picks the sides a distant level draws: 0 looks along `face`, 2 looks back.

    The four long sides are cut from different boards. At full detail the arrises are
    planed off unevenly, as weather and boots do it.
    """
    a,b = Vector(a),Vector(b)
    axis = b-a
    length = axis.length
    along = axis/length
    hint = Vector(face) if face is not None else (Z if abs(along.z)<.9 else X)
    out = (hint-along*hint.dot(along)).normalized()
    right = along.cross(out).normalized()
    bevel = min(bevel,width*.24,depth*.24)
    cut = bevel>0 and lod.full
    sides = [board(skin,None if faces is None else faces[i]) for i in range(4)]
    run = sides[0][1][0]
    if start is None:
        start = bench.rng.uniform(0,max(run-length,0))
    count = rings if rings is not None else (max(2,int(length/.55)+1) if cut else 2)
    count = max(2,count if lod.full else 2+(1 if sag else 0))
    w,d = width/2,depth/2
    points,stations = [],[]
    for i in range(count):
        u = i/(count-1)
        lean = O.copy()
        if sag:
            lean = -Y*sag*4*u*(1-u)
        here = a+along*(length*u)+lean
        stations.append(start+length*u)
        outline = []
        for (p,q) in ((-w,d),(w,d),(w,-d),(-w,-d)):
            c = bevel*(1+wear*bench.rng.uniform(-1,1.6)) if cut else 0
            if cut:
                # Counter-clockwise seen from b: arrive along one side, leave along the next.
                sp,sq = (1 if p>0 else -1),(1 if q>0 else -1)
                one,two = (p-sp*c,q),(p,q-sq*c)
                outline += [one,two] if sp*sq>0 else [two,one]
            else:
                outline.append((p,q))
        points += [here+right*p+out*q for p,q in outline]
    n = len(points)//count
    quads,corners = [],[]
    mask = painted(skin)
    for i in range(count-1):
        s0,s1 = (bounce(stations[k]/run) for k in (i,i+1))
        for j in range(n):
            k = (j+1)%n
            if cut:
                # Order: corner pairs. Even edges are chamfers, odd edges are faces.
                chamfer = j%2==0
                side = (j//2-(1 if chamfer else 0))%4
                rect = sides[side][0]
                t0,t1 = (.94,1.0) if chamfer else (.06,.94)
            else:
                if j not in keep:
                    continue
                side = j
                rect,t0,t1 = sides[j][0],0.0,1.0
            if side%2:
                # Every other face is a mirror image, so two never show the same marks side by side.
                t0,t1 = 1-t0,1-t1
            quads.append((i*n+j,(i+1)*n+j,(i+1)*n+k,i*n+k))
            corners.append((corner(rect,s0,t0),corner(rect,s1,t0),corner(rect,s1,t1),corner(rect,s0,t1)))
    bench.surface(points,_outward(points,quads,corners),corners,mask)
    if ends:
        rect,_ = board(ends)
        turn = bench.rng.integers(4)
        for end,want in ((0,cap[0]),(count-1,cap[1])):
            if not want:
                continue
            loop = points[end*n:end*n+n]
            centre = sum(loop,Vector())/n
            uv = []
            for p in loop:
                q = p-centre
                s,t = .5+q.dot(right)/max(width,.001)*.94,.5+q.dot(out)/max(depth,.001)*.94
                for _ in range(turn):
                    s,t = t,1-s
                uv.append(corner(rect,s,t))
            want = -along if end==0 else along
            order = list(range(n))
            if _normal(loop).dot(want)<0:
                order.reverse()
                uv.reverse()
            bench.surface(loop,[tuple(order)],[tuple(uv)])


def _normal(points):
    total = Vector()
    for p,q in zip(points,points[1:]+points[:1]):
        total += Vector(p).cross(Vector(q))
    return total


def _outward(points, faces, corners):
    """Wind the sides of a convex part so they face away from its middle."""
    centre = sum((Vector(p) for p in points),Vector())/len(points)
    out = []
    for index,face in enumerate(faces):
        loop = [Vector(points[i]) for i in face]
        if _normal(loop).dot(sum(loop,Vector())/len(loop)-centre)<0:
            face = tuple(reversed(face))
            corners[index] = tuple(reversed(corners[index]))
        out.append(face)
    return out


def patchwork(name, offset=None):
    """A flat mapper for general plate and castings: metres to a spot on the strip."""
    rect,(width,height) = board(name)
    ox,oy = offset if offset is not None else (bench.rng.uniform(0,.6)*width,bench.rng.uniform(0,.6)*height)
    return lambda u,v: corner(rect,bounce((ox+u)/width),bounce((oy+v)/height))


def cutting(name, a, b):
    """A piece of a strip for one face, 2a by 2b metres about its middle, never across the strip's edge."""
    rect,(width,height) = board(name)
    sx,sy = min(1,width*.98/(2*a)),min(1,height*.98/(2*b))
    x,y = (bench.rng.uniform(half*s,size-half*s) for half,s,size in ((a,sx,width),(b,sy,height)))
    return lambda u,v: corner(rect,(x+u*sx)/width,(y-v*sy)/height)


def block(centre, size, skin="iron", *, bevel=.006, fit=None, omit=(), skins=None):
    """A box with world-aligned sides in the current frame.

    `fit` stretches a named rectangle over the +Z side. `skins` renames single sides
    ("x","-x","y","-y","z","-z"). `omit` leaves out sides nobody can see.
    """
    cx,cy,cz = centre
    w,h,d = (v/2 for v in size)
    c = min(bevel,w*.45,h*.45,d*.45) if lod.full else 0
    table = {"z":(Z,X,Y),"-z":(-Z,-X,Y),"x":(X,-Z,Y),"-x":(-X,Z,Y),"y":(Y,X,-Z),"-y":(-Y,X,Z)}
    half = {0:w,1:h,2:d}
    middle = Vector(centre)

    def extent(axis):
        return half[max(range(3),key=lambda i:abs(axis[i]))]

    points,faces,corners = [],[],[]
    index = {}

    def vertex(p):
        key = tuple(round(v,6) for v in p)
        if key not in index:
            index[key] = len(points)
            points.append(Vector(p))
        return index[key]

    chosen = {}
    for key,(out,right,up) in table.items():
        if key in omit:
            continue
        name = (skins or {}).get(key,skin)
        if fit and key=="z":
            rect = RECTS[fit][0]
            chosen[key] = lambda u,v,r=rect,a=extent(right),b=extent(up): corner(r,.5+u/(2*a),.5-v/(2*b))
        elif (skins or {}).get(key,"").startswith("fit:"):
            rect = RECTS[name[4:]][0]
            chosen[key] = lambda u,v,r=rect,a=extent(right),b=extent(up): corner(r,.5+u/(2*a),.5-v/(2*b))
        else:
            chosen[key] = cutting(name,extent(right),extent(up))
        a,b,e = extent(right),extent(up),extent(out)
        ring = [(-a+c,-b+c),(a-c,-b+c),(a-c,b-c),(-a+c,b-c)]
        faces.append(tuple(vertex(middle+out*e+right*u+up*v) for u,v in ring))
        corners.append(tuple(chosen[key](u,v) for u,v in ring))
    if c:
        names = list(table)
        for i,one in enumerate(names):
            for two in names[i+1:]:
                a,b = table[one][0],table[two][0]
                if a.dot(b)!=0 or one in omit or two in omit:
                    continue
                along = a.cross(b)
                e = extent(along)-c
                loop = []
                for face,other,t in ((a,b,-e),(a,b,e),(b,a,e),(b,a,-e)):
                    loop.append(middle+face*extent(face)+other*(extent(other)-c)+along*t)
                spot = chosen[one]
                right,up = table[one][1],table[one][2]
                uv = [spot((p-middle).dot(right),(p-middle).dot(up)) for p in loop]
                ids = [vertex(p) for p in loop]
                if _normal(loop).dot(a+b)<0:
                    ids.reverse()
                    uv.reverse()
                faces.append(tuple(ids))
                corners.append(tuple(uv))
        for sx in SIDES:
            for sy in SIDES:
                for sz in SIDES:
                    names3 = ("x" if sx>0 else "-x","y" if sy>0 else "-y","z" if sz>0 else "-z")
                    if any(k in omit for k in names3):
                        continue
                    loop = [middle+Vector((sx*w,sy*(h-c),sz*(d-c))),
                            middle+Vector((sx*(w-c),sy*h,sz*(d-c))),
                            middle+Vector((sx*(w-c),sy*(h-c),sz*d))]
                    key = names3[2]
                    right,up = table[key][1],table[key][2]
                    uv = [chosen[key]((p-middle).dot(right),(p-middle).dot(up)) for p in loop]
                    ids = [vertex(p) for p in loop]
                    if _normal(loop).dot(Vector((sx,sy,sz)))<0:
                        ids.reverse()
                        uv.reverse()
                    faces.append(tuple(ids))
                    corners.append(tuple(uv))
    names = set((skins or {}).values()) | {skin,fit or ""}
    bench.surface(points,faces,corners,max(painted(n.replace("fit:","")) for n in names))


def lathe(profile, sides, skin="iron", *, around=None, arc=(0,tau), lengthwise=False, inside=False,
          caps=(False,False), start=0.0, phase=0.0, stretch=None):
    """Turn (height, radius) pairs about the local Y axis.

    `around` is how many times the strip wraps the part; whole wraps meet cleanly and the
    rest reflect. `lengthwise` lays the strip's X along the axis, as pipe and rope want.
    `stretch` fits the profile to the strip's full height instead of using metres.
    """
    rect,(width,height) = board(skin)
    closed = abs(arc[1]-arc[0]-tau)<1e-6
    n = sides+1
    lengths = [0.0]
    for (a,r),(b,q) in zip(profile,profile[1:]):
        lengths.append(lengths[-1]+hypot(b-a,q-r))
    top = lengths[-1] or 1
    mean = max(r for _,r in profile)
    turn = (arc[1]-arc[0])*mean
    if around is None:
        around = max(1,round(turn/(height if lengthwise else width))) if not lengthwise else 1
    points,faces,corners = [],[],[]
    ring = []
    for h,r in profile:
        if r<1e-6:
            ring.append([len(points)]*n)
            points.append(Vector((0,h,0)))
            continue
        ids = []
        for i in range(sides+(0 if closed else 1)):
            a = arc[0]+(arc[1]-arc[0])*i/sides+phase
            ids.append(len(points))
            points.append(Vector((r*sin(a),h,r*cos(a))))
        if closed:
            ids.append(ids[0])
        ring.append(ids)

    def spot(i, j):
        wrap = around*i/sides
        reach = lengths[j]/top if stretch else None
        if lengthwise:
            s = reach if stretch else bounce((start+lengths[j])/width)
            return corner(rect,s,bounce(wrap))
        t = 1-reach if stretch else bounce((start+top-lengths[j])/height)
        return corner(rect,bounce(wrap),t)

    for j in range(len(profile)-1):
        lo,hi = ring[j],ring[j+1]
        for i in range(sides):
            loop = [(lo[i],spot(i,j)),(lo[i+1],spot(i+1,j)),(hi[i+1],spot(i+1,j+1)),(hi[i],spot(i,j+1))]
            if lo[i]==lo[i+1]:
                loop = [((lo[i]),spot(i+.5,j)),loop[2],loop[3]]
            elif hi[i]==hi[i+1]:
                loop = [loop[0],loop[1],(hi[i],spot(i+.5,j+1))]
            if inside:
                loop.reverse()
            faces.append(tuple(p for p,_ in loop))
            corners.append(tuple(q for _,q in loop))
    for (h,r),ids,want,up in ((profile[0],ring[0],caps[0],-1),(profile[-1],ring[-1],caps[1],1)):
        if not want or r<1e-6:
            continue
        spot_ = patchwork("iron" if skin in ("mast","rope","bar") else skin)
        loop = ids[:-1] if closed else ids
        if up<0:
            loop = loop[::-1]
        faces.append(tuple(loop))
        corners.append(tuple(spot_(points[k].x+r,points[k].z+r) for k in loop))
    bench.surface(points,faces,corners,painted(skin))


def tube(knots, radius, sides, skin="bar", *, start=None, index=None, caps=(True,True), wrap=1.0):
    """A round bar, pipe or rope through the knots, mitred at the bends."""
    knots = [Vector(p) for p in knots]
    rect,(width,_) = board(skin,index)
    axes = [(b-a).normalized() for a,b in zip(knots,knots[1:])]
    side = (Y if abs(axes[0].y)<.85 else Z).cross(axes[0]).normalized()
    points,faces,corners = [],[],[]
    travel = bench.rng.uniform(0,.4)*width if start is None else start
    station = []
    for j,p in enumerate(knots):
        # Cut each run square to the bend, so the pipe keeps its thickness round the corner.
        before,after = axes[max(j-1,0)],axes[min(j,len(axes)-1)]
        cut = (before+after).normalized()
        lean = max(before.dot(cut),.5)
        across,up = (v-before*(v.dot(cut)/lean) for v in (side,before.cross(side)))
        r = radius[j] if isinstance(radius,(tuple,list)) else radius
        points += [p+r*(across*cos(i*tau/sides)+up*sin(i*tau/sides)) for i in range(sides)]
        side = (across-after*across.dot(after)).normalized()
        if j:
            travel += (p-knots[j-1]).length
        station.append(bounce(travel/width))
    # Pipe paint closes on itself. Other strips are mirrored halfway round.
    whole = skin in SEAMLESS and lod.full and sides>=8
    for j in range(len(knots)-1):
        for i in range(sides):
            k = (i+1)%sides
            t0,t1 = ((i/sides,(i+1)/sides) if whole else
                     (bounce(wrap*i/sides*2)*.9+.05,bounce(wrap*(i+1)/sides*2)*.9+.05))
            faces.append((j*sides+i,j*sides+k,(j+1)*sides+k,(j+1)*sides+i))
            corners.append((corner(rect,station[j],t0),corner(rect,station[j],t1),
                            corner(rect,station[j+1],t1),corner(rect,station[j+1],t0)))
    for want,first,sign in ((caps[0],0,-1),(caps[1],(len(knots)-1)*sides,1)):
        if want and sides>4:
            loop = list(range(first,first+sides))
            if sign<0:
                loop.reverse()
            faces.append(tuple(loop))
            corners.append(tuple(corner(rect,station[0 if sign<0 else -1],.5) for _ in loop))
    bench.surface(points,faces,corners,painted(skin))


def slab(outline, back, front, skin="iron", *, face=None, edge=None, rear=True):
    """An outline in the local XY plane given thickness along Z. `face` maps its front."""
    n = len(outline)
    area = sum(a*d-b*c for (a,b),(c,d) in zip(outline,outline[1:]+outline[:1]))
    if area<0:
        outline = outline[::-1]
    points = [Vector((x,y,z)) for z in (back,front) for x,y in outline]
    spot = face or patchwork(skin)
    rim = patchwork(edge or skin)
    faces = [tuple(range(n,2*n))]
    corners = [tuple(spot(x,-y) for x,y in outline)]
    if rear:
        faces.append(tuple(reversed(range(n))))
        corners.append(tuple(spot(-x,-y) for x,y in reversed(outline)))
    bench.surface(points,faces,corners,painted(skin))
    walls,uv,travel = [],[],0.0
    for i in range(n):
        j = (i+1)%n
        step = hypot(outline[j][0]-outline[i][0],outline[j][1]-outline[i][1])
        walls.append((i,j,n+j,n+i))
        uv.append((rim(travel,0),rim(travel+step,0),rim(travel+step,front-back),rim(travel,front-back)))
        travel += step
    bench.surface(points,walls,uv,painted(edge or skin))


def placard(name, size, *, span=(0,1), bevel=.004, edge="post", back="post", at=(0,0)):
    """A board or plate in the local XY plane, its front mapped to part of a named rectangle."""
    w,h,d = size
    x0,y0 = at
    c = min(bevel,d*.4) if lod.full else 0
    rect = RECTS[name][0]

    def front(x, y):
        return corner(rect,span[0]+(span[1]-span[0])*(.5+x/w),.5-y/h)

    def loop(x, y, z):
        return [Vector((x0-x,y0-y,z)),Vector((x0+x,y0-y,z)),Vector((x0+x,y0+y,z)),Vector((x0-x,y0+y,z))]

    a,b = w/2,h/2
    face = loop(a-c,b-c,d)
    points,faces,corners = list(face),[(0,1,2,3)],[tuple(front(p.x-x0,p.y-y0) for p in face)]
    if c:
        points += loop(a,b,d-c)
        for i in range(4):
            j = (i+1)%4
            faces.append((4+i,4+j,j,i))
            corners.append(tuple(front(points[k].x-x0,points[k].y-y0) for k in (4+i,4+j,j,i)))
    bench.surface(points,faces,corners,painted(name))
    spot,flat = board(edge,1)
    points = loop(a,b,d-c)+loop(a,b,0)
    faces,corners = [],[]
    for i in range(4):
        j = (i+1)%4
        faces.append((4+i,4+j,j,i))
        reach = (points[j]-points[i]).length/flat[0]
        faces_s = bench.rng.uniform(.02,max(.03,.70-reach))
        corners.append(tuple(corner(spot,faces_s+s*reach,t) for s,t in ((0,.36),(1,.36),(1,.24),(0,.24))))
    bench.surface(points,faces,corners,painted(edge))
    if back:
        spot,flat = board(back,2)
        loop_ = loop(a,b,0)[::-1]
        s0 = bench.rng.uniform(.02,max(.03,.70-w/flat[0]))
        bench.surface(loop_,[(0,1,2,3)],[tuple(corner(spot,s0+(p.x-x0+a)/flat[0],.08+.84*(.5-(p.y-y0)/h))
                                               for p in loop_)],painted(back))


def bolt(p, out, radius=.018, *, washer=True, skin="iron", square=False):
    """Hex or square head on a cast cone washer. Only full detail spends triangles on these."""
    if not lod.full:
        return
    out = Vector(out).normalized()
    right = (Y if abs(out.y)<.85 else X).cross(out).normalized()
    n = 4 if square else 6
    turn = bench.rng.uniform(0,1)
    spot = patchwork(skin)
    foot = .007 if washer else 0
    rows = ([(radius*2.1,0,8)] if washer else [])+[(radius,foot,n),(radius,foot+radius*.72,n)]
    points,faces,corners = [],[],[]
    def round_(r, z, sides, phase):
        base = len(points)
        points.extend(Vector((r*cos(i*tau/sides+phase),r*sin(i*tau/sides+phase),z)) for i in range(sides))
        return list(range(base,base+sides))
    def face(ids):
        faces.append(tuple(ids))
        corners.append(tuple(spot(points[i].x+points[i].z+.05,points[i].y+.05) for i in ids))
    if washer:
        rim = round_(radius*2.1,0,8,.39)
        top = round_(radius*1.25,foot,8,.39)
        for i in range(8):
            face((rim[i],rim[(i+1)%8],top[(i+1)%8],top[i]))
        face(top)
    low = round_(radius,foot,n,turn)
    high = round_(radius,foot+radius*.72,n,turn)
    for i in range(n):
        face((low[i],low[(i+1)%n],high[(i+1)%n],high[i]))
    face(high)
    # The threaded end stands a little proud of the nut.
    low = round_(radius*.52,foot+radius*.72,5,turn)
    high = round_(radius*.46,foot+radius*1.10,5,turn)
    for i in range(5):
        face((low[i],low[(i+1)%5],high[(i+1)%5],high[i]))
    face(high)
    with bench.at(p,right,out.cross(right),out):
        bench.surface(points,faces,corners,painted(skin))


def link_chain(a, b, pitch=.062, wire=.0075, dip=.0):
    """Real links between two points at full detail, a lined rod at the others."""
    a,b = Vector(a),Vector(b)
    if not lod.full:
        tube([a,b] if not dip else [a,(a+b)/2-Y*dip,b],wire*lod(1,1.9,2.2),lod(6,4,3),"chain",
             caps=(False,False))
        return
    count = max(2,int(round((b-a).length/pitch)))
    along = (b-a).normalized()
    side = (Y if abs(along.y)<.85 else Z).cross(along).normalized()
    other = along.cross(side)
    for i in range(count):
        t = (i+.5)/count
        p = a.lerp(b,t)-Y*dip*4*t*(1-t)
        wide = side if i%2 else other
        # A stadium loop: two straight sides closed by half circles.
        loop = []
        for k in range(6):
            angle = k*tau/6
            loop.append(p+along*(cos(angle)*pitch*.34+(1 if cos(angle)>0 else -1)*pitch*.22)
                        +wide*sin(angle)*pitch*.30)
        ring(loop,wire)


def ring(loop, wire, skin="iron", sides=3):
    """A closed wire through the loop."""
    n = len(loop)
    centre = sum(loop,Vector())/n
    points,faces,corners = [],[],[]
    spot = patchwork(skin)
    for i,p in enumerate(loop):
        axis = (loop[(i+1)%n]-loop[i-1]).normalized()
        out = (p-centre)
        out = (out-axis*out.dot(axis)).normalized()
        up = axis.cross(out)
        points += [p+wire*(out*cos(k*tau/sides)+up*sin(k*tau/sides)) for k in range(sides)]
    for i in range(n):
        j = (i+1)%n
        for k in range(sides):
            m = (k+1)%sides
            faces.append((i*sides+k,i*sides+m,j*sides+m,j*sides+k))
            u,v = i*.02,k*.01
            corners.append((spot(u,v),spot(u,v+.01),spot(u+.02,v+.01),spot(u+.02,v)))
    bench.surface(points,faces,corners)
