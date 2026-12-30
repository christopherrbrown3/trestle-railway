"""The company houses of Laurel Gap: one plan, three roofs and three porches.

A coal company built its camp from one set of drawings. HouseA has a pyramid roof and a picket
rail, HouseB a gable to the street and turned posts, HouseC a long roof with a lean-to kitchen
behind. The clapboards take the placement's colour. The front looks along +Z, the yard is y = 0.
"""
from math import cos, hypot, pi, sin

from mathutils import Vector

from frame import LAP, cased, clapboards, tin, underside, weather
from joinery import O, SIDES, X, Y, Z, beam, bench, block, board, bolt, corner, lathe, lod, slab, tube
from shell import GLOW, ashlar, bent, cover, panelled, place, roll, seen, shade_lamp
from trims import COURSE
from yard import yards

SEED = 1912
PIVOT = "House"
VARIANTS = ("HouseA","HouseB","HouseC")
BUDGET = (42000,7600,2300)
GRADE = 0.0

W,D = 6.28,6.1
FLOOR = .68
SILL = .62
ROWS = 20
HEAD = SILL+ROWS*LAP            # 3.64
LOW,HIGH = SILL+6*LAP,SILL+16*LAP
HALF = .43
DOOR = (.48,SILL+15*LAP)
SPAN,OUT = 6.1,1.88             # the porch
TOP,FRONT = HEAD-.27,2.84       # its roof, at the wall and at the eave
DUST = .10

WINDOWS = {"front":(-1.93,1.93),"side":(-1.45,1.45)}


def lining(poly, spot, drop=0):
    """Keep the undersides closed. From the next street a dark soffit needs only one face."""
    if lod.full:
        if drop:
            underside(poly,spot,drop)
        else:
            cover(poly,"plank",spot,step=9)
        return
    rect,_ = board("plank")
    order = (3,2,1,0) if drop else (0,1,2,3)
    uv = [corner(rect,u,v) for u,v in ((0,0),(1,0),(1,1),(0,1))]
    with bench.shaded(.62 if drop else 1):
        bench.surface([spot(u,v)-Y*drop for u,v in poly],[order],[tuple(uv[i] for i in order)])


def wall_front():
    holes = [(x-HALF,x+HALF,LOW,HIGH) for x in WINDOWS["front"]]+[(-DOOR[0],DOOR[0],SILL,DOOR[1])]
    clapboards(W,SILL,ROWS,holes,tone=weather(HEAD,dust=DUST))


def wall_side():
    clapboards(D,SILL,ROWS,[(x-HALF,x+HALF,LOW,HIGH) for x in WINDOWS["side"]],tone=weather(HEAD,dust=DUST))


def window():
    cased(HALF,LOW,HIGH)


WINDOW_LIGHT = (Vector((0,(LOW+HIGH)/2,.05)),Z,.4,1.3)


def door():
    half,high = DOOR
    for s in SIDES:
        beam((s*(half-.015),FLOOR,-.02),(s*(half-.015),high,-.02),.035,.13,"paint",face=Z,bevel=0,ends=None,keep=seen())
        beam((s*(half+.055),FLOOR,.028),(s*(half+.055),high+.01,.028),.115,.032,"paint",face=Z,bevel=.004,ends=None,keep=seen())
    beam((-half-.115,high+.058,.030),(half+.115,high+.058,.030),.125,.036,"paint",face=Z,bevel=.004)
    if lod.near:
        block((0,high+.132,.040),(2*half+.29,.030,.085),"paint",bevel=.007,omit=("-z",))
    beam((-half,high-.014,-.02),(half,high-.014,-.02),.034,.13,"paint",face=Z,bevel=0,ends=None,keep=seen())
    with bench.shaded(.30,.33,.27):
        panelled(-half+.03,half-.03,FLOOR+.03,high-.03,-.045,((.09,.40,False),(.49,.94,True)),"paint")
    if lod.full:
        with bench.at((half-.10,FLOOR+.95,-.02)):
            with bench.turned(pi/2,axis="X"):
                lathe([(0,.020),(.012,.018),(.03,.010),(.040,.024),(.058,.026),(.07,.012),(.071,0)],10,"brass")
    with bench.shaded(.8):
        block((0,FLOOR+.008,.045),(2*half+.10,.036,.20),"plank",bevel=.008,omit=("-y","-z"))


