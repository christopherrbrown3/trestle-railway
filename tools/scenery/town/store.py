"""The company store: two storeys of brick with a timber shop front and a deep porch.

It looks down the lowest street of the camp along +Z. Miners were paid in scrip that was good
only here, so the company put its name along the parapet. The street is y = 0.
"""
from math import cos, hypot, pi, sin

from mathutils import Vector

from depot import bench_seat, crates, signboard
from frame import tin, underside
from joinery import SIDES, X, Y, Z, beam, bench, block, lathe, lod, tube
from shell import (GLOW, ashlar, around, cover, dentils, grime, lintelled, moulding, pane, panelled, place, seen, shade_lamp,
                   wall)
from trims import COURSE

SEED = 1909
PIVOT = "Store"
BUDGET = (62000,12500,3900)
GRADE = 0.0

W,D = 7.24,9.2
FLOOR = .51
TOP = 92*COURSE                 # 6.75 m of brick
SHOP = (3.12,3.42)              # half width and head of the timber front
OUT = 2.0
FRONT = D/2
UPPER = (.47,4.25,6.02)
LOWER = (.47,1.30,3.05)
UPPER_LIGHT = (Vector((0,5.1,.05)),Z,.4,1.4)
LOWER_LIGHT = (Vector((0,2.2,.05)),Z,.4,1.4)


def upper():
    lintelled(*UPPER)


def lower():
    lintelled(*LOWER)


def shopfront():
    """Plate glass either side of a door set back between them, under a band of transom lights."""
    half,head = SHOP
    z = -.10
    # The opening's own edges, then posts, sill beam and head.
    with bench.shaded(.80):
        cover([(0,FLOOR),(.3,FLOOR),(.3,head),(0,head)],"brick",lambda u,v: Vector((-half,v,-u)))
        cover([(0,FLOOR),(.3,FLOOR),(.3,head),(0,head)],"brick",lambda u,v: Vector((half,v,-.3+u)))
    block((0,head+.10,-.02),(2*half+.5,.24,.16),"iron",bevel=.012,omit=("-z",))
    if lod.full:
        for i in range(9):
            with bench.at((-half+.25+i*(2*half-.5)/8,head+.10,.06)):
                with bench.turned(pi/2,axis="X"):
                    lathe([(0,.045),(.012,.040),(.022,0)],8,"iron")
    cover([(-half,0),(half,0),(half,.17),(-half,.17)],"plank",lambda u,v: Vector((u,FLOOR+.002,.02-v)),step=9)
    recess = .75
    inner = .98
    for s in SIDES:
        for x in (s*(half-.07),s*(inner+.06)):
            beam((x,FLOOR,z+.03),(x,head,z+.03),.14,.16,"coat",face=Z,bevel=.012,ends=None,keep=seen())
            if lod.near:
                block((x,FLOOR+.12,z+.05),(.19,.24,.20),"coat",bevel=.010,omit=("-z","-y"))
                block((x,head-.62,z+.05),(.19,.05,.20),"coat",bevel=.008,omit=("-z",))
        a,b = sorted((s*(half-.14),s*(inner+.13)))
        span = (a,b,FLOOR+.6,head)
        # Panelled bulkhead, sill, plate and transom.
        c,w = (a+b)/2,b-a
        block((c,FLOOR+.30,z-.01),(w,.60,.05),"coat",bevel=0,omit=("-z","-y"))
        for k in SIDES[:lod(2,2,0)]:
            block((c+k*w/4,FLOOR+.30,z+.022),(w/2-.14,.40,.03),"coat",bevel=.014,omit=("-z",))
        block((c,FLOOR+.62,z+.04),(w+.02,.07,.17),"coat",bevel=.012,omit=("-z",))
        pane(a,b,FLOOR+.65,head-.60,z-.02,span)
        if lod.near:
            for x in (a+.03,b-.03):
                beam((x,FLOOR+.65,z),(x,head-.60,z),.06,.05,"coat",face=Z,bevel=.006,ends=None,keep=seen())
        block((c,head-.56,z+.02),(w+.02,.10,.12),"coat",bevel=.012,omit=("-z",))
        pane(a,b,head-.51,head-.02,z-.02,span)
        for i in range(1,lod(5,5,0)):
            x = a+w*i/5
            beam((x,head-.51,z-.005),(x,head-.02,z-.005),.034,.04,"coat",face=Z,bevel=.006,ends=None,keep=seen())
        # The splayed side of the entry, glazed like the front.
        p,q = Vector((s*inner,0,z)),Vector((s*.66,0,z-recess))
        for low,high,glazed in ((FLOOR,FLOOR+.62,False),(FLOOR+.62,head-.60,True),(head-.60,head,False)):
            pts = [p+Y*low,q+Y*low,q+Y*high,p+Y*high]
            if s>0:
                pts = [pts[1],pts[0],pts[3],pts[2]]
            _panel(pts,glazed)
        beam(q+Y*FLOOR,q+Y*head,.12,.12,"coat",face=Z,bevel=.010,ends=None,keep=(0,1,3))
    # Double doors at the back of the recess, a light over them, boards underfoot.
    with bench.at((0,0,z-recess)):
        for s in SIDES:
            a,b = sorted((s*.008,s*.62))
            panelled(a,b,FLOOR,FLOOR+2.12,0,((.08,.30,False),(.38,.95,True)),"coat")
            if lod.full:
                tube([(s*.07,FLOOR+.98,.02),(s*.07,FLOOR+.98,.07),(s*.07,FLOOR+1.28,.07),(s*.07,FLOOR+1.28,.02)],.011,7,"brass")
        beam((0,FLOOR+.02,.012),(0,FLOOR+2.12,.012),.05,.045,"coat",face=Z,bevel=.005,ends=None,keep=seen())
        block((0,FLOOR+2.17,.01),(1.28,.11,.11),"coat",bevel=.010,omit=("-z",))
        pane(-.62,.62,FLOOR+2.22,head-.02,-.01,(-.62,.62,FLOOR,head))
        with bench.shaded(.8):
            cover([(-inner,0),(inner,0),(inner,recess+.12),(-inner,recess+.12)],"plank",
                  lambda u,v: Vector((u,FLOOR+.006,recess+.12-v)),step=3)
            cover([(-inner,0),(inner,0),(inner,recess+.12),(-inner,recess+.12)],"plank",
                  lambda u,v: Vector((-u,head-.01,recess+.12-v)),step=3)


