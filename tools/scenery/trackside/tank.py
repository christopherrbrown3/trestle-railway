"""Wooden water tank on a timber frame, with a counterweighted spout over the near track.

The origin is the middle of the footprint at ground level and +Z faces the line. The
tub sits a little behind the origin so the raised spout stays inside the footprint.
"""
from math import asin, atan2, cos, hypot, pi, radians, sin, sqrt, tau

from fittings import (cask, disc, gooseneck, handwheel, panel, pier, shaded_lamp, sheave, turnbuckle)
from joinery import (O, SIDES, X, Y, Z, beam, bench, block, bolt, bounce, corner, fuller, lathe, link_chain, lod, placard,
                     ring, slab, tube)
from mathutils import Vector
import numpy as np
from trims import HOOPS, NAME, RECTS, STAVES, WALL

SEED = 1904
REACH = 1.25
C = -.60                                    # the axis of the tub
TOP = .38                                   # footings
CAP,JOIST,FLOOR = 4.62,4.96,5.26
FOOT = 5.18                                 # staves hang past the floor and touch nothing
EAVE,PEAK = 9.46,11.22
WIDE = 3.36                                 # radius at the eave
SPOUT = 3.54
RAISED = radians(57.5)
HINGE = Vector((0,FOOT+.44,C+3.32))
LADDER = radians(104)
LIP = .07                                   # staves run up behind the rafters
LAMP = ((1.05,3.88,C+2.35+.77),(0,-1,0),7.0)  # position, aim and reach of the work light
MARKERS = {"TankLamp":LAMP[:2]}             # where the game lights a bulb after dark, and its aim
ROWS = ((-2.35,(-.95,.95)),(-.85,(-2.6,-.9,.9,2.6)),(.85,(-2.6,-.9,.9,2.6)),(2.35,(-.95,.95)))
POST = .30


def radius(h):
    """The tub narrows toward the top, so hoops driven down grip it."""
    return 3.03-.09*h/WALL


def frame():
    turn = 0
    for z,xs in ROWS:
        z += C
        half = 2.86 if len(xs)==4 else 1.74
        beam((-half,(CAP+JOIST)/2,z),(half,(CAP+JOIST)/2,z),JOIST-CAP,.30,face=Z,bevel=.018,rings=lod(8,2,2))
        for x in xs:
            pier(x,z,TOP,.30,.235)
            if lod.full:
                block((x,TOP+.010,z),(.37,.024,.37),"iron",bevel=.004,omit=("-y",))
            beam((x,CAP,z),(x,TOP+.02,z),POST,POST,start=6.77-CAP+TOP,face=Z,bevel=.016,ends=None,
                 faces=[(turn+i)%4 for i in range(4)],rings=lod(6,2,2))
            turn += 1
            for s in SIDES:
                # Drift straps tie each post to its cap.
                if lod.full:
                    block((x+s*.02,CAP+.02,z+s*(POST/2+.004)),(.065,.52,.010),"iron",bevel=.003,
                          omit=("z",) if s<0 else ("-z",))
                for y in (CAP-.17,CAP+.20):
                    bolt((x+s*.02,y,z+s*(POST/2+.009)),Z*s,.017)


def brace(a, b, side, out):
    """A sway plank bolted to one face of two posts, running a little past them."""
    a,b = Vector(a),Vector(b)
    along = (b-a).normalized()
    off = out*side*(POST/2+.036)
    beam(a-along*.17+off,b+along*.17+off,.20,.070,face=out*side,bevel=.010,rings=lod(5,2,2),
         ends="ends" if lod.full else None,keep=(0,1,2,3) if lod.near else (0,2))
    for p in (a,b):
        for s in SIDES:
            bolt(p+off+out*side*.036+along*s*.05,out*side,.017)


def bracing():
    low,high = .82,4.26
    for z,xs in ROWS:
        z += C
        bays = ((xs[0],xs[1]),(xs[2],xs[3])) if len(xs)==4 else (xs,)
        for a,b in bays:
            brace((a,low,z),(b,high,z),1,Z)
            brace((b,low,z),(a,high,z),-1,Z)
            if lod.near:
                block(((a+b)/2,(low+high)/2,z),(.16,.20,POST),"timber",bevel=.008,omit=("z","-z"))
            for s in SIDES:
                bolt(((a+b)/2,(low+high)/2,z+s*(POST/2+.072)),Z*s,.019)
    for s in SIDES:
        x = .925*s
        for a,b in ((-2.35,-.85),(.85,2.35)):
            brace((x,low,C+a),(x,high,C+b),s,X)
            brace((x,low,C+b),(x,high,C+a),-s,X)
        x = 2.6*s
        brace((x,low,C-.85),(x,high,C+.85),s,X)
        brace((x,low,C+.85),(x,high,C-.85),-s,X)
        if lod.near:
            for t in SIDES:
                turnbuckle((.70*s,.78,C+.85*t),(.70*s,4.30,C-.85*t))


