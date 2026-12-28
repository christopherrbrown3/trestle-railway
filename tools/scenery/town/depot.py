"""The brick depot at Laurel Gap, after the C&O depot at Hinton.

A long waiting room under a slate hip, the dispatcher's office over it with a bay that looks
down both tracks, and a deep canopy on curved timber brackets the whole length of the platform.
The floor and the paving are at y = 0, the ground 0.91 m lower. The platform faces +Z.
"""
from math import cos, hypot, pi, sin, tau

from mathutils import Vector

from joinery import O, SIDES, X, Y, Z, beam, bench, block, board, bolt, corner, lathe, lod, slab, tube
from shell import (GLOW, dentils, lintelled, curve_of, arc, around, ashlar, bent, cover, grime, hip, moulding, opening, panelled, place, roll, seen,
                   sash, shade_lamp, sill, slope, wall, words, arch, glass, pane)
from trims import COURSE, RECTS

SEED = 1907
REACH = 2.6             # how far the occlusion looks, in metres
PIVOT = "Depot"
BUDGET = (130000,28000,9000)

LONG, DEEP = 25.2, 7.2
TOP = 60*COURSE         # 4.4 m of brick
UP = 46*COURSE
UPPER = (10.8,7.24)
BAY = 3.6
EDGE = 8.9
GRADE = -.91

# half width, sill, spring, rise
WINDOW = (.755,12*COURSE-.05,2.48,.234)
DOOR = (1.104,0.0,2.48,.342)


def window():
    opening(*WINDOW)


WINDOW_LIGHT = (Vector((0,1.65,.05)),Z,.7,2.4)


def doorway(kind):
    """The arched head and frame shared by both doors, then the leaves."""
    half,base,spring,rise = DOOR
    arch(half,spring,rise,.24,bricks=23)
    back = -.17
    with bench.shaded(.80):
        cover([(0,0),(.24,0),(.24,spring),(0,spring)],"brick",lambda u,v: Vector((-half,v,-u)))
        cover([(0,0),(.24,0),(.24,spring),(0,spring)],"brick",lambda u,v: Vector((half,v,-.24+u)))
    for s in SIDES:
        beam((s*(half-.04),0,back),(s*(half-.04),spring+.05,back),.09,.10,"coat",face=Z,bevel=.010,ends=None,keep=seen())
        if lod.near:
            block((s*(half-.045),.16,back+.03),(.11,.32,.09),"coat",bevel=.01,omit=("-z","-y"))
    beam((-half+.08,spring-.06,back+.004),(half-.08,spring-.06,back+.004),.12,.11,"coat",face=Z,bevel=.012,ends=None,
         keep=seen())
    reach,at = curve_of(half,spring,rise)
    n = lod(12,6,3)
    ring = [Vector((-half+.04,spring,back)),Vector((half-.04,spring,back))]+[
        p for p in (at(reach*(1-2*i/n),-.02,back) for i in range(n+1)) if p.y>spring+.01]
    glass(ring,[(.5+p.x/(2*half),.55+.4*(p.y-spring)/rise) for p in ring])
    if lod.near:
        bent([at(reach*(2*i/n-1),-.03,back+.02) for i in range(n+1)],.09,.07,"coat",face=Z,caps=(False,False))
        for i in range(-2,3):
            beam((half*i*.24,spring,back+.012),at(reach*i*.37,-.03,back+.012),.024,.03,"coat",face=Z,bevel=.006,ends=None,
                 keep=seen())
    head = spring-.12
    inner = half-.085
    if kind=="entry":
        for s in SIDES:
            a,b = sorted((s*.012,s*inner))
            panelled(a,b,.035,head,back,((.10,.34,False),(.44,.95,True)))
            if lod.full:
                with bench.at((s*.075,1.02,back+.022)):
                    block((0,.02,.004),(.05,.24,.008),"brass",bevel=.002,omit=("-z",))
                    with bench.turned(pi/2,axis="X"):
                        lathe([(0,.014),(.03,.012),(.038,.026),(.056,.030),(.07,.016),(.072,0)],10,"brass")
                block((s*(inner+.012)/2,.155,back+.026),(inner-.14,.20,.006),"brass",bevel=.002,omit=("-z",))
        beam((0,.035,back+.012),(0,head,back+.012),.05,.05,"coat",face=Z,bevel=.006,ends=None,keep=seen())   # where the leaves meet
        with bench.shaded(.9):
            block((0,.012,.06),(half*2+.1,.05,.42),"lime",bevel=.012,omit=("-y",))
    else:                                    # sliding freight doors, boarded and braced
        slats = lod(8,1,1)
        for s in SIDES:
            w = inner-.01
            for i in range(slats):
                x = s*(.012+w*(i+.5)/slats)
                with bench.shaded(bench.rng.uniform(.86,1.06) if lod.full else 1):
                    beam((x,.03,back-.01),(x,head,back-.01),w/slats-.006*(slats>1),.05,"coat",face=Z,bevel=.007,ends=None,
                         keep=(0,1,3) if lod.full else (0,))
            c = s*(.012+w/2)
            for y in (.17,1.16,head-.16):
                beam((c-w/2+.01,y,back+.035),(c+w/2-.01,y,back+.035),.15,.045,"coat",face=Z,bevel=.009)
            for y in (.17,1.16):
                beam((c-s*w*.44,y+.09,back+.035),(c+s*w*.44,y+.90,back+.035),.13,.044,"coat",face=Z,bevel=.009)
            if lod.full:
                for y in (.17,1.16,head-.16):
                    for x in (-.4,0,.4):
                        bolt((c+x*w,y,back+.058),Z,.011)
                tube([(s*.09,1.32,back+.05),(s*.09,1.32,back+.10),(s*.09,1.62,back+.10),(s*.09,1.62,back+.05)],.011,6,"iron")


