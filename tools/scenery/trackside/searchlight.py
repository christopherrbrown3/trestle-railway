"""Two-head searchlight signal: mast, ladder, platform, hooded heads and a relay case.

The mast stands on the origin. The heads look along +X, turned a little toward the line
on +Z, so a crew on the near track meets them full face. The upper lens takes its aspect
from each placement; the lower one stays red.
"""
from math import cos, pi, radians, sin, tau

from fittings import glowing, panel, pier
from joinery import (O, SIDES, X, Y, Z, beam, bench, block, bolt, corner, lathe, lod, patchwork, placard, ring, slab,
                     tube)
from mathutils import Vector
from trims import RECTS

SEED = 382
REACH = .55
MAST = .070
TOP = 6.02
PIPE = RECTS["mast"][1][0]                  # the strip's length. Its rusty end stands on the ground
HEADS = (5.42,3.56)
DECK = 4.44
TOE = radians(12)
BEAM = Vector((cos(TOE),0,sin(TOE)))
SIDE = Vector((sin(TOE),0,-cos(TOE)))       # to the right of someone facing the lens
FRONT = .42                                 # the background stands this far ahead of the mast
R = .455
LADDER = -.60
# Where the game hangs a halo after dark, and which way the lens looks.
MARKERS = {name:(BEAM*(FRONT+.05)+Y*y,BEAM) for name,y in zip(("SignalUpper","SignalLower"),HEADS)}


def base():
    """Poured block, cast shoe with four ribs, anchor bolts."""
    pier(0,0,.14,.42,.38)
    with bench.at((0,.14,0)):
        lathe([(0,.215),(.030,.215),(.045,.200),(.052,.115),(.20,.092),(.215,.100),(.245,.100),(.250,.076)] if lod.full else
              [(0,.21),(.04,.205),(.05,.11),(.25,.085)] if lod.near else [(0,.2),(.25,.08)],lod(20,10,5),"mast",around=1,
              lengthwise=True,start=PIPE)
        if lod.full:
            for i in range(4):
                with bench.turned(tau*i/4+pi/4):
                    outline = [(.085,.045),(.190,.045),(.105,.190),(.085,.190)]
                    slab(outline,-.008,.008,"mast")
                    bolt((0,.045,.168),Y,.019)
    if lod.full:
        # Number plate for the maintainers, as the timetable lists it.
        with bench.at((0,2.36,0),SIDE,Y,BEAM):
            with bench.at((0,0,MAST+.012)):
                placard("plate",(.36,.22,.004),bevel=.001,edge="iron",back=None)
                for y in SIDES:
                    bolt((0,y*.085,.004),Z,.007,washer=False)
            for y in SIDES:
                block((0,y*.07,MAST*.55),(.17,.022,MAST*1.1),"iron",bevel=.003)


def mast():
    n = lod(18,10,5)
    knots = [(0,TOP,0),(0,.36,0)]
    tube(knots,MAST,n,"mast",start=0,caps=(False,False))
    with bench.at((0,TOP,0)):
        # Cap, ball and spike.
        lathe([(-.05,.082),(.012,.084),(.024,.074),(.040,.040),(.062,.030),(.078,.044),(.108,.064),(.138,.060),(.164,.036),
               (.180,.020),(.200,.028),(.216,.022),(.33,.0)] if lod.full else
              [(-.05,.083),(.03,.07),(.06,.03),(.11,.064),(.17,.03),(.33,0)] if lod.near else [(-.03,.08),(.12,.06),(.3,0)],
              lod(18,8,4),"mast",around=1,lengthwise=True)
    if lod.full:
        for y in (.92,1.86,2.92,4.06,4.90):
            clamp(y)


def clamp(y, r=MAST, wide=.045):
    """A two-piece band with its bolts at the sides."""
    with bench.at((0,y,0)):
        lathe([(-wide/2,r),(-wide/2,r+.010),(wide/2,r+.010),(wide/2,r)],18,"case",around=1)
        for s in SIDES:
            block((0,0,s*(r+.024)),(.016,wide,.034),"case",bevel=.003)
            block((.018,0,s*(r+.026)),(.012,wide*.9,.030),"case",bevel=.002)
            bolt((.024,0,s*(r+.028)),X,.008,washer=False)