def deck():
    """Joists on the caps, the floor they carry and the open foot of the staves."""
    r = radius(0)-.115
    for i in range(lod(14,14,7)):
        x = (i-6.5)*.42 if lod.near else (i-3)*.86
        half = sqrt(r*r-x*x)
        beam((x,(JOIST+FLOOR)/2,C-half),(x,(JOIST+FLOOR)/2,C+half),lod(.105,.105,.16),FLOOR-JOIST,face=Y,bevel=.009,
             rings=lod(6,2,2),ends="ends" if lod.near else None,keep=(1,2,3))
    inner = radius(0)-.07
    rows = lod(14,7,3)
    deep = 2*inner/rows
    with bench.shaded(.8):
        for i in range(rows):
            z0,z1 = -inner+i*deep,-inner+(i+1)*deep
            h0,h1 = (sqrt(max(inner*inner-z*z,0)) for z in (z0,z1))
            k = bench.rng.integers(3)
            for s in SIDES:
                a,b = (0,h1),(0,h0)
                points = [(0,FLOOR,C+z0),(s*h0,FLOOR,C+z0),(s*h1,FLOOR,C+z1),(0,FLOOR,C+z1)]
                uv = [(0,0),(h0/3.4,0),(h1/3.4,1),(0,1)]
                if h0<1e-6:
                    points,uv = points[:1]+points[2:],uv[:1]+uv[2:]
                elif h1<1e-6:
                    points,uv = points[:3],uv[:3]
                if s<0:
                    points,uv = points[::-1],uv[::-1]
                panel("planks",points,uv)


def tub():
    """The wall: at full detail every stave is its own flat board with its own shade."""
    n = lod(STAVES*6,36,18)
    per = n//6
    top = WALL+LIP
    heights = [0,.30,1.24,2.33,NAME[0],NAME[1],WALL-.40,top] if lod.full else [0,NAME[0],NAME[1],top]
    staves,name = RECTS["staves"][0],RECTS["name"][0]
    points,faces,corners,tints = [],[],[],[]
    ledge = bench.rng.normal(0,.0016,n)
    shade_ = np.clip(bench.rng.normal(.90,.075,n),.70,1)
    warm = bench.rng.normal(0,.035,n)
    # Some joints weep. Their staves stay dark up to the water line behind them.
    damp = np.where(bench.rng.random(n)<.22,bench.rng.uniform(.18,.48,n),bench.rng.uniform(0,.10,n))
    damp = np.maximum(damp,.8*np.roll(damp,1)*(bench.rng.random(n)<.6))
    climb = bench.rng.uniform(.8,3.2,n)

    def spot(kind, i, edge, h):
        # Every other sector is a mirror image, so joints always meet joints.
        sector,step = divmod(i,per)
        u = (step+edge)/per
        if kind=="name":
            return corner(name,(sector%2+u)/2,1-(h-NAME[0])/(NAME[1]-NAME[0]))
        return corner(staves,1-u if sector%2 else u,1-h/top)

    if not lod.full:
        for h in heights:
            points += [Vector((radius(h)*sin(tau*i/n),h,radius(h)*cos(tau*i/n))) for i in range(n)]
    m = len(heights)
    for i in range(n):
        # The name faces both ways along the line. The side nobody approaches stays plain.
        lettered = i//per not in (2,3)
        base = len(points)
        if lod.full:
            for h in heights:
                r = radius(h)+ledge[i]
                points += [Vector((r*sin(q),h,r*cos(q))) for q in (tau*i/n,tau*(i+1)/n)]
            for h in heights:
                v = shade_[i]*(1-damp[i]*max(0,1-h/climb[i])**.6)
                tints += [(v,v*(1-warm[i]),v*(1-1.6*warm[i]))]*2
        for j in range(m-1):
            kind = "name" if lettered and heights[j]==NAME[0] else "staves"
            if lod.full:
                faces.append((base+2*j,base+2*j+1,base+2*j+3,base+2*j+2))
            else:
                k = (i+1)%n
                faces.append((j*n+i,j*n+k,(j+1)*n+k,(j+1)*n+i))
            corners.append(tuple(spot(kind,i,e,h) for e,h in
                                 ((0,heights[j]),(1,heights[j]),(1,heights[j+1]),(0,heights[j+1]))))
    with bench.at((0,FOOT,C)):
        bench.surface(points,faces,corners,1.0,tints or None)
        r = radius(0)
        lathe([(.10,r-.072),(0,r-.072),(0,r)] if lod.full else [(.09,r-.072),(0,r)],lod(144,36,18),"staves",around=6,start=3.9)
        if lod.near:
            # The floor is cut from straight boards. A round rim above it closes the corners they leave.
            with bench.shaded(.45):
                lathe([(FLOOR-FOOT+.006,r-.60),(FLOOR-FOOT+.006,r-.016)],lod(48,18,0),"planks",around=6)
        if lod.full:
            # Joints between the boards open onto darkness, not onto the sky.
            with bench.shaded(.3):
                lathe([(.02,r-.014),(top,radius(top)-.014)],48,"black",around=4)