def upper_window(tall):
    """A flat-headed sash under a stone lintel, for the office floor."""
    lintelled(*((.585,.75,2.578) if tall else (.465,1.6,2.73)))


def belt(length):
    """Stone band with a wash on top."""
    moulding([(0,.072),(.060,.060),(.075,.045),(.075,-.050),(.060,-.072),(0,-.072)],length,"lime",ends=False,rings=lod(3,1,1))
    if lod.full:
        for x in (-length/6,length/6,length/2):
            with bench.shaded(.35):
                block((x,-.004,.040),(.007,.120,.073),"slag",bevel=0,omit=("-z",))


def canopy():
    """One bay of the platform roof, from its ledger on the wall to the gutter."""
    # Measured from the wall face: z = 0 at the brick, y above the paving.
    fall = .147
    back,front = 4.395,4.395-fall*4.33
    w = BAY
    pans = lod(7,5,3)
    for i in range(pans):
        x = -w/2+w*(i+.5)/pans
        with bench.shaded(bench.rng.uniform(.86,1.04)*.60,bench.rng.uniform(.88,1.02)*.62,.62):
            index = int(bench.rng.integers(2))
            rect,(width,height) = board("tin",index)
            m = lod(4,2,1)
            pts,fs,uv = [],[],[]
            for k in range(m+1):
                t = k/m
                for s in SIDES:
                    pts.append(Vector((x+s*w/pans/2,back+(front-back)*t,-.12+4.45*t)))
            off = bench.rng.uniform(0,.3)
            for k in range(m):
                fs.append((2*k,2*k+2,2*k+3,2*k+1))
                a,b = off+.62*k/m,off+.62*(k+1)/m
                uv.append((corner(rect,a,.02),corner(rect,b,.02),corner(rect,b,.98),corner(rect,a,.98)))
            bench.surface(pts,fs,uv)
            if lod.near:                     # the folded seam
                a,b = pts[0]+X*.018,pts[-2]+X*.018
                beam(a+Vector((0,.016,0)),b+Vector((0,.016,0)),.020,.036,"tin",face=X,bevel=0,ends=None,
                     keep=(0,2,3) if lod.full else (0,2))
    def under(z, drop=0.0):
        return back-fall*(z+.12)-.028-drop
    # Boarded ceiling, its joints running with the platform.
    if lod.full:
        n = 24
        for i in range(n):
            z = -.02+(i+.5)*4.22/n
            with bench.shaded(bench.rng.uniform(.80,1.02),bench.rng.uniform(.74,.92),.72):
                beam((-w/2,under(z,.020),z),(w/2,under(z,.020),z),4.22/n-.007,.018,"paint",face=-Y,bevel=0,ends=None,keep=(0,))
        with bench.shaded(.25):
            _strip(w,under(0,.012),0,under(4.2,.012),4.2,"slag")
    else:
        with bench.shaded(.92,.84,.72):
            _strip(w,under(0,.03),0,under(4.2,.03),4.2,"paint")
    # Rafters show below the boards.
    for i in range(lod(4,2,0)):
        x = -w/2+w*(i+.5)/lod(4,2,1)
        beam((x,under(.02,.10),.02),(x,under(4.16,.10),4.16),.09,.15,"coat",face=X,bevel=.010,ends=None,keep=(0,2,3))
    # Ledger, long beam, fascia.
    beam((-w/2,under(.06,.21),.09),(w/2,under(.06,.21),.09),.24,.15,"coat",face=Z,bevel=.012,ends=None,keep=seen())
    beam((-w/2,3.655,3.36),(w/2,3.655,3.36),.25,.20,"coat",face=Z,bevel=.014,ends=None)
    lip = front
    moulding([(4.20,lip-.03),(4.27,lip-.03),(4.27,lip-.075),(4.24,lip-.095),(4.24,lip-.27),(4.255,lip-.29),(4.255,lip-.325),(4.18,lip-.325),
              (4.18,lip-.03)][::lod(1,1,2)],w,"coat",ends=False,rings=lod(2,1,1))
    # Half-round gutter on iron hooks.
    gutter = Vector((0,lip-.045,4.345))
    with bench.shaded(.42,.46,.44):
        n = lod(8,4,3)
        r = .074
        outer = [(gutter.z+r*cos(a),gutter.y+r*sin(a)) for a in (pi+pi*i/n for i in range(n+1))]
        moulding([*[(z,y) for z,y in outer],*([(z,y) for z,y in reversed([(gutter.z+.9*(a-gutter.z),gutter.y+.9*(b-gutter.y)) for a,b in outer])] if lod.near else [])],
                 w,"tin",ends=False,rings=lod(2,1,1))
    if lod.full:
        for x in (-1.2,0,1.2):
            tube([(x,gutter.y+.02,gutter.z-r)]+[(x,gutter.y+(r+.006)*sin(a),gutter.z+(r+.006)*cos(a)) for a in
                 (pi,pi*1.25,pi*1.5,pi*1.75,tau)],.007,4,"iron")
        for x in (-w/2+.04,):
            with bench.shaded(.5):
                tube([(x-.03,gutter.y-.0,gutter.z),(x+.03,gutter.y-.0,gutter.z)],r+.007,8,"iron",caps=(False,False))


def _strip(w, y0, z0, y1, z1, skin):
    """The underside of the roof as one sheet."""
    cover([(-w/2,0),(w/2,0),(w/2,z1-z0),(-w/2,z1-z0)],skin,lambda u,v: Vector((u,y0+(y1-y0)*v/(z1-z0),z0+v)))