def head(y, top):
    """Background, lens, hood and housing. Local +Z looks down the line."""
    with bench.at(BEAM*FRONT+Y*y,SIDE,Y,BEAM):
        n = lod(44,18,9)
        plate = RECTS["disc"][0]
        def face(x, y_):
            return corner(plate,.5+x/.96,.5-y_/.96)
        rim = R if lod.full else R+.010         # the rolled edge, which only shows close up
        rows = [.118,.30,R-.012,R] if lod.full else [0,rim]
        deep = [.0,.0,.002,.012] if lod.full else [0,0]
        points,faces,corners = [],[],[]
        for r,z in zip(rows,deep):
            points += [Vector((r*sin(tau*i/n),r*cos(tau*i/n),z)) for i in range(n)]
        if lod.full:
            for j in range(len(rows)-1):
                for i in range(n):
                    k = (i+1)%n
                    ids = (j*n+i,(j+1)*n+i,(j+1)*n+k,j*n+k)
                    faces.append(ids[::-1])
                    corners.append(tuple(face(points[q].x,points[q].y) for q in ids[::-1]))
        else:
            ids = tuple(range(n,2*n))[::-1]
            faces.append(ids)
            corners.append(tuple(face(points[q].x,points[q].y) for q in ids))
        bench.surface(points,faces,corners)
        # Back of the plate and its rolled edge.
        with bench.at(O,-X,Y,-Z):
            back = [Vector((rim*sin(tau*i/n),rim*cos(tau*i/n),.004 if lod.full else .012)) for i in range(n)][::-1]
            bench.surface(back,[tuple(range(n))],[tuple(face(p.x,p.y) for p in back)])
        with bench.at(O,X,Z):
            if lod.full:
                lathe([(-.004,R),(-.002,R+.010),(.010,R+.013),(.018,R+.006),(.012,R-.003)],n,"black",around=1)
            elif lod.near:
                lathe([(-.012,rim),(.0,rim)],n,"black",around=1)
            # Bezel and lens.
            if lod.full:
                lathe([(.0,.172),(.012,.172),(.016,.166),(.016,.128),(.030,.124),(.030,.110)],32,"black",around=1)
                for i in range(8):
                    a = tau*(i+.5)/8
                    bolt((.150*sin(a),.016,.150*cos(a)),Y,.0085,washer=False)
            glowing("clear" if top else "stop",
                    [(.024,.112),(.036,.090),(.045,.055),(.049,0)] if lod.full else [(.03,.115),(.05,0)] if lod.near else [(.05,.14),(.06,0)],
                    lod(28,12,6),reach=.128,day=.62,night=1.0,skin=.03,tinted=top)
        hood(top)
        housing()


def hood(top):
    """A sheet visor, longest above the lens and open below."""
    n = lod(22,8,5)
    reach = radians(142)
    def length(a):
        return .185+.175*(.5+.5*cos(a))**.75
    rings = {"out":[],"in":[]}
    for i in range(n+1):
        a = -reach+2*reach*i/n
        for key,r in (("out",.150),("in",.1445 if lod.full else .150)):
            tip = 1.05*r
            rings[key].append((Vector((r*sin(a),r*cos(a),.014)),Vector((tip*sin(a),tip*cos(a),length(a))),a))
    spot = patchwork("black")
    points,faces,corners = [],[],[]
    for base_,tip,a in rings["out"]:
        points += [base_,tip]
    for i in range(n):
        faces.append((2*i+2,2*i,2*i+1,2*i+3))
        u0,u1 = .15*(i/n)*2*reach,.15*((i+1)/n)*2*reach
        corners.append((spot(u1,0),spot(u0,0),spot(u0,.34),spot(u1,.34)))
    bench.surface(points,faces,corners)
    # The inside catches the beam: brightest at the lens, dark at the lip.
    rect = RECTS["lens"][0]
    row = 0 if top else 2
    points,faces,corners,tints = [],[],[],[]
    for base_,tip,a in rings["in"]:
        mid = base_.lerp(tip,.38)
        points += [base_,mid,tip]
        tints += [(.13,.24,.045),(.035,.085,.045),(.0,.012,.045)]
    def lit(k, a):
        return corner(rect,.5+k*sin(a),(row+.5+k*cos(a))/4)
    for i in range(n):
        a,b = rings["in"][i][2],rings["in"][i+1][2]
        for j,(k0,k1) in enumerate(((.24,.33),(.33,.40))):
            p,q = 3*i+j,3*i+3+j
            faces.append((p,q,q+1,p+1))
            corners.append((lit(k0,a),lit(k0,b),lit(k1,b),lit(k1,a)))
    with bench.lit():
        bench.surface(points,faces,corners,1.0 if top else 0.0,tints)
    if lod.full:
        # Rolled lip.
        tube([tip for _,tip,_ in rings["out"]],.0055,5,"black",caps=(True,True))


