"""Laurel Gap screen house in track metres. +X along the coal road, +Z toward the gallery."""
from mathutils import Vector

import geometry as g
from geometry import X, Y, Z, box, panel, place, rod
from northern_parts import bolt as hex_head, handwheel, lod
from sheet import BOARD, JOINT, NOTICE, ROOF, SASH, SIDING, STONE, use


IRON = "766658"
DARK = "403b38"
RUST = "a35f3c"
ZINC = "b6a895"
TRIM = "b6a17f"
TAR = "4b4844"
DUST = "302e2a"
SIDES = (-1,1)
COLUMNS = (-5.55,0,5.55)


def bar(a, b, width, depth, color=IRON, bevel=0):
    # A rectangular rolled section, its wide face in the local elevation.
    axis = Vector(b)-Vector(a)
    right = axis.normalized()
    with place((Vector(a)+Vector(b))/2, right, Z.cross(right), Z):
        box((0,0,0),(axis.length,width,depth),color,bevel=bevel if lod.full else 0)


def bolt(x, y, z, radius=.046):
    if lod.full:
        hex_head(x,y,z,radius,"af8560","Satin")


def lamp(x, y, z):
    # Enamel shade on a goose-neck, porcelain socket and a named, dimmable lens.
    if lod.full:
        g.pipe([(x,y+.22,z),(x,y+.31,z+.16),(x,y+.31,z+.52),
                (x,y+.22,z+.61),(x,y+.1,z+.61)],.032,IRON,"Satin",6)
    else:
        box((x,y+.20,z+.31),(.063,.09,.65),IRON)
        box((x,y+.1,z+.61),(.077,.18,.08),DARK)
    with place((x,y,z+.61),X,-Z,Y):
        n = lod(12,8,4)
        g.revolve(g.ORIGIN,[(-.02,.228),(.026,.228),(.112,.081),(.16,.068)],
                  "43534b","Satin",n)
        g.revolve(g.ORIGIN,[(-.17,.059),(-.112,.105),(-.015,.089)],
                  "fff1c5","Glow",n)


def handrail(a, b, posts):
    a,b = Vector(a),Vector(b)
    for h in ([1.02] if not lod.near else [.49,1.02]):
        bar(a+h*Y,b+h*Y,.055,.055,TRIM)
    for i in range(posts):
        p = a.lerp(b,i/(posts-1))
        bar(p,p+1.04*Y,.059,.061,IRON)


def column(x):
    # Concrete cap with four anchor bolts. The pier reaches below the track bed.
    with use(STONE):
        box((x,-.12,0),(1.18,1.36,1.22),"b5aa99",bevel=0 if not lod.near else .055)
        if lod.near:
            box((x,.55,0),(1.08,.14,1.14),"d3c5ac",bevel=.025 if lod.full else 0)
    box((x,.65,0),(.90,.20,.84),DARK,bevel=.02 if lod.full else 0)
    if not lod.near:
        box((x,4.84,0),(.48,8.26,.50),IRON)
        return
    box((x,4.83,0),(.165,8.26,.46),DARK)
    for s in SIDES:
        with use(JOINT):
            box((x,4.84,s*.235),(.51,8.25,.078),IRON,bevel=.018 if lod.full else 0)
        if lod.full:
            for t in SIDES:
                rod((x+.35*s,.74,.31*t),(x+.35*s,.86,.31*t),.064,"997759","Satin",6)
            # Triangular knees transfer the flange to the base plate.
            with place((x,.73,0),X*s,Y,Z*s):
                g.loft([[(0,0,d),(.393,0,d),(0,.52,d)] for d in (-.035,.035)],RUST)
    for y in (1.1,5.82,8.4):
        box((x,y,.29),(.80,.54,.056),"8b6852")
        if lod.full:
            for dx in SIDES:
                for dy in SIDES:
                    bolt(x+.29*dx,y+.17*dy,.313)