def _panel(pts, glazed):
    from joinery import board, corner
    from shell import glass
    if glazed:
        glass(pts,((0,0),(1,0),(1,1),(0,1)))
        return
    rect,_ = board("coat")
    bench.surface(pts,[(0,1,2,3)],[tuple(corner(rect,s,t) for s,t in ((.1,.94),(.22,.94),(.22,.06),(.1,.06)))],1.0)


def porch():
    """A plank walk under a tin roof that sheds the rain clear of the window shoppers."""
    w = W+.12
    z0 = FRONT
    n = lod(14,1,1)
    for i in range(n):
        z = z0+OUT*(i+.5)/n
        t = bench.rng.uniform(.70,1.0)
        with bench.shaded(t*.92,t*.90,t*.86):
            if lod.full:
                beam((-w/2,FLOOR-.028,z),(w/2,FLOOR-.028+bench.rng.uniform(-.006,.004),z),OUT/n-.008,.055,"plank",face=Y,
                     bevel=.005,sag=bench.rng.uniform(0,.008))
            else:
                cover([(-w/2,0),(w/2,0),(w/2,OUT),(-w/2,OUT)],"plank",lambda u,v: Vector((u,FLOOR,z0+OUT-v)))
    for z in (OUT-.06,OUT/2):
        beam((-w/2+.03,FLOOR-.15,z0+z),(w/2-.03,FLOOR-.15,z0+z),.19,.10,"plank",face=Z,bevel=.008)
    for s in SIDES:
        beam((s*(w/2-.05),FLOOR-.15,z0),(s*(w/2-.05),FLOOR-.15,z0+OUT-.1),.19,.08,"plank",face=X*s,bevel=.008,cap=(False,True))
        for x in (3.40,1.30):
            with bench.shaded(.86):
                block((s*x,-.12,z0+OUT-.17),(.36,.92,.32),"stone",bevel=.03,omit=("-y",))
    for i in range(2):                       # steps the width of the door
        with bench.shaded(.86-.05*i):
            beam((-1.2,FLOOR-.20-.17*i,z0+OUT+.15+.27*i),(1.2,FLOOR-.20-.17*i,z0+OUT+.15+.27*i),.32,.05,"plank",face=Y,bevel=.008,
                 sag=.010*lod.full)
    for s in SIDES:
        beam((s*1.10,FLOOR-.20,z0+OUT),(s*1.10,-.06,z0+OUT+.58),.20,.05,"plank",face=X*s,bevel=.005)