def footing():
    """Three rough stones, one on another, under the sills."""
    y = -.55
    for i,(w,h) in enumerate(((.52,.45),(.44,.30),(.40,.26))):
        if i==0 and not lod.full or i==1 and not lod.near:
            y += h
            continue
        t = bench.rng.uniform(.72,1.0)
        with bench.shaded(t,t*.98,t*.94):
            with bench.turned(bench.rng.uniform(-.06,.06)*lod.full):
                block((0,y+h/2,0),(w,h-.008,w*.95),"stone",bevel=.035,omit=("-y",) if i<2 else ())
        y += h


def deck():
    """Porch floor of tongue-and-groove that has settled toward one corner, and its three steps."""
    z0 = D/2
    def settle(x, z):
        return -.045*max(0,(x/SPAN+.5))*(z/OUT)-.02*sin(pi*(x/SPAN+.5))*(z/OUT)
    n = lod(40,1,1)                          # boards run out from the wall
    for i in range(n):
        x = -SPAN/2+SPAN*(i+.5)/n
        t = bench.rng.uniform(.70,1.0)
        with bench.shaded(t*.86,t*.84,t*.82):
            if lod.full:
                beam((x,FLOOR-.016+settle(x,0),z0),(x,FLOOR-.016+settle(x,OUT),z0+OUT+bench.rng.uniform(0,.018)),SPAN/n-.006,
                     .028,"plank",face=Y,bevel=0,keep=(0,1,3),cap=(False,True))
            else:
                cover([(-SPAN/2,0),(SPAN/2,0),(SPAN/2,OUT),(-SPAN/2,OUT)],"plank",
                      lambda u,v: Vector((u,FLOOR+settle(u,OUT-v),z0+OUT-v)))
    for z in ((OUT-.05,OUT/2,.10) if lod.near else (OUT-.05,)):
        beam((-SPAN/2+.02,FLOOR-.12+settle(-SPAN/2,z),z0+z),(SPAN/2-.02,FLOOR-.12+settle(SPAN/2,z),z0+z),.17,.05,"plank",face=Z,
             bevel=.005,rings=lod(6,2,2))
    for s in SIDES:
        beam((s*(SPAN/2-.03),FLOOR-.12+settle(s*SPAN/2,0),z0),(s*(SPAN/2-.03),FLOOR-.12+settle(s*SPAN/2,OUT),z0+OUT-.02),.18,.045,"plank",
             face=X*s,bevel=.005,cap=(False,True))
    for x in (-SPAN/2+.2,0,SPAN/2-.2):
        with bench.at((x,-.13,z0+OUT-.18)):
            with bench.shaded(.86):
                block((0,0,0),(.32,1.1,.32),"stone",bevel=.03,omit=("-y",))
    for i in range(3):
        y,z = FLOOR-.17*(i+1),z0+OUT+.13+.27*i
        t = bench.rng.uniform(.75,.95)
        with bench.shaded(t):
            beam((-.68,y-.02,z),(.68,y-.02+bench.rng.uniform(-.008,.008),z),.30,.042,"plank",face=Y,bevel=.008,
                 sag=.012*lod.full)
    for s in SIDES:
        beam((s*.60,FLOOR-.22,z0+OUT-.02),(s*.60,-.06,z0+OUT+.80),.24,.045,"plank",face=X*s,bevel=.005)


def porch_roof():
    """A shed roof of tin that hangs between its posts."""
    z0 = D/2
    w = SPAN+.36
    run = OUT+.28
    long_ = hypot(run,TOP-FRONT)
    def spot(u, v):
        t = v/long_
        hang = -.050*abs(sin(1.5*pi*(u/w+.5)))*(1-t)-.045*(u/w+.5)*(1-t)
        return Vector((u,FRONT+(TOP-FRONT)*t+hang,z0+run*(1-t)))
    poly = [(-w/2,0),(w/2,0),(w/2,long_),(-w/2,long_)]
    with bench.shaded(.80,.70,.62):
        tin(poly,spot)
    lining(poly,spot,.045)
    k = lod(6,3,1)
    for i in range(k):                       # the eave board follows the sag
        a,b = (spot(-w/2+w*t/k,0) for t in (i,i+1))
        beam(a+Vector((0,-.046,-.012)),b+Vector((0,-.046,-.012)),.10,.026,"paint",face=Z,bevel=0,ends=None,keep=(0,1,3))
    for s in SIDES:
        beam(spot(s*w/2,0)-Y*.055,spot(s*w/2,long_)-Y*.055,.11,.028,"paint",face=X*s,bevel=0,ends=None,keep=(0,1,3))
    if lod.near:                             # rafters show from the porch
        for i in range(lod(9,5,0)):
            u = -w/2+.25+(w-.5)*i/(lod(9,5,1)-1)
            beam(spot(u,.05)-Y*.095,spot(u,long_)-Y*.095,.045,.09,"plank",face=-Y,bevel=0,cap=(True,False),keep=(0,1,3))
    # The plate the posts carry.
    for i in range(k):
        a,b = (spot(-SPAN/2+.05+(SPAN-.1)*t/k,.36) for t in (i,i+1))
        beam(a-Y*.20,b-Y*.20,.14,.10,"paint",face=Z,bevel=.006 if lod.full else 0,ends=None)


