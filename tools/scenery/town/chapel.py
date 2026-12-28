"""The chapel at the head of the camp: white clapboards, pointed lights and a shingled spire.

It faces +Z from the top terrace. The bell tower stands over the door. The ground is y = 0.
"""
from math import cos, hypot, pi, sin, tau

from mathutils import Vector

from depot import signboard
from frame import LAP, clapboards, tin, underside, weather
from joinery import SIDES, X, Y, Z, beam, bench, block, board, corner, lathe, lod, painted, tube
from shell import GLOW, around, ashlar, bent, cover, glass, moulding, panelled, place, roll, seen, shade_lamp

SEED = 1911
PIVOT = "Chapel"
BUDGET = (60000,11500,3500)
GRADE = 0.0

W,D = 6.80,10.3
FLOOR = .67
BASE = .62
ROWS = 28
EAVE = BASE+ROWS*LAP            # 4.85
PEAK = 7.74
TOWER = 2.90
FRONT = D/2+.08+TOWER/2         # the face of the tower
MIDDLE = D/2+.08
SHAFT = 48                      # courses of board up the tower
SHOULDER = BASE+SHAFT*LAP       # 7.88
LONG = (.44,BASE+5*LAP,BASE+17*LAP,.66)     # half width, sill, spring, rise
SHORT = (.30,BASE+31*LAP,BASE+38*LAP,.46)
LONG_LIGHT = (Vector((0,2.3,.05)),Z,.4,1.7)


def ogive(half, spring, rise, n):
    """The curve of a pointed arch from right to left."""
    radius = (half*half+rise*rise)/(2*half)
    side = [Vector((radius*cos(a)-(radius-half),spring+radius*sin(a),0)) for a in
            (pi/2*0+i/n*_reach(radius,half) for i in range(n+1))]
    return side+[Vector((-p.x,p.y,0)) for p in reversed(side[:-1])]


def _reach(radius, half):
    from math import acos
    return acos((radius-half)/radius)