POSTS = (-3.40,-1.30,1.30,3.40)
RIM,WALL = 3.02,3.62            # the porch roof at its eave and at the wall


def post():
    """A chamfered post on a boxed foot, braced both ways."""
    beam((0,FLOOR,0),(0,RIM-.24,0),.15,.15,"coat",face=Z,bevel=.022,ends=None)
    block((0,FLOOR+.24,0),(.22,.48,.22),"coat",bevel=.012,omit=("-y",))
    block((0,FLOOR+.50,0),(.26,.05,.26),"coat",bevel=.010)
    block((0,RIM-.30,0),(.24,.06,.24),"coat",bevel=.010)


def brace():
    beam((0,-.52,0),(.53,.02,0),.09,.08,"coat",face=Z,bevel=.008,ends=None)


def porch_roof():
    w = W+.40
    run = OUT+.30
    long_ = hypot(run,WALL-RIM)
    def spot(u, v):
        t = v/long_
        return Vector((u,RIM+(WALL-RIM)*t-.028*abs(sin(1.5*pi*(u/w+.5)))*(1-t),FRONT+run*(1-t)))
    poly = [(-w/2,0),(w/2,0),(w/2,long_),(-w/2,long_)]
    with bench.shaded(.66,.58,.52):
        tin(poly,spot)
    underside(poly,spot,.05)
    for i in range(lod(10,4,0)):
        u = -w/2+.2+(w-.4)*i/(lod(10,4,2)-1)
        beam(spot(u,.05)-Y*.10,spot(u,long_)-Y*.10,.05,.10,"plank",face=-Y,bevel=0,cap=(True,False),keep=(0,1,3))
    k = lod(5,2,1)
    for i in range(k):
        a,b = (spot(-w/2+w*t/k,0) for t in (i,i+1))
        beam(a-Y*.060,b-Y*.060,.13,.03,"coat",face=Z,bevel=0,ends=None,keep=(0,1,3))
    for s in SIDES:
        beam(spot(s*w/2,0)-Y*.060,spot(s*w/2,long_)-Y*.060,.13,.03,"coat",face=X*s,bevel=0,ends=None,keep=(0,1,3))
    beam((-3.5,RIM-.15,FRONT+OUT-.17),(3.5,RIM-.15,FRONT+OUT-.17),.22,.14,"coat",face=Z,bevel=.012)
    for s in SIDES:
        beam((s*3.40,RIM-.12,FRONT+OUT-.2),(s*3.40,RIM-.02,FRONT),.14,.10,"coat",face=X*s,bevel=.008,ends=None)


def parapet():
    """Corbelled brick and a stone cap, a step higher in the middle, with the owner's name."""
    base = TOP+2*COURSE
    for low,high,half,out in ((base,base+7*COURSE,W/2+.05,.05),(base+7*COURSE,base+11*COURSE,2.45,.05)):
        for front in (True,False):
            z = out if front else -.24
            with bench.shaded(.95 if front else .75):
                cover([(-half,low),(half,low),(half,high),(-half,high)],"brick",
                      (lambda u,v: Vector((u,v,z))) if front else (lambda u,v: Vector((-u,v,z))),
                      start=(-W/2,0),tone=lambda u,v: (1-.25*max(0,1-(high-v)/.5),)*3)
        for s in SIDES:
            cover([(0,low),(.29,low),(.29,high),(0,high)],"brick",(lambda u,v: Vector((half,v,.05-u))) if s>0 else
                  (lambda u,v: Vector((-half,v,-.24+u))))
        with bench.shaded(.92):
            block((0,high+.045,-.095),(2*half+.12,.09,.44),"lime",bevel=.018)
    with bench.at((0,base+.26,.09)):
        signboard("coalco",4.6,.50,"RIDGE & HOLLOW COAL CO.",share=(.86,.52),middle=.5,ink=(.20,.11,.08))


def goods():
    signboard("goods",3.9,.42,"GENERAL MERCHANDISE",share=(.82,.50),middle=.5,ink=(.12,.17,.14))