POSTS = (-SPAN/2+.11,-1.02,1.02,SPAN/2-.11)


def stand(x):
    """Foot and head of a porch post at x: nothing here is quite upright any more."""
    z = D/2+OUT-.12
    lean = .022*sin(x*2.1+.6)
    drop = -.045*max(0,x/SPAN+.5)-.02*sin(pi*(x/SPAN+.5))
    return Vector((x,FLOOR+drop,z)),Vector((x+lean,FRONT-.10-.02*(x/SPAN+.5),z-.012))


def square_posts():
    for x in POSTS:
        a,b = stand(x)
        beam(a,b,.105,.105,"paint",face=Z,bevel=.010,ends=None)
        if lod.near:
            block(a+Y*.07,(.15,.14,.15),"paint",bevel=.008,omit=("-y",))
            block(b-Y*.03,(.15,.05,.15),"paint",bevel=.006)
    # Picket rail either side of the steps. A few pickets have gone for kindling.
    for x0,x1 in ((POSTS[0],POSTS[1]),(POSTS[2],POSTS[3])):
        a,b = stand(x0)[0],stand(x1)[0]
        for h,t in ((.20,.05),(.78,.06)):
            beam(a+Y*h,b+Y*h,t,.075,"paint",face=Y,bevel=.006,ends=None)
        rail(a,b)
    for x in (POSTS[0],POSTS[3]):
        a = stand(x)[0]
        b = Vector((x,FLOOR,D/2+.03))
        for h,t in ((.20,.05),(.78,.06)):
            beam(a+Y*h,b+Y*h,t,.075,"paint",face=Y,bevel=.006,ends=None)
        rail(a,b)


def rail(a, b):
    n = max(2,round((b-a).length/lod(.125,.25,.6)))
    out = (b-a).cross(Y)
    for i in range(1,n):
        if lod.full and bench.rng.random()<.07:
            continue
        p = a.lerp(b,i/n)
        tip = bench.rng.uniform(-.006,.006)*lod.full
        beam(p+Y*.20,p+Y*.78+X*tip,lod(.032,.05,.09),.022,"paint",face=out,bevel=0,ends=None,keep=(0,1,2,3) if lod.full else (0,2))


def turned_posts():
    """Bought from a mill catalogue: turned posts with sawn brackets."""
    for x in POSTS:
        a,b = stand(x)
        high = (b-a).length
        with bench.at(a,X,(b-a).normalized()):
            for y,h in ((.35,.70),(high-.20,.40)):
                beam((0,y-h/2,0),(0,y+h/2,0),.11,.11,"paint",face=Z,bevel=.008,ends="iron" if lod.full and y<1 else None,cap=(False,True))
            if lod.near:
                lathe([(.70,.052),(.74,.036),(.77,.054),(.80,.036),(1.0,.043),(1.30,.049),(high-.62,.036),(high-.56,.054),
                       (high-.50,.036),(high-.44,.036),(high-.40,.052)][::lod(1,2,1)],lod(12,6,4),"paint")
            else:
                block((0,high/2,0),(.08,high,.08),"paint",omit=("-y","y"))
        if lod.near:
            for s in SIDES:
                if abs(x+s*.4)>SPAN/2:
                    continue
                k = lod(7,3,1)
                knots = [b+Vector((s*(.05+.34*(1-cos(t))),-.10-.36*(1-sin(t)),0)) for t in (pi/2*i/k for i in range(k+1))]
                bent(knots,.035,.06,"paint",face=Z,bevel=.004)