def bracket(free=False):
    """A curved brace on a stone corbel carries the beam, as at Hinton. `free` stands on a post."""
    deep = .22
    if free:
        with bench.shaded(.96):
            block((0,.20,.16),(.50,.56,.50),"lime",bevel=.03,omit=("-y",))
            block((0,.52,.16),(.40,.09,.40),"lime",bevel=.02,omit=("-y",))
        beam((0,.56,.16),(0,3.80,.16),.27,.27,"coat",face=Z,bevel=.03)
        for y in (.68,2.16):
            block((0,y,.16),(.33,.09,.33),"coat",bevel=.014)
        for s in SIDES:                      # braces along the platform as well
            pts = [Vector((s*(.12+.92*(1-cos(a))),2.75+.86*sin(a),.16)) for a in (pi/2*i/lod(7,3,1) for i in range(lod(8,4,2)))]
            bent(pts,.13,.15,"coat",face=Z)
    else:
        with bench.shaded(1.02):
            if lod.near:
                slab([(-.05,1.96),(.05,1.96),(.05,2.30),(-.05,2.30)],0,.10,"lime",rear=False)
            block((0,2.27,.17),(.34,.12,.34),"lime",bevel=.018,omit=("-z",))
            if lod.near:
                block((0,2.15,.13),(.26,.13,.26),"lime",bevel=.018,omit=("-z",))
                block((0,2.03,.09),(.18,.12,.18),"lime",bevel=.018,omit=("-z",))
        beam((0,2.33,.15),(0,3.98,.15),deep,.26,"coat",face=Z,bevel=.022)
    top = 3.70
    beam((0,top-.005,.0),(0,top-.005,3.98),.24,deep-.03,"coat",face=X,bevel=.020)
    n = lod(12,5,2)
    a0,z0 = 2.45,.24
    knee = [Vector((0,a0+(top-.16-a0)*sin(a),z0+2.86*(1-cos(a)))) for a in (pi/2*i/n for i in range(n+1))]
    bent(knee,.15,.21,"coat",face=X,bevel=.018)
    if lod.near:                             # spandrel ties between the curve and the beam
        for t in (.42,.70):
            p = knee[int(n*t)]
            beam((0,p.y+.05,p.z-.03),(0,top-.1,p.z-.03),.10,.10,"coat",face=X,bevel=.012,ends=None)
        beam((0,3.10,.28),(0,3.10,knee[int(n*.55)].z),.10,.10,"coat",face=X,bevel=.012,ends=None)
    if lod.full:
        for s in SIDES:
            for y,z in ((2.62,.15),(3.55,.15),(top,.62),(top,2.74),(top,3.36)):
                bolt((s*(deep/2-.004),y,z),X*s,.016,square=True)
            block((s*(deep/2+.0),top-.0,3.36),(.012,.42,.10),"iron",bevel=.003)


def lamp():
    shade_lamp(drop=.70)


def wall_lamp():
    shade_lamp(arm=.42)


def paving():
    """One bay of platform: brick paving, a sawn coping and a quarry-faced wall below it."""
    w = BAY
    front = EDGE-.46
    def tone(u, v):
        t = .95+.09*sin(u*1.7+v*2.3)
        return (t,t,t*.98)
    cover([(-w/2,0),(w/2,0),(w/2,front-3.45),(-w/2,front-3.45)],"walk",
          lambda u,v: Vector((u,-.004+.004*cos(u*pi/w)*sin(u*3)*sin(v*2),front-v)),tone=tone,step=lod(.6,1.8,40))
    n = lod(3,3,1)
    for i in range(n):
        t = bench.rng.uniform(.90,1.05)
        with bench.shaded(t,t*.985,t*.95):
            block((-w/2+w*(i+.5)/n,-.075,EDGE-.23+(0 if not lod.full else 0)),(w/n-(.008 if lod.near else 0),.155,.46),"lime",bevel=.016,
                  omit=("-y","-z","x","-x") if not lod.full else ("-y","-z"))
    with bench.at((0,-1.19,EDGE-.08)):
        ashlar(w,1.04,.4,3)


def flank(length):
    ashlar(length,1.1,.4,3)


def loading():
    """The team dock at the back: heavy planks on posts, with steps."""
    w,d = 5.2,1.55
    n = lod(9,1,1)
    for i in range(n):
        z = d*(i+.5)/n
        with bench.shaded(bench.rng.uniform(.82,1.05)):
            beam((-w/2,-.045,z),(w/2,-.045,z),d/n-.012*(n>1),.07,"plank",face=Y,bevel=.008,sag=bench.rng.uniform(0,.008))
    beam((-w/2,-.17,d-.06),(w/2,-.17,d-.06),.18,.12,"plank",face=Z,bevel=.012)
    for x in (-w/2+.15,-w/6,w/6,w/2-.15)[::lod(1,1,3)]:
        beam((x,-1.2,d-.10),(x,-.26,d-.10),.18,.18,"plank",face=Z,bevel=.014,ends=None)
        beam((x,-.17,0),(x,-.17,d-.12),.12,.16,"plank",face=X,bevel=.012,ends=None)
    if lod.near:
        for s in SIDES:
            beam((s*(w/2-.2),-1.0,d-.09),(s*(w/2-1.2),-.28,d-.09),.12,.05,"plank",face=Z,bevel=.008)
    for i in range(4):
        y = -.20-i*.19
        beam((w/2+.14+i*.27,y,.28),(w/2+.14+i*.27,y,1.28),.29,.05,"plank",face=Y,bevel=.008)
    for z in (.34,1.22):
        beam((w/2,-.24,z),(w/2+1.12,-1.03,z),.22,.05,"plank",face=Z,bevel=.006)