def lancet(half, low, spring, rise):
    """A pointed light with leaded panes. Its casing is cut from wide boards, square outside."""
    top = spring+rise
    edge = .13
    n = lod(8,4,2)
    curve = ogive(half,spring,rise,n)
    back = -.055
    ring = [Vector((half,low,back)),*(Vector((p.x,p.y,back)) for p in curve),Vector((-half,low,back))]
    glass(ring,[((p.x+half)/(2*half),(p.y-low)/(top-low)) for p in ring])
    # The boards round the point, one strip of faces from the curve out to the square.
    z = .034
    rect,(width,height) = board("paint")
    points,faces,corners = [],[],[]
    outer = []
    for p in curve:
        s = 1 if p.x>1e-6 else -1 if p.x<-1e-6 else 0
        t = (p.y-spring)/rise
        outer.append(Vector((s*(half+edge),spring+(rise+edge)*min(1,t*1.6),0)) if t<.62 else
                     Vector((p.x/half*(half+edge)*1.55 if abs(p.x)*1.55<half else s*(half+edge),top+edge,0)))
    for p,q in zip(curve,outer):
        points += [Vector((p.x,p.y,z)),Vector((q.x,q.y,z))]
    for i in range(len(curve)-1):
        faces.append((2*i,2*i+1,2*i+3,2*i+2))
        corners.append(tuple(corner(rect,.1+(points[k].x+1)/width,.06+.88*min(1,max(0,(top+edge-points[k].y)/(rise+edge)))) for k in faces[-1]))
    bench.surface(points,faces,corners,painted("paint"))
    for s in SIDES:
        beam((s*(half+edge/2),low,z-.018),(s*(half+edge/2),top+edge,z-.018),edge,.032,"paint",face=Z,bevel=.004,ends=None,keep=seen())
    # The jamb and the inside of the arch.
    loop = [Vector((half,low,0)),*curve,Vector((-half,low,0))]
    points,faces,corners = [],[],[]
    for p in loop:
        points += [Vector((p.x,p.y,z)),Vector((p.x,p.y,back))]
    for i in range(len(loop)-1):
        faces.append((2*i,2*i+2,2*i+3,2*i+1))
        corners.append(tuple(corner(rect,.3+.02*k,t) for k,t in ((i,.1),(i+1,.1),(i+1,.24),(i,.24))))
    with bench.shaded(.86):
        bench.surface(points,faces,corners,painted("paint"),soft=True)
    if lod.near:
        block((0,top+edge+.018,.045),(2*(half+edge)+.08,.036,.10),"paint",bevel=.007,omit=("-z",))
        # Bars of the frame: a middle rail, a mullion that forks at the point, and the leads.
        beam((0,low,back+.02),(0,spring+rise*.10,back+.02),.036,.04,"coat",face=Z,bevel=.005,ends=None,keep=seen())
        beam((-half,spring,back+.02),(half,spring,back+.02),.040,.04,"coat",face=Z,bevel=.005,ends=None,keep=seen())
        k = lod(5,2,1)
        for s in SIDES:
            fork = [Vector((s*half*.98*(1-cos(pi/2*i/k))*.62,spring+rise*(.10+.62*sin(pi/2*i/k)),back+.018)) for i in range(k+1)]
            bent(fork,.032,.034,"coat",face=Z,bevel=0,caps=(False,False))
            beam((s*(half-.022),low,back+.02),(s*(half-.022),spring,back+.02),.044,.045,"coat",face=Z,bevel=.005,ends=None,keep=seen())
        if lod.full:
            with bench.shaded(.45):
                for i in range(1,5):
                    y = low+(spring-low)*i/5
                    beam((-half,y,back+.006),(half,y,back+.006),.014,.012,"iron",face=Z,bevel=0,ends=None,keep=(0,1,3))
                for s in SIDES:
                    beam((s*half*.5,low,back+.006),(s*half*.5,spring,back+.006),.014,.012,"iron",face=Z,bevel=0,ends=None,keep=(0,1,3))
        beam((-half,low+.03,back+.022),(half,low+.03,back+.022),.06,.05,"coat",face=Z,bevel=.005,ends=None,keep=seen())
    block((0,low-.024,.045),(2*(half+edge)+.08,.048,.14),"paint",bevel=.008,omit=("-z",))


def hole(x, half, low, spring, rise):
    return (x-half-.03,x+half+.03,low-.02,spring+rise+.05)


def long_light():
    lancet(*LONG)


def short_light():
    lancet(*SHORT)


BAYS = (-3.78,-1.26,1.26,3.78)


def side_wall():
    clapboards(D,BASE,ROWS,[hole(x,*LONG) for x in BAYS],tone=weather(EAVE))
    beam((-D/2,EAVE-.12,.034),(D/2,EAVE-.12,.034),.24,.034,"paint",face=Z,bevel=.004,ends=None,keep=seen())
    beam((-D/2,BASE+.03,.040),(D/2,BASE+.03,.040),.18,.05,"paint",face=Z,bevel=.006,ends=None,keep=seen())


def end_wall():
    """A gable to its peak: boards all the way, with a return at each eave."""
    clapboards(W,BASE,ROWS,[hole(x,*LONG) for x in (-2.25,2.25)],tone=weather(EAVE))
    rise = PEAK-EAVE
    clapboards(W,EAVE,int(rise/LAP)+1,span=lambda y: max(0,(PEAK-y)/rise*W/2),top=PEAK,tone=weather(PEAK))
    beam((-W/2,BASE+.03,.040),(W/2,BASE+.03,.040),.18,.05,"paint",face=Z,bevel=.006,ends=None,keep=seen())
    for s in SIDES:
        block((s*(W/2-.24),EAVE-.02,.10),(.62,.20,.22),"paint",bevel=.010,omit=("-z",))