def crossed_posts():
    """Plain posts with a crossed rail, one arm of it gone."""
    for i,x in enumerate(POSTS):
        a,b = stand(x)
        beam(a,b,.115,.115,"plank",face=Z,bevel=.012,ends=None)
        if lod.near:
            for s in SIDES:
                if abs(x+s*.4)<SPAN/2:
                    beam(b+Vector((s*.02,-.46,0)),b+Vector((s*.40,-.06,0)),.07,.05,"plank",face=Z,bevel=.005)
    for k,(x0,x1) in enumerate(((POSTS[0],POSTS[1]),(POSTS[2],POSTS[3]))):
        a,b = stand(x0)[0],stand(x1)[0]
        beam(a+Y*.80,b+Y*.78,.10,.045,"plank",face=Y,bevel=.006,ends=None)
        middle = (a+b)/2
        beam(middle+Y*.10,middle+Y*.78,.07,.04,"plank",face=Z,bevel=.005,ends=None)
        for j,(p,q) in enumerate(((a,middle),(middle,b))):
            beam(p+Y*.12,q+Y*.74,.065,.030,"plank",face=Z,bevel=.004,ends=None)
            if k or j:
                beam(p+Y*.74+Z*.012,q+Y*.12+Z*.012,.065,.030,"plank",face=Z,bevel=.004,ends=None)


def gable(width, peak):
    """The triangle under a roof: more boards, a small louvre and rake boards."""
    rise = peak-HEAD
    rows = int(rise/LAP)+1
    clapboards(width,HEAD,rows,span=lambda y: max(0,(peak-y)/rise*width/2),top=peak,tone=weather(peak))
    beam((-width/2,HEAD-.01,.034),(width/2,HEAD-.01,.034),.15,.034,"paint",face=Z,bevel=.004,ends=None,keep=seen())


def louvre():
    half,low,high = .27,0,.74
    if not lod.near:                         # its frame, and the dark between the slats
        a,b,c = half+.07,low-.06,high+.06
        cover([(-a,b),(a,b),(a,c),(-a,c)],"paint",lambda u,v: Vector((u,v,.026)))
    with bench.shaded(.22 if lod.near else .45):
        cover([(-half,low),(half,low),(half,high),(-half,high)],"plank",lambda u,v: Vector((u,v,.030)))
    for i in range(lod(8,4,0)):
        y = low+high*(i+.5)/lod(8,4,1)
        beam((-half,y,.045),(half,y,.045),.085 if lod.full else .12,.012,"paint",face=Vector((0,.8,1)),bevel=0,ends=None,keep=(0,1,2))
    if not lod.near:
        return
    for s in SIDES:
        beam((s*(half+.03),low-.02,.05),(s*(half+.03),high+.02,.05),.08,.05,"paint",face=Z,bevel=.004,ends=None,keep=seen())
    for y in (low-.03,high+.03):
        beam((-half-.08,y,.055),(half+.08,y,.055),.075,.065,"paint",face=Z,bevel=.004)


def flue(height):
    """A brick stack with a corbelled head, black at the top."""
    w = .56
    for i in range(4):
        with bench.turned(i*pi/2):
            with bench.at((0,0,w/2)):
                cover([(-w/2,0),(w/2,0),(w/2,height),(-w/2,height)],"brick",start=(i*.77,0),step=lod(.4,1.2,9),
                      tone=lambda u,v: (1-.62*max(0,1-(height-v)/.55),)*3)
    with bench.shaded(.50):
        block((0,height+COURSE/2,0),(w+.09,COURSE,w+.09),"brick",bevel=.005,omit=("y",) if lod.near else ("y","-y"))
        block((0,height+COURSE*1.5,0),(w+.16,COURSE,w+.16),"brick",bevel=.005)
    with bench.shaded(.12):
        block((0,height+COURSE*2+.002,0),(w-.22,.004,w-.22),"slag",bevel=0,omit=("-y",))
    with bench.shaded(.55,.57,.56):          # flashing
        block((0,.02,0),(w+.05,.24,w+.05),"tin",bevel=0,omit=("-y",))