def bents():
    for s in SIDES:
        with place((0,0,3.6*s),s*X,Y,s*Z):
            for x in COLUMNS:
                column(x)
            for x in (-2.775,2.775):
                for d in SIDES:
                    z = d*.108
                    a,b = (x-2.67*d,1.05,z),(x+2.67*d,5.87,z)
                    with use(JOINT):
                        bar(a,b,.205,.096,"8a6a56",.016)
                    if lod.full:
                        bar((a[0],a[1],z+.055),(b[0],b[1],z+.055),.065,.061,DARK)
                if lod.near:
                    with place((x,3.46,.178),(X+Y).normalized(),(Y-X).normalized(),Z):
                        box(g.ORIGIN,(.52,.51,.087),IRON)
                        for d in SIDES:
                            bolt(.165*d,0,.041)
                            bolt(0,.165*d,.041)
                # Light open trusses between the two deep longitudinal beams.
                for j in range(4):
                    a,b = (6.36,8.59) if j%2==0 else (8.59,6.36)
                    bar((x-2.78+j*1.39,a,0),(x-1.39+j*1.39,b,0),.16,.15,RUST)
            for y in (6.16,8.75):
                with use(JOINT):
                    box((0,y,0),(11.88,.46,.32),IRON,bevel=.026 if lod.full else 0)
                if lod.near:
                    for t in SIDES:
                        box((0,y+.227*t,0),(12,.062,.53),DARK)
                if lod.full:
                    for i in range(-4,5):
                        box((i*1.39,y,.22),(.081,.43,.134),"86604b")
            if lod.near:
                box((0,2.67,.32),(.87,.42,.12),DARK)
                with use(NOTICE):
                    panel((0,2.67,.386),(.84,.38),"ffffff")
            lamp(0,4.26,.229)
            if s==1 and lod.near:
                gate_control()
    # Transoms between bents. The lowest steel over the rails is above 5.6 m.
    for x in COLUMNS:
        with place((x,0,0),-Z,Y,X):
            for y in (6.16,8.75):
                with use(JOINT):
                    box((0,y,0),(7.19,.51,.37),IRON,bevel=.024 if lod.full else 0)
                if lod.near:
                    for t in SIDES:
                        box((0,y+.25*t,0),(7.16,.068,.51),DARK)
            if x and lod.near:
                for i in range(-2,2):
                    a,b = (6.39,8.52) if i%2==0 else (8.52,6.39)
                    bar((i*1.8,a,0),((i+1)*1.8,b,0),.163,.144,RUST)
            if x:
                with place((0,0,0),X if x>0 else -X,Y,Z if x>0 else -Z):
                    lamp(0,8.31,.11)


def gate_control():
    # Junction box, conduit and a five-spoke cut-off wheel in the loader's reach.
    box((0,1.66,.425),(.54,.82,.32),"8c8870",bevel=.037 if lod.full else 0)
    box((0,1.66,.597),(.45,.72,.045),"777763",bevel=.014 if lod.full else 0)
    box((0,2.085,.425),(.62,.06,.41),DARK)
    g.pipe([(.17,2.07,.42),(.17,2.21,.42),(.20,2.32,.304),(.20,5.59,.304)],
           .039,"9d8470","Satin",6 if lod.full else 4)
    rod((0,1.55,.60),(0,1.55,.774),.062,IRON,"Satin",8)
    handwheel((0,1.55,.798),.222,"c96838","Satin")
    if lod.full:
        for s in SIDES:
            for t in SIDES:
                bolt(s*.173,1.66+t*.31,.616,.022)
        box((0,1.895,.624),(.27,.082,.025),DARK)
        box((0,1.895,.639),(.18,.023,.019),TRIM)