def steps():
    """Stone steps up to the back door, with iron rails."""
    for i in range(5):
        block((0,-.09-i*.182,.16+i*.31),(2.4,.19,.34 if i<4 else .36),"lime",bevel=.016,omit=("-y","-z"))
        for s in SIDES:
            block((s*1.28,-.62-i*.02,.16+i*.31),(.18,1.08-i*.14,.315),"stone",bevel=0,omit=("-y","-z"))
    if lod.near:
        with bench.shaded(.35,.42,.38):
            for s in SIDES:
                tube([(s*1.12,-.0,.10),(s*1.12,.92,.10),(s*1.12,.10,1.52),(s*1.12,-.80,1.52)],.019,lod(8,4,3),"iron")


def chimney():
    """Corbelled brick stack with a stone cap and two clay pots. Its foot is hidden by the roof."""
    def tier(w, y0, y1):
        for i,length in around(w,w):
            cover([(-w/2,y0),(w/2,y0),(w/2,y1),(-w/2,y1)],"brick",tone=grime(1.9,foot=0,soot=.55),start=(i*1.1,0),step=.5)
    tier(.84,-.8,1.12)
    for i,(w,y) in enumerate(((.92,1.12),(1.0,1.12+COURSE),(1.08,1.12+2*COURSE))):
        block((0,y+COURSE/2,0),(w,COURSE,w),"brick",bevel=.006,omit=("y",))
    tier(1.0,1.12+3*COURSE,1.12+6*COURSE)
    with bench.shaded(.62):
        block((0,1.62,0),(1.14,.12,1.14),"lime",bevel=.03)
    for s in SIDES:
        with bench.at((s*.22,1.66,0)):
            with bench.shaded(.62,.40,.30):
                lathe([(0,.17),(.10,.15),(.42,.125),(.45,.15),(.52,.15),(.52,.105)][::lod(1,1,5)],lod(12,7,4),"lime")
                if lod.near:
                    with bench.shaded(.12):
                        lathe([(.30,.10),(.52,.105)],lod(12,7,4),"slag",inside=True)


def downspout():
    """Round leader from a hopper head, strapped to the brick."""
    with bench.shaded(.42,.46,.44):
        tube([(0,4.15,.42),(0,3.96,.42),(0,3.74,.085),(0,.10,.085),(0,-.72,.085),(0,-.86,.24)],.045,lod(10,5,3),"tin",caps=(False,False))
        slab([(-.05,4.12),(.05,4.12),(.12,4.36),(-.12,4.36)],.33,.51,"tin")
        for y in (.5,1.9,3.3)[:lod(3,3,0)]:
            block((0,y,.06),(.15,.045,.125),"iron",bevel=.004,omit=("-z",))


def dispatcher():
    """The glazed bay of the office, seen from here down both tracks."""
    w,d = 3.25,1.14
    base,top = .05,2.48
    # Panelled apron on a stone sill course, over a coved underside.
    for i,length in around(w,2*d):
        if i==2:
            continue
        with bench.at(O):
            count = 3 if i==0 else 1
            span = length if i==0 else d
            shift = 0 if i==0 else (d/2 if i==3 else -d/2)
            low,sillat = base,.72
            block((shift,(low+sillat)/2,-.03),(span,sillat-low,.06),"coat",bevel=0,omit=("-z","-y"))
            for j in range(count):
                c = shift+(j-(count-1)/2)*span/count
                m = span/count
                if i:
                    block((c,.39,.004),(m-.22,.42,.03),"coat",bevel=.018,omit=("-z",))
                x0,x1 = c-m/2+.065,c+m/2-.065
                span_ = (x0,x1,sillat,top)
                if not lod.near:
                    pane(x0,x1,sillat,top,-.04,span_)
                    beam((x0,1.64,-.02),(x1,1.64,-.02),.09,.03,"paint",face=Z,bevel=0,ends=None,keep=(0,))
                    continue
                sash(x0,x1,1.62,top-.07,-.045,3,2,span_)
                sash(x0,x1,sillat+.06,1.66,-.022,1,1,span_,foot=.08)
            for j in range(count+1):
                x = shift+(j/count-.5)*span
                x = max(shift-span/2+.05,min(shift+span/2-.05,x))
                beam((x,sillat,.0),(x,top,.0),.13,.12,"coat",face=Z,bevel=.014,ends=None)
            block((shift,sillat,.045),(span+.16,.075,.20),"coat",bevel=.012,omit=())
            with bench.at((shift,top,0)):
                moulding([(-.06,-.08),(.045,-.08),(.045,.03),(.08,.05),(.13,.11),(.16,.12),(.16,.17),(-.06,.17)][::lod(1,1,2)],span+(.26 if i==0 else .13),"coat")
    if lod.near:                             # brackets carry the overhang onto the canopy roof
        for x in (-1.45,-.5,.5,1.45):
            bent([Vector((x,-.42,.06)),Vector((x,-.30,.42)),Vector((x,-.08,.78)),Vector((x,.03,1.08))],.11,.13,"coat",face=X)
    with bench.shaded(.5):
        cover([(-w/2,0),(w/2,0),(w/2,d),(-w/2,d)],"paint",lambda u,v: Vector((u,base,v)))
    # Its own little hipped roof.
    ww,dd = w+.62,d+.32
    rise = .42
    y = top+.165
    long_ = hypot(dd,rise)
    with bench.shaded(.60,.62,.62):
        n = lod(8,4,2)
        cover([(-ww/2,0),(ww/2,0),(ww/2-dd*.86,long_),(-ww/2+dd*.86,long_)],"tin",
              lambda u,v: Vector((u,y+rise*v/long_,dd*(1-v/long_))))
        side = hypot(dd*.86,rise)
        for s in SIDES:
            cover([(-dd if s>0 else 0,0),(0 if s>0 else dd,0),(0,side)],"tin",
                  lambda u,v,s=s: Vector((s*(ww/2-dd*.86*v/side),y+rise*v/side,-u if s>0 else u)))
        for s in SIDES:
            roll((s*ww/2,y+.015,dd),(s*(ww/2-dd*.86),y+rise+.015,0),.045)
    with bench.shaded(.95):
        block((0,y-.012,dd/2),(ww-.02,.03,dd-.02),"coat",bevel=0,omit=("y","-z"))