def hoops():
    n = lod(72,36,18)
    for k,h in enumerate(HOOPS):
        wide = .040 if h<2 else .034
        thick = lod(.013,.013,.020)
        r = radius(h)
        with bench.at((0,FOOT+h,C)):
            strap = RECTS["bar"][0]
            points,faces,corners = [],[],[]
            section = [(-wide,r-.002),(-wide,r+thick),(wide,r+thick),(wide,r-.002)]
            tall = (0,.10,.42,.46)
            if not lod.full:
                section = [(-wide,r+thick),(wide,r+thick)]
                tall = (.03,.43)
            for i in range(n):
                a = tau*i/n
                points += [Vector((q*sin(a),y,q*cos(a))) for y,q in section]
            m = len(section)
            turns = 6
            for i in range(n):
                j = (i+1)%n
                s0,s1 = bounce(turns*i/n+.13*k),bounce(turns*(i+1)/n+.13*k)
                for q in range(m-1):
                    faces.append((i*m+q,j*m+q,j*m+q+1,i*m+q+1))
                    corners.append((corner(strap,s0,tall[q]),corner(strap,s1,tall[q]),
                                    corner(strap,s1,tall[q+1]),corner(strap,s0,tall[q+1])))
            bench.surface(points,faces,corners)
            # Draw bolts pull each hoop tight. They are staggered so no stave takes two.
            count = lod(3,1,0)
            for i in range(count):
                angle = tau*i/count+.42+.31*(k%3)+.07*(k%2)
                with bench.turned(angle):
                    if lod.full:
                        for s in SIDES:
                            with bench.at((s*.066,0,r+thick)):
                                block((0,0,.022),(.046,wide*2.1,.052),"iron",bevel=.007,omit=("-z",))
                        tube([(-.135,0,r+thick+.026),(.135,0,r+thick+.026)],.0125,6,"bar",index=1)
                    else:
                        block((0,0,r+thick+.02),(.20,wide*1.8,.05),"iron",omit=("-z","y","-y"))


