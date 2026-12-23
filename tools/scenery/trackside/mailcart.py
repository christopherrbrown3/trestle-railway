"""Depot mail cart: planked bed on iron wheels, stake ends, a folded tongue, sacks and a crate.

It stands on its wheels at the origin, long side to the line on +Z, tongue toward +X.
"""
from math import cos, hypot, pi, radians, sin, tau

import numpy as np
from mathutils import Matrix, Vector

from fittings import panel
from joinery import (SIDES, X, Y, Z, beam, bench, block, board, bolt, bounce, corner, fuller, lathe, lod, placard, ring,
                     slab, tube)
from trims import RECTS

SEED = 7
REACH = .34
LONG,WIDE = 2.12,.96
DECK = .80
SILL = .135
UNDER = DECK-.034-SILL
REAR,FORE = (-.67,.310),(.66,.250)          # axle X and wheel radius
TRACK = .385
STEER = radians(9)
PIN = .446                                  # the tongue pin ahead of the fore axle
RACK = 1.245                                # top of the end racks
CRATE = (-.625,-.03,.68,.46,.52)            # x, z, length, height, depth


def sheet(name, a, b, c, d, index=None, uv=((0,1),(1,1),(1,0),(0,0))):
    """One flat face for the levels that spend no more."""
    panel(name,[a,b,c,d],uv,index)


def bed():
    """Boards on a lettered frame, each cut from its own part of the stock."""
    n = lod(6,3,1)
    each = (WIDE-.02)/n
    for i in range(n):
        z = -(WIDE-.02)/2+each*(i+.5)
        a,b = (-LONG/2,LONG/2) if i%2 else (LONG/2,-LONG/2)
        with bench.shaded(bench.rng.uniform(.86,1)):
            beam((a,DECK-.017,z),(b,DECK-.017,z),each-lod(.007,0,0),.034,"bed",face=Y,start=.03,bevel=.004,
                 rings=lod(4,2,2),ends="ends" if lod.full else None,keep=(0,1,2,3) if lod.full else (0,))
    y = DECK-.034-SILL/2
    lo,hi = UNDER+.010,DECK
    for turn in (0,pi):
        with bench.turned(turn):
            if lod.full:
                with bench.at((0,y,WIDE/2-.045)):
                    placard("sill",(LONG,SILL,.045),bevel=.005,edge="green",back=None)
                x = LONG/2-.030
                beam((x,y,WIDE/2-.05),(x,y,-WIDE/2+.05),SILL,.055,"green",face=X,bevel=.005,rings=2,ends=None)
            else:
                x,z = LONG/2-.014,WIDE/2+.0205
                sheet("sill",(-x,lo,z),(x,lo,z),(x,hi,z),(-x,hi,z))
                sheet("green",(x,lo,z),(x,lo,-z),(x,hi,-z),(x,hi,z),uv=((0,1),(.42,1),(.42,0),(0,0)))
    if not lod.full:
        if lod.near:
            x,z = LONG/2,WIDE/2
            sheet("black",(-x,lo,-z),(x,lo,-z),(x,lo,z),(-x,lo,z))
        return
    for x in (-.95,-.36,.24,.95):
        beam((x,y+.012,-WIDE/2+.045),(x,y+.012,WIDE/2-.045),.085,SILL-.03,"green",face=Y,bevel=.004,rings=2,ends=None)
    # Corner straps, and the bolts that hold the cross members.
    for s in SIDES:
        for t in SIDES:
            block((s*(LONG/2-.075),y,t*(WIDE/2+.002)),(.15,.050,.008),"iron",bevel=.002)
            block((s*(LONG/2+.003),y,t*(WIDE/2-.055)),(.008,.050,.115),"iron",bevel=.002)
            for x in (.030,.115):
                bolt((s*(LONG/2-x),y,t*(WIDE/2+.006)),Z*t,.008,washer=False)
        for x in (-.36,.24):
            bolt((x,y+.012,s*(WIDE/2)),Z*s,.0095)