def signboard(name, length, height, line=None, both=False, *, share=(.80,.50), middle=.5, ink=(.72,.64,.46)):
    """A framed board. Close up its letters are cut from sheet and stand off the paint."""
    rect = RECTS[name][0]
    faces = (0,pi) if both else (0,)
    d = .035
    for turn in faces:
        with bench.turned(turn):
            pts = [Vector((x*length/2,y*height/2,d)) for x,y in ((-1,-1),(1,-1),(1,1),(-1,1))]
            bench.surface(pts,[(0,1,2,3)],[(corner(rect,0,1),corner(rect,1,1),corner(rect,1,0),corner(rect,0,0))])
            if line and lod.full:
                with bench.at((0,(.5-middle)*height,d+.004)):
                    with bench.shaded(*ink):
                        words(line,height*share[1],length*share[0],.018,"paint")
    m = .055
    for s in SIDES:
        beam((-length/2-m,s*(height/2+m/2-.008),0),(length/2+m,s*(height/2+m/2-.008),0),m,.105 if both else .10,"coat",face=Z,bevel=.012)
        beam((s*(length/2+m/2-.008),-height/2,0),(s*(length/2+m/2-.008),height/2,0),m,.10,"coat",face=Z,bevel=.012,ends=None)
    if not both:
        block((0,0,-.015),(length,height,.02),"plank",bevel=0,omit=("z",))


def hung_name():
    """The station's name on two rods under the canopy, read from both ways."""
    signboard("depot",2.96,.55,"LAUREL GAP",both=True)
    for x in (-1.14,1.14):
        tube([(x,.29,0),(x,.68,0)],.012,lod(7,4,3),"iron")


def eave_name():
    signboard("depot",3.93,.72,"LAUREL GAP")


def small_sign(name):
    signboard(name,1.58,.32)


def road_name():
    signboard("road",3.0,.31)


def clock():
    """A double-faced clock in an iron drum, on a scrolled bracket."""
    rect = RECTS["clock"][0]
    r = .36
    n = lod(32,14,8)
    for turn in (0,pi):
        with bench.turned(turn):
            pts = [Vector((r*cos(tau*i/n),r*sin(tau*i/n),.085)) for i in range(n)]
            bench.surface(pts,[tuple(range(n))],[tuple(corner(rect,.5+.49*cos(tau*i/n),.5-.49*sin(tau*i/n)) for i in range(n))])
            if lod.near:
                with bench.shaded(.12):
                    for a,l,w in ((-.95,.17,.028),(.72,.26,.018)):          # ten to two
                        beam((-.04*sin(a),-.04*cos(a),.094),(l*sin(a),l*cos(a),.094),w,.006,"enamel",face=Z,bevel=0,ends=None,keep=seen())
            with bench.turned(pi/2,axis="X"):
                with bench.shaded(.35,.45,.40):
                    lathe([(0,r+.055),(.075,r+.05),(.10,r+.035),(.105,r+.005),(.088,r-.008)],n,"iron")
    with bench.shaded(.35,.45,.40):
        tube([(0,r+.04,0),(0,r+.34,0)],.022,lod(8,4,3),"iron")
        if lod.full:
            lathe([(r+.03,.05),(r+.06,.055),(r+.09,.03),(r+.12,.024)],10,"iron")


def bench_seat():
    """A slatted platform bench on cast ends."""
    w = 1.9
    seat = [(.0,.445),(.10,.440),(.20,.440),(.30,.445),(.40,.452)]
    back = [(-.055,.56),(-.085,.67),(-.112,.78),(-.135,.89)]
    with bench.shaded(.42,.22,.13):
        for z,y in seat[:lod(5,5,0)]:
            beam((-w/2,y,z+.02),(w/2,y,z+.02),.082,.026,"paint",face=Y,bevel=.007)
        for z,y in back[:lod(4,4,0)]:
            beam((-w/2,y,z),(w/2,y,z),.088,.024,"paint",face=Vector((0,.22,1)),bevel=.007)
        if not lod.near:
            block((0,.44,.20),(w,.03,.46),"paint",omit=("-y",))
            block((0,.73,-.09),(w,.42,.03),"paint")
    with bench.shaded(.55,.60,.55):
        for x in (-w/2+.12,0,w/2-.12)[::lod(1,2,2)]:
            tube([(x,.0,.44),(x,.20,.38),(x,.41,.40),(x,.425,.10),(x,.40,-.02),(x,.62,-.10),(x,.95,-.17)],.021,lod(8,4,3),"iron")
            tube([(x,.41,.02),(x,.20,-.06),(x,.0,-.17)],.021,lod(8,4,3),"iron")
            if lod.near:
                tube([(x,.41,.40),(x,.60,.42),(x,.655,.36),(x,.655,.02),(x,.70,-.115)],.017,lod(8,4,3),"iron")
            if lod.full:
                for z in (.44,-.17):
                    block((x,.008,z),(.09,.016,.07),"iron",bevel=.004,omit=("-y",))