def stovepipe():
    with bench.shaded(.42,.36,.33):
        n = lod(12,6,4)
        lathe([(-.3,.075),(1.02,.075)],n,"tin")
        lathe([(.0,.16),(.03,.09)],n,"tin")
        if lod.near:
            lathe([(1.10,.17),(1.20,.03),(1.21,0)],n,"tin")
            lathe([(1.10,.165),(1.19,.03)],n,"tin",inside=True)
            for s in SIDES:
                beam((s*.07,1.0,0),(s*.12,1.12,0),.02,.006,"iron",bevel=0,ends=None)


def porch_lamp():
    shade_lamp(arm=.26)


def washtub():
    """A zinc tub on its nail by the kitchen door."""
    with bench.turned(pi/2,axis="X"):
        n = lod(22,10,6)
        with bench.shaded(.86,.89,.92):
            lathe([(.27,.215),(.27,.21),(.02,.30),(.012,.312),(0,.312)][::-1],n,"tin")
            lathe([(.27,.215),(.272,0)],n,"tin")


def rocker():
    """A slatted rocking chair."""
    if not lod.near:
        return
    with bench.shaded(.46,.33,.24):
        for s in SIDES:
            k = lod(8,4,2)
            bent([Vector((s*.25,.045+.09*((i/k-.5)*2)**2,-.42+.86*i/k)) for i in range(k+1)],.035,.045,"paint",face=X,bevel=.005)
            tube([(s*.25,.06,.20),(s*.25,.66,.22)],.019,lod(7,4,3),"iron",caps=(False,True))
            tube([(s*.23,.07,-.20),(s*.23,.42,-.21),(s*.22,1.14,-.38)],.019,lod(7,4,3),"iron",caps=(False,True))
            beam((s*.26,.67,-.26),(s*.26,.665,.27),.065,.022,"paint",face=Y,bevel=.005)
        beam((0,.41,-.22),(0,.43,.23),.48,.030,"paint",face=Y,bevel=.008)
        for i in range(lod(5,3,1)):
            x = -.16+.32*i/max(1,lod(5,3,1)-1) if lod.near else 0
            beam((x,.45,-.215),(x,1.06,-.36),lod(.045,.07,.4),.014,"paint",face=Z,bevel=.003,ends=None)
        beam((-.23,1.09,-.37),(.23,1.09,-.37),.12,.022,"paint",face=Z,bevel=.006)


def bucket():
    if not lod.near:
        return
    n = lod(16,8,5)
    with bench.shaded(.82,.85,.88):
        lathe([(0,.105),(.27,.150),(.28,.156)],n,"tin")
        lathe([(.18,.0),(.18,.13),(.275,.146)],n,"tin",inside=True)
    if lod.full:
        tube([Vector((.152*cos(t),.265-.10*sin(t),.13*sin(t))) for t in (pi*i/9 for i in range(10))],.004,5,"iron",caps=(False,False))


def kindling():
    """Stove wood stacked against the wall."""
    n,rows = lod(11,5,1),lod(6,3,1)
    if not lod.near:
        with bench.shaded(.8):
            block((0,.36,.17),(1.6,.72,.32),"ends",omit=("-y","-z"))
        return
    with bench.shaded(.16):
        block((0,.33,.09),(1.5,.62,.14),"plank",bevel=0,omit=("-y","-z"))
    for j in range(rows):
        for i in range(n-(j%2)):
            r = 1.6/n/2*bench.rng.uniform(.86,1.0)
            x = -.8+1.6/n*(i+.5+.5*(j%2))
            y = .72/rows*(j+.5)
            long_ = bench.rng.uniform(.27,.33)
            t = bench.rng.uniform(.75,1.15)
            with bench.shaded(t,t*.93,t*.82):
                with bench.at((x,y,.0),X,Z,-Y):
                    sides = lod(6,4,4)
                    lathe([(.02,r),(.02+long_,r)],sides,"plank",lengthwise=True,phase=bench.rng.uniform(0,6))
                    with bench.shaded(1.25,1.12,.95):
                        lathe([(.02+long_,r),(.022+long_,0)],sides,"ends")