def roof():
    """Cedar shingles in true courses. The butts of the last one make a ragged eave."""
    rise,run = PEAK-EAVE,WIDE
    slope = hypot(rise,run)
    down = Vector((run/slope,-rise/slope))
    out = Vector((rise/slope,run/slope))
    rect,(_,length) = RECTS["roof"]
    n = lod(36,24,12)
    swell = 1 if lod.full else fuller(n)

    def at(s, lift, a):
        r = (down.x*s+out.x*lift)*swell
        return Vector((r*sin(a),PEAK+down.y*s+out.y*lift,r*cos(a)))

    def cone(s0, lift0, s1, lift1, sides, uv0=None, uv1=None, phase=0.0):
        uv0,uv1 = (s0 if uv0 is None else uv0),(s1 if uv1 is None else uv1)
        points,faces,corners = [],[],[]
        for i in range(sides):
            a = tau*i/sides+phase
            points += [at(s1,lift1,a),at(s0,lift0,a)]
        for i in range(sides):
            j = (i+1)%sides
            u0,u1 = bounce(6*i/sides),bounce(6*(i+1)/sides)
            if not s0:
                # The peak is one point.
                faces.append((2*i,2*j,1))
                corners.append((corner(rect,u0,uv1/length),corner(rect,u1,uv1/length),corner(rect,.5,0)))
                continue
            faces.append((2*i,2*j,2*j+1,2*i+1))
            corners.append((corner(rect,u0,uv1/length),corner(rect,u1,uv1/length),
                            corner(rect,u1,uv0/length),corner(rect,u0,uv0/length)))
        bench.surface(points,faces,corners,1.0)

    with bench.at((0,0,C)):
        step = .139
        if lod.full:
            count = int(slope/step)
            # The top courses are out of sight from the ground, so their relief is left to the sheet.
            cone(step,.010,9*step,.010,n)
            for c in range(9,count-1):
                s0,s1 = c*step,(c+1)*step
                cone(s0,.004,s1,.021,n)
                cone(s1,.021,s1+.001,.004,n,uv0=s1-.004,uv1=s1)
            # The last course is laid shingle by shingle.
            s0,s1 = (count-1)*step,slope
            total = 150
            edges = [tau*i/total+bench.rng.uniform(-.006,.006) for i in range(total)]
            for i in range(total):
                a,b = edges[i]+.0012,(edges[i+1] if i+1<total else edges[0]+tau)-.0012
                butt = s1+bench.rng.uniform(-.014,.012)
                lift = .022+bench.rng.uniform(-.004,.006)
                u = bench.rng.uniform(.02,.93)
                w = .04
                top = [at(butt,lift,a),at(butt,lift,b),at(s0,.004,b),at(s0,.004,a)]
                under = [at(butt,lift-.022,a),at(butt,lift-.022,b),at(s0,-.003,b),at(s0,-.003,a)]
                uv = [(u,.985),(u+w,.985),(u+w,.955),(u,.955)]
                panel("roof",top,uv)
                panel("planks",[under[0],under[1],top[1],top[0]],((.2,.10),(.23,.10),(.23,.14),(.2,.14)))
                panel("planks",under[::-1],((.4,.1),(.45,.1),(.45,.25),(.4,.25)))
        else:
            cone(.0,.0,slope*.5,.012,n)
            cone(slope*.5,.012,slope,.012,n)
        # Boards below the shingles, and the rafters that carry them past the wall.
        sides = lod(48,24,12)
        inner = 2.80
        s0 = inner/down.x
        points,faces,corners = [],[],[]
        for i in range(sides):
            a = tau*i/sides
            points += [at(slope+(.004 if lod.full else 0),-.004 if lod.full else .0,a),at(s0,-.022,a)]
        plank = RECTS["planks"][0]
        for i in range(sides):
            j = (i+1)%sides
            faces.append((2*i+1,2*j+1,2*j,2*i))
            u = (i*.137)%.8
            corners.append((corner(plank,u,.02),corner(plank,u+.12,.02),corner(plank,u+.12,.86),corner(plank,u,.86)))
        with bench.shaded(.78):
            bench.surface(points,faces,corners)
        if lod.near:
            for i in range(24):
                with bench.turned(tau*(i+.5)/24):
                    a,b = at(s0,-.085,0),at(slope-.07,-.085,0)
                    beam(a,b,.062,.125,face=(0,out.y,out.x),bevel=.006,rings=2,ends="ends" if lod.full else None,
                         cap=(False,True),keep=(1,2,3))
        # Cap and finial.
        with bench.at((0,PEAK,0)):
            if lod.near:
                lathe([(-.150,.285),(-.140,.292),(.020,.075),(.055,.062)],lod(18,8,6),"case",around=1)
                lathe([(.02,.060),(.11,.052),(.13,.088),(.155,.088),(.175,.045),(.215,.068),(.275,.112),(.335,.106),
                       (.385,.058),(.41,.030),(.47,.022),(.56,.0)] if lod.full else
                      [(.02,.062),(.17,.05),(.27,.112),(.36,.07),(.56,0)],lod(16,7,5),"post",around=1,lengthwise=True)
            else:
                lathe([(-.10,.24),(.18,.05),(.29,.10),(.56,0)],5,"post",around=1,lengthwise=True)
        # Hatch above the ladder.
        with bench.turned(LADDER):
            p = at(1.42,.02,0)
            with bench.at(p,X,(0,-down.y,-down.x),(0,out.y,out.x)):
                block((0,0,.06),(.66,.64,.14),"planks",bevel=.008,omit=("-z",))
                if lod.near:
                    block((0,-.01,.145),(.74,.72,.035),"roof",bevel=.006,omit=("-z",),skins={"z":"planks"})
                if lod.full:
                    for s in SIDES:
                        block((s*.2,.33,.166),(.05,.16,.010),"iron",bevel=.002,omit=("-z",))
                    ring([Vector((.05*sin(q),-.24+.03*cos(q),.175)) for q in (tau*i/8 for i in range(8))],.006)