def housing():
    """Cast case behind the plate, on a shelf bracket that clamps the mast."""
    w,h,d = .27,.35,.285
    z = -.012-d/2
    if lod.full:
        block((0,.01,z),(w,h,d),"black",bevel=.030)
        # Door joint, hinges, latch, eye and vent.
        block((0,.01,z-.055),(w+.012,h+.012,.018),"black",bevel=.006)
        for y in (-.09,.11):
            tube([(-w/2-.012,y-.030,z-.055),(-w/2-.012,y+.030,z-.055)],.013,8,"iron")
        block((w/2+.014,.01,z-.055),(.022,.075,.040),"iron",bevel=.005)
        ring([Vector((.030*sin(q),h/2+.034+.030*cos(q),z)) for q in (tau*i/12 for i in range(12))],.007,"iron",5)
        with bench.at((0,h/2+.008,z+.075)):
            lathe([(0,.040),(.018,.040),(.024,.052),(.036,.048),(.044,.0)],14,"black",around=1)
        block((0,-.10,z-d/2-.002),(.16,.055,.006),"plate",bevel=.0)
    else:
        block((0,.01,z),(w,h,d),"black",omit=("z",) if lod.near else ("z","-y"))
    # Shelf, knee and saddle on the mast.
    m = -FRONT
    if lod.full:
        block((0,-.185,(m+z+.06)/2),(.15,.026,z+.06-m),"case",bevel=.006)
        beam((0,-.36,m+MAST),(0,-.19,z+.03),.034,.022,"case",face=X,bevel=.004,rings=2,ends=None)
        for y in (-.36,-.185,.13):
            with bench.at((0,y,m)):
                lathe([(-.030,MAST),(-.030,MAST+.014),(.030,MAST+.014),(.030,MAST)],18,"case",around=1)
            for s in SIDES:
                bolt((s*(MAST+.024),y,m+.02),Z,.010,washer=False)
                block((s*(MAST+.022),y,m),(.034,.055,.032),"case",bevel=.005)
        block((0,.13,(m+z-d/2)/2),(.10,.05,abs(m-(z-d/2))),"case",bevel=.006)
        # Flexible cable from the case into the mast.
        start = Vector((.06,-.165,z-.06))
        tube([start,start+Vector((.012,-.10,-.01)),start+Vector((.02,-.20,-.05)),start+Vector((.0,-.27,-.11)),
              Vector((.025,-.40,m+MAST+.004)),Vector((.012,-.52,m+MAST-.006))],.013,8,"rope",index=None)
    elif lod.near:
        block((0,-.19,(m+z)/2),(.13,.03,abs(z-m)),"case",omit=("z","-z"))


def access():
    """Ladder behind the mast, a grating to stand on and a hoop to lean back against."""
    x,low,high = LADDER,.04,DECK+.98
    wide = .205
    for s in SIDES:
        if lod.near:
            beam((x,high,s*wide),(x,low,s*wide),.011,.050,"mast",face=X,bevel=.002,rings=2,ends=None,start=.4)
        else:
            beam((x,high,s*wide),(x,-.06,s*wide),.03,.03,"mast",face=X,bevel=0,rings=2,ends=None,start=.4)
    if lod.near:
        block((x-.01,.0,0),(.17,.12,.56),"stone",bevel=.014,omit=("-y",))
    n = int((high-low-.4)/.305)
    for i in range(n+1 if lod.near else 5):
        y = low+.36+i*(.305 if lod.near else 1.12)
        tube([(x,y,-wide),(x,y,wide)],lod(.0095,.013,.018),lod(6,3,3),"bar",index=1,caps=(False,False))
    # Stays from the mast.
    for y in ((.92,1.86,2.92) if lod.full else (1.86,) if lod.near else ()):
        for s in SIDES:
            beam((-MAST*.6,y,s*(MAST+.012)),(x,y,s*wide),.034 if lod.full else .04,.009,"mast",face=Y,bevel=0,rings=2,ends=None)
    # Platform.
    a,b,half = LADDER+.035,-.085,.37
    if lod.full:
        # Bearing bars on edge, cross rods, and an angle frame round them.
        count = 15
        for i in range(count):
            z = -half+.012+(2*half-.024)*i/(count-1)
            block(((a+b)/2,DECK-.016,z),(b-a,.030,.0055),"iron",bevel=0,omit=("-y",))
        for i in range(5):
            xx = a+(b-a)*(i+.5)/5
            tube([(xx,DECK-.004,-half),(xx,DECK-.004,half)],.0042,4,"iron",caps=(False,False))
        for xx in (a,b):
            block((xx,DECK-.022,0),(.010,.050,2*half+.02),"mast",bevel=.002)
        for s in SIDES:
            block(((a+b)/2,DECK-.022,s*(half+.005)),(b-a,.050,.010),"mast",bevel=.002)
            beam((a+.05,DECK-.045,s*half*.72),(-MAST*.5,DECK-.42,s*(MAST+.006)),.032,.010,"mast",face=X,bevel=.0,rings=2,ends=None)
    else:
        block(((a+b)/2,DECK-.02,0),(b-a,.045,2*half),"mast",skins={"y":"fit:grate","-y":"fit:grate"} if lod.near else {"y":"grate"},
              omit=() if lod.near else ("-y",))
    # Hoop: two posts, a bent rail and a knee rail.
    rail = DECK+.94
    r = lod(.0145,.018,.024)
    k = lod(8,4,3)
    for y in ((rail,DECK+.48) if lod.near else (rail,)):
        for s in SIDES:
            tube([(-MAST*.5,y,s*(MAST+.01)),(-.14,y,s*(half-.015)),(a-.01,y,s*(half-.015))],r*(1 if y==rail else .8),k,
                 "mast",caps=(False,False))
    if lod.near:
        for s in SIDES:
            tube([(a+.004,DECK-.03,s*(half-.015)),(a+.004,rail,s*(half-.015))],r,k,"mast",caps=(False,False))
            if lod.full:
                tube([(-.16,DECK-.03,s*(half-.015)),(-.16,rail,s*(half-.015))],r*.9,k,"mast",caps=(False,False))