def racks():
    """A slatted rack at each end, and a low rail in stake pockets along the sides."""
    deep = .43
    for s in SIDES:
        x = s*(LONG/2-.055)
        out = x+s*.031
        if lod.near:
            for z in (-deep,deep):
                beam((x,RACK-.035,z),(x,DECK-.02,z),.058,.040,"green",face=X*s,bevel=.005,rings=lod(3,2,2),
                     ends="ends" if lod.full else None,keep=(0,1,2,3) if lod.full else (0,2))
        slats = lod(4,3,1)
        for i in range(slats):
            y = DECK+.075+i*((RACK-DECK-.115)/max(slats-1,1))
            if lod.full and i==slats-1:
                # The top rail is cut to a low arch.
                m = 10
                rect,(w,h) = board("green")
                arch = [(-.47+.94*k/m,.045+.040*sin(pi*k/m)) for k in range(m+1)]
                with bench.at((out,y-.01,0),-Z*s,Y,X*s):
                    slab([(-.47,-.035),(.47,-.035)]+arch[::-1],-.011,.011,"green",
                         face=lambda u,v,r=rect,w=w,h=h: corner(r,(u+.6)/w,min(max(.5+v/h*.8,.02),.98)))
            else:
                y = y if lod.near else DECK+.25
                beam((out,y,-.47),(out,y,.47),lod(.062,.072 if i<2 else .10,.28),.022,"green",face=X*s,bevel=.004,
                     rings=lod(3,2,2),ends="ends" if lod.full else None,
                     keep=(0,1,2,3) if lod.full else (0,2) if lod.near else (0,))
            for z in (-deep,deep):
                bolt((out+s*.011,y,z),X*s,.0062,washer=False)
        if lod.full:
            for z in (-deep,deep):
                block((s*(LONG/2+.008),DECK-.10,z),(.018,.055,.085),"iron",bevel=.003)
    # The rails are thinner than a pixel at the far level.
    for t in SIDES if lod.near else ():
        z = t*(WIDE/2+.014)
        rail = t*(WIDE/2+(-.010 if lod.full else .003))
        a,b = (-LONG/2+.036,DECK+.195,rail),(LONG/2-.036,DECK+.195,rail)
        beam(a,b,.055,.022,"green",face=Z*t,bevel=.004,rings=lod(5,2,2),ends="ends" if lod.full else None,
             keep=(0,1,2,3) if lod.full else (0,2))
        if lod.full:
            for x in (-.52,.52):
                beam((x,DECK+.232,z),(x,DECK-.15,z),.045,.026,"green",face=Z*t,bevel=.004,rings=2,ends="ends")
                block((x,DECK-.095,z+t*.004),(.070,.040,.042),"iron",bevel=.004)
                bolt((x,DECK+.195,z+t*.013),Z*t,.0065,washer=False)
            for x in SIDES:
                bolt((x*(LONG/2-.055),DECK+.195,rail+t*.011),Z*t,.0062,washer=False)