def spout():
    """Riveted pipe hung on the outlet, held up by two weights."""
    # Outlet: a saddle on the staves, a nozzle and the hinge straps.
    wall = C+radius(.44)
    with bench.at((0,HINGE.y,wall),X,Z):
        lathe([(-.03,.30),(.032,.30),(.040,.29),(.040,.19),(.075,.165),(.30,.150)] if lod.full else
              [(-.03,.30),(.040,.29),(.05,.17),(.30,.15)],lod(24,10,6),"black",around=1)
    for i in range(8):
        a = tau*(i+.5)/8
        bolt((.245*cos(a),HINGE.y+.245*sin(a),wall+.040),Z,.018)
    along = Vector((0,sin(RAISED),cos(RAISED)))
    with bench.at(HINGE,X,along):
        L = SPOUT
        n = lod(24,12,7)
        skin = [(-.17,.232),(-.02,.232),(.05,.222),(.17,.168),(.9,.160),(1.75,.155),(2.6,.151),(L-.30,.150),(L-.10,.162),(L,.186)]
        if not lod.full:
            skin = [(-.17,.232),(.03,.226),(.17,.166),(L-.28,.150),(L,.198)] if lod.near else [(-.17,.23),(.17,.165),(L,.19)]
        lathe(skin,n,"spout",around=1,lengthwise=True,phase=pi)
        if lod.near:
            lathe([(L,.186),(L-.012,.176),(L-.30,.140),(L-1.1,.138)] if lod.full else [(L,.198),(L-.5,.13)],n,"black",around=1)
            disc("black",0,0,L-(1.05 if lod.full else .5),.138,n)
            lathe([(-.17,.215),(-.17,.232)],n,"black",around=1)
        else:
            disc("black",0,0,L,.19,n)
        for h,r in ((.10,.205),(.86,.161),(1.64,.156),(2.42,.152),(3.10,.151)):
            if lod.full and h>.2:
                lathe([(h-.030,r),(h-.030,r+.007),(h+.030,r+.007),(h+.030,r)],n,"iron",around=1)
        # Wired bead at the lip.
        if lod.full:
            lathe([(L-.020,.184),(L-.012,.197),(L+.004,.200),(L+.014,.192),(L+.006,.184)],n,"iron",around=1)
        # Bail: a clamp ring with an eye each side for the chains.
        h = BAIL
        lathe([(h-.045,.154),(h-.045,.170),(h+.045,.170),(h+.045,.154)] if lod.full else [(h-.045,.170),(h+.045,.170)],
              n,"iron",around=1)
        for s in SIDES:
            if lod.full:
                block((s*.185,h,0),(.050,.070,.030),"iron",bevel=.006)
                ring([Vector((s*(.222+.026*cos(q)),h,.026*sin(q))) for q in (tau*i/10 for i in range(10))],.008,sides=5)
                bolt((s*.150,h,.085),Z,.012)
    # Hinge pins through straps from the saddle.
    for s in SIDES:
        x = s*.255
        if lod.near:
            beam((x,HINGE.y,wall-.02),(x,HINGE.y,HINGE.z+.06),.075,.016,"iron",face=X*s,bevel=.004,rings=2,ends=None)
        if lod.full:
            tube([(s*.225,HINGE.y,HINGE.z),(s*.300,HINGE.y,HINGE.z)],.026,10,"iron")
            bolt((s*.298,HINGE.y,HINGE.z),X*s,.022)


BAIL = 2.15
SHEAVES = ((9.02,3.50),(9.02,2.63))         # height and Z of the outer and inner wheels
WHEEL = .115
RIG = .62                                   # half the width of the gallows
LINE = .33                                  # chains and weights