def corner_pier():
    """Brick quoins at each corner stand a little proud."""
    w = .50
    for i in range(4):
        with bench.turned(i*pi/2):
            with bench.at((0,0,w/2)):
                cover([(-w/2,.42),(w/2,.42),(w/2,TOP),(-w/2,TOP)],"brick",tone=grime(TOP,foot=.8,soot=.4),start=(i*1.7,0))
    for y,h,e in ((.22,.62,.10),(3.72,.12,.08)):
        block((0,y,0),(w+e,h,w+e),"lime",bevel=.02,omit=("-y",) if y<1 else ())


def course(length):
    """The stone band between the floors."""
    moulding([(0,.055),(.045,.045),(.055,.030),(.055,-.045),(.040,-.060),(0,-.060)],length,"lime",ends=False,rings=lod(4,1,1))


def plinth(length):
    ashlar(length,1.0,.4,3)


def leader():
    with bench.shaded(.42,.46,.44):
        tube([(0,6.55,.10),(0,.18,.10),(0,.06,.25)],.045,lod(10,5,3),"tin",caps=(False,False))
        block((0,6.62,.12),(.24,.22,.20),"tin",bevel=.01,omit=("-z",))
        for y in (.9,2.6,4.6,6.2)[:lod(4,2,0)]:
            block((0,y,.07),(.15,.045,.14),"iron",bevel=.004,omit=("-z",))


def flue():
    w = .62
    for i in range(4):
        with bench.turned(i*pi/2):
            with bench.at((0,0,w/2)):
                cover([(-w/2,0),(w/2,0),(w/2,1.05),(-w/2,1.05)],"brick",start=(i*.77,0),step=.5,
                      tone=lambda u,v: (1-.6*max(0,1-(1.05-v)/.5),)*3)
    with bench.shaded(.45):
        block((0,1.10,0),(w+.12,.12,w+.12),"brick",bevel=.006)
        block((0,1.18,0),(w-.2,.05,w-.2),"slag",bevel=0,omit=("-y",))


def barrels():
    """Nails, crackers and salt pork."""
    if not lod.near:
        block((0,.36,0),(.5,.72,.5),"plank",omit=("-y",))
        return
    for x,z,tone in ((0,0,1.0),(.58,.12,.86)):
        n = lod(18,8,5)
        with bench.at((x,0,z)):
            with bench.shaded(1.10*tone,.96*tone,.80*tone):
                lathe([(0,.215),(.18,.255),(.36,.268),(.54,.255),(.72,.215),(.72,.195),(.69,.195),(.69,0)][::lod(1,1,1)],n,"plank")
            for y,r in ((.05,.226),(.20,.260),(.52,.260),(.67,.227))[:lod(4,4,0)]:
                lathe([(y-.018,r-.003),(y-.018,r+.004),(y+.018,r+.004),(y+.018,r-.003)],n,"iron")


def baskets():
    """Bushel baskets of apples and turnips on a low stand."""
    if not lod.near:
        block((0,.25,0),(1.3,.5,.4),"plank",omit=("-y",))
        return
    with bench.shaded(.9,.82,.70):
        beam((-.72,.30,0),(.72,.30,0),.46,.035,"plank",face=Y,bevel=.006)
        for x in SIDES:
            for z in SIDES:
                beam((x*.62,0,z*.17),(x*.62,.29,z*.17),.05,.05,"plank",face=Z,bevel=.004,ends=None)
    for i,x in enumerate((-.46,0,.46)):
        with bench.at((x,.32,0)):
            n = lod(16,8,5)
            with bench.shaded(1.25,1.02,.70):
                lathe([(0,.135),(.20,.195),(.215,.205),(.23,.20),(.17,.186)],n,"plank")
            fruit = ((.62,.13,.08),(.80,.66,.50),(.72,.42,.12))[i]
            with bench.shaded(*(c*.6 for c in fruit)):
                lathe([(.17,.19),(.215,.10),(.22,0)],n,"enamel")
            for k in range(lod(17,0,0)):
                r = .15*(bench.rng.random()**.5)
                a = bench.rng.uniform(0,6.28)
                t = bench.rng.uniform(.7,1.1)
                with bench.at((r*cos(a),.215+.03*(1-r/.15),r*sin(a))):
                    with bench.shaded(*(c*t for c in fruit)):
                        lathe([(-.034,.012),(-.02,.032),(.008,.036),(.028,.022),(.026,0)],7,"enamel")


def lamp():
    shade_lamp(drop=.42)