def wheel(x, z, r, out):
    """Forged spokes in two rows between a cast hub and a flat tyre worn bright."""
    w = .046
    with bench.at((x,r,z),X,Z*out,-Y*out):
        # The axle runs along local Y, pointing outboard.
        n = lod(40,14,6)
        if not lod.near:
            face = [Vector((r*sin(tau*i/n),.0,r*cos(tau*i/n))) for i in range(n)]
            rect = RECTS["black"][0]
            bench.surface(face,[tuple(range(n))],[tuple(corner(rect,.5+.3*p.x/r,.5+.3*p.z/r) for p in face)])
            return
        if lod.full:
            bands = [((-w/2,r-.002),(w/2,r-.002),"bar",1),((w/2,r-.002),(w/2,r-.013),"red",0),
                     ((w/2,r-.013),(w*.16,r-.017),"red",0),((w*.16,r-.017),(-w*.16,r-.017),"red",0),
                     ((-w*.16,r-.017),(-w/2,r-.013),"red",0),((-w/2,r-.013),(-w/2,r-.002),"red",0)]
        else:
            # A ridge of two faces stands for tyre and felloe.
            bands = []
            rect,_ = board("red")
            points = [Vector((q*sin(tau*i/n),h,q*cos(tau*i/n))) for h,q in ((w/2,r-.030),(0,r+.015),(-w/2,r-.030)) for i in range(n)]
            faces,corners = [],[]
            for j in range(3):
                m,t0,t1 = (j+1)%3,.1+.4*j,.1+.4*((j+1)%3)
                for i in range(n):
                    k = (i+1)%n
                    s0,s1 = bounce(2*i/n)*.6,bounce(2*(i+1)/n)*.6
                    faces.append((j*n+i,m*n+i,m*n+k,j*n+k))
                    corners.append((corner(rect,s0,t0),corner(rect,s0,t1),corner(rect,s1,t1),corner(rect,s1,t0)))
            bench.surface(points,faces,corners,1.0,soft=True)
        for (h0,r0),(h1,r1),skin,which in bands:
            rect,_ = board(skin,which) if skin=="bar" else board(skin)
            points,faces,corners = [],[],[]
            for i in range(n):
                a = tau*i/n
                points += [Vector((r0*sin(a),h0,r0*cos(a))),Vector((r1*sin(a),h1,r1*cos(a)))]
            for i in range(n):
                j = (i+1)%n
                s0,s1 = bounce(2*i/n)*.6,bounce(2*(i+1)/n)*.6
                faces.append((2*i,2*j,2*j+1,2*i+1))
                corners.append((corner(rect,s0,.1),corner(rect,s1,.1),corner(rect,s1,.9),corner(rect,s0,.9)))
            bench.surface(points,faces,corners,1.0 if skin=="red" else 0.0)
        if lod.full:
            for i in range(14):
                a = tau*(i+.5)/14
                side = 1 if i%2 else -1
                tube([Vector((.026*sin(a),side*.020,.026*cos(a))),Vector(((r-.015)*sin(a),side*.004,(r-.015)*cos(a)))],
                     (.0072,.0056),6,"red",caps=(False,False))
            lathe([(-.045,.020),(-.045,.034),(-.026,.040),(.026,.040),(.050,.030),(.058,.030),(.066,.022),(.070,0)],
                  16,"red",around=1)
        else:
            # Flat bars right across the wheel: eight spokes seen from outside, six from under the cart.
            for way,count in ((1,4),(-1,3)):
                for i in range(count):
                    a = pi*(i+.5)/count
                    d,e = Vector((sin(a),0,cos(a)))*(r-.02),Vector((cos(a),0,-sin(a)))*.0085
                    loop = [-d-e,-d+e,d+e,d-e]
                    panel("red",loop[::way],((.1,.2),(.1,.8),(.3,.8),(.3,.2))[::way])
            panel("red",[Vector((.052*sin(q),.055,.052*cos(q))) for q in (0,pi/2,pi,-pi/2)],
                  ((.1,.2),(.2,.2),(.2,.8),(.1,.8)))


def jack(x, z, r, high, spread, foot):
    """A forged V from the frame down to the axle box."""
    if lod.full:
        for t in SIDES:
            tube([(x+t*spread,high+.010,z),(x+t*(spread-.045),high-.030,z),(x+t*.030,r+.020,z),(x,r+.020,z)],.0125,6,"iron")
            bolt((x+t*spread,high-.004,z),-Y,.010,washer=False)
        block((x,r,z),(.066,.066,.052),"iron",bevel=.010)
    else:
        # Only the side that looks out from under the cart.
        loop = [(x,foot,z),(x+spread,high,z),(x+spread-.05,high,z),(x,foot+.07,z),(x-spread+.05,high,z),(x-spread,high,z)]
        panel("iron",loop[:1]+loop[:0:-1] if z<0 else loop,((.3,.5),(.5,.1),(.45,.1),(.3,.4),(.15,.1),(.1,.1)))


def axle(x, r, out):
    a,b = Vector((x,r,-TRACK-.02)),Vector((x,r,TRACK+.02))
    if lod.full:
        tube([a,b],.017,8,"iron",caps=(False,False))
    else:
        beam(a,b,.036,.030,"iron",face=X*out,bevel=0,rings=2,ends=None,keep=(0,))