def rigging():
    """Gallows, wheels, chains, weights and the pull rope."""
    back = C+radius(3.4)
    for s in SIDES:
        x = s*RIG
        # Strongback over the hoops, arm and knee brace.
        ends = "ends" if lod.near else None
        beam((x,9.36,back+.075),(x,6.95,back+.10),.145,.125,face=Z,bevel=.010,rings=lod(4,2,2),ends=ends,keep=(0,1,3))
        beam((x,9.02,back+.02),(x,9.02,3.78),.200,.120,face=X,bevel=.010,rings=lod(4,2,2),ends=ends,cap=(False,True))
        if lod.near:
            beam((x,7.55,back+.15),(x,8.95,3.36),.110,.095,face=X,bevel=.008,rings=lod(3,2,2),ends=None)
        for y in (7.18,7.42,8.72,9.24):
            bolt((x,y,back+.150),Z,.016)
        for z in (2.80,3.30,3.68):
            bolt((x+s*.060,9.02,z),X*s,.015)
    beam((-.80,9.18,3.70),(.80,9.18,3.70),.135,.125,face=Z,bevel=.010,rings=lod(4,2,2),ends="ends" if lod.near else None)
    if lod.near:
        beam((-.80,7.02,back+.19),(.80,7.02,back+.19),.13,.07,face=Z,bevel=.008,rings=lod(3,2,2))
    bail = HINGE+Vector((0,sin(RAISED),cos(RAISED)))*BAIL
    (y0,z0),(y1,z1) = SHEAVES
    for y,z in SHEAVES if lod.near else ():
        tube([(-RIG-.10,y,z),(RIG+.10,y,z)],.017,lod(8,4,3),"bar",index=0)
    r = WHEEL
    for s in SIDES:
        x = s*LINE
        for y,z in SHEAVES if lod.near else ():
            sheave((x,y,z),r)
        eye = bail+Vector((s*.225,0,0))
        # Tangent from the eye to the outer wheel, over both wheels, then down to the weight.
        dy,dz = y0-eye.y,z0-eye.z
        far = hypot(dy,dz)
        touch = atan2(dz,dy)+asin(min(1,r/far))
        reach = sqrt(max(far*far-r*r,0))
        contact = Vector((x,eye.y+cos(touch)*reach,eye.z+sin(touch)*reach))
        over = [contact]
        start = atan2(contact.y-y0,contact.z-z0)
        steps = lod(5,2,1)
        for i in range(1,steps+1):
            a = start+(pi/2-start)*i/steps
            over.append(Vector((x,y0+r*sin(a),z0+r*cos(a))))
        for i in range(0,steps+1):
            a = pi/2+(pi/2)*i/steps
            over.append(Vector((x,y1+r*sin(a),z1+r*cos(a))))
        hang = Vector((x,7.34,z1-r))
        link_chain(eye,contact,.088,.0088)
        for p,q in zip(over,over[1:]):
            if lod.full:
                link_chain(p,q,.088,.0088,dip=.012 if (q-p).length>.4 else 0)
            else:
                link_chain(p,q)
        link_chain(over[-1],hang,.088,.0088)
        with bench.at(hang):
            w = [(-.62,.0),(-.62,.085),(-.60,.108),(-.55,.115),(-.17,.115),(-.13,.108),(-.11,.080),(-.095,.034),(-.03,.030),(-.02,.0)]
            lathe(w if lod.full else [(-.62,0),(-.61,.112),(-.13,.112),(-.03,.02)],lod(18,8,5),"black",around=1,
                  caps=(False,not lod.full))
            if lod.full:
                ring([Vector((.032*cos(q),.032*sin(q)-.004,0)) for q in (tau*i/10 for i in range(10))],.009,sides=5)
                lathe([(-.46,.1155),(-.455,.121),(-.425,.121),(-.42,.1155)],18,"black",around=1)


ROPE = (Vector((.06,8.34,4.56)),Vector((.93,1.57,C+2.35+POST/2+.07)))


def rope():
    """The pull rope runs from the lip to a cleat on the front post."""
    a,b = ROPE
    n = lod(16,6,3)
    knots = [a.lerp(b,i/n)-Y*.42*4*(i/n)*(1-i/n) for i in range(n+1)]
    tube(knots,lod(.0115,.014,.020),lod(6,3,3),"rope",caps=(False,False))
    if lod.full:
        with bench.at((.95,1.50,C+2.35+POST/2)):
            block((0,0,.030),(.05,.055,.050),"iron",bevel=.006,omit=("-z",))
            tube([(0,-.115,.075),(0,-.05,.055),(0,.05,.055),(0,.115,.075)],.013,6,"iron")
            # Turns on the cleat, then a coil of the slack hung over it.
            for k in range(3):
                ring([Vector((.030*sin(q)*(1 if k%2 else -1),.085*cos(q),.070+.012*k+.006*cos(2*q)))
                      for q in (tau*i/12 for i in range(12))],.0105,"rope",5)
            for k in range(4):
                w,h = .115+.012*k,.23+.022*k
                ring([Vector((w*sin(q)+.008*k,-.19-h*.55+h*cos(q)*.62,.040+.016*k+.010*sin(3*q+k)))
                      for q in (tau*i/18 for i in range(18))],.0105,"rope",5)
    tip = HINGE+Vector((0,sin(RAISED),cos(RAISED)))*(SPOUT-.12)
    if lod.full:
        tube([tip+Vector((.05,-.10,.12)),a],.0115,6,"rope")