def pyramid():
    """HouseA's roof: four planes to a short ridge, a stack through the middle."""
    over = .33
    w,d = W/2+over,D/2+over
    base,peak = HEAD-.07,6.05
    ridge = .55
    def plane(half, run, top, sag):
        long_ = hypot(run,peak-base)
        def spot(u, v):
            t = v/long_
            return Vector((u,base+(peak-base)*t-sag*sin(pi*t)*cos(pi*u/(2*half)),run*(1-t)))
        poly = [(-half,0),(half,0),(top,long_),(-top,long_)] if top else [(-half,0),(half,0),(0,long_)]
        tin(poly,spot)
        lining([(-half,0),(half,0),(half-.5,.62),(-half+.5,.62)],spot,.05)
        k = lod(3,1,1)
        for i in range(k):
            a,b = (spot(-half+2*half*t/k,0)-Y*.054 for t in (i,i+1))
            beam(a,b,.115,.026,"paint",face=Z,bevel=0,ends=None,keep=(0,1,3))
    with bench.shaded(.74,.52,.44):
        for i in range(4):
            with bench.turned(i*pi/2):
                if i%2:
                    with bench.at((0,0,ridge)):
                        plane(d,w-ridge,0,.035)
                else:
                    plane(w,d,ridge,.045)
        for s in SIDES:
            for t in SIDES:
                roll((s*w,base+.012,t*d),(s*ridge,peak+.012,0),.045,.060)
        roll((-ridge-.04,peak+.02,0),(ridge+.04,peak+.02,0),.055,.095)


def gabled(width, depth, peak, tint, sag):
    """Two planes on a ridge along Z, with rake boards and a ridge that dips in the middle."""
    over,ends = .34,.30
    half,long_z = width/2+over,depth+2*ends
    rise = (peak-HEAD)*(half/(width/2))
    top = peak+.07
    long_ = hypot(half,rise)
    for s in SIDES:
        with bench.turned(s*pi/2):
            def spot(u, v):
                t = v/long_
                return Vector((u,top-rise*(1-t)-sag*cos(pi*u/long_z)*(.35+.65*t),half*(1-t)))
            poly = [(-long_z/2,0),(long_z/2,0),(long_z/2,long_),(-long_z/2,long_)]
            with bench.shaded(*tint):
                tin(poly,spot)
            lining(poly,spot,.05)
            k = lod(4,2,1)
            for i in range(k):
                a,b = (spot(-long_z/2+long_z*t/k,0)-Y*.046 for t in (i,i+1))
                beam(a,b,.10,.026,"paint",face=Z,bevel=0,ends=None,keep=(0,1,3))
            for e in SIDES:                  # rake boards
                a,b = spot(e*long_z/2,0)-Y*.075,spot(e*long_z/2,long_)-Y*.075
                beam(a,b,.15,.030,"paint",face=X*e,bevel=.004,ends=None,keep=(0,1,3))
            if lod.near:
                for i in range(lod(9,4,1)):  # rafter tails
                    u = -long_z/2+.4+(long_z-.8)*i/(lod(9,4,2)-1)
                    beam(spot(u,.03)-Y*.095,spot(u,.42)-Y*.095,.045,.085,"plank",face=-Y,bevel=0,ends="ends",keep=(0,1,3))
    with bench.shaded(*tint):
        k = lod(4,2,1)
        for i in range(k):
            a,b = (Vector((0,top+.012-sag*cos(pi*(t/k-.5)),long_z*(t/k-.5))) for t in (i,i+1))
            roll(a,b,.055,.13*(peak-HEAD)/(width/2)*.95)