def running_gear():
    # Rear axle on forged jacks under the frame.
    x,r = REAR
    for s in SIDES:
        wheel(x,s*TRACK,r,s)
    if lod.near:
        axle(x,r,-1)
        for s in SIDES:
            jack(x,s*(TRACK-.085),r,UNDER,.20,r-.02)
    # The fore axle swings under a turntable. It stands as the porter left it.
    x,r = FORE
    with bench.turned(-STEER,(x,0,0)):
        for s in SIDES:
            wheel(0,s*TRACK,r,s)
        if not lod.near:
            tongue(r)
            return
        axle(0,r,1)
        seat = UNDER-.048
        beam((0,seat-.040,-.31),(0,seat-.040,.31),.080,.085,"green",face=X,bevel=.007,rings=2,
             ends="ends" if lod.full else None,keep=(0,1,2,3) if lod.full else (0,2))
        for s in SIDES:
            jack(0,s*(TRACK-.105),r,seat-.080,.085,r-.02)
        if lod.full:
            # Two rubbing plates, a king pin, and hounds that reach forward to the tongue.
            lathe([(UNDER-.024,.170),(UNDER-.024,.215),(UNDER,.215)],32,"iron",around=2)
            lathe([(seat,.215),(UNDER-.027,.212),(UNDER-.027,.170),(seat,.170)],32,"iron",around=2)
            for i in range(6):
                a = tau*i/6+.3
                block((.193*sin(a),seat+.004,.193*cos(a)),(.034,.022,.034),"iron",bevel=.004)
            tube([(0,seat-.12,0),(0,UNDER,0)],.016,8,"iron")
            bolt((0,seat-.120,0),-Y,.018,washer=False)
            for s in SIDES:
                tube([(-.02,seat-.092,s*.20),(.12,seat-.115,s*.165),(.29,r+.065,s*.085),(PIN,r+.020,s*.040)],.0115,6,"iron")
                tube([(0,r+.012,s*.20),(.22,r+.012,s*.11),(PIN,r+.006,s*.052)],.0105,6,"iron")
            tube([(PIN,r+.012,-.072),(PIN,r+.012,.072)],.013,8,"bar",index=1)
        tongue(r)


def tongue(r):
    """Pinned to the hounds and stood up against the rack, grip on top."""
    foot = Vector((PIN+(.004 if lod.full else .014),r+(.012 if lod.full else 0),0))
    tip = Vector((PIN+.040,1.18,0))
    if lod.full:
        for s in SIDES:
            tube([foot+Z*s*.036,foot.lerp(tip,.30)+Z*s*.030,foot.lerp(tip,.62)+Z*s*.012,foot.lerp(tip,.80)+Z*s*.010],
                 .0095,6,"bar",index=0)
        tube([foot.lerp(tip,.60),tip],.0135,8,"bar",index=1)
        for t in (.62,.78):
            block(foot.lerp(tip,t),(.036,.040,.042),"iron",bevel=.006)
        # A closed loop to pull on.
        up = (tip-foot).normalized()
        ring([tip+up*(.044+.042*cos(q))+Z*(.088*sin(q)) for q in (tau*i/16 for i in range(16))],.0115,"iron",6)
    else:
        beam(foot,tip+Y*(0 if lod.near else .08),.034,.020,"iron",face=X,bevel=0,rings=2,ends=None,keep=(0,2))
        for way in SIDES if lod.near else ():
            loop = [tip-Z*.085-Y*.0,tip+Z*.085-Y*.0,tip+Z*.085+Y*.095,tip-Z*.085+Y*.095]
            panel("iron",loop[::-1] if way>0 else loop,((.1,.1),(.2,.1),(.2,.2),(.1,.2)))


class Heap:
    """The top of everything loaded so far. The next sack settles onto it."""
    CELL = .015

    def __init__(self):
        self.shape = (int(LONG/self.CELL)+20,int(WIDE/self.CELL)+20)
        self.top = np.full(self.shape,DECK)

    def cell(self, x, z):
        return (x/self.CELL+self.shape[0]/2,z/self.CELL+self.shape[1]/2)

    def add(self, points, faces):
        for face in faces:
            for k in range(1,len(face)-1):
                a,b,c = (points[i] for i in (face[0],face[k],face[k+1]))
                (ax,az),(bx,bz),(cx,cz) = (self.cell(p.x,p.z) for p in (a,b,c))
                area = (bx-ax)*(cz-az)-(cx-ax)*(bz-az)
                if abs(area)<1e-9:
                    continue
                x = np.arange(max(int(min(ax,bx,cx)),0),min(int(max(ax,bx,cx))+2,self.shape[0]))
                z = np.arange(max(int(min(az,bz,cz)),0),min(int(max(az,bz,cz))+2,self.shape[1]))
                if not len(x) or not len(z):
                    continue
                gx,gz = np.meshgrid(x,z,indexing="ij")
                u = ((gx-ax)*(cz-az)-(cx-ax)*(gz-az))/area
                v = ((bx-ax)*(gz-az)-(gx-ax)*(bz-az))/area
                inside = (u>=-.02)&(v>=-.02)&(u+v<=1.02)
                y = np.where(inside,a.y+u*(b.y-a.y)+v*(c.y-a.y),0)
                self.top[np.ix_(x,z)] = np.maximum(self.top[np.ix_(x,z)],y)

    def under(self, x, z):
        i,j = self.cell(x,z)
        i,j = min(max(i,0),self.shape[0]-1.001),min(max(j,0),self.shape[1]-1.001)
        a,b = int(i),int(j)
        s,t = i-a,j-b
        q = self.top
        return ((q[a,b]*(1-s)+q[a+1,b]*s)*(1-t)+(q[a,b+1]*(1-s)+q[a+1,b+1]*s)*t)