def corner_boards(high):
    for face,a in ((Z,(-.06,.024)),(X,(.024,-.06))):
        beam((a[0],BASE-.02,a[1]),(a[0],high,a[1]),.15,.036,"paint",face=face,bevel=.004,ends=None,keep=seen())


def nave_roof():
    over,ends = .33,.34
    half,long_z = W/2+over,D+2*ends
    rise = (PEAK-EAVE)*(half/(W/2))
    top = PEAK+.08
    long_ = hypot(half,rise)
    for s in SIDES:
        with bench.turned(s*pi/2):
            def spot(u, v):
                t = v/long_
                return Vector((u,top-rise*(1-t)-.035*cos(pi*u/long_z)*(.4+.6*t),half*(1-t)))
            poly = [(-long_z/2,0),(long_z/2,0),(long_z/2,long_),(-long_z/2,long_)]
            with bench.shaded(.50,.52,.52):
                tin(poly,spot)
            underside(poly,spot,.055,"paint")
            beam(spot(-long_z/2,0)-Y*.065,spot(long_z/2,0)-Y*.065,.14,.03,"paint",face=Z,bevel=0,ends=None,keep=(0,1,3))
            for e in SIDES:
                beam(spot(e*long_z/2,0)-Y*.10,spot(e*long_z/2,long_)-Y*.10,.20,.034,"paint",face=X*e,bevel=.005,ends=None,keep=(0,1,3))
    with bench.shaded(.50,.52,.52):
        roll((0,top-.02,-long_z/2),(0,top-.02,long_z/2),.065,.125)


def tower_wall(front):
    holes = [hole(0,*SHORT)] if front else []
    if front:
        holes.append((-.95,.95,BASE,3.98))
    clapboards(TOWER,BASE,SHAFT,holes,tone=weather(SHOULDER))
    beam((-TOWER/2,BASE+.03,.040),(TOWER/2,BASE+.03,.040),.18,.05,"paint",face=Z,bevel=.006,ends=None,keep=seen()) if not front else None
    beam((-TOWER/2,SHOULDER-.14,.034),(TOWER/2,SHOULDER-.14,.034),.28,.036,"paint",face=Z,bevel=.004,ends=None,keep=seen())