def kitchen():
    """HouseC's lean-to, boarded upright, with its own low tin roof."""
    w,d = 5.1,2.0
    low,high = 2.55,3.25
    n = lod(int(w/.24),1,1)
    for i,(length,out) in enumerate(((w,d),(d,w/2),(d,w/2))):
        turn = (0,pi/2,-pi/2)[i]
        with bench.at((0,0,d/2 if i else 0)):
            with bench.turned(turn):
                with bench.at((0,0,out)):
                    count = lod(round(length/.24),1,1)
                    for j in range(count):
                        x = -length/2+length*(j+.5)/count
                        # Sides rise toward the house; which end that is depends on the side.
                        def top(q):
                            if i==0:
                                return low
                            back = .5+(q/length)*(1 if i==1 else -1)
                            return low+(high-low)*back
                        t = bench.rng.uniform(.82,1.04)
                        a,b = x-length/count/2,x+length/count/2
                        with bench.shaded(t):
                            cover([(a,.40),(b,.40),(b,top(b)),(a,top(a))],"plank",
                                  lambda u,v: Vector((u,v,0)),step=lod(1.0,2,9),tone=weather(3.2,dust=.12))
                        if lod.full and j:
                            beam((a,.40,.012),(a,top(a),.012),.055,.024,"plank",face=Z,bevel=0,ends=None,keep=(0,1,3))
    run = d+.32
    long_ = hypot(run,high-low+.1)
    def spot(u, v):
        t = v/long_
        return Vector((u,low-.03+(high-low+.12)*t-.03*sin(pi*(u/w+.5))*(1-t),run*(1-t)))
    poly = [(-w/2-.22,0),(w/2+.22,0),(w/2+.22,long_),(-w/2-.22,long_)]
    with bench.shaded(.66,.48,.40):
        tin(poly,spot)
    lining(poly,spot,.04)
    beam(spot(-w/2-.22,0)-Y*.05,spot(w/2+.22,0)-Y*.046,.10,.026,"plank",face=Z,bevel=0,keep=(0,1,3))
    for s in SIDES:
        beam(spot(s*(w/2+.22),0)-Y*.046,spot(s*(w/2+.22),long_)-Y*.046,.10,.026,"plank",face=X*s,bevel=0,ends=None,keep=(0,1,3))
    for x in (-w/2+.2,w/2-.2):
        block((x,0,d-.2),(.36,.9,.36),"stone",bevel=.03,omit=("-y",))


def kitchen_window():
    cased(.32,1.30,2.15,cols=2,rows=1,casing=.09,crown=False)


def kitchen_door():
    """A boarded door on two battens, with a plank step."""
    half,low,high = .42,.52,2.38
    n = lod(6,1,1)
    for i in range(n):
        t = bench.rng.uniform(.62,.78)
        with bench.shaded(t,t*.98,t*.92):
            beam((-half+2*half*(i+.5)/n,low,.026),(-half+2*half*(i+.5)/n,high,.026),2*half/n-.006*(n>1),.04,"plank",face=Z,bevel=0,
                 keep=seen())
    if not lod.near:
        with bench.shaded(.78):
            block((0,.30,.30),(1.05,.24,.56),"plank",omit=("-y","-z"))
        return
    for s in SIDES:
        beam((s*(half+.05),low,.035),(s*(half+.05),high+.09,.035),.09,.05,"paint",face=Z,bevel=.004)
    beam((-half,high+.045,.035),(half,high+.045,.035),.09,.05,"paint",face=Z,bevel=.004,ends=None)
    if lod.near:
        for y in (low+.25,high-.25):
            beam((-half+.04,y,.058),(half-.04,y,.058),.12,.026,"plank",face=Z,bevel=.004)
    if lod.full:
        for y in (low+.25,high-.25):
            beam((-half+.02,y,.074),(-.05,y,.074),.04,.008,"iron",face=Z,bevel=0)
        block((half-.08,1.42,.055),(.03,.14,.03),"iron",bevel=.004)
    with bench.shaded(.78):
        block((0,.40,.22),(1.05,.07,.42),"plank",bevel=.010)
        block((0,.14,.50),(1.05,.07,.30),"plank",bevel=.010)
        for s in SIDES:
            block((s*.46,.10,.20),(.07,.55,.34),"plank",bevel=.005,omit=("y","-y"))