# Height along a filled sack and half-width there, as shares of its size. The neck is tied at .905.
BODY = ((.0,.60),(.02,.86),(.09,.98),(.24,1.02),(.44,1.0),(.60,.93),(.72,.77),(.81,.52),(.865,.29),(.895,.20),
        (.915,.20),(.945,.30),(.985,.38),(1.0,.36))
PLAIN = ((.0,.86),(.60,.99),(.885,.27),(1.0,.37))
BLUNT = ((.0,.90),(.90,.42))


def sack(name, size, sides, seed, face=0.0, fold=.10, base=True):
    """A filled canvas sack: rings from its base to the gathered neck.

    `size` is height, width and depth; the lettering looks along `face`, measured from
    local +Z toward +X. Letters and parcels push the cloth out in lumps, and pleats run
    down from the cord.
    """
    rng = np.random.default_rng(seed)
    tall,wide,deep = size
    rows = lod(BODY,PLAIN,BLUNT)
    wave = [(rng.integers(2,5),rng.uniform(0,tau),rng.uniform(.8,3.4),rng.uniform(0,tau),rng.uniform(.018,.040))
            for _ in range(7)]
    pleats = rng.integers(8,11)
    rect = RECTS[name][0]
    travel = [.12]
    for (h,r),(k,q) in zip(rows,rows[1:]):
        travel.append(travel[-1]+hypot((k-h)*tall,(q-r)*wide/2))
    points,faces,corners = [],[],[]
    for h,r in rows:
        neck = max(0,min(1,(h-.42)/.40))
        power = 2.7-.7*neck
        for i in range(sides):
            a = tau*(i/sides-.64)+face
            c,s = cos(a),sin(a)
            square = (abs(c)**power+abs(s)**power)**(-1/power)
            lumps = sum(amp*sin(f*a+p)*sin(g*h*pi+o) for f,p,g,o,amp in wave)*(1-neck)*(1 if .02<h<.86 else .3)
            pleat = fold*neck*(1-.45*max(0,(h-.90)/.1))*cos(pleats*a+2.2*sin(a*2)) if lod.full else 0
            k = r*square*(1+lumps+pleat)*(1 if lod.full else 1.02*fuller(sides))
            points.append(Vector((k*wide/2*s,h*tall*(1 if lod.near else 1.04),k*deep/2*c)))
    for j in range(len(rows)-1):
        t0,t1 = (1-.97*travel[m]/travel[-1] for m in (j,j+1))
        for i in range(sides):
            k = (i+1)%sides
            u0,u1 = i/sides,(i+1)/sides
            faces.append((j*sides+i,j*sides+k,(j+1)*sides+k,(j+1)*sides+i))
            corners.append((corner(rect,u0,t0),corner(rect,u1,t0),corner(rect,u1,t1),corner(rect,u0,t1)))
    if base and lod.near:
        # The sewn end. Farther off it takes its colour from the hem, to share the rim's corners.
        ids = list(range(sides))[::-1]
        faces.append(tuple(ids))
        corners.append(tuple(corner(rect,.5+.18*sin(tau*i/sides),.86+.10*cos(tau*i/sides)) if lod.full else
                             corner(rect,i/sides,1-.97*travel[0]/travel[-1]) for i in ids))
    return points,faces,corners


def pressed(points, faces, corners):
    """The faces without the corners that lie on a straight edge once cloth is pressed flat."""
    spot = [Vector(round(c*2048)/2048 for c in p) for p in points]
    kept,uv = [],[]
    for face,uvs in zip(faces,corners):
        loop,i = list(zip(face,uvs)),0
        while len(loop)>2 and i<len(loop):
            a,b,c = (spot[loop[(i+k)%len(loop)][0]] for k in (-1,0,1))
            if (b-a).cross(c-b).length<=1e-4*(c-a).length:
                loop.pop(i)
                i = 0
            else:
                i += 1
        if len(loop)>2:
            kept.append(tuple(k for k,_ in loop))
            uv.append(tuple(t for _,t in loop))
    return kept,uv