def trunk(w=.92, h=.52, d=.52):
    """A steamer trunk with slats, brass corners and a strap."""
    if not lod.near:
        return
    block((0,h/2,0),(w,h,d),"trunk",bevel=.02,fit="trunk",omit=("-y",))
    if lod.near:
        with bench.shaded(.75,.55,.38):
            for x in (-w*.28,w*.28):
                beam((x,h+.008,-d/2),(x,h+.008,d/2),.055,.020,"paint",face=Y,bevel=.005)
                beam((x,0,d/2+.008),(x,h,d/2+.008),.055,.020,"paint",face=Z,bevel=.005)
    if lod.full:
        for sx in SIDES:
            for sz in SIDES:
                for y in (.03,h-.025):
                    block((sx*(w/2-.02),y,sz*(d/2-.02)),(.06,.07,.06),"brass",bevel=.012)
        block((0,h*.72,d/2+.012),(.09,.11,.022),"brass",bevel=.006)
        for s in SIDES:
            tube([(s*(w/2+.008),h*.56,-.07),(s*(w/2+.045),h*.52,-.05),(s*(w/2+.045),h*.52,.05),(s*(w/2+.008),h*.56,.07)],.010,5,"iron")


def cases():
    """Two suitcases and a hat box, waiting for the Limited."""
    if not lod.near:
        return
    for (x,z,turn,w,h,d,c) in ((0,0,.12,.66,.44,.19,(.42,.22,.12)),(.10,.27,-.18,.54,.36,.17,(.30,.33,.30))):
        with bench.turned(turn,(x,0,z)):
            with bench.shaded(*c):
                block((0,h/2+.01,0),(w,h,d),"enamel",bevel=.03)
            if lod.full:
                with bench.shaded(.8,.6,.45):
                    for s in SIDES:
                        block((s*w*.30,h/2+.01,0),(.035,h+.012,d+.012),"enamel",bevel=.008)
                        block((s*w*.22,h*.80,d/2+.005),(.04,.05,.014),"brass",bevel=.003)
                tube([(-.07,h+.01,0),(-.055,h+.05,0),(.055,h+.05,0),(.07,h+.01,0)],.011,6,"iron")
    with bench.shaded(.75,.68,.52):
        with bench.at((-.52,0,.12)):
            n = lod(18,9,5)
            lathe([(0,.18),(.23,.18)],n,"enamel")
            lathe([(.20,.186),(.27,.186),(.285,.17),(.29,0)],n,"enamel")


def cans():
    """Milk for the morning train."""
    if not lod.near:
        return
    for i,(x,z) in enumerate(((0,0),(.42,.10),(.17,.42),(.62,.48))):
        with bench.at((x,0,z)):
            with bench.shaded(*(.95,.95,.92) if i%2 else (.78,.80,.80)):
                n = lod(16,8,5)
                lathe([(0,.165),(.03,.172),(.40,.172),(.44,.165),(.55,.095),(.60,.092),(.61,.108),(.64,.108),(.66,.09),(.67,0)][::lod(1,3,3)],n,"tin")
            if lod.full:
                for s in SIDES:
                    tube([(s*.15,.44,0),(s*.21,.46,0),(s*.20,.56,0),(s*.095,.57,0)],.009,5,"iron",caps=(False,False))
                lathe([(.10,.175),(.115,.179),(.13,.175)],n,"iron")


def notices():
    """A framed board with the railroad's bills."""
    if not lod.near:
        return
    w,h = 1.50,1.06
    block((0,0,.012),(w,h,.024),"coat",bevel=0,omit=("-z",))
    for s in SIDES:
        beam((-w/2-.03,s*h/2,.03),(w/2+.03,s*h/2,.03),.07,.06,"coat",face=Z,bevel=.010)
        beam((s*w/2,-h/2,.03),(s*w/2,h/2,.03),.07,.06,"coat",face=Z,bevel=.010,ends=None)
    for i in range(3):
        rect = RECTS[f"bill{i}"][0]
        x = (i-1)*.475
        tilt = (.012,-.02,.03)[i]
        with bench.at((x,0,.028)):
            with bench.turned(tilt,axis="Z"):
                pts = [Vector((a*.225,b*.36,.004 if b<0 else .001)) for a,b in ((-1,-1),(1,-1),(1,1),(-1,1))]
                bench.surface(pts,[(0,1,2,3)],[(corner(rect,0,1),corner(rect,1,1),corner(rect,1,0),corner(rect,0,0))])


def handtruck():
    """A warehouse truck leaning by the freight door."""
    if not lod.near:
        return
    with bench.turned(-.30,axis="X"):
        with bench.shaded(.70,.52,.36):
            for s in SIDES:
                bent([Vector((s*.17,.10,0)),Vector((s*.17,.9,0)),Vector((s*.19,1.20,-.03)),Vector((s*.23,1.36,-.10))],.045,.055,"paint",face=X)
            for y in (.35,.70,1.05):
                beam((-.17,y,0),(.17,y,0),.05,.035,"paint",face=Z,bevel=.006,ends=None)
        block((0,.09,.10),(.44,.018,.24),"iron",bevel=.004)
    for s in SIDES:
        with bench.at((s*.23,.115,-.06)):
            with bench.turned(pi/2,axis="Z"):
                lathe([(-.022,.03),(-.022,.105),(-.016,.115),(.016,.115),(.022,.105),(.022,.03)],lod(18,8,5),"iron")


def crates():
    """Freight for the store: slatted boxes and a keg."""
    for x,y,z,turn,s in ((0,0,0,.05,.62),(.70,0,.06,-.10,.54),(.05,.62,.02,.35,.48)):
        with bench.turned(turn,(x,y,z)):
            with bench.shaded(1.25,1.15,.98):
                block((0,s/2,0),(s-.03,s-.01,s-.03),"plank",bevel=0,omit=("-y",))
                if lod.full:
                    for i in range(4):
                        with bench.turned(i*pi/2):
                            for k in range(lod(4,2,1)):
                                n = lod(4,2,1)
                                beam((-s/2,s*(k+.5)/n,s/2-.008),(s/2,s*(k+.5)/n,s/2-.008),s/n-.012,.018,"plank",face=Z,bevel=.004)
    if not lod.near:
        return
    with bench.at((.72,0,.72)):
        with bench.shaded(1.1,1.0,.85):
            lathe([(0,.19),(.16,.225),(.30,.235),(.44,.225),(.60,.19),(.60,.17),(.575,.17),(.575,0)],lod(18,9,6),"plank")
        for y,r in ((.05,.205),(.17,.231),(.43,.231),(.55,.206)):
            if lod.full:
                lathe([(y-.018,r-.004),(y-.018,r+.004),(y+.018,r+.004),(y+.018,r-.004)],lod(18,9,6),"iron")