def church_door():
    """Double doors under a pointed light, in a casing as deep as the tower wall is thick."""
    half,spring,rise = .84,2.86,1.0
    edge = .11
    n = lod(8,4,2)
    curve = ogive(half,spring,rise,n)
    z,back = .050,-.10
    rect,(width,_) = board("paint")
    top = 3.98
    outer = []
    points,faces,corners = [],[],[]
    for p in curve:
        s = 1 if p.x>1e-6 else -1 if p.x<-1e-6 else 0
        t = (p.y-spring)/rise
        q = Vector((s*(half+edge),spring+(top-spring)*min(1,t*1.6),0)) if t<.62 else Vector((max(-half-edge,min(half+edge,p.x*1.7)),top,0))
        points += [Vector((p.x,p.y,z)),Vector((q.x,q.y,z))]
    for i in range(len(curve)-1):
        faces.append((2*i,2*i+1,2*i+3,2*i+2))
        corners.append(tuple(corner(rect,.1+(points[k].x+1)/width,.06+.88*min(1,max(0,(top-points[k].y)/(top-spring)))) for k in faces[-1]))
    bench.surface(points,faces,corners,painted("paint"))
    loop = [Vector((half,FLOOR,0)),*curve,Vector((-half,FLOOR,0))]
    points,faces,corners = [],[],[]
    for p in loop:
        points += [Vector((p.x,p.y,z)),Vector((p.x,p.y,back))]
    for i in range(len(loop)-1):
        faces.append((2*i,2*i+2,2*i+3,2*i+1))
        corners.append(tuple(corner(rect,.3+.02*k,t) for k,t in ((i,.1),(i+1,.1),(i+1,.3),(i,.3))))
    with bench.shaded(.86):
        bench.surface(points,faces,corners,painted("paint"),soft=True)
    ring = [Vector((half,spring,back)),*(Vector((p.x,p.y,back)) for p in curve[1:-1]),Vector((-half,spring,back))]
    glass(ring,[((p.x+half)/(2*half),(p.y-spring)/rise*.5+.4) for p in ring])
    for s in SIDES:
        beam((s*(half+edge/2),FLOOR,z-.019),(s*(half+edge/2),top,z-.019),edge,.034,"paint",face=Z,bevel=.004,ends=None,keep=seen())
        a,b = sorted((s*.008,s*(half-.005)))
        with bench.shaded(.52,.17,.11):
            panelled(a,b,FLOOR+.03,spring-.06,back+.02,((.07,.28,False),(.34,.60,False),(.66,.94,False)),"paint")
            if lod.full:
                for y in (FLOOR+.40,FLOOR+1.72):      # strap hinges
                    with bench.shaded(.3,.6,.8):
                        beam((s*(half-.02),y,back+.050),(s*(half-.52),y,back+.050),.045,.010,"iron",face=Z,bevel=.002)
        if lod.near:
            with bench.at((s*.10,FLOOR+1.0,back+.045)):
                with bench.turned(pi/2,axis="X"):
                    lathe([(0,.02),(.03,.012),(.042,.030),(.062,.028),(.072,0)],lod(10,5,3),"brass")
    beam((-half,spring-.03,back+.03),(half,spring-.03,back+.03),.10,.08,"paint",face=Z,bevel=.006,ends=None,keep=seen())
    if lod.near:
        for a in (-.42,0,.42):
            beam((a*.6,spring,back+.012),(a*1.15,spring+rise*(.86-abs(a)*.75),back+.012),.03,.03,"paint",face=Z,bevel=.004,ends=None,keep=seen())
        block((0,top+.03,.06),(2*(half+edge)+.12,.05,.14),"paint",bevel=.008,omit=("-z",))


def stoop():
    """Stone landing and three treads between iron rails."""
    with bench.shaded(.94):
        block((0,FLOOR-.07,.50),(2.70,.14,1.0),"lime",bevel=.018,omit=("-y","-z"))
        block((0,.05,.48),(2.60,1.1,.94),"stone",bevel=0,omit=("-y","y","-z"))
        for i in range(3):
            block((0,FLOOR-.24-.17*i,1.14+.30*i),(2.70,.13,.34),"lime",bevel=.016,omit=("-y","-z"))
            block((0,(FLOOR-.30-.17*i)/2-.2,1.12+.30*i),(2.60,FLOOR+.10-.17*i,.30),"stone",bevel=0,omit=("-y","y","-z"))
    if lod.near:
        with bench.shaded(.30,.33,.32):
            for s in SIDES:
                n = lod(8,4,3)
                x = s*1.22
                tube([(x,FLOOR,.10),(x,FLOOR+.86,.10),(x,FLOOR+.86,.95),(x,.95,1.86),(x,.02,1.86)],.018,n,"iron")
                for k in range(lod(8,3,0)):
                    q = (k+.5)/lod(8,3,1)
                    zed = .10+1.76*q
                    low = FLOOR if zed<1 else FLOOR-.18-.17*int((zed-1)/.30)
                    high = FLOOR+.86 if zed<.95 else FLOOR+.86-(zed-.95)*.64
                    tube([(x,low,zed),(x,high,zed)],.009,lod(5,3,3),"iron",caps=(False,False))