def lay(heap, shape, frame, sides, wall=(-LONG/2+.095,LONG/2-.095,-WIDE/2+.005,WIDE/2-.005), tint=1.0):
    """Drop a sack into the cart. Its cloth flattens on whatever lies below and spreads a little."""
    points,faces,corners = shape
    world = [frame @ p for p in points]
    middle = sum(world,Vector())/len(world)
    for p in world:
        rest = heap.under(p.x,p.z)+.003
        if p.y<rest:
            give = rest-p.y
            away = Vector((p.x-middle.x,0,p.z-middle.z))
            if away.length>1e-4:
                away = away.normalized()*min(give*.30,.028)
                p.x += away.x
                p.z += away.z
            p.y = max(rest,heap.under(p.x,p.z)+.003)
        p.x = min(max(p.x,wall[0]),wall[1])
        p.z = min(max(p.z,wall[2]),wall[3])
    with bench.shaded(tint):
        bench.surface(world,*pressed(world,faces,corners),1.0,soft=not lod.full)
    heap.add(world,faces)
    return world


def cord(world, sides, j=9, skin="rope", wire=.0065, turns=2):
    """Turns of cord, or a strap, round ring j of a sack."""
    loop,above = (world[k*sides:k*sides+sides] for k in (j,j+1))
    for i in range(turns):
        row = [p.lerp(q,.2+.6*i) for p,q in zip(loop,above)]
        middle = sum(row,Vector())/sides
        ring([middle+(p-middle)*1.09 for p in row],wire,skin,5)


def place(x, y, z, yaw=0.0, pitch=0.0, roll=0.0):
    return (Matrix.Translation(Vector((x,y,z))) @ Matrix.Rotation(yaw,4,"Y") @ Matrix.Rotation(roll,4,"Z")
            @ Matrix.Rotation(pitch,4,"X"))


def crate():
    """Nailed express box. Its ends and lid are separate boards."""
    x,z,l,h,d = CRATE
    high = h
    if not lod.near:
        h,high = h+.12,h+.17                # the pouch and the papers on its lid
    foot = DECK+(.022 if lod.full else .0)
    with bench.at((x,foot,z)), bench.turned(.035):
        a,b = l/2,d/2
        for turn in (0,pi):
            with bench.turned(turn):
                left,right = (high,h) if turn==0 else (h,high)
                sheet("trunk",(-a,0,b),(a,0,b),(a,right,b),(-a,left,b))
                if not lod.full:
                    # The plain boards beside the stencil.
                    sheet("trunk",(a,0,b),(a,0,-b),(a,right,-b),(a,right,b),uv=((.125,1),(.205,1),(.205,0),(.125,0)))
        if not lod.full:
            sheet("trunk",(-a,high,b),(a,h,b),(a,h,-b),(-a,high,-b),uv=((.125,1),(.205,1),(.205,0),(.125,0)))
            return
        with bench.shaded(1.0,.84,.66):
            each = h/3
            for s in SIDES:
                for i in range(3):
                    with bench.shaded(bench.rng.uniform(.80,1)):
                        beam((s*(a-.008),each*(i+.5),-b),(s*(a-.008),each*(i+.5),b),each-.003,.018,"planks",face=X*s,bevel=.003,
                             rings=2,ends="ends")
                for t in SIDES:
                    beam((s*(a+.009),0,t*(b-.045)),(s*(a+.009),h,t*(b-.045)),.070,.018,"planks",face=X*s,bevel=.003,rings=2)
                    for y in (.07,.23,.39):
                        bolt((s*(a+.018),y,t*(b-.045)),X*s,.0045,washer=False)
                # Skids, and rope beckets to lift by.
                beam((-a+.03,-.011,s*.17),(a-.03,-.011,s*.17),.06,.022,"planks",face=Y,bevel=.003,rings=2)
            each = (d+.012)/4
            for i in range(4):
                zz = -(d+.012)/2+each*(i+.5)
                with bench.shaded(bench.rng.uniform(.80,1)):
                    beam((-a-.006,h+.008,zz),(a+.006,h+.008,zz),each-.003,.018,"planks",face=Y,bevel=.003,rings=2)
        for s in SIDES:
            e = s*(a+.004)
            tube([(e,h*.66,-.10),(e+s*.020,h*.63,-.088),(e+s*.030,h*.50,-.052),(e+s*.032,h*.475,0),(e+s*.030,h*.50,.052),
                  (e+s*.020,h*.63,.088),(e,h*.66,.10)],.0085,6,"rope")