def relay_case():
    """Sheet-steel case on a slab, door toward the line, with its conduit to the mast."""
    x,z = .80,-.14
    w,h,d = .66,1.17,.46
    foot = .20
    pier(x,z,.10,.39,.375,foot=-.30)
    if lod.near:
        block((x,.15,z),(w-.06,.10,d-.06),"black",bevel=.006,omit=("y","-y"))
    y = foot+h/2
    block((x,y,z),(w,h,d),"case",bevel=.008,fit="case",skins={"x":"fit:side","-x":"fit:side","-z":"side"},
          omit=("y","-y"))
    # Hipped lid with a drip edge.
    top = foot+h
    over = .035
    a,b = w/2+over,d/2+over
    eave = [Vector((x-a,top,z+b)),Vector((x+a,top,z+b)),Vector((x+a,top,z-b)),Vector((x-a,top,z-b))]
    crown = [Vector((x-a*.62,top+.085,z)),Vector((x+a*.62,top+.085,z))]
    lip = .030 if lod.near else 0
    raised = [p+Y*lip for p in eave]
    crown = [p+Y*lip for p in crown]
    panel("side",[raised[0],raised[1],crown[1],crown[0]],((.05,.45),(.95,.45),(.8,.1),(.2,.1)))
    panel("side",[raised[2],raised[3],crown[0],crown[1]],((.05,.45),(.95,.45),(.8,.1),(.2,.1)))
    panel("side",[raised[1],raised[2],crown[1]],((.1,.45),(.9,.45),(.5,.15)))
    panel("side",[raised[3],raised[0],crown[0]],((.1,.45),(.9,.45),(.5,.15)))
    if lip:
        for i in range(4):
            j = (i+1)%4
            panel("side",[eave[i],eave[j],raised[j],raised[i]],((.05,.48),(.95,.48),(.95,.445),(.05,.445)))
        panel("black",eave[::-1],((.1,.1),(.4,.1),(.4,.4),(.1,.4)))
    if lod.full:
        # Vent, lifting eyes and the pipe to the mast.
        with bench.at((x,top+lip+.06,z)):
            lathe([(-.01,.045),(.055,.045),(.060,.075),(.075,.078),(.100,.040),(.106,0)],16,"mast",around=1,
                  lengthwise=True,start=2.2)
        for s in SIDES:
            ring([Vector((x+s*(w/2-.05),top+.055+.028*cos(q),z+.028*sin(q)+b*.55)) for q in (tau*i/10 for i in range(10))],.006,"iron",5)
        tube([(x-w/2+.10,.13,z+.05),(x-w/2-.05,.13,z+.06),(.16,.165,-.03),(.085,.24,-.02)],.026,10,"mast")
        tube([(.055,.24,.055),(.066,.62,.066),(.060,2.4,.060),(.058,3.0,.058)],.014,8,"mast",caps=(False,True))
    elif lod.near:
        tube([(x-w/2,.14,z+.05),(.085,.20,-.02)],.026,4,"mast",caps=(False,False))


def build():
    base()
    mast()
    heads()
    access()
    relay_case()


def heads():
    for y,top in zip(HEADS,(True,False)):
        head(y,top)