def pocket():
    # Tapered bunker above a narrow rectangular discharge gate.
    with place((0,0,0), X,-Z,Y):
        stations = [(5.86,1.64,1.40),(6.42,1.64,1.40),(8.55,5.03,6.62),(9.06,5.03,6.62)]
        g.loft([g.section((0,0,y),w,d) for y,w,d in stations],"786456")
        for y,w,d in stations[:3]:
            with use(JOINT):
                g.frame((0,0,y+.055),(w+.14,d+.14),.12,IRON,r=0,depth=.13)
    # Black outlet with the slide leaves partly withdrawn.
    box((0,5.853,0),(1.55,.04,1.30),"1d1d1b")
    if not lod.near:
        return
    for s in SIDES:
        with place((0,0,0),s*X,Y,s*Z):
            box((0,5.802,.606),(1.78,.08,.33),IRON)
            rod((-.97,6.23,.758),(.97,6.23,.758),.084,RUST,"Satin",8)
            for d in SIDES:
                bar((d*.82,5.83,.73),(d*.82,6.5,.73),.107,.099,DARK)
            if lod.full:
                # Runners, short cylinder and a cheek plate on each side.
                with use(JOINT):
                    box((0,5.756,.683),(1.88,.035,.164),"998271")
                with place((.849,6.08,0),-Z,Y,X):
                    with use(JOINT):
                        box((0,0,0),(1.54,.327,.12),"977151",bevel=.012)
                    for d in SIDES:
                        bolt(d*.62,.013,.058,.061)
                    g.revolve(g.ORIGIN,[(.05,.147),(.16,.147),(.18,.116)],
                              IRON,"Satin",8)
                with place((0,6.42,.697),X,Vector((0,2.13,2.61)).normalized(),
                           Vector((0,-2.61,2.13)).normalized()):
                    for i in (-1,0,1):
                        with use(JOINT):
                            bar((.71*i,0,0),(2.19*i,3.37,0),.143,.079,"a77d5b")
                    bar((-1.69,1.80,0),(1.69,1.80,0),.08,.097,IRON)
                for d in SIDES:
                    rod((d*.94,6.23,.75),(d*1.97,8.32,3.2),.042,TRIM,"Satin",6)
                    bolt(.68*d,6.08,.70,.068)


def window(x, y, width, height, lit=False):
    # Recessed glazing, masonry-coloured sill and a drip cap. Printed muntins
    # survive even when the mouldings shrink to less than a pixel.
    finish = "Glow" if lit else "Satin"
    with use(SASH,finish):
        panel((x,y,.042),(width,height),"ffffff",finish)
    g.frame((x,y,.138),(width+.16,height+.16),.094,DARK,r=0,depth=.15)
    if not lod.near:
        return
    box((x,y-height/2-.06,.111),(width+.26,.088,.27),TRIM)
    for i in (-1,0,1):
        box((x+width*i/4,y,.1),(.058,height,.087),IRON)
    if lod.full:
        box((x,y+height/2+.12,.109),(width+.32,.063,.31),IRON,bevel=.017)


def nameboard(x, y, width):
    box((x,y,.096),(width+.15,.999,.207),DARK,bevel=.032 if lod.full else 0)
    with use(BOARD):
        panel((x,y,.205),(width,.864),"ffffff")
    for d in SIDES:
        for t in SIDES:
            bolt(x+d*(width/2-.09),y+.346*t,.198,.035)


def house(width, depth, eave, rise, paint):
    """Folded gable end and the two oversailing sheets, in a local ridge frame."""
    end = [(-width/2,8.91),(width/2,8.91),(width/2,eave),(0,eave+rise),
           (-width/2,eave)]
    with use(SIDING):
        g.loft([[(x,y,z) for x,y in end] for z in (-depth/2,depth/2)],paint)
    slope = rise/(width/2)
    over = width/2+.31
    for s in SIDES:
        a = (0,eave+rise+.04,0)
        b = (s*over,eave-.31*slope+.04,0)
        with use(ROOF):
            bar(a,b,.145,depth+.52,TAR)
        box((s*(over-.04),b[1]-.041,0),(.115,.181,depth+.59),DARK)
        if lod.near:
            for d in SIDES:
                box((s*width/2,(eave+8.95)/2,d*depth/2),(.146,eave-8.95,.153),IRON)
                bar((0,a[1],d*(depth/2+.261)),(b[0],b[1],d*(depth/2+.261)),
                    .155,.065,"997559")
            if lod.full:
                for j in range(1,int(depth/.76)+1):
                    z = -depth/2+(j-.5)*.76
                    bar((0,a[1]+.069,z),(b[0],b[1]+.069,z),.053,.046,"73675a")
    box((0,eave+rise+.12,0),(.242,.119,depth+.6),"807567")