def belfry():
    """The bell chamber: louvres on every side, a bracketed cornice, then the spire."""
    side = TOWER-.30
    rows = 17
    base = SHOULDER+.24
    high = base+rows*LAP          # 10.69
    for i,length in around(side,side):
        clapboards(length,base,rows,[(-.62,.62,base+.38,high-.42)],tone=weather(high))
        with bench.shaded(.16):
            cover([(-.62,base+.38),(.62,base+.38),(.62,high-.42),(-.62,high-.42)],"plank",lambda u,v: Vector((u,v,-.035)),step=9)
        n = lod(11,6,3)
        for j in range(n):
            y = base+.38+(high-base-.80)*(j+.5)/n
            beam((-.62,y,-.02),(.62,y,-.02),lod(.17,.24,.3),.018,"coat",face=Vector((0,.9,1)),bevel=0,ends=None,keep=(0,1,2,3) if lod.full else (0,))
        for s in SIDES:
            beam((s*.68,base+.34,.03),(s*.68,high-.38,.03),.13,.05,"paint",face=Z,bevel=.005,ends=None,keep=seen())
            beam((s*(side/2-.07),base,.026),(s*(side/2-.07),high,.026),.16,.038,"paint",face=Z,bevel=.004,ends=None,keep=seen())
        for y,h in ((base+.33,.09),(high-.35,.14)):
            beam((-.78,y,.045),(.78,y,.045),h,.09,"paint",face=Z,bevel=.007)
        for j in range(lod(7,5,0)):
            x = -side/2+.2+(side-.4)*j/(lod(7,5,2)-1)
            block((x,high-.12,.09),(.09,.22,.18),"paint",bevel=.012,omit=("-z","y"))
    for y,w,h in ((SHOULDER+.03,TOWER+.20,.10),(SHOULDER+.11,TOWER+.36,.08),(high+.03,side+.44,.08),(high+.11,side+.60,.09)):
        block((0,y,0),(w,h,w),"paint",bevel=.014)
    with bench.shaded(.5,.52,.52):           # the skirt roof at the foot of the bell chamber
        for i in range(4):
            with bench.turned(i*pi/2):
                a,b = (TOWER+.34)/2,side/2
                cover([(-a,0),(a,0),(b,.30),(-b,.30)],"tin",lambda u,v: Vector((u,SHOULDER+.15+.10*v/.30,a+(b-a)*v/.30)),step=9)
    spire(high+.155,side/2+.28)


def spire(y, half):
    """An eight-sided spire in slate that swings out over a square eave."""
    tip = 15.05
    ring = half*.80
    knee = y+.55
    with bench.shaded(1.0,.95,.86):
        # Broaches carry the square eave up to the octagon.
        flat = ring*.41421
        for i in range(4):
            with bench.turned(i*pi/2):
                length = hypot(knee-y,half-ring)
                cover([(-half,0),(half,0),(flat,length),(-flat,length)],"slate",
                      lambda u,v: Vector((u,y+(knee-y)*v/length,half+(ring-half)*v/length)),step=.7)
                points = [Vector((half,y,half)),Vector((ring,knee,flat)),Vector((flat,knee,ring))]
                rect,(w,h) = board("slate")
                bench.surface(points,[(0,1,2)],[(corner(rect,.5,.9),corner(rect,.6,.5),corner(rect,.4,.5))])
        for i in range(8):
            with bench.turned(i*pi/4):
                length = hypot(tip-knee,ring)
                cover([(-flat,0),(flat,0),(0,length)],"slate",lambda u,v: Vector((u,knee+(tip-knee)*v/length,ring*(1-v/length))),
                      step=.8,start=(i*.4-2,0))
    with bench.shaded(.46,.50,.50):
        for i in range(lod(8,8,0)):
            a = pi/8+i*pi/4
            r = ring/cos(pi/8)
            tube([(r*sin(a),knee,r*cos(a)),(0,tip,0)],.022,lod(5,3,3),"tin",caps=(False,False))
    with bench.at((0,tip-.12,0)):
        n = lod(12,6,4)
        lathe([(0,.10),(.06,.115),(.12,.07),(.17,.10),(.24,.105),(.31,.05),(.36,.02)],n,"brass")
        block((0,.62,0),(.055,.62,.045),"iron",bevel=.006)
        block((0,.72,0),(.40,.055,.045),"iron",bevel=.006)