def papers():
    """The evening edition, tied in a bundle on the crate."""
    x,z,l,h,d = CRATE
    with bench.at((x+.13,DECK+h+(.039 if lod.full else 0),z+.10)), bench.turned(.30):
        w,t,e = .36,.115,.26
        def quire(y, tall, omit):
            a,b = w/2,e/2
            faces = {"y":[(-a,y+tall,b),(a,y+tall,b),(a,y+tall,-b),(-a,y+tall,-b)],
                     "z":[(-a,y,b),(a,y,b),(a,y+tall,b),(-a,y+tall,b)],"-z":[(a,y,-b),(-a,y,-b),(-a,y+tall,-b),(a,y+tall,-b)],
                     "x":[(a,y,b),(a,y,-b),(a,y+tall,-b),(a,y+tall,b)],"-x":[(-a,y,-b),(-a,y,b),(-a,y+tall,b),(-a,y+tall,-b)]}
            v = bench.rng.uniform(.02,.60)
            for key,loop in faces.items():
                if key in omit:
                    continue
                share = min(tall/.26*2,.98-v)
                panel("paper",loop,((.01,.98),(.49,.98),(.49,.02),(.01,.02)) if key=="y" else
                      ((.52,v+share),(.98,v+share),(.98,v),(.52,v)))
        if not lod.full:
            quire(0,t,("-z",))
            return
        for i in range(7):
            with bench.turned(bench.rng.uniform(-.05,.05)), bench.shaded(bench.rng.uniform(.86,1)):
                quire(i*t/7,t/7-.0012,())
        for a,b in ((Vector((-w/2-.004,.0,0)),Vector((w/2+.004,.0,0))),(Vector((0,.0,-e/2-.004)),Vector((0,.0,e/2+.004)))):
            up = Y*(t+.003)
            tube([a,a+up,b+up,b],.0034,5,"rope",caps=(False,False))


def load():
    """What the mail train left: four sacks, a locked pouch, an express box and the papers."""
    heap = Heap()
    x,z,l,h,d = CRATE
    crate()
    a,b = l/2+.02,d/2+.01
    lid = [Vector((x+p*a,DECK+h+(.039 if lod.full else .002),z+q*b)) for p,q in ((-1,-1),(-1,1),(1,1),(1,-1))]
    heap.add(lid,[(0,1,2,3)])
    if lod.near:
        papers()
    n = lod(30,8,6)
    side = pi/2
    stack = [
        # Two lie along the bed, necks toward the crate.
        ("canvas",(.80,.46,.35),place(1.00,DECK+.155,.255,roll=side-.02,yaw=.03),radians(38),13,.96),
        ("canvas",(.82,.46,.34),place(.985,DECK+.150,-.245,roll=side+.01,yaw=-.05),radians(105),11,.88),
        # One stands against the crate.
        ("canvas",(.88,.50,.38),place(-.02,DECK-.004,.02,roll=.07,yaw=-.10,pitch=-.03),radians(24),12,1.0),
        # One was thrown on top.
        ("canvas",(.80,.46,.33),place(.96,DECK+.425,.10,roll=side+.05,yaw=.26),radians(62),15,.93),
    ]
    if not lod.near:
        # One heap for the three that lie together.
        stack = [stack[2],("canvas",(.80,.88,.46),place(.99,DECK+.225,.03,roll=side),radians(38),13,.94)]
    for name,size,frame,face,seed,tint in stack:
        # Only a base that shows is worth its corners farther off.
        world = lay(heap,sack(name,size,n,seed,face,base=lod.full or seed in (13,15)),frame,n,tint=tint)
        if lod.full:
            cord(world,n)
    if lod.near:
        # The registered pouch rides on the crate, strapped and locked.
        world = lay(heap,sack("pouch",(.60,.42,.20),n,21,radians(70),fold=.07),
                    place(-.40,DECK+h+(.105 if lod.full else .092),-.145,roll=side+.02,yaw=.10),n)
        if lod.full:
            cord(world,n,9,"leather",.0105,1)


def build():
    bed()
    racks()
    running_gear()
    load()