def screens():
    # The tower cantilevers over the conveyor head. A lower picking floor
    # runs out to the east with the ridge across the short side.
    with place((-3.08,0,.94)):
        house(5.58,8.8,16.07,1.56,"a9775e")
        for s in SIDES:
            with place((0,0,s*4.4),s*X,Y,s*Z):
                nameboard(0,15.09,4.72)
                window(0,13.43,4.46,1.09,lit=True)
                window(0,10.77,4.46,1.23)
                if lod.near:
                    box((0,12.02,.04),(5.66,.122,.151),IRON)
                    for j in range(4):
                        box((0,16.16+j*.149,.04),(1.64-j*.24,.09,.13),DARK)
            with place((2.79*s,0,0),-Z*s,Y,X*s):
                window(.74*s,14.55,4.81,1.17)
                if s<0:
                    window(0,10.84,6.06,1.29)
        for x in (-2.61,2.61):
            with place((x,0,0),Z,Y,-X):
                bar((2.68,6.41,0),(4.27,8.9,0),.244,.24,IRON,.027)
                box((3.39,8.79,0),(2.18,.34,.32),DARK)
    with place((2.76,0,0),-Z,Y,X):
        house(6.8,6.24,12.08,1.21,"9a9786")
        with place((0,0,3.12)):
            window(0,10.63,5.41,1.22,lit=True)
            if lod.near:
                for i in range(4):
                    box((0,11.89+i*.15,.09),(2.04-i*.18,.093,.192),DARK)
        for s in SIDES:
            with place((3.4*s,0,0),-Z*s,Y,X*s):
                if s==1:
                    window(.71,10.73,3.46,1.08)
                else:
                    window(.11,10.73,4.37,1.08)
    # Ridge monitor with louvres and a thin flashing return.
    box((2.56,13.43,0),(3.72,.94,1.21),"766c5b")
    with use(ROOF):
        box((2.56,13.97,0),(4.11,.174,1.58),DARK)
    for s in SIDES:
        box((2.56,13.54,s*.61),(3.36,.49,.05),DUST)
        if lod.near:
            for j in range(3):
                box((2.56,13.39+.15*j,s*.662),(3.49,.065,.139),ZINC)
    # Pair of capped extractor stacks at the rear of the screen room.
    for x,h in ((4.52,14.23),(5.12,13.88)):
        with place((x,0,-2.18),X,-Z,Y):
            g.revolve(g.ORIGIN,[(12.17,.265),(12.79,.19),(h,.19)],IRON,"Satin",10 if lod.near else 6)
            g.revolve(g.ORIGIN,[(h-.08,.29),(h+.084,.29),(h+.19,.079)],TAR,"Satin",10 if lod.near else 6)


def conveyor():
    """Inclined belt on visible idlers under a light rain hood."""
    x0,x1 = -.39,6.52
    z = 4.54
    def y(x):
        return 9.04+(x1-x)*.546
    def p(x,h,d):
        return (x,y(x)+h,z+d)
    with use(ROOF):
        bar(p(x0,1.74,0),p(x1+.14,1.74,0),.118,2.16,TAR)
    bar(p(x0,.13,0),p(x1,.13,0),.205,1.36,DUST)
    for s in SIDES:
        d = s*.845
        with use(JOINT):
            bar(p(x0,0,d),p(x1,0,d),.271,.14,IRON)
            bar(p(x0,1.58,d),p(x1,1.58,d),.206,.139,"88614c")
        for j in range(6):
            x = x0+(x1-x0)*j/5
            bar(p(x,.05,d),p(x,1.62,d),.121,.128,RUST)
            if j<5:
                a,b = (.09,1.56) if j%2 else (1.56,.09)
                bar(p(x,a,d),p(x+(x1-x0)/5,b,d),.11,.109,"927158")
    if lod.near:
        for j in range(11):
            x = x0+(x1-x0)*j/10
            n = 10 if lod.full else 6
            radius = .275 if j==10 else .109
            rod(p(x,.16,-.97),p(x,.16,.97),radius,IRON,"Satin",n)
            if lod.full:
                rod(p(x,.16,.963),p(x,.16,1.015),.074,"937259","Satin",8)
        for s in SIDES:
            bar(p(x0,.352,s*.655),p(x1,.352,s*.655),.208,.058,DARK)
    # Tail hopper, with a short, load-bearing return to the last bent.
    with place((6.19,0,z),X,-Z,Y):
        g.loft([g.section((0,0,9.24),.62,.82),g.section((0,0,10.53),1.27,1.64)],RUST)
    box((6.19,10.54,z),(1.38,.113,1.77),DARK)
    box((6.015,8.81,z),(1.55,.29,2.06),IRON)
    with place((5.55,0,0),Z,Y,-X):
        bar((3.6,6.4,0),(5.4,8.77,0),.229,.269,IRON,.023)
    box((6.26,9.17,z+.975),(.93,.68,.47),"706751")
    if lod.near:
        # Cable conduit follows the outer stringer.
        bar(p(x0,-.19,.87),p(x1,-.19,.87),.066,.068,TRIM)
        if lod.full:
            for j in range(7):
                box((6.02+j*.08,9.17,z+1.22),(.038,.56,.088),IRON)
    # Keep the outboard shaft cap on every level. It defines the silhouette
    # at a shallow angle even when it sits inside the axis-aligned bounds.
    hex_head(6.53,9.17,z+1.19,.15,"af8560","Satin")
    if not lod.full:
        box((6.26,9.17,z+1.212),(.56,.57,.098),IRON)