def back_door():
    half = .50
    with bench.shaded(.8):
        cover([(0,FLOOR),(.2,FLOOR),(.2,2.75),(0,2.75)],"brick",lambda u,v: Vector((-half,v,-u)))
        cover([(0,FLOOR),(.2,FLOOR),(.2,2.75),(0,2.75)],"brick",lambda u,v: Vector((half,v,-.2+u)))
    for s in SIDES:
        beam((s*(half-.04),FLOOR,-.13),(s*(half-.04),2.75,-.13),.08,.09,"coat",face=Z,bevel=.008,ends=None,keep=seen())
    beam((-half,2.70,-.13),(half,2.70,-.13),.10,.09,"coat",face=Z,bevel=.008,ends=None,keep=seen())
    panelled(-half+.08,half-.08,FLOOR+.02,2.65,-.15,((.08,.45,False),(.53,.95,False)),"coat")
    block((0,2.87,-.05),(1.4,.24,.24),"lime",bevel=.012,omit=("-z",))
    for i in range(3):
        block((0,FLOOR-.09-.17*i,.22+.30*i),(1.5,.18,.34 if i else .5),"lime",bevel=.016,omit=("-y","-z"))


def build():
    tone = grime(TOP,foot=.8,soot=.45)
    half,head = SHOP
    for i,length in around(W,D):
        holes = []
        if i==0:
            holes.append((-half,half,FLOOR,head))
            place("shopfront",shopfront,room=3,lit=True,light=(Vector((0,2.1,.05)),Z,2.2,4.6))
        elif i==2:
            holes.append((-.5,.5,FLOOR,2.75))
            place("back_door",back_door)
        spots = (-2.42,-.81,.81,2.42) if i%2==0 else (-3.2,-1.07,1.07,3.2)
        for j,x in enumerate(spots):
            h,b,t = UPPER
            holes.append((x-h,x+h,b,t))
            place("upper",upper,(x,0,0),room=(i+j*3)%3,lit=(i*3+j)%4==1,light=UPPER_LIGHT)
            if i%2 or (i==2 and abs(x)>1):
                h,b,t = LOWER
                holes.append((x-h,x+h,b,t))
                place("lower",lower,(x,0,0),room=3 if j%2 else 0,lit=(i+j)%4==0,light=LOWER_LIGHT)
        wall(length,.42,TOP,holes,tone=tone,start=(-length/2+i*1.31,0))
        name = "long" if i%2 else "wide"
        place(f"dentils_{name}",lambda q=length: dentils(q),(0,TOP,0))
        place(f"course_{name}",lambda q=length: course(q),(0,3.72,0))
        if i:
            place(f"plinth_{name}",lambda q=length: plinth(q),(0,-.56,-.01))
        if i%2:
            for s in SIDES:
                place("leader",leader,(s*2.13,0,0))
    for s in SIDES:
        for t in SIDES:
            place("corner_pier",corner_pier,(s*(W/2-.17),0,t*(D/2-.17)))
    # A cap round the wall head, the tin roof behind it, and the parapet in front.
    for i,length in around(W+.2,D+.2):
        with bench.shaded(.9):
            moulding([(-.12,TOP-.005),(.08,TOP+.02),(.08,TOP+.09),(.05,TOP+.12),(-.36,TOP+.12)],length+.18,"lime",ends=False,rings=1)
    with bench.shaded(.42,.40,.38):
        cover([(-W/2,-D/2),(W/2,-D/2),(W/2,D/2-.2),(-W/2,D/2-.2)],"tin",lambda u,v: Vector((u,TOP+.10,-v)),step=3)
    with bench.at((0,0,FRONT)):
        place("parapet",parapet)
    place("flue",flue,(-2.3,TOP+.05,-2.7))
    place("porch",porch)
    place("porch_roof",porch_roof)
    for x in POSTS:
        place("post",post,(x,0,FRONT+OUT-.17))
        for turn in ((0,) if x<0 else (pi,)) if abs(x)>2 else (0,pi):
            place("brace",brace,(x,RIM-.24,FRONT+OUT-.17),turn)
    place("goods",goods,(0,RIM+.02,FRONT+OUT+.36))
    for s in SIDES:
        place("lamp",lamp,(s*1.95,2.55,FRONT+1.15),light=GLOW)
    place("seat",bench_seat,(-2.20,FLOOR,FRONT+.42))
    place("barrels",barrels,(2.55,FLOOR,FRONT+.42),.1)
    place("baskets",baskets,(2.25,FLOOR,FRONT+1.42),-.04)
    place("crates",crates,(-1.6,0,-D/2-1.1),pi+.2)