def wires():
    """The telegraph comes in to a bracket of glass insulators."""
    if not lod.near:
        return
    with bench.shaded(.9):
        beam((-.75,0,.30),(.75,0,.30),.10,.085,"plank",face=Z,bevel=.008)
        beam((-.75,.34,.30),(.75,.34,.30),.10,.085,"plank",face=Z,bevel=.008)
        for x in (-.45,.45):
            tube([(x,-.12,.0),(x,-.12,.24),(x,.46,.24)],.016,lod(7,4,3),"iron")
    for y in (.05,.39):
        for x in (-.66,-.33,.33,.66):
            with bench.at((x,y,.30)):
                with bench.shaded(.30,.58,.50):
                    lathe([(0,.014),(.05,.014),(.045,.036),(.075,.040),(.09,.028),(.115,.030),(.135,.012)][::lod(1,3,3)],lod(10,4,3),"enamel")


def build():
    half,base,spring,rise = WINDOW
    crown = spring+rise
    dhalf,_,dspring,drise = DOOR
    tone = grime(TOP,foot=.6,soot=.40)
    room = 0
    for i,length in around(LONG,DEEP):
        holes = []
        bays = round(length/BAY)
        for j in range(bays):
            x = (j+.5)*BAY-length/2
            entry = abs(x)<.1
            freight = abs(x-7.2)<.1 and i==0 or abs(x+7.2)<.1 and i==2
            if entry or freight:
                holes.append((x-dhalf,x+dhalf,0,dspring+drise))
                kind = "entry" if entry else "freight"
                place(f"door_{kind}",(lambda k=kind: doorway(k)),(x,0,0),room=0,lit=entry,
                      light=(Vector((0,1.9,.05)),Z,.8,2.2) if entry else None)
            else:
                holes.append((x-half,x+half,base,crown))
                room = (room*5+3+i)%7
                place("window",window,(x,0,0),room=(1,3,0,2,1,0,3)[room%7],lit=(j*3+i)%5 not in (1,4),light=WINDOW_LIGHT)
            if i==0 and (entry or freight):
                place("sign_tickets" if entry else "sign_freight",
                      (lambda n="tickets" if entry else "freight": small_sign(n)),(x,3.24,.055))
        wall(length,0,TOP,holes,tone=tone,start=(-length/2+i*1.31,0))
        for j in range(bays):
            x = (j+.5)*BAY-length/2
            if i:
                place("dentils",lambda: dentils(BAY),(x,TOP,0))
            if i:
                place("belt",lambda: belt(BAY),(x,3.30,0))
                place("footing",lambda: flank(BAY),(x,-1.12,-.02))
        if i==2:
            for x in (-12.0,-3.9,3.9,12.0):
                place("downspout",downspout,(x,0,0))
            for s in SIDES:
                place("wall_lamp",wall_lamp,(s*1.62,2.72,.44),light=GLOW)
            place("steps",steps,(0,0,.0))
            place("dock",loading,(-7.2,0,.02))
        if i in (1,3):
            place("wires" if i==1 else "wall_lamp",wires if i==1 else wall_lamp,(0,3.72 if i==1 else 2.9,0 if i==1 else .44),
                  light=None if i==1 else GLOW)
    # Brick piers at the corners, on stone, under a stone cap.
    for s in SIDES:
        for t in SIDES:
            place("pier",pier,(s*(LONG/2-.14),0,t*(DEEP/2-.14)),pi/2*(s*t>0))
    # The slate roof, its boxed eave and the office above.
    eave = TOP+.02
    with bench.at((0,eave,0)):
        for i,length in around(LONG+.62,DEEP+.62):
            if i==0:                         # its foot is flashed down onto the canopy
                moulding([(.06,-.115),(.06,.02),(.12,.05),(.145,.05),(.145,.145),(-.36,.145)],length+.29,"paint",
                         rings=lod(14,2,1))
                with bench.shaded(.42,.46,.44):
                    moulding([(.15,.13),(.155,.05),(.19,-.0),(.24,-.015),(.29,.0),(.325,.05),(.33,.13),(.31,.13),(.24,.02)],
                             length+.55,"tin",rings=lod(14,2,1))
                    moulding([(.055,-.07),(.20,-.105)],length+.1,"tin",ends=False,rings=lod(14,2,1))
                continue
            moulding([(-.36,-.13),(-.02,-.13),(-.02,-.05),(.05,.02),(.12,.05),(.145,.05),(.145,.145),(-.36,.145)],
                     length+.29,"paint",rings=lod(int(length/1.8),2,1))
            with bench.shaded(.42,.46,.44):
                moulding([(.15,.13),(.155,.05),(.19,.0),(.24,-.015),(.29,.0),(.325,.05),(.33,.13),(.31,.13),(.24,.02)],
                         length+.55,"tin",rings=lod(int(length/1.8),2,1))
    hip(LONG+1.24,DEEP+1.16,1.62,eave+.15)
    with bench.at((0,TOP,0)):
        up = grime(UP,foot=.35,soot=.42)
        for i,length in around(*UPPER):
            holes = []
            spots = [(-3.62,True),(0,True),(3.62,True)] if i==2 else [(-3.62,True),(3.62,True)] if i==0 else [(-1.82,False),(1.82,False)]
            for k,(x,tall) in enumerate(spots):
                h,b,t = (.585,.75,2.578) if tall else (.465,1.6,2.73)
                holes.append((x-h,x+h,b,t))
                place("upper_tall" if tall else "upper_short",(lambda q=tall: upper_window(q)),(x,0,0),room=(k*2+i)%4,lit=(k+i)%3!=1,
                      light=(Vector((0,(b+t)/2,.05)),Z,h,1.9 if tall else 1.0))
            wall(length,-.1,UP,holes,tone=up,start=(-length/2+i*2.1,0))
            for j in range(3 if i%2==0 else 2):
                n = 3 if i%2==0 else 2
                place("dentils",lambda: dentils(BAY),((j-(n-1)/2)*BAY,UP,0))
        with bench.at((0,UP,0)):
            for i,length in around(UPPER[0]+.5,UPPER[1]+.5):
                moulding([(-.30,-.02),(.10,-.02),(.10,.03),(.17,.09),(.26,.12),(.28,.12),(.28,.20),(-.30,.20)],length+.56,"paint",
                         rings=lod(int(length/1.8),2,1))
                with bench.shaded(.42,.46,.44):
                    moulding([(.285,.19),(.29,.11),(.325,.06),(.375,.045),(.425,.06),(.46,.11),(.465,.19),(.445,.19),(.375,.08)],
                             length+.80,"tin",rings=lod(int(length/1.8),2,1))
        hip(UPPER[0]+1.2,UPPER[1]+1.2,1.85,UP+.205)
        place("bay",dispatcher,(0,.22,UPPER[1]/2),room=3,lit=True,light=(Vector((0,1.7,1.25)),Z,1.4,4.4))
        place("road_name",road_name,(0,.60,UPPER[1]/2+1.19))
    for s in SIDES:
        place("chimney",chimney,(s*8.64,5.75,-.4))
    # The platform and its roof, bay by bay.
    for j in range(10):
        x = (j-4.5)*BAY
        place("paving",paving,(x,0,0))
        place("canopy",canopy,(x,0,DEEP/2))
    for j in range(9):
        place("lamp",lamp,((j-4)*BAY+1.06,2.93,DEEP/2+2.1),light=GLOW)
    for s in SIDES:
        for j in range(4):
            place("bracket",bracket,(s*(BAY/2+j*BAY),0,DEEP/2))
        place("post",lambda: bracket(True),(s*(BAY/2+4*BAY),0,DEEP/2))
        # The ends of the platform run back to the line of the wall, and a barge board closes the roof.
        with bench.turned(s*pi/2,(s*(18-.075),0,0)):
            for k in range(2):
                place("end_wall",lambda: flank(2.85),(-s*(3.2+2.85*(k+.5)),-1.19,0))
            with bench.shaded(1):
                block((-s*(3.2+EDGE)/2,-.075,-.155),(EDGE-3.2,.155,.46),"lime",bevel=.016,omit=("-y","-z"))
        with bench.shaded(1):
            beam((s*17.955,4.36,DEEP/2-.12),(s*17.955,3.72,DEEP/2+4.26),.24,.09,"coat",face=X,bevel=.012)
        place("hung_name",hung_name,(s*11.17,2.90,DEEP/2+3.36))
        place("seat",bench_seat,(s*3.62,0,DEEP/2+.40))
    # Paving behind the end posts, where there is no building.
    for s in SIDES:
        cover([(0,0),(5.4,0),(5.4,.55),(0,.55)],"walk",lambda u,v,s=s: Vector((s*12.6+(u if s>0 else u-5.4),-.004,3.75-v)))
        cover([(0,0),(5.4,0),(5.4,1.15),(0,1.15)],"stone",lambda u,v,s=s: Vector((s*12.6+(5.4-u if s>0 else -u),-1.15+v,3.2)))
    place("eave_name",eave_name,(0,3.15,DEEP/2+4.32))
    place("clock",clock,(5.35,2.86,DEEP/2+3.36),pi/2)
    for s in SIDES:
        place("wall_lamp",wall_lamp,(s*1.55,2.60,DEEP/2+.44),light=GLOW)
    with bench.turned(pi/2,(LONG/2,0,0)):
        place("notices",notices,(0,1.72,.0))
    place("trunk",trunk,(5.35,0,DEEP/2+.55),.10)
    place("trunk",trunk,(5.42,.52,DEEP/2+.50),-.06)
    place("cases",cases,(-1.95,0,DEEP/2+.72),.25)
    place("cans",cans,(9.35,0,DEEP/2+.50))
    place("handtruck",handtruck,(8.72,0,DEEP/2+.42),pi)
    place("crates",crates,(-9.0,0,DEEP/2+.62),.08)
    place("crates",crates,(-8.7,0,-DEEP/2-.62),pi+.2)


def pier():
    """The corner of the building stands a brick proud, on a stone base and under a stone cap."""
    w = .56
    for i in range(4):
        with bench.turned(i*pi/2):
            with bench.at((0,0,w/2)):
                cover([(-w/2,.30),(w/2,.30),(w/2,3.94),(-w/2,3.94)],"brick",tone=grime(TOP,foot=.6,soot=.4),start=(i*1.7,0))
    block((0,.12,0),(w+.12,.36,w+.12),"lime",bevel=.03,omit=("-y",))
    block((0,-.6,0),(w+.12,1.1,w+.12),"stone",bevel=0,omit=("-y","y"))
    if not lod.near:
        return
    block((0,4.02,0),(w+.12,.16,w+.12),"lime",bevel=.025)
    block((0,4.20,0),(w+.02,.22,w+.02),"brick",bevel=.008,omit=("y","-y"))