def build(kind):
    """The body every house shares, then what makes this one itself."""
    for i in range(4):
        with bench.turned(i*pi/2):
            side = i%2
            with bench.at((0,0,(W if side else D)/2)):
                place("wall_side" if side else "wall_front",wall_side if side else wall_front)
                for j,x in enumerate(WINDOWS["side" if side else "front"]):
                    if i==2 and kind=="HouseC":
                        continue                 # the kitchen stands against this wall
                    place("window",window,(x,0,0),room=(i*2+j*3+VARIANTS.index(kind))%4,lit=(i+j+VARIANTS.index(kind))%3==0,
                          light=WINDOW_LIGHT)
                if not side:
                    place("door",door,lit=i==0,room=0,light=None)
    for s in SIDES:
        for t in SIDES:
            # The corner board's two faces look out along +Z and +X.
            place("corner",corner_boards,(s*W/2,0,t*D/2),{(1,1):0,(1,-1):pi/2,(-1,-1):pi,(-1,1):-pi/2}[(s,t)])
    for x in (-W/2+.25,0,W/2-.25):
        for z in (-D/2+.25,0,D/2-.25):
            if x or z or lod.full:
                place("footing",footing,(x,0,z))
    # Sills on the stones, and the dark under the floor.
    with bench.shaded(.62):
        for s in SIDES:
            beam((-W/2-.01,.53,s*(D/2-.08)),(W/2+.01,.53,s*(D/2-.08)),.20,.18,"plank",face=Z*s,bevel=.010,keep=(0,1,2,3))
            beam((s*(W/2-.08),.53,-D/2+.1),(s*(W/2-.08),.53,D/2-.1),.20,.18,"plank",face=X*s,bevel=.010,ends=None)
        lining([(-W/2,-D/2),(W/2,-D/2),(W/2,D/2),(-W/2,D/2)],lambda u,v: Vector((u,.56,v)))
        lining([(-SPAN/2,0),(SPAN/2,0),(SPAN/2,OUT-.1),(-SPAN/2,OUT-.1)],lambda u,v: Vector((u,FLOOR-.075,D/2+v)))
    with bench.at((0,0,D/2)):
        place("porch_lamp",porch_lamp,(.78,2.72,.28),light=GLOW)
    place("deck",deck)
    place("porch_roof",porch_roof)
    with bench.turned(pi):                   # two steps up to the back door
        if kind!="HouseC":
            for k in range(3):
                with bench.shaded(.8-.06*k):
                    block((0,FLOOR-.05-.2*k,D/2+.24+.28*k),(1.1,.07,.50 if k==0 else .30),"plank",bevel=.010)
            for s in SIDES:
                beam((s*.48,FLOOR-.10,D/2),(s*.48,-.05,D/2+.92),.22,.05,"plank",face=X*s,bevel=.005)
    if kind=="HouseA":
        pyramid()
        place("square_posts",square_posts)
        place("flue",lambda: flue(1.35),(0.0,5.55,-.42))
        place("rocker",rocker,(-1.95,FLOOR-.012,D/2+.72),.35)
        with bench.at((W/2,0,-.05)):
            place("kindling",kindling,(0,0,.02),pi/2)
    elif kind=="HouseB":
        gabled(W,D,6.30,(.62,.63,.62),.05)
        for i in (0,2):
            with bench.turned(i*pi/2):
                place("gable_front",lambda: gable(W,6.30),(0,0,D/2))
                place("louvre",louvre,(0,4.35,D/2))
        place("turned_posts",turned_posts)
        place("flue",lambda: flue(1.35),(.95,5.35,-1.1))
        place("bucket",bucket,(1.25,FLOOR-.02,D/2+.34))
        with bench.turned(-pi/2):
            place("washtub",washtub,(0,1.75,W/2+.035))
    else:
        with bench.turned(pi/2):
            gabled(D,W,5.75,(.50,.46,.43),.065)
            for i in (0,2):
                with bench.turned(i*pi/2):
                    place("gable_side",lambda: gable(D,5.75),(0,0,W/2))
                    place("louvre",louvre,(0,4.15,W/2))
        place("crossed_posts",crossed_posts)
        place("flue",lambda: flue(1.35),(-1.3,5.05,0))
        with bench.turned(pi):
            place("kitchen",kitchen,(0,0,D/2))
            place("kitchen_door",kitchen_door,(1.05,0,D/2+2.0))
            place("kitchen_window",kitchen_window,(-1.05,0,D/2+2.0),room=1,lit=True,light=(Vector((0,1.7,.05)),Z,.3,.8))
            place("stovepipe",stovepipe,(1.45,2.95,D/2+.8))
        place("rocker",rocker,(1.95,FLOOR-.045,D/2+.75),-.3)
        place("bucket",bucket,(-1.1,FLOOR-.02,D/2+.30))
        with bench.at((-W/2,0,.05)):
            place("kindling",kindling,(-.02,0,0),-pi/2)
    yards(kind,kindling)


def corner_boards():
    """Two boards that meet at the corner of the frame."""
    beam((-.050,SILL-.01,.022),(-.050,HEAD,.022),.115,.036,"paint",face=Z,bevel=.004,ends=None,keep=seen())
    beam((.022,SILL-.01,-.050),(.022,HEAD,-.050),.115,.036,"paint",face=X,bevel=.004,ends=None,keep=seen())
