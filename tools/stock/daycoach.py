"""Ridge & Hollow's two 85-foot day coaches, and common lightweight fittings.

Build both cars with passenger_levels.py. Original models and lettering.
Side proportions, high belt rail and window spacing informed by the preserved
Watauga Valley coach at https://hawkinsrails.net/preservation/watx/watx.htm
"""
from math import cos, pi, sin
from geometry import (
    X, Y, Z, GLASS, NICKEL, PAINT, STEEL, batch, box, disk, frame, marker,
    panel, part, parts, pipe, place, plate, revolve, rod, shoulders, surface,
)
from northern_parts import (
    BRASS, EDGE, GOLD, IRON, JET, LETTERS, SEAM, SILVER, TRIM, baluster, bolt,
    lod, outline, rail, sheet, sign, slab, studs, tube,
)
from northern_running import tyre
from lettering import OUTLINES
from passengers import form, seated, WARDROBE
from chassis import CAST

# Plan 2.1. Distance over knuckles and between truck centres, then the two
# truck dimensions. Track level is y=0 at the midpoint of the truck centres.
LENGTH, CENTRES, SPACING, RADIUS = 25.90, 18.10, 2.74, .457
SIDE, END, ROUND = 1.475, 12.46, -11.05
SILL, HEAD, COVE = 2.105, 3.015, 3.54
PITCH = 1.865
ROOF, FELT, WOOD, OAK, IVORY = "232529", "204748", "763d27", "b27a48", "fbe4b4"
LINING = "Interior"
# UV coordinates measured from the top left. One tile of each pair of maps
# describes the same stamping, from the same registration points, at both LODs.
TILES = {"roof":(.014,.018,.986,.481), "door":(.018,.517,.48,.981),
         "vent":(.52,.518,.98,.728), "step":(.52,.772,.98,.982),
         "1501":(.035,.039,.958,.414), "1502":(.035,.58,.958,.955),
         "LAUREL GAP":(.026,.025,.974,.194), "1590":(.033,.34,.422,.511),
         "crest":(.487,.439,.982,.934)}
UV = {}
ALPHABET = {**OUTLINES, **LETTERS, "0":LETTERS["O"],
    "5":("6.7,10 .5,10 0,4.6 1.9,4.6 2.6,5.2 4.5,5.2 5.2,4.5 5.2,2.3 "
         "4.4,1.6 2.6,1.6 1.9,2.3 1.9,2.7 0,2.7 0,1.6 .8,.5 2,0 5,0 6.3,.7 "
         "7,1.9 7,5 6.1,6.3 4.9,6.8 3,6.8 2,6.4 2.2,8.4 6.7,8.4",),
    "U":("0,10 1.8,10 1.8,2.6 2.6,1.6 4.4,1.6 5.2,2.6 5.2,10 7,10 7,2.1 "
         "6,.7 4.8,0 2.2,0 .9,.7 0,2.1",),
    "P":("0,0 0,10 4.8,10 6.1,9.5 7,8 7,6 6.1,4.5 4.8,4 1.81,4 1.81,5.6 "
         "4.35,5.6 5.1,6.35 5.1,7.65 4.35,8.4 1.8,8.4 1.8,0",)}


def lettering(value, bounds=(.064,.18,.936,.82)):
    """Positive shapes on a unit plaque. Shared by the gilt metal and the print."""
    x,y,u,v = bounds
    for i,c in enumerate(value):
        for path in ALPHABET[c]:
            pts = [tuple(map(float,pt.split(","))) for pt in path.split()]
            yield [(x+(a+11*i)*(u-x)/(11*len(value)-4),y+b*.1*(v-y)) for a,b in outline(pts)]


def artwork(label):
    if label!="crest":
        yield from lettering(label)
        return
    # The railroad's two stepped ridges above the river and block initials.
    for x,top in ((.31,.852),(.69,.776)):
        for j in range(4):
            dx = .19-.047*j
            a,b = (.55+(top-.55)*k/4 for k in (j,j+1))
            yield [(x-dx,a),(x+dx,a),(x+dx,b),(x-dx,b)]
    river = [(.125+i/40,.412+.028*sin((i-15)*.4)) for i in range(31)]
    yield river+[(x,y+.045) for x,y in reversed(river)]
    yield from lettering("R&H",(.152,.138,.848,.334))


def printed(p, size, label, finish="Satin", color=PAINT):
    a,b,c,d = TILES[label]
    if label in ("1501","1502"):
        # Crop the blank margins to the face of the changeable number.
        w,h = size
        size = (.876*w,h)
        a,c = a+.062*(c-a),c-.062*(c-a)
    panel(p,size,color,finish)
    for v,uv in zip(batch(finish).vertices[-4:],((c,b),(a,b),(a,d),(c,d)),strict=True):
        UV[tuple(v)] = uv