def ladder():
    """Straight up the side toward the sun, over the eave and on to the hatch."""
    r = 3.47
    top = 9.92
    with bench.turned(LADDER,(0,0,C)):
        wide = .215
        for s in SIDES:
            x = s*wide
            if lod.near:
                beam((x,5.12,r),(x,.16,r),.042,.088,face=X*s,bevel=.007,rings=lod(4,2,2),start=1.75,
                     ends="ends" if lod.full else None)
                beam((x,top,r),(x,5.12,r),.042,.088,face=X*s,bevel=.007,rings=lod(4,2,2),ends="ends",cap=(True,False))
            else:
                beam((x,top+.10,r),(x,-.05,r),.05,.088,face=X*s,start=0,rings=2,ends=None)
            if lod.full:
                block((x-s*.026,5.12,r),(.010,.44,.070),"iron",bevel=.002)
                for y in (4.96,5.05,5.19,5.28):
                    bolt((x-s*.031,y,r),-X*s,.009,washer=False)
            # Stand-offs to the post, the cap and the hoops.
            for y,deep in ((1.55,2.86),(3.35,2.86),(CAP+.17,2.98),(FOOT+1.24,radius(1.24)),(FOOT+2.78,radius(2.78)),
                           (FOOT+4.0,radius(4.0))):
                if lod.full:
                    beam((x-s*.03,y,r),(x-s*.03-(s*.06 if deep<2.9 else 0),y,deep),.040,.010,"iron",face=Y,bevel=0,rings=2,ends=None)
                    bolt((x+s*.021,y,r),X*s,.009,washer=False)
            if lod.near:
                block((x,.05,r),(.14,.22,.18),"stone",bevel=.012,omit=("-y",))
        rungs = int((top-.42)/.305)
        for i in range(rungs+1 if lod.near else 0):
            y = .40+i*.305
            tube([(-wide-.016,y,r),(wide+.016,y,r)],lod(.0115,.015,.02),lod(7,3,3),"bar",index=1 if lod.full else 0,
                 caps=(False,False))
        if not lod.near:
            for i in range(8):
                y = .75+i*1.22
                tube([(-wide,y,r),(wide,y,r)],.024,3,"bar",index=0,caps=(False,False))
        # Roof ladder, hooked over the hatch curb.
        rise,run = PEAK-EAVE,WIDE
        slope = hypot(rise,run)
        up = Vector((0,rise/slope,-run/slope))
        out = Vector((0,run/slope,rise/slope))
        if lod.near:
            a = Vector((0,EAVE,run))+out*.085-up*.05
            b = a+up*(slope-1.70)
            for s in SIDES:
                beam(b+X*s*.19,a+X*s*.19,.038,.070,face=X*s,bevel=.005,rings=lod(3,2,2))
            for i in range(lod(7,7,0)):
                p = a.lerp(b,(i+.5)/7)
                tube([p-X*.20,p+X*.20],lod(.013,.016,.02),lod(6,3,3),"bar",index=1 if lod.full else 0,caps=(False,False))
            # Hand rails where the climber steps off.
            for s in SIDES:
                x = s*(wide+.055)
                if lod.full:
                    tube([(x,9.20,r),(x,9.28,r+.055),(x,9.90,r+.05),(x,10.08,r-.03),(x,10.12,r-.20),(x,10.06,r-.42),(x,9.92,r-.60)],
                         .014,7,"bar",index=1)
                else:
                    tube([(x,9.20,r+.040),(x,9.90,r+.040),(x,10.085,r-.03),(x,10.10,r-.22),(x,9.92,r-.60)],.017,3,"bar",index=1,caps=(False,False))


def tell_tale():
    """Float gauge: the pointer falls as the tub fills."""
    angle = radians(-17.2)
    with bench.turned(angle,(0,0,C)):
        r = radius(2.2)
        with bench.at((0,FOOT+2.23,r+.075)):
            placard("gauge",(.26,3.90,.032),bevel=.005,back="planks" if lod.full else None)
            if lod.near:
                for y in (-1.6,-.55,.60,1.75):
                    for s in SIDES:
                        bolt((s*.095,y,.032),Z,.010)
                    block((0,y,-.036),(.32,.075,.075),"planks",bevel=.005,omit=("z","-z"))
                # Pointer, its wire and the wheel at the top.
                y = .84
                with bench.shaded(1,.55,.42):
                    slab([(-.135,.045),(-.135,-.045),(.010,-.012),(.055,0),(.010,.012)],.046,.058,"red",rear=False)
                tube([(-.105,y-.8,.052),(-.105,1.98,.052)],lod(.004,.007,.01),lod(5,3,3),"bar",index=0,caps=(False,False))
                if lod.full:
                    sheave((-.105,1.99,.0),.052,.026)