def plinth(length):
    ashlar(length,1.1,.4,3)


def service_board():
    """Service times on two posts by the steps."""
    for s in SIDES:
        beam((s*.62,-.3,0),(s*.62,1.75,0),.09,.09,"paint",face=Z,bevel=.008)
    with bench.at((0,1.30,.03)):
        signboard("church",1.12,.26)
    with bench.at((0,.92,.02)):
        block((0,0,0),(1.14,.42,.04),"coat",bevel=.006)
        if lod.near:
            with bench.shaded(.85,.80,.66):
                block((-.27,0,.022),(.42,.32,.006),"cloth",bevel=0,omit=("-z",))
                block((.27,0,.022),(.42,.32,.006),"cloth",bevel=0,omit=("-z",))
    with bench.shaded(.5,.52,.52):
        for s in SIDES:
            beam((0,1.86,.01),(s*.80,1.62,.01),.30,.02,"tin",face=Y,bevel=0)


def flue():
    from store import flue as stack
    stack()


def lamp():
    shade_lamp(arm=.24)


def build():
    # Nave.
    for s in SIDES:
        with bench.turned(s*pi/2):
            with bench.at((0,0,W/2)):
                place("side_wall",side_wall)
                for j,x in enumerate(BAYS):
                    place("long_light",long_light,(x,0,0),room=(1,0,2,0)[j],lit=True,light=LONG_LIGHT)
                place("plinth_long",lambda: plinth(D+.1),(0,-.50,.02))
    for i in (0,2):
        with bench.turned(i*pi/2):
            with bench.at((0,0,D/2)):
                place("end_wall",end_wall)
                for s in SIDES:
                    place("long_light",long_light,(s*2.25,0,0),room=0,lit=i==0,light=LONG_LIGHT)
                place("plinth_wide",lambda: plinth(W+.1),(0,-.50,.02))
    for s in SIDES:
        for t in SIDES:
            place("nave_corner",lambda: corner_boards(EAVE),(s*W/2,0,t*D/2),{(1,1):0,(1,-1):pi/2,(-1,-1):pi,(-1,1):-pi/2}[(s,t)])
    nave_roof()
    place("flue",flue,(-1.1,6.95,-3.6))
    # Tower.
    with bench.at((0,0,MIDDLE)):
        for i in range(4):
            if i==2:
                continue
            with bench.turned(i*pi/2):
                with bench.at((0,0,TOWER/2)):
                    place("tower_front" if i==0 else "tower_side",(lambda f=i==0: tower_wall(f)))
                    place("plinth_tower",lambda: plinth(TOWER+.1),(0,-.50,.02))
        with bench.turned(pi):               # the back shows only above the nave roof
            cover([(-TOWER/2,5.0),(TOWER/2,5.0),(TOWER/2,SHOULDER),(-TOWER/2,SHOULDER)],"clap",
                  lambda u,v: Vector((u,v,TOWER/2)),start=(-TOWER/2,BASE))
        for s in SIDES:
            for t in SIDES:
                place("tower_corner",lambda: corner_boards(SHOULDER),(s*TOWER/2,0,t*TOWER/2),
                      {(1,1):0,(1,-1):pi/2,(-1,-1):pi,(-1,1):-pi/2}[(s,t)])
        place("belfry",belfry)
    with bench.at((0,0,FRONT)):
        place("short_light",short_light,room=2,lit=True,light=(Vector((0,5.8,.05)),Z,.3,.8))
        place("church_door",church_door,room=0,lit=True,light=(Vector((0,3.2,.05)),Z,.6,1.0))
        place("stoop",stoop)
        for s in SIDES:
            place("lamp",lamp,(s*1.18,2.75,.26),light=GLOW)
    place("service_board",service_board,(-2.5,0,7.6),.16)