def plaque(p, size, label):
    x,y,z = p
    w,h = size
    if lod.full:
        for path in artwork(label):
            plate([(x+(u-.5)*w,y+(v-.5)*h,z) for u,v in path],GOLD,"Instruments")
    else:
        printed(p,size,label,"Instruments")


def nameboard(p, size):
    x,y,z = p
    w,h = size
    box((x,y,z-.013),(w+.046,h+.046,.025),BRASS,"Alloy",r=.023,n=1)
    panel((x,y,z),size,SEAM)
    if lod.full:
        for s in (-1,1):
            bolt(x+s*(w/2-.017),y,z,.009,GOLD)


def arch(w, y, n):
    return [(w*cos(i*pi/(2*n)),y+.498*sin(i*pi/(2*n))**.84) for i in range(n+1)]


def path(radius, y, back):
    """Walk the right wall in +X, starting on the left at the lounge tail."""
    if back==-END:
        return [(back,y,radius),(END,y,radius)]
    n = lod(44,20,12)
    return [(END,y,-radius)]+[(back-radius*cos(i*pi/n),y,radius*sin(i*pi/n))
                              for i in range(-n//2,n//2+1)]+[(END,y,radius)]


def ribbon(back, rows, color, finish="Satin"):
    for a,b in zip(rows,rows[1:]):
        low,high = path(*a,back),path(*b,back)
        sheet(low,high,color,finish)
        if back==-END:
            sheet([(-x,y,-z) for x,y,z in low],[(-x,y,-z) for x,y,z in high],color,finish)


def deck(back, y, r, color, finish, up):
    points = path(r,y,back)
    if back==-END:
        points = [(END,y,-r),(-END,y,-r)]+points
    plate(points if up else points[::-1],color,finish)


def roof(back):
    # Continuous barrel roof with a half-dome over the lounge. The metal
    # standing joints follow the curved skin, down to the eaves on both sides.
    profile = arch(1.499,COVE,lod(14,10,4))
    # Share the arch vertices across strips. Preserve a continuous highlight
    # over the crown, with the rolled seams standing proud of this surface.
    cross = profile+[(-z,y) for z,y in profile[-2::-1]]
    count = len(cross)
    n = lod(44,20,12) if back==ROUND else 0
    points = [(x,y,z) for z,y in cross for x in (back,END)]
    faces = [(i,i+1,i+3,i+2) for i in range(0,2*count-2,2)]
    u,v,c,d = TILES["roof"]
    if n:
        # The barrel and its end cap share the tangent at the last station.
        # The dome sweeps from left to right with decreasing ring radii.
        rings = []
        for j,(r,y) in enumerate(profile[:-1]):
            ring = [2*(count-1-j)]
            for i in range(1,n):
                a = i*pi/n
                ring.append(len(points))
                points.append((back-r*sin(a),y,-r*cos(a)))
            rings.append(ring+[2*j])
        for low,high in zip(rings,rings[1:]):
            faces.extend((low[i],low[i+1],high[i+1],high[i]) for i in range(n))
        rim = rings[-1]
        faces.extend((rim[i],rim[i+1],count-1) for i in range(n))
    surface(points,faces,ROOF)
    if lod.near:
        for point in batch("Satin").vertices[-len(points):]:
            # The dome continues the last roof panel. Across the ridge the
            # same sheeting runs down the other side, so both eaves match.
            x,y,_ = point
            UV[tuple(point)] = (u+(c-u)*(x+12.55)/(END+12.55),d-(d-v)*(y-COVE)/.498)
    # Fill the ends of the arch and the horizontal cornice.
    for s in ((1,-1) if back==-END else (1,)):
        with place((s*END,0,0),-s*Z,Y,s*X):
            plate([(z,y,0) for z,y in profile]+[(-z,y,0) for z,y in profile[-2::-1]],ROOF)
    ribbon(back,[(SIDE,3.492),(1.495,3.51),(1.499,COVE)],JET)
    # Hatch lids, rain gutters and a succession of low air extractors. Keep
    # their shapes on lower levels, only the cap screws disappear.
    for s in (-1,1):
        with place((0,0,0),s*X,Y,s*Z):
            for x in (-9.7,-3.55,3.55,9.7):
                with place((x,3.951,.875),X,.22*Y-.9755*Z,.9755*Y+.22*Z):
                    if lod.full:
                        box((0,0,-.031),(.584,.37,.096),IRON,r=.046,n=2)
                    box((0,0,.025 if lod.full else -.017),(.627,.398,.044 if lod.full else .128),
                        TRIM,r=lod(.062,.053,0),n=lod(2,1,1))
                    if lod.near:
                        printed((0,0,.049),(.537,.32),"vent",color=EDGE)
                    if lod.full:
                        for i in (-1,1):
                            for j in (-1,1):
                                bolt(i*.284,j*.14,.048,.012,EDGE)
    if lod.full:
        for i in range(-8,10):
            x = i*1.24
            ridge = [(x,y+.003,z*1.001) for z,y in profile]
            pipe(ridge+[(x,y,-z) for x,y,z in ridge[-2::-1]],.008,"414145","Satin",5)


def shell(back):
    # Upper and lower lining are inlaid in the skin. They cannot fight the
    # enamel in a distant view or change colour when the car is repainted.
    ribbon(back,[(1.392,1.073),(1.46,1.087),(SIDE,1.118),(SIDE,1.152)],PAINT,"Enamel")
    ribbon(back,[(SIDE,1.152),(SIDE,1.195)],GOLD,"Alloy")
    ribbon(back,[(SIDE,1.195),(SIDE,SILL),(1.362,SILL)],PAINT,"Enamel")
    ribbon(back,[(1.362,HEAD),(SIDE,HEAD),(SIDE,3.439)],PAINT,"Enamel")
    ribbon(back,[(SIDE,3.439),(SIDE,3.478)],GOLD,"Alloy")
    ribbon(back,[(SIDE,3.478),(SIDE,3.492)],PAINT,"Enamel")
    deck(back,1.073,1.392,JET,"Satin",False)
    deck(back,1.322,1.392,"7d5140",LINING,True)
    deck(back,3.223,1.396,IVORY,LINING,False)
    if lod.near:
        ribbon(back,[(1.369,SILL),(1.369,1.32)],WOOD,LINING)
        ribbon(back,[(1.369,3.23),(1.369,HEAD)],IVORY,LINING)
    roof(back)


def glazing(x, w, y, h, z, radius=.095):
    p,size = (x,y,z),(w,h)
    if not lod.near:
        panel(p,size,EDGE,"Alloy")
        panel((x,y,z+.002),(w-.05,h-.05),"293d44","Satin")
        return
    n = lod(4,1,1)
    shoulders(p,size,radius,n=n)
    frame((x,y,z+.013),size,.021,NICKEL,"Alloy",r=radius,n=n,depth=.033 if lod.full else 0)
    frame((x,y,z+.014),(w-.041,h-.041),.028,SEAM,r=radius-.02,n=n,depth=.056)
    panel((x,y,z-.028),(w-.094,h-.094),GLASS,"Glass",r=radius-.046,n=n)
    if lod.full:
        frame((x,y,z-.069),(w+.012,h+.012),.049,OAK,LINING,r=radius,n=2,depth=.026)
        for s in (-1,1):
            for a in (-.31,.31):
                disk((x+w*a,y+s*(h/2-.011),z+.014),.004,TRIM,"Alloy",6)


def shade(x,w,z,i):
    drop = (.092,.18,.069,.123,.248,.079,.106,.312,.086,.175,.112)[i%11]
    if not lod.near:
        panel((x,HEAD-.046-drop/2,z+.006),(w-.098,drop),"b9996e","CeilingLights")
        return
    if not lod.full:
        panel((x,HEAD-.035-drop/2,z-.079),(w-.078,drop),"d8b378",LINING)
        return
    box((x,HEAD-.035-drop/2,z-.089),(w-.078,drop,.018),"d8b378",LINING)
    box((x,HEAD-.035-drop,z-.088),(w-.082,.022,.027),WOOD,LINING)
    panel((x,HEAD-.058-drop,z-.074),(.066,.03),BRASS,LINING)
    for j in range(int(drop/.036)):
        panel((x,HEAD-.052-.036*j,z-.079),(w-.084,.004),"c99a60",LINING)


def windows(back, bays, side):
    """Apertures are actual holes. Reveal depth remains visible through glass."""
    a,b = sorted((side*back,side*END))
    cursor = a
    h = HEAD-SILL
    for index,(centre,w) in enumerate(bays[::side]):
        x = centre*side
        gap = x-w/2-cursor
        if gap>0:
            box((cursor+gap/2,(HEAD+SILL)/2,SIDE-.055),(gap,h,.11),PAINT,"Enamel")
            if lod.full:
                box((cursor+gap/2,(HEAD+SILL)/2,SIDE-.112),(gap-.01,h,.018),OAK,LINING)
        glazing(x,w,(HEAD+SILL)/2,h,SIDE)
        shade(x,w,SIDE,index+(side==1)*3)
        cursor = x+w/2
    box(((cursor+b)/2,(HEAD+SILL)/2,SIDE-.055),(b-cursor,h,.11),PAINT,"Enamel")
    # Fresh leaf along the letterboard. Full and middle use the same vector type.
    if lod.near:
        sign("RIDGE & HOLLOW",(0,3.23,SIDE+.006),.234,GOLD,9.8,1.29,"Alloy")
    else:
        for x,w in ((-2.036,2.213),(0,.226),(1.867,2.633)):
            panel((x,3.231,SIDE+.009),(w,.071),BRASS,"Alloy")
    if lod.full:
        box(((a+b)/2,SILL-.024,1.335),(b-a,.055,.119),OAK,LINING)
        box(((a+b)/2,HEAD+.017,1.353),(b-a,.041,.069),WOOD,LINING)


def end_door(s):
    """Gangway bellows, vestibule traps and recessed car-end doors."""
    for side in (-1,1):
        with place((0,0,0),side*X,Y,side*Z):
            x = s*side*11.731
            box((x,2.285,1.478),(.961,2.131,.009),SEAM,r=lod(.049,.029,0))
            panel((x,2.282,1.484),(.905,2.066),PAINT,"Enamel",r=lod(.044,.026,0))
            panel((x,2.608,1.487),(.615,.776),"223038",r=.077,n=2)
            if lod.near:
                frame((x,2.608,1.493),(.636,.802),.038,NICKEL,"Alloy",.083,2)
                panel((x,2.608,1.491),(.566,.732),GLASS,"Glass",.049,2)
                box((x,1.331,1.489),(.848,.137,.015),EDGE,"Alloy")
                box((x+.267,2.052,1.498),(.192,.036,.037),NICKEL,"Alloy")
                for k in (-1,1):
                    a = x+k*.531
                    baluster([(a,1.365,1.47),(a,1.365,1.51),(a,2.34,1.51),
                              (a,2.34,1.47)],.013,SILVER)
                    if lod.full:
                        for h in (1.365,2.34):
                            disk((a,h,1.477),.03,EDGE,"Alloy",10)
                for h in (1.44,2.018,2.909,3.192):
                    box((x-.442,h,1.494),(.046,.103,.029),EDGE,"Alloy")
                if lod.full:
                    for k in (-1,1):
                        bolt(x+.325,2.052+.037*k,1.49,.013)
            # Treads are open under the trap. The outer stringers hold the steps.
            for i in (range(3) if lod.near else (0,)):
                y,z = .527+.204*i,1.377-.131*i
                box((x,y,z),(.919,.062,.251),IRON,bevel=.009 if lod.full else 0)
                if lod.near:
                    with place((x,y+.032,z),X,-Z,Y):
                        printed((0,0,0),(.863,.209),"step",color=EDGE)
                    box((x,y+.012,z+.128),(.918,.021,.012),NICKEL,"Alloy")
            for k in (-1,1):
                with place((x+k*.441,0,0),-Z,Y,X):
                    slab([(-1.49,.501),(-1.49,1.109),(-.9,1.109),(-1.3,.501)],
                         -.022,.022,JET)
    with place((s*END,0,0),-s*Z,Y,s*X):
        box((0,2.31,-.053),(2.95,2.46,.107),PAINT,"Enamel")
        box((0,2.31,.045),(1.377,2.382,.097),JET,r=lod(.12,.12,0))
        box((0,2.36,.103),(.99,2.088,.034),IRON)
        panel((0,2.575,.124),(.677,.761),"1b282b",r=.082)
        if lod.near:
            frame((0,2.575,.128),(.704,.793),.037,NICKEL,"Alloy",.091,2)
            panel((0,2.575,.127),(.633,.722),GLASS,"Glass",.066)
            box((.278,2,.151),(.158,.038,.053),NICKEL,"Alloy")
        for i in range(lod(5,2,1)):
            h = (i+1)/lod(5,2,1)
            frame((0,2.35,.08+.343*h),(1.358,2.29),.153,TRIM if h==1 else JET,
                  r=.136,n=lod(3,1,1),depth=.343/lod(5,2,1)+.012)
            if lod.full:
                frame((0,2.35,.087+.343*h),(1.39,2.31),.036,IRON,r=.15,n=2,depth=.029)
            elif lod.near and h==1:
                frame((0,2.35,.43),(1.39,2.31),.036,IRON,r=.15,n=2,depth=.314)
        box((0,1.139,.209),(1.44,.101,.485),IRON)
        for k in (-1,1):
            for y in (1.44,3.278):
                rail((k*.726,y,0),(k*.726,y,.346),.034,TRIM)
                if lod.near:
                    bolt(k*.726,y,.348,.05,EDGE)
            if lod.near:
                baluster([(k*1.24,1.41,0),(k*1.24,1.41,.065),
                          (k*1.24,1.97,.065),(k*1.24,1.97,0)],.017,NICKEL)
                if lod.full:
                    sign("RHRR",(k*1.042,2.84,.004),.104,GOLD)
        if lod.near:
            panel((0,1.688,.124),(.84,.187),EDGE,"Alloy")


def drawgear():
    for s,end in ((1,"Front"),(-1,"Rear")):
        marker(end+"Coupler",(s*LENGTH/2,.876,0))
        with place((s*LENGTH/2,.876,0),s*X,Y,s*Z):
            box((-.834,.044,0),(.68,.315,.532),IRON)
            box((-.476,0,0),(.682,.176,.178),STEEL)
            with place((0,0,0),X,-Z,Y):
                slab([(0,.138),(-.067,.18),(-.246,.119),(-.27,-.096),(-.1,-.186),
                      (-.071,-.139),(-.153,-.018),(-.106,.04),(-.028,.02),(0,.054)],
                     -.128,.128,"755947")
                if lod.near:
                    revolve((-.13,.082,.127),[(0,.038),(.025,.038)],TRIM,"Alloy",lod(10,6,4))
                    tube([(-.13,.08,.126),(-.13,.094,.161),(-.18,.19,.183)],.014,EDGE)
            for k in (-1,1):
                z = k*.356
                tube([(-.817,.064,z),(-.554,.031,z),(-.454,-.32,z*1.1),
                      (-.267,-.499,z*.94),(-.18,-.511,z*.61)],.032,JET)
                box((-.184,-.51,z*.603),(.085,.08,.118),TRIM)
                if lod.near:
                    box((-.643,.04,z),(.138,.154,.12),"985943",r=.029,n=1)
                    rod((-.692,.141,z),(-.543,.19,z),.017,BRASS,n=lod(6,4,3))


def equipment():
    """Suspended battery boxes, air plant, receivers, brake rods and sills."""
    box((0,1.018,0),(23.96,.129,1.826),JET)
    for s in (-1,1):
        with place((0,0,0),X*s,Y,Z*s):
            box((0,1.045,1.319),(22.35,.097,.171),IRON)
            box((0,.927,.282),(14.11,.19,.113),JET)
            for x,w,h in ((-5.195,2.45,.521),(-1.878,2.796,.592),(1.55,1.548,.44)):
                box((x,1.011-h/2,.911),(w,h,.736),IRON,r=lod(.045,.03,0),n=2,
                    bevel=.014 if lod.full else 0)
                if lod.near:
                    count = 2 if w>2 else 1
                    for j in range(count):
                        u = x+(j-(count-1)/2)*w/count
                        printed((u,1.011-h/2,1.286),(w/count-.048,h-.056),"door",color="555558")
                        if lod.full:
                            frame((u,1.011-h/2,1.29),(w/count-.058,h-.052),.017,
                                  TRIM,"Alloy",r=.024,n=1)
                            for k in (-1,1):
                                box((u+k*w/count*.378,.908,1.302),(.092,.064,.04),EDGE)
                            baluster([(u-.102,.74,1.28),(u-.102,.74,1.336),
                                      (u+.102,.74,1.336),(u+.102,.74,1.28)],.013,EDGE)
                for k in (-1,1):
                    u = x+k*(w/2-.114)
                    if lod.near:
                        box((u,.729,.512),(.063,.523,.069),TRIM)
                        box((u,1.001-h,.89),(.084,.04,.822),STEEL)
                    else:
                        with place((u,0,0),-Z,Y,X):
                            panel((-.89,1.001-h,0),(.822,.04),STEEL)
            for x,w,h,r in ((4.899,2.79,.696,.247),(.121,.927,.797,.152)):
                with place((x,h,.834),-Z,Y,X):
                    revolve((0,0,0),[(-w/2,r*.68),(-w/2+.08,r),(w/2-.08,r),(w/2,r*.68)],
                            JET,"Satin",lod(24,12,6))
                    for k in (-1,1):
                        if lod.near:
                            p = k*w*.289
                            revolve((0,0,p),[(-.036,r+.013),(.036,r+.013)],TRIM,"Alloy",lod(20,8,6),False)
                            box((0,.197,p),(.179,.24,.072),STEEL)
                        if lod.near and k>0:
                            bolt(0,0,w/2,.079,TRIM)
            tube([(-6.395,.896,.44),(-3.6,.674,.443),(2.22,.596,.422),
                  (4.12,.486,.596),(6.412,.789,.628)],.041,IRON)
            box((3.058,.792,.857),(.752,.421,.676),TRIM)
            for x in (-6.52,-3.641,.589,2.534,6.52):
                box((x,.942,.886),(.073,.162,.869),IRON)
                if lod.full:
                    bolt(x,.954,1.321,.024)
            if lod.near:
                printed((3.058,.794,1.199),(.663,.323),"vent",color=NICKEL)
                for z in (.477,.618):
                    tube([(-6.48,1.073,z),(-6.48,.75,z),(-6.18,.659,z),
                          (-4.11,.659,z),(-3.8,.815,z),(-3.625,.944,z)],.024,"795541")
            if lod.full:
                for dx in (-.288,0,.288):
                    box((dx-1.881,.554,1.303),(.063,.034,.022),"a6814e")
                rail((-.914,.871,.39),(1.715,.825,.39),.064,TRIM)
                rail((1.615,.825,.39),(3.118,.8,.39),.029,EDGE)
            tube([(6.24,.7,.839),(6.459,.7,.84),(6.459,.84,1.059),
                  (6.459,1.077,1.059)],.03,BRASS)


def wheelset():
    rod((0,0,-1.027),(0,0,1.027),.087,STEEL,CAST,lod(16,8,4))
    for s in (-1,1):
        with place((0,0,0),X*s,Y,Z*s):
            n = lod(32,16,8)
            if not lod.near:
                revolve((0,0,0),[(.62,RADIUS+.024),(.6605,RADIUS),(.7745,RADIUS)],
                        TRIM,CAST,n)
                continue
            tyre(RADIUS,n)
            if lod.full:
                revolve((0,0,0),[(.616,.381),(.763,.381),(.753,.321),(.718,.242),
                                 (.731,.178),(.804,.133),(.889,.128)],IRON,CAST,n)
                studs((0,0,.751),.326,8,.014,TRIM,CAST)
                box((0,.352,.771),(.019,.055,.012),"cfb989",CAST)
            else:
                revolve((0,0,0),[(.629,.392),(.764,.392)],IRON,CAST,n)
                revolve((0,0,.763),[(0,.166),(.123,.137)],IRON,CAST,8,False)


def equalizer():
    """Passenger truck with a dropped equalizer under each pair of journals."""
    box((0,.766,0),(.391,.555,2.169),JET,CAST)
    # Brake beams span the gauge. Keep the low safety stirrups inboard of
    # the wheels, including at distance when the discs ride with the frame.
    for k in (-1,1):
        for d in (-1,1):
            u = k*SPACING/2+d*.517
            rod((u,.332,-.818),(u,.332,.818),.029,TRIM,CAST,lod(8,4,4))
        with place((k*(SPACING/2-.517),0,0),-Z,Y,X):
            slab([(-.163,.348),(-.148,.086),(-.118,.068),(.118,.068),(.148,.086),
                  (.163,.348),(.124,.348),(.107,.107),(-.107,.107),(-.124,.348)],
                 -.027,.027,IRON,CAST)
    for s in (-1,1):
        with place((0,0,0),s*X,Y,s*Z):
            z = 1.005
            box((0,.902,z),(3.226,.216,.209),IRON,CAST,r=lod(.086,.043,0),n=2)
            beam = [(-1.546,.561),(-1.293,.571),(-.903,.359),(.903,.359),
                    (1.293,.571),(1.546,.561),(1.453,.401),(1.147,.36),
                    (.885,.233),(-.885,.233),(-1.147,.36),(-1.453,.401)]
            if lod.near:
                slab(beam,1.067,1.149,"554f4a",CAST)
            else:
                plate([(u,v,1.149) for u,v in outline(beam)],"554f4a",CAST)
                box((0,.298,1.106),(1.75,.129,.084),IRON,CAST)
            box((0,.601,z),(.556,.555,.245),JET,CAST,r=lod(.096,.048,0),n=1)
            if lod.near:
                box((0,.654,1.162),(.641,.167,.064),TRIM,CAST,r=lod(.066,0,0),n=1)
            if lod.full:
                for x in (-.225,0,.225):
                    bolt(x,.654,1.2,.029,EDGE,CAST)
                box((0,.968,1.102),(2.416,.037,.036),TRIM,CAST)
                box((0,.311,1.151),(1.412,.031,.019),TRIM,CAST)
            for k in (-1,1):
                x = k*SPACING/2
                if not lod.near:
                    box((x,.591,1.06),(.42,.535,.225),IRON,CAST)
                    revolve((x,RADIUS,1.174),[(0,.162),(.074,.125)],TRIM,CAST,6,False)
                    disk((x,RADIUS,1.249),.125,TRIM,CAST,6)
                    box((k*.642,.577,1.012),(.514,.431,.158),JET,CAST)
                    for d in (-1,1):
                        u = x+d*.517
                        panel((u,.564,.823),(.091,.501),IRON,CAST)
                    continue
                # The shoes are inboard of the pedestals on both wheel faces.
                for d in (-1,1):
                    u = x+d*.517
                    rod((u,.314,.814),(u,.816,.81),.04,IRON,CAST,lod(8,5,4))
                    box((u,.443,.7175),(.089,.248,.141),"594c43",CAST)
                    rod((u,.777,.81),(x+d*.129,.899,z),.043,IRON,CAST,lod(8,5,4))
                    if lod.full:
                        bolt(x+d*.19,.386,1.164,.019,EDGE,CAST)
                    box((x+d*.19,.577,1.112),(.061,.463,.092),TRIM,CAST)
                box((x,.591,z),(.429,.563,.22),IRON,CAST,r=lod(.081,.072,0),n=1)
                with place((x,RADIUS,1.126)):
                    n = lod(20,8,6)
                    revolve((0,0,0),[(0,.166),(.068,.166),(.088,.132)],TRIM,CAST,n)
                    disk((0,0,.089),.116,JET,CAST,n)
                    revolve((0,0,.09),[(0,.089),(.032,.078)],"736b61",CAST,n)
                    if lod.full:
                        studs((0,0,.077),.145,8,.015,EDGE,CAST)
                        studs((0,0,.123),.049,4,.014,EDGE,CAST)
                        bolt(0,0,.125,.024,TRIM,CAST)
                box((k*.655,.365,1.038),(.527,.064,.245),IRON,CAST)
                for dx in (-.113,.113):
                    u = k*.655+dx
                    rod((u,.378,1.025),(u,.822,1.025),.075,JET,CAST,lod(10,6,4))
                    if lod.full:
                        tube([(u+.092*cos(a*pi/5),.391+.0084*a,1.025+.092*sin(a*pi/5))
                              for a in range(51)],.021,"706a63",CAST)
                    else:
                        for h in (.46,.582,.704):
                            panel((u,h,1.103),(.167,.034),TRIM,CAST)
                if lod.near:
                    rod((x-k*.22,.414,1.171),(x-k*.653,.868,1.16),.045,TRIM,CAST,lod(10,5,4))
                    for u,y in ((x-k*.22,.414),(x-k*.653,.868)):
                        disk((u,y,1.216),.054,"645f58",CAST,lod(10,6,4))


def trucks():
    # Blender mirrors this linked truck onto the second body pivot. As on the
    # diesel, only the unmarked distant discs travel with the frame itself.
    with part("FrontBogie",(CENTRES/2,0,0)):
        equalizer()
        for letter,x in (("A",SPACING/2),("B",-SPACING/2)):
            p = (x,RADIUS,0)
            with part("FrontAxle"+letter,p,"FrontBogie"):
                if lod.near:
                    wheelset()
            if not lod.near:
                with place(p):
                    wheelset()


def chair(x,z,d,wide=False):
    """A double coach seat or a single lounge chair. Coordinates at the back."""
    width = .706 if wide else .982
    color = "93413a" if wide else FELT
    with place((x,0,z),X*d,Y,Z*d):
        if not lod.full:
            box((0,2.047,0),(.146,.653,width),color,LINING)
            for k in (-1,1):
                with place((0,2.335,0),-k*Z,Y,k*X):
                    panel((0,0,.075),(width-.06,.132),IVORY,LINING)
            return
        box((.186,1.564,0),(.266,.454,width*.53),WOOD,LINING)
        with place((.229,1.774,0),Z,Y,-X):
            box((0,0,0),(width,.192,.483),color,LINING,r=.064,n=1,bevel=.024)
        # Incline the upholstered squabs, with cream headrest covers.
        with place((0,2.05,0),-Z,Y-.116*X,X+.116*Y):
            for k in ((0,) if wide else (-.25,.25)):
                u = width*k
                w = width-.03 if wide else width/2-.023
                box((u,0,0),(w,.682,.129),color,LINING,r=.083,n=2,bevel=.022)
                box((u,.263,.004),(w-.037,.151,.138),IVORY,LINING,r=.037,n=1)
                box((u,.278,-.076),(w-.055,.084,.017),"d1b790",LINING)
                for v in (-.15,.15):
                    disk((u+v,.084,.066),.009,WOOD,LINING,6)
        for k in (-1,1):
            box((.202,1.946,k*(width/2-.016)),(.496,.078,.073),WOOD,LINING,r=.026,n=1)
            box((.334,1.823,k*(width/2-.016)),(.062,.216,.037),OAK,LINING)


def occupant(x,z,d,style,reading):
    with place((x+d*.163,1.969,z),X*d,Y,Z*d):
        if lod.full:
            box((.124,-.041,0),(.393,.152,.296),"38322e",LINING)
            for k in (-1,1):
                rod((.269,-.062,k*.082),(.314,-.538,k*.084),.07,"3d3b3a",LINING,7)
                box((.356,-.583,k*.084),(.202,.103,.101),"302722",LINING,r=.032,n=1)
            seated(style,.52*d*(1 if z>0 else -1),reading)
        else:
            coat,skin,hair,trim = WARDROBE[style]
            box((.328,-.35,0),(.258,.569,.227),"38322e",LINING)
            form([(-.067,.025,.134,.19),(.31,.025,.118,.23),(.373,.022,.08,.08)],coat,6)
            form([(.365,.063,.077,.081),(.522,.052,.091,.091)],skin,6)
            form([(.488,.058,.079,.099),(.598,.037,.063,.067)],trim if style in (0,2) else hair,6)


def cabin(back):
    # Keep the aisle low and open all the way to the wood vestibule partitions.
    start,stop = (-10.713 if back==-END else -11.005),10.713
    for side in (-1,1):
        if side>0 or back==-END:
            with place((10.783*side,0,0),side*Z,Y,-side*X):
                box((0,2.263,0),(2.735,1.907,.088),WOOD,LINING)
                panel((0,2.276,.049),(.956,1.815),OAK,LINING)
                panel((0,2.588,.054),(.651,.77),"373e3c",LINING)
                if lod.full:
                    frame((0,2.588,.06),(.7,.82),.039,BRASS,LINING,.062,2)
                    box((.316,2.024,.073),(.139,.037,.048),BRASS,LINING)
                    for k in (-1,1):
                        frame((k*.868,2.271,.047),(.589,1.641),.032,OAK,LINING,.024,1)
                        panel((k*.868,2.545,.05),(.412,.65),IVORY,LINING)
                        sign("RHRR",(k*.868,2.579,.051),.081,FELT,finish=LINING)
        if lod.full:
            a = -4.14 if back==ROUND else start
            z = side*1.038
            box(((a+stop)/2,2.974,z),(stop-a,.032,.497),WOOD,LINING)
            rail((a,3.031,z*.776),(stop,3.031,z*.776),.016,BRASS,LINING)
            for i in range(-5,6):
                x = PITCH*i
                if x<a:
                    continue
                box((x,3.089,z*.778),(.022,.207,.027),BRASS,LINING)
                if (i*side)%4==1:
                    box((x-.23,3.081,z),(.534,.17,.286),"76472f",LINING,r=.037,n=2)
                    for j in (-1,1):
                        box((x-.23+.164*j,3.081,z),(.034,.178,.295),IVORY,LINING)
    for i in range(-5,6):
        x = i*PITCH
        box((x,3.178,0),(.806,.082,.274),"ffdc99","CeilingLights",r=lod(.035,0,0))
        if lod.full:
            box((x,3.211,0),(.941,.034,.371),BRASS,LINING)
            for u in (-.314,0,.314):
                box((x+u,3.179,0),(.014,.092,.284),BRASS,LINING)
    if lod.full:
        box((0,1.331,0),(21.42,.015,.641),"954333",LINING)
        for s in (-1,1):
            box((0,1.34,s*.275),(21.42,.003,.023),OAK,LINING)


def day_seats():
    for i in range(-5,6):
        for k in (-1,1):
            chair(i*PITCH+k*.546,.847,-k)
            chair(i*PITCH+k*.546,-.847,-k)
    for index,(label,number) in enumerate((("PassengersA","1501"),("PassengersB","1502"))):
        with part(label,parent="Body"):
            for s in (-1,1):
                # The passenger selector changes the two running numbers too.
                with place((0,0,s*(SIDE+.003)),X*s,Y,Z*s):
                    for x in (-9.325,9.325):
                        plaque((x,1.657,0),(.823,.262),number)
            for j,i in enumerate(((-5,-3,-2,0,0,2,3,5),(-4,-3,-1,0,1,2,4,5))[index]):
                k = (-1,1)[(index+j)%2]
                s = (1,-1,1,1,-1,-1,1,-1)[j]
                occupant(i*PITCH+k*.546,s*1.093,-k,(j+3*index)%5,j%3==1)


def finish():
    trucks()
    if not lod.near:
        # No texture-bearing finish on the distant shell. The two trucks have
        # one draw each, leaving four for paint, fixed metal, light and markers.
        body = parts["Body"].batches
        for finish in ("Satin",LINING):
            source = body.pop(finish)
            metal = body["Alloy"]
            offset = len(metal.vertices)
            metal.vertices.extend(source.vertices)
            metal.colors.extend(source.colors)
            metal.faces.extend(tuple(i+offset for i in f) for f in source.faces)


def build():
    UV.clear()
    with part("Body"):
        marker("Eye",(1.15,2.55,.97))
        shell(-END)
        drawgear()
        equipment()
        for s in (-1,1):
            with place((0,0,0),s*X,Y,s*Z):
                windows(-END,[(i*PITCH,1.505) for i in range(-5,6)],s)
                if lod.near:
                    for x in (-9.325,9.325):
                        nameboard((x,1.657,SIDE+.001),(.823,.262))
            end_door(s)
        if lod.near:
            cabin(-END)
            day_seats()
        else:
            for group in ("PassengersA","PassengersB"):
                with part(group,parent="Body"):
                    pass
    finish()