def housing():
    """Boxed riser: two courses of boards packed with sawdust against the frost."""
    half = .47
    joint = 2.55
    if lod.near:
        for k,(right,out) in enumerate(((X,Z),(-Z,X),(-X,-Z),(Z,-X))):
            with bench.at((0,0,C),right,Y,out):
                if lod.full:
                    for i in range(4):
                        x = (i-1.5)*.232
                        for a,b in ((joint-.004,.05),(JOIST-.01,joint+.004)):
                            # The front catches the work light, so it is sampled between its battens too.
                            beam((x,b,half),(x,a,half),.226,.034,"planks",face=Z,bevel=.005,rings=3 if k else 7,ends=None)
                else:
                    panel("planks",[(-half,.05,half),(half,.05,half),(half,JOIST,half),(-half,JOIST,half)],
                          ((.05,1),(.05,0),(.95,0),(.95,1)))
                for y in (.30,joint,4.72):
                    beam((-half-.05,y,half+.034),(half+.05,y,half+.034),.15,.036,face=Z,bevel=.006,rings=2,
                         ends="ends" if lod.full else None)
        with bench.at((0,0,C+half+.02)):
            # Door for the stove, with strap hinges and a hasp.
            for i in range(3):
                beam(((i-1)*.205,.42,.02),((i-1)*.205,1.86,.02),.198,.030,"planks",face=Z,bevel=.005,rings=lod(2,2,2),
                     ends=None,faces=[i]*4)
            if lod.full:
                for y in (.62,1.64):
                    block((-.055,y,.041),(.46,.048,.010),"iron",bevel=.002,omit=("-z",))
                    for x in (-.24,-.10,.10):
                        bolt((x,y,.045),Z,.008,washer=False)
                    tube([(-.315,y-.045,.045),(-.315,y+.045,.045)],.012,6,"iron")
                block((.255,1.14,.041),(.16,.042,.010),"iron",bevel=.002,omit=("-z",))
                block((.275,1.095,.052),(.045,.055,.020),"iron",bevel=.006)
    else:
        block((0,JOIST/2,C),(half*2,JOIST,half*2),"timber",omit=("y","-y"))


def yard():
    """What the pumper leaves about: a valve, a fire barrel and its pail, a shovel, a work light."""
    with bench.at((1.86,0,C+2.06)):
        lathe([(-.05,.155),(.045,.150),(.075,.085),(.60,.058),(.66,.085),(.72,.085),(.75,.045),(.84,.030)] if lod.full else
              [(-.05,.15),(.06,.10),(.66,.07),(.84,.03)],lod(16,7,4),"black",around=1,caps=(False,True))
        if lod.near:
            with bench.at((0,.86,0)):
                handwheel(.175)
        if lod.full:
            for i in range(4):
                a = tau*(i+.5)/4
                bolt((.118*cos(a),.045,.118*sin(a)),Y,.013)
    with bench.at((-1.98,0,C+1.72)):
        block((0,.035,0),(.74,.07,.66),"timber",bevel=.010,omit=("-y",))
        with bench.at((0,.07,0)):
            cask(.88,.262,1.14)
        if lod.near:
            with bench.at((.03,.94,-.02)), bench.turned(.6):
                cask(.27,.150,.76,"red",(.16,.80),12,False,.014)
                n = lod(12,4,3)
                tube([(.148*cos(pi*i/n),.262+(-.01 if i in (0,n) else -.02)+.012*sin(pi*i/n),.150*sin(pi*i/n)) for i in range(n+1)],
                     lod(.0055,.008,.01),lod(5,3,3),"bar",index=1,caps=(False,False))
    # Work light on the front post, over the rope and the valve.
    with bench.at((.95,3.92,C+2.35+POST/2)):
        if lod.near:
            block((0,-.02,.012),(.12,.20,.024),"black",bevel=.004,omit=("-z",))
        gooseneck((0,0,.02),(.10,.13,.62),.24)
        with bench.at((.10,.08,.62)):
            shaded_lamp(.215)
    if lod.full:
        # Coal shovel leaning on the box.
        a,b = Vector((-.62,.10,C+.98)),Vector((-.36,1.02,C+.565))
        along = (b-a).normalized()
        tube([a+along*.16,b],.017,8,"planks",index=1)
        side = along.cross(Z).normalized()
        tube([b-side*.055,b+side*.055],.015,6,"planks",index=1)
        with bench.at(a,side,along):
            outline = [(-.115,.19),(-.130,.02),(-.105,-.085),(0,-.12),(.105,-.085),(.130,.02),(.115,.19)]
            slab(outline,-.004,.004,"iron")
            block((0,.17,.014),(.05,.11,.020),"iron",bevel=.004,omit=("-z",))


def build():
    frame()
    bracing()
    deck()
    tub()
    hoops()
    roof()
    spout()
    rigging()
    rope()
    ladder()
    tell_tale()
    housing()
    yard()