def stairs():
    # Two flights and a landing, clear of the outside of the west bents.
    with place((0,0,0),-X,Y,-Z):
        # Leave the flight open all the way to the door. A solid catwalk
        # here would run through the headroom on the last eleven treads.
        box((-4.75,8.88,4.21),(2.82,.216,1.49),"665749")
        box((1.32,8.88,3.622),(9.34,.216,.295),"665749")
        box((5.46,4.50,4.69),(1.20,.224,2.19),IRON)
        for d in SIDES:
            with place((5.55+d*.142,0,0),Z,Y,-X):
                bar((3.63,2.15,0),(5.68,4.51,0),.167,.159,IRON)
        handrail((-6.08,8.96,4.86),(-3.34,8.96,4.86),3)
        with place((-6.08,0,0),Z,Y,-X):
            handrail((3.49,8.96,0),(4.86,8.96,0),2)
        with place((6.00,0,0),Z,Y,-X):
            handrail((3.68,4.56,0),(5.75,4.56,0),3)
        handrail((4.96,4.56,5.75),(6.00,4.56,5.75),2)
        with use(STONE):
            box((-3.33,-.34,5.284),(.78,.78,1.13),"a49f91")
        for i in range(2):
            z = 5.284-i*.97
            a,b = (-3.34,4.96) if i==0 else (4.96,-3.34)
            low,high = ((-.05,4.56) if i==0 else (4.56,8.97))
            for d in SIDES:
                bar((a,low,z+d*.473),(b,high,z+d*.473),.232,.116,IRON,.014)
            if not lod.near:
                bar((a,low,z),(b,high,z),.127,.92,TRIM)
            else:
                steps = 23
                for j in range(steps):
                    u = (j+.5)/steps
                    box((a+(b-a)*u,low+(high-low)*u,z),(.38,.11,.948),"94775d")
            handrail((a,low,z+.47),(b,high,z+.47),6)
        # A tie to the middle column carries the lower flight.
        box((0,1.73,4.73),(.16,.177,2.25),DARK)
        with place((0,0,0),Z,Y,-X):
            bar((3.62,.79,0),(5.58,1.71,0),.162,.139,IRON)
        box((-4.82,10.12,3.47),(1.22,2.31,.21),DARK)
        with use(SIDING):
            panel((-4.82,10.09,3.58),(1.006,2.17),"818578")
        if lod.near:
            box((-4.47,10.03,3.618),(.14,.052,.092),TRIM)
            g.frame((-4.82,10.68,3.637),(.87,.60),.054,IRON,r=0,depth=.08)
            with use(SASH,"Glow"):
                panel((-4.82,10.68,3.587),(.81,.55),"ffffff","Glow")
        lamp(-4.82,11.62,3.386)


def build(level):
    lod.select({"Full":"full", "Mid":"middle", "Far":"far"}[level])
    with g.part("Tipple"):
        bents()
        for x in (-2.775,2.775):
            with place((x,0,0)):
                pocket()
        screens()
        conveyor()
        stairs()
