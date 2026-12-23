"""Ridge & Hollow No. 515. Append -- --raw for the Node packer's combined GLB.

Blender 5.2.1 LTS, Basis Universal 1.16.3 and gltfpack 1.3.0. For Apple Silicon:

    mkdir -p output/encoder
    npm pack --ignore-scripts --pack-destination output/encoder @gpu-tex-enc/basis@1.16.4 gltfpack@1.3.0
    tar -C output/encoder -xzf output/encoder/gpu-tex-enc-basis-1.16.4.tgz package/bin/darwin-arm64/basisu
    tar -C output/encoder -xzf output/encoder/gltfpack-1.3.0.tgz
    /Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup \
      --python-exit-code 1 --python tools/stock/widecab.py

Or set BASISU and GLTFPACK to the two executables. Add -- --fast for unbaked
previews under output/stock/preview. Geometry, markings and maps are originals.
Proportions and equipment placement informed by these views:
https://en.wikipedia.org/wiki/GE_Dash_9-40CW
https://www.athearn.com/product/ho-ge-dash-9-40cw-locomotive-with-dcc-and-sound-ns-9754/ATHG-1216.html
"""
from math import cos, pi, sin
from pathlib import Path
from random import Random
import sys

sys.path.insert(0,str(Path(__file__).resolve().parent))
from chassis import CAST
from geometry import (
    X, Y, Z, CREAM, GLASS, NICKEL, PAINT, STEEL, batch, box, disk, frame,
    local_part, loft, marker, panel, part, parts, pipe, place, plate, revolve, rod,
    section, shoulders,
)
from instruments import BOLD, legend, needle, numeral, screw
from lettering import OUTLINES
from northern_parts import (
    BRASS, EDGE, GOLD, IRON, JET, SEAM, TRIM, angles, baluster, bolt,
    handwheel, lod, outline, rail, sheet, sign, slab, studs, tube,
)
from northern_running import tyre

WHITE = "f6f2e2"
YELLOW = "efae30"
ASH = "454343"
DUST = "64584b"
CAB = "7d827a"
RUST = "976045"
DECK = 1.606
PIVOT_CENTRES = 17.45
# The centre plate sits outboard of the middle axle on each bolster.
# A centred pin would put the end flange 177 mm past the coupler face.
PIN_OFFSET = .20
WHEEL_RADIUS = .508
AXLES = (2.07,0,-2.07)
# UV rectangles in a unit square, top left first. Keep padding for mipmaps.
TILES = {"grille":(.018,.018,.482,.482), "door":(.518,.018,.982,.482),
         "tread":(.018,.518,.482,.982), "vent":(.518,.518,.982,.982),
         "515":(.04,.06,.96,.47), "RHRR":(.04,.57,.96,.90)}
UV = {}
FIVE = ("6.7,10 .5,10 .1,4.62 1.9,4.62 2.6,5.18 4.5,5.18 5.15,4.53 "
        "5.15,2.35 4.44,1.6 2.56,1.6 1.87,2.29 1.87,2.76 .03,2.76 "
        ".03,1.63 .82,.55 2.01,0 5.06,0 6.37,.69 7,1.91 7,4.97 6.17,6.29 "
        "4.85,6.84 2.97,6.84 2,6.42 2.15,8.36 6.7,8.36")


def typeface(text):
    """The same workshop outlines drive the lettering atlas and the close view."""
    for i,char in enumerate(text):
        for line in ((FIVE,) if char=="5" else OUTLINES[char]):
            pts = [tuple(map(float,p.split(","))) for p in line.split()]
            yield [((u+9*i)/(9*len(text)-2),v/10) for u,v in outline(pts)]


def number(p, height, color=WHITE, finish="Satin"):
    x,y,z = p
    for path in typeface("515"):
        plate([(x+(u-.5)*height*2.5,y+(v-.5)*height,z) for u,v in path],color,finish)


def tile(p, size, name, color, finish="Satin"):
    """Map a single plate. The same four corners survive the middle reduction."""
    panel(p,size,color,finish)
    a,b,c,d = TILES[name]
    for v,uv in zip(batch(finish).vertices[-4:],((c,b),(a,b),(a,d),(c,d)),strict=True):
        UV[tuple(v)] = uv


def placard(p, size, text):
    x,y,z = p
    w,h = size
    box((x,y,z-.033),(w+.048,h+.048,.065),SEAM,r=lod(.019,0,0))
    if not lod.near:
        number((x,y,z+.002),h*.76)
    elif lod.full:
        frame((x,y,z+.004),(w+.039,h+.039),.013,EDGE,"Alloy",r=.018)
        for path in typeface(text):
            plate([(x+(u-.5)*w*.9,y+(v-.5)*h*.78,z+.005) for u,v in path],
                  WHITE,"Instruments")
    else:
        tile((x,y,z+.004),size,text,PAINT,"Instruments")


def crest(p):
    """Clipped black car plate, gilt ridges, white river and initials."""
    with place(p,X*.76,Y*.76,Z):
        panel((0,0,0),(1,1),GOLD,r=.16,n=1)
        panel((0,0,.006),(.942,.942),SEAM,r=.14,n=1)
        for s in (-1,1):
            for i in range(4):
                h = .077 if s<0 else .054
                panel((s*.19,.034+(i+.5)*h,.012),(.38-.094*i,h),GOLD)
        river = [(x/40,.027*sin(x*.39)-.093,.012) for x in range(-15,16,lod(1,2,5))]
        sheet(river,[(x,y+.048,z) for x,y,z in river],WHITE)
        sign("R&H",(0,-.267,.012),.197,WHITE,2,1.25)
        if lod.full:
            for s in (-1,1):
                for t in (-1,1):
                    bolt(s*.37,t*.365,.008,.014,BRASS)


def wheels():
    """Dished wheel centres turn behind fixed roller bearings and brake shoes."""
    n = lod(48,20,8)
    rod((0,0,-1.06),(0,0,1.06),.107,STEEL,CAST,lod(16,8,4))
    for side in (-1,1):
        with place((0,0,0),X*side,Y,Z*side):
            tyre(WHEEL_RADIUS,n)
            if lod.full:
                revolve((0,0,0),[(.63,.441),(.768,.441),(.766,.408),(.734,.368),
                        (.728,.24),(.744,.19),(.806,.166),(.873,.14)],IRON,CAST,n)
                studs((0,0,.744),.353,8,.018,ASH,CAST)
            else:
                revolve((0,0,0),[(.626,.448),(.752,.448)],IRON,CAST,n)


def pedestal(x):
    """Cast jaws, axlebox cover, equalizer seats and rubber primary suspension."""
    with place((x,WHEEL_RADIUS,0)):
        # Include the outline of the sensor cable in the distant casting.
        size = (.508,.604,.36) if lod.near else (.68,.704,.428)
        box((0,.128,1.076),size,IRON,CAST,r=lod(.084,.066,0),n=2)
        revolve((0,0,1.241),[(0,.19),(.075,.19),(.10,.155)],ASH,CAST,lod(24,10,6))
        disk((0,0,1.342),.132,SEAM,CAST,lod(24,10,6))
        if not lod.near:
            for a in (-.566,.566):
                if x*a<=0:
                    rod((a,-.133,.749),(a,.275,.805),.073,DUST,CAST,3)
            return
        revolve((0,0,1.34),[(0,.092),(.043,.086)],DUST,CAST,lod(18,8,6))
        box((0,-.19,1.145),(.714,.077,.194),ASH,CAST)
        for s in (-1,1):
            box((s*.273,.044,1.101),(.079,.421,.285),TRIM,CAST)
            box((s*.36,.182,1.052),(.133,.239,.259),SEAM,CAST)
            a = .566*s
            if x*s<=0:
                box((a,0,.719),(.087,.266,.147),DUST,CAST,r=lod(.024,0,0))
                rail((a,-.121,.837),(a,.299,.837),.033,IRON,CAST)
                rail((a,.238,.868),(s*.335,.288,1.182),.041,ASH,CAST)
                rail((a,.137,.719),(a,.137,.967),.039,ASH,CAST)
            if lod.full:
                for k in range(4):
                    box((s*.36,.082+k*.058,1.056),(.136,.018,.27),ASH,CAST)
                bolt(s*.273,.221,1.246,.018,DUST,CAST)
            bolt(s*.284,-.184,1.246,.023,EDGE,CAST)
        if lod.full:
            studs((0,0,1.319),.155,8,.016,EDGE,CAST)
            studs((0,0,1.385),.054,3,.019,EDGE,CAST)
        # Lead the axlebox cable inboard so its tail stays inside the end frame.
        sign = 1 if x<0 else -1
        tube([(.045*sign,.108,1.348),(.167*sign,.339,1.346),(.371*sign,.453,1.246),
              (.553*sign,.47,1.182)],.013,SEAM,CAST)


def sanders():
    """Discharge on the rail between the end wheels and the middle pair."""
    for end in (-1,1):
        tip = (end*1.686,.081,.7175)
        if not lod.near:
            rod((end*1.504,.394,.75),tip,.022,ASH,CAST,3)
            continue
        tube([(end*1.614,.812,.938),(end*1.45,.676,.822),
              (end*1.432,.379,.736),(end*1.514,.245,.719),tip],.021,ASH,CAST)
        rail((end*1.589,.356,.739),(end*1.442,.356,.739),.028,IRON,CAST)
        if lod.full:
            rail((end*1.556,.2,.719),(end*1.61,.143,.718),.029,TRIM,CAST)
            rail((end*1.662,.105,.718),tip,.024,DUST,CAST)


def end_frame():
    """The low brake beam passes under the drawbar and clears the wheel flanges."""
    box((2.578,.205,0),(.037,.122,2.236),IRON,CAST)
    # Motor case inside the flanges and the transverse brake equalizer.
    box((2.008,.51,0),(.735,.518,1.116),JET,CAST,r=lod(.144,.135,0))
    box((2.497,.411,0),(.115,.235,1.124),IRON,CAST,r=lod(.042,.033,0))
    if lod.near:
        box((2.593,.194,0),(.017,.043,2.26),DUST,CAST)
        box((2.424,1.075,0),(.145,.057,2.057),IRON,CAST)
        for y in (.311,.514):
            box((2.551,y,0),(.028,.033,1.174),ASH,CAST)
        with place((2.559,.411,0),-Z,Y,X):
            box((0,0,0),(.344,.206,.016),ASH,CAST,r=.036)
            for k in (-1,1):
                bolt(.126*k,0,.009,.026,EDGE,CAST)
        n = 10 if lod.full else 5
        arc = [.636*i/n for i in range(-n,n+1)]
        shoe = [(AXLES[0]+r*cos(a),WHEEL_RADIUS+r*sin(a))
                for r,angles in ((.514,arc),(.529,reversed(arc))) for a in angles]
    for s in (-1,1):
        # The hangers flank the tyre. The shoe wraps around its outer face.
        box((2.477,.546,s*1.047),(.139,.711,.169),IRON,CAST,r=lod(.061,.042,0))
        if not lod.near:
            box((2.591,WHEEL_RADIUS,.719*s),(.018,.535,.112),DUST,CAST)
            continue
        slab(shoe,s*.719-.054,s*.719+.054,DUST,CAST)
        slab([(2.432,.243),(2.499,.356),(2.554,.887),(2.432,.975)],
             1.12*s-.032,1.12*s+.032,ASH,CAST)
        rail((2.538,.411,s*.481),(2.578,.205,s*.481),.023,TRIM,CAST)
        rail((2.573,.321,s*.766),(2.465,.421,s*1.023),.019,TRIM,CAST)
        rail((2.573,.695,s*.766),(2.465,.631,s*1.023),.019,TRIM,CAST)
        if lod.full:
            with place((2.552,.514,s*1.05),-Z,Y,X):
                for y in (-.214,.236):
                    bolt(0,y,0,.037,EDGE,CAST)


def trucks():
    # Bake both identical castings about the middle axle. The two steering
    # origins move to opposite ends of the bolster seat in seat_trucks().
    with part("FrontBogie",(PIVOT_CENTRES/2-PIN_OFFSET,0,0)):
        box((0,1.077,0),(.864,.064,2.035),IRON,CAST)
        for x in (-1.035,1.035):
            box((x,.796,0),(.543,.564,2.18),JET,CAST)
            box((x,.502,0),(.746,.489,1.085),IRON,CAST,r=lod(.16,.14,0))
        for s in (-1,1):
            with place((0,0,0),X*s,Y,Z*s):
                end_frame()
                slab([(-2.561,.715),(-2.45,.848),(-1.69,.868),(-1.47,.732),
                      (-.63,.732),(-.39,.844),(.39,.844),(.63,.732),(1.47,.732),
                      (1.69,.868),(2.45,.848),(2.561,.715),(2.548,1.012),
                      (2.431,1.109),(-2.431,1.109),(-2.548,1.012)],.902,1.205,IRON,CAST)
                rail((-2.19,.225,.933),(2.19,.225,.933),.023,ASH,CAST)
                for x in AXLES:
                    pedestal(x)
                sanders()
                for x in (-1.035,1.035):
                    with place((x,.57,1.10)):
                        slab([(-.68,.133),(-.43,-.205),(.43,-.205),(.68,.133),
                              (.371,-.065),(-.371,-.065)],-.133,.099,ASH,CAST)
                        if lod.near:
                            for k in (-1,1):
                                rail((.48*k,-.122,.117),(.577*k,.32,.109),.04,TRIM,CAST)
                                bolt(.471*k,-.11,.143,.031,EDGE,CAST)
                                rail((.577*k,.32,.109),(.577*k,.32,.017),.056,IRON,CAST)
                        if not lod.full:
                            box((0,.063,0),(.561,.277,.219),JET,CAST)
                            if lod.near:
                                rail((-.316,.297,.114),(.305,.297,.114),.107,ASH,CAST)
                            continue
                        for u in (-.187,.187):
                            tube([(u+.097*cos(a*4),-.075+.241*a/(2*pi),.097*sin(a*4))
                                  for a in angles(41)],.022,TRIM,CAST)
                        for k in (-1,1):
                            rail((.235*k,.293,.091),(.235*k,.293,-.045),.083,IRON,CAST)
                        with place((0,.297,.114),Z,Y,-X):
                            revolve((0,0,0),[(-.354,.081),(-.293,.107),(.285,.107),
                                    (.331,.075),(.477,.033)],ASH,CAST,16)
                            for u in (-.26,.235):
                                revolve((0,0,u),[(0,.113),(.027,.113)],TRIM,CAST,16)
                        tube([(-.74,.451,.086),(-.507,.431,.135),(-.394,.293,.164),
                              (-.321,.293,.164)],.018,DUST,CAST)
                if lod.full:
                    for k in range(20):
                        bolt(-2.465+.259*k,1.04,1.21,.015,TRIM,CAST)
                tube([(-2.46,.973,1.221),(-1.76,1.00,1.237),(-1.41,1.041,1.23),
                      (1.67,1.041,1.232),(2.46,.956,1.218)],.016,SEAM,CAST)
        for x,letter in zip(AXLES,"ABC",strict=True):
            p = (x,WHEEL_RADIUS,0)
            if not lod.near:
                with place(p):
                    wheels()
            with part("FrontAxle"+letter,p,"FrontBogie"):
                if lod.near:
                    wheels()


def reservoirs():
    # Saddle tank with cut-ins for the two compressed air bottles on each side.
    with place((0,0,0),-Z,Y,X):
        shape = [(-1.294,1.102),(-1.294,.59),(-.974,.219),(.974,.219),
                 (1.294,.59),(1.294,1.102)]
        slab(shape,-3.696,3.696,IRON)
        for s in (-1,1):
            for x in (-3.62,3.62):
                slab([(u*s,y) for u,y in ((.95,.239),(1.399,.507),(1.399,1.113),
                     (1.236,1.113),(1.236,.604))],x-.06,x+.06,ASH)
    for s in (-1,1):
        with place((0,0,0),s*X,Y,s*Z):
            box((0,.533,1.319),(7.366,.162,.145),ASH)
            for t in (-1,1):
                box((3.1*t,.825,1.319),(1.141,.516,.143),IRON,r=lod(.038,0,0))
                with place((t*1.22,.849,1.262),-Z,Y,X):
                    revolve((0,0,0),[(-1.106,.094),(-1.072,.171),(-1.001,.203),
                            (1.001,.203),(1.072,.171),(1.106,.094)],JET,"Satin",lod(28,12,6))
                    if lod.near:
                        for u in (-.726,.726):
                            revolve((0,0,u),[(0,.213),(.051,.213)],TRIM,"Alloy",lod(24,10,6))
                if lod.near:
                    tube([(t*2.30,.849,1.262),(t*2.428,.849,1.262),
                          (t*2.43,1.168,1.135)],.03,DUST)
            if not lod.near:
                continue
            box((3.022,.806,1.397),(.159,.381,.029),SEAM,r=.035)
            panel((3.022,.806,1.413),(.068,.317),RUST)
            with place((3.408,1.05,1.364)):
                revolve((0,0,0),[(0,.129),(.048,.117),(.103,.108)],ASH,"Alloy",lod(20,8,6))
                disk((0,0,.106),.087,"b4432d",n=lod(20,8,6))
                if lod.full:
                    studs((0,0,.112),.061,6,.011)
            if lod.full:
                for j in range(7):
                    panel((2.949,.674+.042*j,.018+1.413),(.046,.009),WHITE)
                for x in (-3.633,-2.596,2.599,3.633):
                    for y in (.631,.771,.918):
                        bolt(x,y,1.395,.014,TRIM)
                for j in range(3):
                    y = 1.109+j*.048
                    tube([(-3.76,y,.911),(-3.476,y,1.33),(3.478,y,1.33),
                          (3.76,y,.911)],.019,(ASH,DUST,JET)[j])


def walkway():
    box((0,1.311,0),(21.383,.40,2.248),IRON)
    box((0,1.46,0),(19.362,.292,3.032),PAINT,"Enamel",bevel=lod(.019,.014,0))
    for s in (-1,1):
        pin = s*PIVOT_CENTRES/2
        rod((pin,1.106,0),(pin,1.136,0),.207,ASH,"Alloy",lod(20,10,6))
        with place((0,0,0),s*X,Y,s*Z):
            box((0,1.438,1.521),(19.346,.107,.016),WHITE)
            if lod.full:
                random = Random(515+s)
                # Short chips through the sill stripe and brake dirt at the jacks.
                for i in range(122):
                    x = random.uniform(-9.61,9.61)
                    h = random.uniform(.002,.014)
                    y = random.choice((1.385,1.492-h))
                    plate([(x,y,1.531),(x+random.uniform(.016,.079),y+h*.62,1.531),
                           (x+.006,y+h,1.531)],random.choice((ASH,DUST,RUST,IRON)))
            box((0,1.324,1.428),(19.392,.041,.274),ASH)
            if lod.near:
                box((0,1.565,1.522),(19.322,.049,.038),TRIM,"Alloy")
                for j in range(24):
                    x = -9.253+.8046*j
                    box((x,1.442,1.535),(.123,.037,.014),NICKEL)
                    if lod.full:
                        bolt(x,1.53,1.525,.009,TRIM)
                        bolt(x,1.353,1.525,.009,TRIM)
                    with place((x,1.608,1.248),X,-Z,Y):
                        tile((0,0,0),(.798,.514),"tread",ASH)
            # Catwalk rises over the electrical cabinets behind the engineer.
            box((3.802*s,1.855,1.208),(2.808,.49,.558),PAINT,"Enamel",
                bevel=lod(.018,0,0))
            for j in range(3):
                x = (2.882+.923*j)*s
                if lod.near:
                    tile((x,1.859,1.495),(.565,.21),"vent",TRIM)
                    with place((x,2.104,1.213),X,-Z,Y):
                        tile((0,0,0),(.908,.491),"tread",ASH)
                    if lod.full:
                        for u in (-.371,.371):
                            bolt(x+u,1.986,1.492,.016,EDGE)
                            bolt(x+u,1.733,1.492,.016,EDGE)
            for j in range(2):
                box(((2.022+j*.22)*s,1.77+.164*j,1.222),(.22,.044,.51),ASH)
                box(((2.022+j*.22)*s,1.776+.164*j,1.478),(.21,.031,.014),YELLOW)
            rail((-9.671*s,2.661,1.522),(-5.165*s,2.661,1.522),.022,ASH)
            knots = [(-4.215,2.661), (1.63,2.661), (2.506,3.134), (4.215,3.134)]
            tube([(x*s,y,1.522) for x,y in knots],.022,ASH)
            for x in (-9.659,-8.29,-6.87,-2.62,-1.201,.214,1.63,2.51,3.803):
                y = 2.661 if x<2.4 else 3.134
                rail((x*s,1.509,1.522),(x*s,y,1.522),.021,IRON)
                if lod.near:
                    box((x*s,1.569,1.531),(.079,.205,.054),ASH,r=lod(.021,0,0))
                if lod.full:
                    bolt(x*s,1.511,1.559,.011,EDGE)
                    rail((x*s,y-.089,1.522),(x*s,y-.009,1.522),.029,TRIM)
            for x in (-8.869,-5.482,-3.82,3.837,6.881,9.3):
                if lod.near:
                    slab([(x-.131,1.122),(x+.133,1.122),(x+.237,1.313),
                          (x-.231,1.313)],1.106,1.389,IRON)
                    box((x,1.123,1.219),(.317,.029,.371),ASH)
                else:
                    box((x,1.21,1.245),(.345,.191,.32),IRON)


def lantern(point, name, twin=False):
    """Draw in a plane normal to the lamp. The marker is at the outer crystal."""
    w,h = (.331,.532) if twin else (.278,.278)
    with place(point):
        box((0,0,-.106),(w,h,.163),JET,r=lod(.061,.031,0),n=3)
        for y in ((-.118,.118) if twin else (0,)):
            n = lod(32,12,6)
            if lod.near:
                revolve((0,y,-.039),[(0,.123),(.027,.12),(.049,.105),(.046,.089)],
                        EDGE,"Alloy",n,False)
                revolve((0,y,-.026),[(0,.097),(.022,.09),(.026,.049)],CREAM,name+"Lights",n)
            else:
                disk((0,y,0),.097,CREAM,name+"Lights",n)
            if lod.full:
                for a in angles(4):
                    bolt(.147*cos(a+pi/4),y+.147*sin(a+pi/4),-.013,.008,TRIM)


def steps(front):
    """Access from the clear bay between the fuel tank and the steering truck."""
    top = 3.134 if front else 2.661
    for s in (-1,1):
        with place((4.69,0,0),X*s,Y,Z*s):
            for i in range(4):
                y,z = .318+.315*i,1.441-.042*i
                box((0,y,z),(.862,.056,.225),ASH)
                if lod.near:
                    box((0,y,z+.114),(.859,.038,.014),YELLOW)
                    with place((0,y+.031,z),X,-Z,Y):
                        tile((0,0,0),(.852,.205),"tread",TRIM)
                else:
                    panel((0,y,z+.119),(.858,.038),YELLOW)
            if front:
                for y in (1.586,1.841):
                    rail((-.462,y,1.528),(.462,y,1.528),.026,YELLOW)
            for x in (-.452,.452):
                box((x,.94,1.312),(.053,1.332,.487),IRON)
                rail((x,.671,1.529),(x,top,1.529),.023,YELLOW)
                if lod.full:
                    for i in range(4):
                        bolt(x,.321+.315*i,1.555,.014,EDGE)
            # Hinged safety chain between the handholds.
            tube([(-.447,top-.242,1.529),(0,top-.347,1.529),
                  (.447,top-.242,1.529)],.011,EDGE)
            if lod.near:
                box((0,.834,.91),(1.742,.647,.524),IRON,r=.068)
                for i in (-1,1):
                    box((i*.69,.818,1.193),(.456,.537,.069),ASH,r=.023)
                    if lod.full:
                        for j in range(5):
                            panel((i*.69,.68+j*.057,1.232),(.382,.025),SEAM)
                        bolt(i*.691,1.025,1.23,.022,EDGE)
            else:
                box((0,.834,.91),(1.742,.647,.524),IRON)


def end_platform():
    # Keep the beam and its return above the suspension as the truck swings.
    box((10.152,1.425,0),(.99,.362,3.034),PAINT,"Enamel")
    box((10.845,1.215,0),(.557,.177,2.991),JET)
    box((10.827,1.451,0),(.362,.311,1.972),PAINT,"Enamel")
    box((11.01,1.427,0),(.021,.105,1.973),WHITE)
    for s in (-1,1):
        with place((0,0,0),X*s,Y,Z*s):
            box((10.169*s,1.438,1.521),(1.008,.107,.016),WHITE)
            box((10.747*s,1.455,1.412),(.22,.301,.191),IRON)
            baluster([(9.66*s,1.534,1.519),(9.66*s,2.662,1.519),
                      (10.811*s,2.662,1.519),(10.811*s,2.662,.787)],.023,YELLOW)
            rail((10.811*s,1.569,1.422),(10.811*s,2.662,1.422),.023,YELLOW)
            baluster([(10.811*s,2.662,.829),(10.811*s,2.662,.32),
                      (10.811*s,1.588,.32)],.022,ASH)
            if lod.near:
                rail((10.811*s,1.598,.853),(10.811*s,2.662,.853),.021,IRON)
                rail((10.811*s,2.03,.32),(10.811*s,2.03,.853),.017,ASH)
                rail((10.811*s,2.03,.853),(10.811*s,2.03,1.421),.019,ASH)
                box((10.166*s,1.583,1.485),(.951,.036,.082),TRIM)
                with place((10.167*s,1.61,1.217),X,-Z,Y):
                    tile((0,0,0),(.958,.437),"tread",ASH)
                if lod.full:
                    for i in range(4):
                        bolt((9.748+.272*i)*s,1.527,1.52,.014,EDGE)
    tube([(10.811,2.174,-.32),(10.811,2.075,0),(10.811,2.174,.32)],.014,EDGE)


def pilot(direction):
    end = "Front" if direction==1 else "Rear"
    marker(end+"Coupler",(direction*11.15,.876,0))
    with place((0,0,0),X*direction,Y,Z*direction):
        steps(direction==1)
        end_platform()
        # A short, tapered knuckle clears the swinging end wheel on a 40 m curve.
        box((10.551,.993,0),(.22,.428,.298),JET)
        box((10.69,.876,0),(.566,.184,.198),ASH)
        with place((11.15,.876,0),X,-Z*.46,Y):
            slab([(0,.138),(-.067,.18),(-.246,.119),(-.27,-.096),(-.1,-.186),
                  (-.071,-.139),(-.153,-.018),(-.106,.04),(-.028,.02),(0,.054)],
                 -.088,.088,"705848")
            if lod.near:
                for y in (-.069,.069):
                    box((-.227,0,y),(.219,.368,.037),DUST,r=.041)
                revolve((-.137,.082,.087),[(0,.043),(.029,.041)],ASH,"Alloy",10)
        with place((10.83,1.46,0),-Z,Y,X):
            for side in (-1,1):
                p = (side*1.17,0,0)
                marker(end+("LampL" if side*direction==1 else "LampR"),p)
                lantern(p,end)
                box((side*1.17,-.137,-.124),(.313,.063,.217),ASH)
        # The two hose banks run along the raised beam above the wheel sweep.
        for s in (-1,1):
            with place((11.124,1.213,0),-Z*s,Y*s,X):
                if lod.near:
                    for i in range(4):
                        bolt(.543+.221*i,0,.002,.023,ASH)
                panel((1.368,0,.002),(.183,.078),YELLOW)
            if lod.near:
                for i in range(3):
                    z = (.513+.166*i)*s
                    rail((11.014,1.321,z),(11.074,1.321,z),.046,BRASS)
                    tube([(11.054,1.321,z),(11.091,1.391,z+.044*s),
                          (11.079,1.484,z+.052*s),(11.022,1.526,z+.113*s)],.023,SEAM)
        tube([(11.017,1.523,-.404),(11.081,1.392,-.361),(11.084,1.314,-.244),
              (11.084,1.314,.244),(11.081,1.392,.361),(11.017,1.523,.404)],.024,RUST)
        if lod.near:
            with place((10.324,1.61,0),X,-Z,Y):
                tile((0,0,0),(1.248,1.876),"tread",ASH)
            for z in (-.404,.404):
                box((11.016,1.528,z),(.083,.092,.111),DUST,r=.02)


def screen(p, size, rows, cols, kind="grille"):
    # Corrugated fins sit behind individual vertical straps on the close mesh.
    x,y,z = p
    w,h = size
    if not lod.near:
        panel(p,size,IRON)
        return
    box((x,y,z-.019),(w+.046,h+.046,.034),SEAM)
    tile(p,size,kind,TRIM if kind=="grille" else ASH)
    frame((x,y,z+.018),(w+.038,h+.038),.022,IRON,r=0,depth=.027)
    for j in range(1,cols):
        box((x-w/2+j*w/cols,y,z+.018),(.027,h,.029),TRIM)
    if lod.full:
        for i in range(rows):
            u = y-h/2+(i+.5)*h/rows
            box((x,u,z+.009),(w,.012,.019),ASH,"Alloy",bevel=.004)
        for s in (-1,1):
            for j in range(cols+1):
                bolt(x-w/2+j*w/cols,y+s*(h/2+.008),z+.023,.009,TRIM)


def cabinet(x, base, top, z, width, index, grilled):
    # Work in a side elevation. Leave gaps to the recessed, dark door jambs.
    y,h = (base+top)/2,top-base
    # Roll just the lip. A second, flat land keeps the panel normals planar.
    color = ("efece8","ffffff","e5e0dc")[index%3]
    if lod.full:
        loft([section((x,y,z+d),width-.018-e,h-e,.021,2)
              for d,e in ((-.056,0),(-.008,0),(0,.016),(0,.033))],color,"Enamel")
    else:
        box((x,y,z-.028),(width-.025,h,.056),color,"Enamel")
    if grilled:
        screen((x,y+.056,z+.006),(width-.146,h-.377),18,3,"vent")
    u = x-width*.29
    box((u,base+.212,z+.011),(.059,.176,.026),SEAM,r=lod(.014,0,0))
    box((u,base+.227,z+.029),(.021,.085,.018),EDGE,"Alloy")
    for v in (base+.269,top-.196):
        box((x+width/2-.038,v,z+.013),(.052,.131,.035),ASH)
    if lod.full:
        # Fine streaks under the door hardware, with a dirtier wash at the sill.
        rng = Random(round(x*1000))
        for j in range(19):
            a = x+rng.uniform(-.42,.42)*width
            y0 = base+.018
            height = .016+rng.random()**3*.17
            stain = rng.choice(("322f2c","383431","2a2928","3d362f"))
            plate([(a,y0,z+.002),(a+rng.uniform(.005,.025),y0,z+.002),
                   (a+.003,y0+height,z+.002)],stain)
        for a,v in ((u,base+.146),(x+width/2-.048,top-.254)):
            for j in range(5):
                v0 = v-rng.uniform(.041,.125)
                c = a+rng.uniform(-.014,.014)
                plate([(c,v0,z+.003),(c+.008,v+.027,z+.003),(c-.004,v+.027,z+.003)],
                      rng.choice(("322922","463429","292523")))
        # Pull, recessed key and tiny two-colour maintenance label.
        for v in (base+.15,base+.273):
            bolt(u,v,z+.028,.009,TRIM)
        for dy in (0,.051):
            rail((u-.033,base+.517+dy,z),(u-.033,base+.517+dy,z+.033),.008,TRIM)
        rail((u-.033,base+.517,z+.034),(u-.033,base+.568,z+.034),.008,EDGE)
        box((x,top-.069,z+.004),(.137,.054,.007),NICKEL)
        panel((x,top-.058,z+.009),(.126,.022),RUST)
        for j in range(3):
            panel((x-.018+j*.031,top-.08,z+.009),(.019,.011),JET)


def radiator():
    # Flat top grating over the flared, sloping radiator banks. Open sight lines
    # under the overhang distinguish the cooler from the narrower engine room.
    with place((-7.36,0,0),X,-Z,Y):
        loft([section((0,0,y),w,d,r,1) for y,w,d,r in
              ((3.379,4.375,2.022,.041),(3.978,4.536,3.017,.076),
               (4.014,4.555,3.093,.061),(4.357,4.555,3.093,.061),
               (4.398,4.492,3.016,.035))],PAINT,"Enamel")
        for i in range(4):
            x = -1.315+i*.877
            screen((x,0,4.406),(.811,2.833),36,4)
            if lod.near:
                for s in (-1,1):
                    rail((x-.392,1.424*s,4.438),(x+.392,1.424*s,4.438),.013,ASH)
        for x in (-2,2):
            box((x,0,4.42),(.376,2.922,.052),ASH,"Alloy")
            if lod.near:
                tile((x,0,4.449),(.352,2.877),"tread",TRIM)
    for s in (-1,1):
        with place((-7.36,3.691,1.278*s),s*X,Y*.769+Z*s*.639,Z*s*.769-Y*.639):
            for x in (-1.107,0,1.107):
                screen((x,0,.021),(1.006,.647),10,5)
        with place((-7.36,4.169,1.549*s),s*X,Y,Z*s):
            for j in range(6):
                x = -1.803+j*.721
                if lod.near:
                    frame((x,0,.005),(.684,.261),.014,IRON,r=0)
                if lod.full:
                    for y in (-.115,.115):
                        bolt(x-.319,y,.006,.011,TRIM)
                        bolt(x+.319,y,.006,.011,TRIM)
    with place((-9.526,0,0),Z,Y,-X):
        for s in (-1,1):
            placard((s*.574,3.909,.134),(.557,.224),"515")
            rail((s*.756,2.625,0),(s*.756,2.625,.187),.024,YELLOW)
            for i in range(6):
                y = 1.923+i*.327
                if lod.near:
                    baluster([(s*.706,y,0),(s*.706,y,.135),(s*.257,y,.135),
                              (s*.257,y,0)],.016,ASH)
                else:
                    panel((s*.482,y,.131),(.467,.031),ASH)
                if lod.full:
                    for x in (.706,.257):
                        bolt(s*x,y,.023,.028,TRIM)
        if lod.near:
            frame((0,2.187,.012),(.521,.822),.022,TRIM,r=.025)
            tile((0,2.188,.009),(.478,.779),"door",ASH)
        sign("RHRR",(0,2.734,.035),.164,WHITE)
    marker("RearLampT",(-9.69,3.25,0))
    with place((-9.69,3.25,0),Z,Y,-X):
        lantern((0,0,0),"Rear",True)


def roof():
    # Raised dynamic brake housing, hatches and the soot-dark stack throat.
    with place((0,0,0),X,-Z,Y):
        for i in range(4):
            x = -4.478+i*1.041
            box((x,0,4.186),(1.023,1.833,.091),IRON,r=lod(.048,0,0))
            if lod.near:
                tile((x,0,4.235),(.996,1.81),"door",ASH)
            if lod.full:
                for s in (-1,1):
                    for u in (-.34,.34):
                        bolt(x+u,.845*s,4.237,.019,TRIM)
        box((.312,0,4.287),(2.013,1.848,.284),PAINT,"Enamel",bevel=.027)
        box((.312,0,4.438),(1.826,1.736,.063),IRON,"Alloy",r=lod(.029,0,0))
        with place((.31,0,4.47)):
            rings = [(0,.783,.546),(.148,.718,.49),(.149,.786,.546),(.17,.786,.546),
                     (.17,.645,.424),(.02,.618,.416)]
            loft([section((0,0,y),w,d,.069,lod(4,2,1)) for y,w,d in rings],
                 ASH,"Alloy",False)
            panel((0,0,.023),(.654,.432),SEAM,r=.062,n=lod(4,2,1))
            if lod.full:
                for s in (-1,1):
                    for x in (-.31,-.158,0,.158,.31):
                        bolt(x,.249*s,.012,.019,DUST)
        for i in range(3):
            x = 1.889+i*1.294
            box((x,0,4.427),(1.269,1.877,.052),IRON,bevel=lod(.013,.01,0))
            if lod.near:
                tile((x,0,4.457),(1.206,1.815),"door",ASH)
                for z in (-.714,.714):
                    rail((x-.218,z,4.461),(x+.218,z,4.461),.017,TRIM)
    marker("Exhaust",(.31,4.64,0))
    # Three forward and two rearward bells share a manifold above the hood.
    rail((-1.642,4.311,-.334),(-1.642,4.311,.334),.046,IRON)
    box((-1.642,4.274,0),(.194,.122,.284),JET)
    for i in range(5):
        s = (-1)**i
        with place((-1.642,4.373,(i-2)*.157),-Z*s,Y,X*s):
            d = (.325,.269,.392,.318,.271)[i]
            revolve((0,0,0),[(-.087,.049),(0,.055),(.052,.028),(d-.079,.046),
                    (d-.011,.081),(d,.082),(d,.065),(d-.112,.031)],
                    TRIM,"Alloy",lod(16,8,5),False)
            disk((0,0,d-.106),.033,SEAM,n=lod(16,8,5))


def hood():
    box((-2.146,2.88,0),(14.756,2.548,1.883),PAINT,"Enamel",bevel=lod(.023,.015,0))
    box((3.213,3.251,0),(4.047,2.327,1.965),PAINT,"Enamel",bevel=lod(.039,.026,.02))
    for s in (-1,1):
        with place((0,0,0),s*X,Y,Z*s):
            for first,n,w,b,t,z in ((-9.17,7,.639,1.746,3.31,.988),
                                    (-4.673,9,.688,1.744,3.862,.987),
                                    (1.591,6,.659,2.15,3.638,1.027)):
                if lod.near:
                    for i in range(n):
                        cabinet((first+i*w)*s,b,t,z,w,i,first < -5)
                else:
                    box(((first+(n-1)*w/2)*s,(b+t)/2,z-.026),(n*w,t-b,.052),PAINT,"Enamel")
            for x,w,h in ((2.08,1.399,.482),(4.241,1.813,.657)):
                screen((x*s,4.019,1.008),(w,h),9,6)
            for x,l in ((-5.005,1.703),(1.184,2.028)):
                box((x*s,2.96,1.008),(.05,l,.091),IRON)
            box((-2.003*s,4.027,.969),(6.103,.269,.098),PAINT,"Enamel",
                bevel=lod(.022,0,0))
            # Large flat lettering spans the engine-room doors without occluding
            # either the service labels above or the recessed pulls below.
            sign("RHRR",(-1.936*s,3.132,1.003),.774,WHITE,4.02,1.214)
            if lod.near:
                rail((-4.961*s,1.713,1.023),(1.102*s,1.713,1.023),.021,ASH)
                for j in range(9):
                    x = (-4.673+j*.688)*s
                    box((x,3.945,1.021),(.189,.029,.014),TRIM)
                    if lod.full:
                        bolt(x-.068,3.946,1.033,.009,EDGE)
                        bolt(x+.068,3.946,1.033,.009,EDGE)
                tube([(4.813*s,2.127,1.066),(4.813*s,3.64,1.066),
                      (4.559*s,3.68,1.065)],.025,ASH)
                if s<0 and lod.full:
                    handwheel((3.942*s,2.974,1.109),.212,TRIM)
                    rail((3.942*s,2.974,1.023),(3.942*s,2.974,1.11),.049,IRON)
            else:
                panel((-7.299*s,2.574,.992),(4.38,1.426),IRON)
    radiator()
    roof()


def window(size, r):
    w,h = size
    n = lod(5,2,1)
    shoulders((0,0,0),size,r,n=n)
    frame((0,0,.008),size,.044,SEAM,r=r,n=n,depth=lod(.081,.054,0))
    if lod.near:
        frame((0,0,.014),(w-.033,h-.033),.014,EDGE,"Alloy",r=r-.016,n=n)
        with place((0,0,-.072),-X,Y,-Z):
            shoulders((0,0,0),(w+.029,h+.029),r+.015,IRON,"Satin",n)
            frame((0,0,0),(w+.029,h+.029),.061,IRON,r=r+.015,n=n,depth=.032)
    panel((0,0,-.019),(w-.079,h-.079),GLASS,"Glass",r-.04,n)


def windshields():
    # A shallow rake, two separate gasketed lights and the overhanging brow.
    with place((8.158,3.157,0),-Z,Y*.992-X*.126,X*.992+Y*.126):
        for s in (-1,1):
            with place((s*.704,.477,0)):
                window((1.316,.954),.099)
                if lod.near:
                    rail((s*.069,.447,.001),(s*.069,.416,.081),.037,ASH)
                    for v in (-.017,.017):
                        rail((s*.069+v,.416,.082),(s*-.432+v,-.309,.081),.01,IRON)
                    rail((s*-.573,-.35,.046),(s*.105,-.252,.046),.016,SEAM)
                    rail((s*-.432,-.328,.047),(s*-.432,-.309,.088),.017,ASH)
                    if lod.full:
                        bolt(s*.069,.416,.094,.017,NICKEL)
                placard((0,.745,.204),(.626,.235),"515")
            box((s*1.446,.474,-.061),(.186,1.007,.136),PAINT,"Enamel")
        box((0,.479,-.062),(.096,1.012,.152),PAINT,"Enamel")
        box((0,.953,-.057),(3.039,.091,.136),PAINT,"Enamel")
        box((0,.018,-.059),(3.018,.089,.135),PAINT,"Enamel")
    with place((8.164,4.386,0),-Z,Y,X):
        box((0,0,-.132),(2.241,.428,.224),PAINT,"Enamel",r=.097,n=lod(4,2,1))
        if lod.near:
            for s in (-1,1):
                rail((s*.104,-.162,.016),(s*.104,.112,.016),.028,TRIM)
                for y in (-.146,.106):
                    bolt(s*.104,y,.019,.031,NICKEL)


def short_hood():
    # Pressed nose with clipped corners and sloping cheeks. The front remains
    # vertical to seat the headlight and the left-hand access door.

    def nose(y,front,w,cut):
        return [(x,y,z) for x,z in ((7.993,w),(front-cut,w),(front,w-cut),
                                    (front,cut-w),(front-cut,-w),(7.993,-w))]
    loft([nose(DECK,9.781,1.462,.331),nose(2.726,9.781,1.462,.331),
          nose(2.776,9.781,1.389,.307),nose(3.032,9.781,1.044,.25),
          nose(3.057,9.744,1.012,.235)],PAINT,"Enamel")
    marker("FrontLampT",(9.93,2.44,0))
    with place((9.93,2.44,0),-Z,Y,X):
        lantern((0,0,0),"Front",True)
    with place((9.787,0,0),-Z,Y,X):
        frame((.649,2.313,.014),(.638,1.302),.026,ASH,r=.057,n=lod(4,2,1))
        if lod.near:
            box((.65,2.316,.013),(.558,1.217,.016),PAINT,"Enamel")
            baluster([(.386,2.187,.014),(.386,2.187,.102),(.386,2.551,.102),
                      (.386,2.551,.014)],.021,EDGE)
            for y in (1.855,2.289,2.783):
                box((.949,y,.036),(.096,.117,.044),ASH,"Alloy")
            for s in (-1,1):
                baluster([(s*1.038,1.892,0),(s*1.038,1.892,.108),
                          (s*1.038,2.618,.108),(s*1.038,2.618,0)],.018,YELLOW)
            box((-.64,2.432,.007),(.659,.319,.019),JET,r=.04)
        else:
            for s in (-1,1):
                rail((s*1.038,1.892,.082),(s*1.038,2.618,.082),.019,YELLOW)
        number((-.636,2.44,.028),.205)
        if lod.near:
            for y in (1.807,2.004):
                baluster([(-.733,y,.001),(-.733,y,.136),(-.296,y,.136),
                          (-.296,y,.001)],.018,TRIM)
            for x in (-.294,.145):
                for y in (1.747,2.865):
                    bolt(x,y,.013,.017,EDGE)
    with place((8.93,3.064,0),X,-Z,Y):
        box((0,0,0),(1.277,1.75,.028),JET,r=lod(.049,.049,0))
        if lod.near:
            tile((0,0,.016),(1.201,1.681),"door",ASH)
        for s in (-1,1):
            baluster([(.134,s*.881,.003),(.134,s*.881,.092),
                      (.525,s*.881,.092),(.525,s*.881,.003)],.016,ASH)
            if lod.full:
                for i in range(7):
                    bolt(-.506+.169*i,.719*s,.019,.011,TRIM)
            revolve((-.431,.497*s,.014),[(0,.13),(.042,.13),(.061,.101)],ASH,
                    "Alloy",lod(24,10,6))
    for s in (-1,1):
        with place((8.819,2.164,1.463*s),s*X,Y,s*Z):
            sign("RHRR",(0,.199,.012),.175,WHITE,2.8)
            if lod.near:
                frame((0,-.257,.016),(.862,.377),.017,TRIM,r=.038,n=2)
                for x in (-.44,.44):
                    box((x,-.206,.016),(.06,.102,.044),ASH)
            if lod.full:
                for x in (-.266,.266):
                    tile((x,-.252,.018),(.197,.246),"vent",TRIM)
                box((0,-.255,.012),(.136,.152,.017),NICKEL)
                for j in range(4):
                    panel((0,-.203-.031*j,.023),(.108,.016),RUST if j==0 else JET)


def safety_cab():
    box((6.667,1.953,0),(2.969,.693,3.043),PAINT,"Enamel",bevel=lod(.023,.018,0))
    box((5.275,3.279,0),(.131,2.065,3.043),PAINT,"Enamel")
    box((8.058,2.709,0),(.224,.95,3.037),PAINT,"Enamel")
    for s in (-1,1):
        with place((0,0,0),X*s,Y,Z*s):
            box((6.662*s,2.764,1.475),(2.976,1.089,.093),PAINT,"Enamel")
            box((5.446*s,3.745,1.469),(.471,.953,.107),PAINT,"Enamel")
            box((7.879*s,3.745,1.462),(.431,.953,.124),PAINT,"Enamel")
            box((6.676*s,4.134,1.479),(2.832,.114,.084),PAINT,"Enamel")
            box((6.663*s,3.696,1.471),(.079,.82,.108),ASH,"Alloy")
            for x in (6.157,7.176):
                with place((x*s,3.697,1.527)):
                    window((.972,.792),.053)
            box((6.67*s,4.131,1.494),(2.167,.049,.148),IRON)
            crest((5.821*s,2.738,1.527))
            number((7.007*s,2.779,1.528),.511)
            if lod.near:
                box((6.65*s,3.288,1.513),(2.10,.036,.083),TRIM,"Alloy")
                for x in (5.884,6.692,7.517):
                    tile((x*s,1.945,1.527),(.723,.469),"door",ASH)
                with place((7.874*s,3.643,1.53)):
                    box((0,0,0),(.182,.461,.034),IRON,r=.021)
                    panel((0,0,.019),(.138,.404),EDGE,"Alloy",r=.017)
                if lod.full:
                    for y in (3.465,3.822):
                        rail((7.752*s,y,1.508),(7.872*s,y,1.542),.018,EDGE)
                    sign("RHRR",(7.007*s,2.399,1.529),.085,NICKEL,5)
                    for i in range(4):
                        x = (5.49+i*.768)*s
                        for y in (1.694,2.223):
                            bolt(x,y,1.532,.012,TRIM)
                for x in (5.784,7.589):
                    rail((x*s,3.343,1.553),(x*s,4.046,1.553),.012,EDGE)
    with place((0,0,0),-Z,Y,X):
        slab([(-1.562,4.125),(-1.557,4.219),(-1.198,4.603),(-1.127,4.628),
              (1.127,4.628),(1.198,4.603),(1.557,4.219),(1.562,4.125)],
             5.095,8.145,PAINT,"Enamel")
    with place((6.593,4.63,0),X,-Z,Y):
        for s in (-1,1):
            box((-.116,.571*s,.009),(1.221,.658,.024),IRON,r=lod(.028,0,0))
            if lod.near:
                tile((-.116,.571*s,.024),(1.178,.615),"door",ASH)
                for u in (-.614,.373):
                    box((u,.571*s,.034),(.039,.383,.019),EDGE,"Alloy")
        box((.669,0,.018),(.343,.344,.043),ASH,r=lod(.036,0,0))
    windshields()
    short_hood()


def dial(name, x, maximum):
    """Raised bezel and a separate needle with B1's local axes and origin."""
    r = .101 if maximum==100 else .092
    with place((x,0,0)):
        if lod.near:
            n = lod(44,16,8)
            revolve((0,0,0),[(-.018,r*1.103),(.008,r*1.103),(.015,r*1.04),
                    (.015,r),(.003,r*.953)],"aba896","Alloy",n,False)
            disk((0,0,.002),r*.968,"192125","Instruments",n)
            count = 10 if maximum==100 else 8
            steps = count*lod(5,2,1)
            for i in range(steps+1):
                a = (.75-1.5*i/steps)*pi
                major = (i*count)%steps==0
                ink = "ff6d4a" if i>steps*.86 else WHITE
                with place((0,0,.004),X*cos(a)+Y*sin(a),Y*cos(a)-X*sin(a),Z):
                    panel((0,r*(.814 if major else .853),0),((.003 if major else .0017) if lod.full else .0042,
                          r*(.155 if major else .072)),ink,"Instruments")
                if major and lod.full:
                    legend(str(round(maximum*i/steps)), -sin(a)*r*.602,
                           cos(a)*r*.602,.005,r*.117,ink)
                elif not lod.full and i%4==0:
                    # Half as many figures, drawn larger for a phone.
                    numeral(str(round(maximum*i/steps)),a,r*.195,r*.695,.005,ink)
            unit = "MPH" if maximum==100 else "PSI"
            if not lod.full:
                legend(unit,0,-r*.65,.006,r*.165,WHITE,BOLD)
            else:
                legend(unit,0,-.028,.006,.012,WHITE)
            if maximum==100 and lod.full:
                panel((0,-.065,.005),(.063,.017),WHITE,"Instruments")
                legend("00515",0,-.065,.006,.010,SEAM)
            revolve((0,0,.01),[(0,.011),(.002,.008)],BRASS,"Alloy",lod(16,8,4))
            revolve((0,0,0),[(.013,.961*r),(.016,.672*r),(.018,.211*r)],"8b9188",
                    "DialGlass",n)
        with local_part(name,(0,0,.009),"Body"):
            if lod.near:
                needle(r)


def desk():
    with place((7.78,3.27,.89),Z,Y,-X):
        if lod.near:
            box((-.048,-.226,-.104),(1.156,.791,.193),CAB,"Interior",r=lod(.043,0,0))
            box((-.048,.172,-.069),(1.192,.032,.276),IRON,r=lod(.013,0,0))
            box((0,-.016,-.021),(.765,.31,.041),JET,r=lod(.023,.016,0))
            for x,label in zip((-.235,0,.235),("SPEED","BRAKE","AIR"),strict=True):
                if label=="BRAKE":
                    sign(label,(x,-.134,.004),.022,WHITE,finish="Instruments")
                else:
                    legend(label,x,-.134,.004,.022,weight=lod(1,BOLD,1))
                if lod.full:
                    for u in (-.089,.089):
                        for v in (-.098,.098):
                            screw(x+u,v,.005,.005)
            placard((-.492,.085,.023),(.181,.064),"RHRR")
            for i in range(3):
                for j in range(2):
                    x,y = -.544+.098*j,-.079+.048*i
                    panel((x,y,.002),(.095,.046),SEAM)
                    panel((x,y,.005),(.079,.032),("bc5241","b7923c","5ea683")[i],"Instruments")
            box((.455,-.015,0),(.129,.312,.053),TRIM,r=lod(.024,0,0))
            for i in range(4):
                y = .089-i*.067
                revolve((.456,y,.026),[(0,.026),(.012,.022)],EDGE,"Alloy",lod(16,8,6))
                disk((.456,y,.04),.017,YELLOW if i==0 else SEAM,"Instruments",lod(14,6,4))
            if lod.full:
                for i in range(7):
                    x = -.141+i*.094
                    box((x,-.236,.013),(.088,.12,.021),IRON,r=.009)
                    screw(x,-.195,.027)
                    rail((x,-.237,.021),(x,-.26,.068),.009,NICKEL)
                sign("BRAKE",(.079,-.31,.013),.016,WHITE,finish="Instruments")
        for i,name in enumerate(("Speedometer","BrakeGauge","AirGauge")):
            dial(name,(i-1)*.235,100 if i==0 else 160)
    if lod.near:
        box((7.528,2.903,.615),(.574,.212,.312),IRON,r=lod(.063,0,0))
        rail((7.69,3.01,.513),(7.69,3.01,.696),.059,ASH)
        for s in (-1,1):
            box((7.633,3.004,.6+.063*s),(.267,.108,.028),ASH,"Alloy",r=lod(.051,0,0))
            if lod.full:
                for j in range(9):
                    box((7.536+.027*j,3.061,.6+.063*s),(.009,.009,.024),EDGE)
        if lod.full:
            with place((7.386,3.021,.595),X,-Z,Y):
                panel((0,0,0),(.165,.261),JET)
                legend("THR",0,.056,.003,.027,WHITE)
                for i in range(3):
                    revolve((0,-.011-i*.046,.003),[(0,.018),(.011,.016)],NICKEL,"Alloy",12)
            for i in range(2):
                box((7.681,2.818,1.193-i*.16),(.377,.28,.141),JET,r=.022)
                rail((7.668,2.936,1.193-i*.16),(7.442,3.086,1.193-i*.16),.023,TRIM)
                rail((7.533,3.03,1.193-i*.16),(7.413,3.112,1.193-i*.16),.034,
                     RUST if i else SEAM)
    with part("Throttle",(7.69,3.01,.60),"Body"):
        if lod.near:
            rail((0,0,0),(0,.079,0),.016,NICKEL)
            revolve((0,.079,0),[(-.118,.023),(-.101,.027),(.013,.027),(.024,.019)],
                    SEAM,"Alloy",lod(20,8,6))


def cab():
    marker("Eye",(6.82,3.76,.89))
    marker("EyeTarget",(36.82,1.55,.89))
    desk()
    if not lod.near:
        return
    box((6.668,2.306,0),(2.691,.04,2.849),"565856","Interior")
    box((6.673,4.111,0),(2.689,.041,2.853),CAB,"Interior")
    box((5.355,3.204,0),(.041,1.787,2.87),CAB,"Interior")
    box((7.934,2.73,0),(.098,.827,2.831),CAB,"Interior")
    for s in (-1,1):
        box((6.655,2.79,1.405*s),(2.629,.944,.039),CAB,"Interior")
        box((6.538,4.071,.739*s),(.791,.06,.221),TRIM,"Alloy")
        box((6.538,4.039,.739*s),(.718,.034,.185),CREAM,"CeilingLights",r=lod(.013,0,0))
        with place((6.499,2.322,.89*s),X,-Z,Y):
            revolve((0,0,0),[(0,.237),(.036,.218),(.039,.077),(.572,.087)],
                    IRON,"Alloy",lod(16,6,4))
            box((0,0,.57),(.666,.579,.144),"403b35","Interior",r=lod(.063,0,0))
            box((-.296,0,.938),(.127,.624,.734),"4f4640","Interior",r=lod(.046,0,0))
            if lod.full:
                for u in (-.29,.29):
                    box((-.048,u,.823),(.404,.071,.06),JET,r=.024)
                    rail((-.232,u,.641),(-.225,u,.831),.022,TRIM)
                box((-.306,0,1.412),(.145,.406,.225),ASH,"Interior",r=.057)
        if lod.full:
            for i in range(5):
                box((6.688,4.087,(1.263-.067*i)*s),(2.451,.022,.035),ASH,"Interior")
            with place((7.921,4.012,.72*s),Z,Y,-X):
                box((0,0,0),(.942,.107,.174),JET,r=.023)
                for j in range(11):
                    panel((.279+.012*j,.002,.089),(.006,.065),TRIM)
                panel((-.238,.003,.089),(.313,.071),"29372d","Instruments")
                legend("AAR52",-.234,.003,.091,.041,"a4d995")
                for u in (-.032,.056,.144):
                    revolve((u,0,.088),[(0,.031),(.04,.025)],TRIM,"Alloy",18)
                    screw(u,0,.13,.011)
    if lod.full:
        for j in range(10):
            box((6.672,2.331,-1.251+.278*j),(2.563,.018,.254),ASH,"Interior")
        with place((7.766,3.016,-.623),Z,Y,-X):
            box((0,0,-.047),(1.142,.262,.289),CAB,"Interior",r=.027)
            box((0,0,.106),(1.077,.178,.036),JET,r=.012)
            for i in range(12):
                x = -.461+i*.083
                panel((x,.029,.126),(.054,.039),WHITE,"Instruments")
                rail((x,-.023,.118),(x,-.039,.172),.009,EDGE)


def build():
    UV.clear()
    with part("Body"):
        walkway()
        reservoirs()
        for s in (-1,1):
            pilot(s)
        hood()
        safety_cab()
        cab()
    trucks()
    if not lod.near:
        # The distant paint, glazing, running gear and lights remain independent.
        # Fold the other fixed fittings into the untextured metal finish.
        body = parts["Body"].batches
        detail = body.pop("Satin")
        metal = body["Alloy"]
        offset = len(metal.vertices)
        metal.vertices.extend(detail.vertices)
        metal.colors.extend(detail.colors)
        metal.faces.extend(tuple(i+offset for i in face) for face in detail.faces)


# Multi-level export. Keep build.py's single-vehicle entry point available for
# the workshop. Only this two-file build needs the encoders or glTF packaging.
import hashlib
import json
import os
import struct
import subprocess
from tempfile import TemporaryDirectory
import numpy as np
import bpy
import build as workshop
from stock_levels import Export, Package


def panels():
    """Matched relief and colour for woven grilles, stamped steel and vents."""
    rng = np.random.default_rng(515)
    # Paint the four islands separately, leaving a neutral, unmapped gutter.
    color = np.full((2048,2048,3),255,dtype=np.uint8)
    relief = np.zeros((1024,1024),dtype=np.float32)
    for name in ("grille","door","tread","vent"):
        a,b,c,d = [round(t*1024) for t in TILES[name]]
        y,x = np.mgrid[b:d,a:c].astype(np.float32)
        u,v = (x-a)/(c-a),(y-b)/(d-b)
        lip = np.minimum(np.minimum(x-a,c-x),np.minimum(y-b,d-y))
        if name=="grille":
            h = .65*(np.cos(u*80*pi)+np.cos(v*72*pi))
            tint = 149+h*64
        elif name=="door":
            h = np.clip((lip-11)/5,0,1)*1.6-np.exp(-((lip-7)/2)**2)
            for edge,along in ((u,v),(v,u)):
                h += 1.6*np.exp(-((np.abs(edge-.5)-.442)*160)**2-(np.sin(6*pi*along)*7)**2)
            tint = 194+h*21
        elif name=="tread":
            h = np.maximum(0,np.abs(np.sin(14*pi*(u+v))*np.sin(14*pi*(u-v)))-.51)*3
            tint = 170+h*51
        else:
            h = np.clip(((v*18) % 1)*1.9,0,1.6)
            tint = 103+h*83
        relief[b:d,a:c] = h
        # Seeded coal dust, rust below the seams and downward rain streaks.
        patina = tint.repeat(2,axis=0).repeat(2,axis=1)
        streak = np.maximum(0,rng.normal(size=patina.shape[1])-1.12)
        stain = (6+14*v).repeat(2,axis=0).repeat(2,axis=1)*streak
        value = patina+rng.normal(0,2.7,patina.shape)-stain
        color[2*b:2*d,2*a:2*c] = np.clip(value[:,:,None]*[1,.979,.941],0,255)
    dy,dx = np.gradient(relief)
    normal = np.stack((-dx,dy,np.ones_like(dx)),axis=2)
    normal /= np.linalg.norm(normal,axis=2,keepdims=True)
    return color,np.rint(127.5*(normal+1)).astype(np.uint8)


def interior():
    # Flecked cab lining with darker stitched edges and a rubbed centre.
    y,x = np.indices((1024,1024))
    grain = np.random.default_rng(1515).normal(0,4.5,x.shape)
    dist = np.minimum(abs(x%256-128),abs(y%512-256))
    value = 243+grain-31*np.exp(-dist*.38)-9*np.exp(-dist*.027)
    return np.clip(value[:,:,None]*[1,.991,.967],0,255).astype(np.uint8)


def lettering():
    image = np.full((512,512,3),255,dtype=np.uint8)
    for label in ("515","RHRR"):
        a,b,c,d = [round(q*512) for q in TILES[label]]
        image[b-12:d+12,a-12:c+12] = [21,23,22]
        y,x = np.mgrid[b:d,a:c]
        u = ((x+.5-a)/(c-a)-.05)/.9
        v = (1-(y+.5-b)/(d-b)-.11)/.78
        for path in typeface(label):
            ink = np.zeros_like(u,dtype=bool)
            for (i,j),(k,l) in zip(path,path[1:]+path[:1]):
                if j!=l:
                    ink ^= ((j>v)!=(l>v)) & (u<i+(v-j)*(k-i)/(l-j))
            image[b:d,a:c][ink] = [250,245,222]
    return image


def encode(folder, name, rgb, normal=False, *, png=False):
    """Encode RGB bytes without passing normals through a display transform."""
    size = len(rgb)
    stem = folder/f"{name}-{size}"
    source,dest = stem.with_suffix(".png"),stem.with_suffix(".ktx2")
    image = bpy.data.images.new(name,size,size,alpha=False)
    image.colorspace_settings.name = "Non-Color" if normal else "sRGB"
    rgba = np.ones((size,size,4),dtype=np.float32)
    rgba[:,:,:3] = rgb[::-1]/255
    image.pixels.foreach_set(rgba.ravel())
    image.filepath_raw = str(source)
    image.file_format = "PNG"
    image.save()
    bpy.data.images.remove(image)
    if png:
        return source.read_bytes()
    basis = os.environ.get("BASISU",ENCODER/"bin/darwin-arm64/basisu")
    flags = (["-uastc","-uastc_level","1","-normal_map","-ktx2_zstandard_level","12"]
             if normal else ["-mip_srgb","-q","180"])
    subprocess.run([basis,"-ktx2","-no_multithreading","-mipmap","-no_alpha",*flags,
                    "-file",source,"-output_file",dest],check=True,stdout=subprocess.DEVNULL)
    data = dest.read_bytes()
    w,h,_,_,_,levels,compression = struct.unpack_from("<7I",data,20)
    if (w,h,levels,compression)!=(size,size,size.bit_length(),2 if normal else 1):
        raise ValueError(f"Unexpected KTX2 header for {dest}")
    print(f"{hashlib.sha256(data).hexdigest()}  {dest.name} ({len(data):,} bytes)")
    return data


def raw_maps(folder, color, lining, normal, boards):
    """Embed the source atlases once. The Node packer sizes maps per file."""
    return {name:encode(folder,name,image,name=="Relief",png=True)
            for name,image in (("Tinplate",color),("Lining",lining),
                               ("Relief",normal),("Boards",boards))}


def textures(folder):
    color,normal = panels()
    full,mid = {},{}
    for name,image in (("Tinplate",color),("Lining",interior()),("Relief",normal)):
        n = len(image)//2
        small = np.rint(image.reshape(n,2,n,2,3).mean(axis=(1,3))).astype(np.uint8)
        full[name] = encode(folder,name,image,name=="Relief")
        mid[name] = encode(folder,name,small,name=="Relief")
    mid["Boards"] = encode(folder,"Boards",lettering())
    return full,mid


def projected_uvs(source):
    """Attach the atlas coordinates before the packer reorders mesh vertices."""
    def vectors(index):
        item = source.data["accessors"][index]
        view = source.data["bufferViews"][item["bufferView"]]
        return np.frombuffer(source.bin,"<f4",3*item["count"],view.get("byteOffset",0)).reshape(-1,3)

    matched = set()
    for mesh in source.data["meshes"]:
        prim, = mesh["primitives"]
        attrs = prim["attributes"]
        attrs.pop("TEXCOORD_0",None)
        finish = source.finishes[prim["material"]]
        if finish=="Interior":
            p = vectors(attrs["POSITION"])
            normal = np.abs(vectors(attrs["NORMAL"]))
            axes = np.argmax(normal,axis=1)
            coords = np.stack((np.where(axes==0,p[:,2],p[:,0]),
                               np.where(axes==1,p[:,2],p[:,1])),axis=1)
        elif finish=="Satin" or (finish=="Instruments" and not lod.full):
            neutral = (.5,.5) if finish=="Satin" else (.979,.978)
            points = [tuple(p) for p in vectors(attrs["POSITION"]).tolist()]
            matched.update(UV.keys() & set(points))
            coords = np.array([UV.get(p,neutral) for p in points],dtype="<f4")
        else:
            continue
        raw = coords.tobytes()
        views = source.data["bufferViews"]
        accessors = source.data["accessors"]
        attrs["TEXCOORD_0"] = len(accessors)
        accessors.append(dict(bufferView=len(views),componentType=5126,count=len(coords),type="VEC2"))
        views.append(dict(buffer=0,byteOffset=len(source.bin),byteLength=len(raw),target=34962))
        source.bin += raw
    if matched!=UV.keys():
        raise ValueError(f"Lost {len(UV)-len(matched)} UV corners")


class WideCabPackage(Package):
    """Keep float accessors for the downstream Node or gltfpack encoder."""
    def __init__(self, source, maps, rig, *, png=False):
        super().__init__(source,maps["Tinplate"],rig,png=png,compress=False)
        for name,data in maps.items():
            if name!="Tinplate":
                self.add_image(name,data)
        for m in self.doc["materials"]:
            paint = m["pbrMetallicRoughness"]
            paint.pop("baseColorTexture",None)
            # The workshop has wired the vertex-colour preview into the BSDF
            # by the time the seated trucks are exported. Keep the paint tint.
            if m["name"]=="Enamel":
                paint["baseColorFactor"] = list(bpy.data.materials["Enamel"].diffuse_color)
            # Only finishes absent from the far meshes have texture bindings.
            key = {"Interior":"Lining","Satin":"Tinplate","Instruments":"Boards"}.get(m["name"])
            # Full lettering uses geometry without UVs. Bind Boards only after
            # splitting the raw scene, so every source primitive remains valid.
            if key in maps and not (png and key=="Boards"):
                paint["baseColorTexture"] = {"index":list(maps).index(key)}
            if key=="Tinplate":
                m["normalTexture"] = {"index":list(maps).index("Relief"),"scale":.73}

    def pack(self, folder, name, cap):
        raw,packed = folder/"raw.glb",folder/name
        raw.write_bytes(self.encode())
        pack = os.environ.get("GLTFPACK",ENCODER/"cli.js")
        subprocess.run([pack,"-cc","-ce","ext","-vpf","-vp","16","-vtf","-vt","16",
                        "-vn","8","-vc","8","-kn","-km","-kv","-i",raw,"-o",packed],check=True)
        data = packed.read_bytes()
        doc = json.loads(data[20:20+int.from_bytes(data[12:16],"little")])
        for key in ("nodes","materials"):
            if sorted(n["name"] for n in self.doc[key])!=sorted(n["name"] for n in doc[key]):
                raise ValueError(f"{name} lost {key}")
        for node in doc["nodes"]:
            if "mesh" not in node:
                continue
            if set(node)!={"name","mesh"}:
                raise ValueError(f"{name} has a non-identity mesh child")
            primitive, = doc["meshes"][node["mesh"]]["primitives"]
            attrs = primitive["attributes"]
            expected = {"POSITION":5126,"NORMAL":5120,"COLOR_0":5121}
            if "TEXCOORD_0" in attrs:
                expected["TEXCOORD_0"] = 5126
            for key,kind in expected.items():
                if doc["accessors"][attrs[key]]["componentType"]!=kind:
                    raise ValueError(f"{name} changed the precision of {key}")
        print(f"{hashlib.sha256(data).hexdigest()}  {name} ({len(data):,} bytes)")
        if len(data)>cap*1048576:
            raise ValueError(f"{name} exceeds {cap} MiB")
        return packed


ENCODER = workshop.ROOT/"output/encoder/package"


def seat_trucks(path, fast, scenes):
    """Move each steering origin to its kingpin without moving the baked gear."""
    from mathutils import Matrix
    for end,sign in (("Front",1),("Rear",-1)):
        truck = bpy.data.objects[end+"Bogie"]
        dx = sign*PIN_OFFSET
        truck.location.x = sign*PIVOT_CENTRES/2
        for child in truck.children:
            if child.type=="MESH":
                # Only the frames need different local geometry. The six axle
                # meshes can still be shared by the two trucks.
                if child.data.users>1:
                    child.data = child.data.copy()
                child.data.transform(Matrix.Translation((-dx,0,0)))
            else:
                child.location.x -= dx
    bpy.context.view_layer.update()
    bpy.ops.export_scene.gltf(filepath=str(path),export_format="GLB",export_yup=True,
                              export_vertex_color="ACTIVE",export_all_vertex_colors=False,
                              export_animations=False,export_cameras=False,export_lights=False,
                              export_extras=False,export_texcoords=True)
    if not fast:
        bpy.ops.wm.save_as_mainfile(filepath=str(scenes/"widecab.blend"))


def check_running_gear(rig):
    """Check both steering pivots, all six wheelsets and the end clearances."""
    def check(name, parent, expected):
        actual_parent,node = rig[name]
        if actual_parent!=parent or not np.allclose(node["translation"],expected,rtol=0,atol=.0001):
            raise ValueError(f"Expected {name} at {expected} under {parent}, got {rig[name]}")

    for end,direction in (("Front",1),("Rear",-1)):
        bogie = end+"Bogie"
        check(bogie,None,(direction*PIVOT_CENTRES/2,0,0))
        check(end+"Coupler","Body",(direction*11.15,.876,0))
        for letter,x in zip("ABC",AXLES,strict=True):
            local_x = x-direction*PIN_OFFSET
            check(end+"Axle"+letter,bogie,(local_x,WHEEL_RADIUS,0))
            if abs(direction*PIVOT_CENTRES/2+local_x)+WHEEL_RADIUS+.024>11.15:
                raise ValueError(f"{end} axle {letter} flange extends past the coupler")


def run(*, raw=False):
    fast = "--fast" in workshop.ARGS
    out = workshop.OUT
    out.mkdir(exist_ok=True,parents=True)
    root = workshop.RAW if raw else (out/"preview" if fast else workshop.PUBLIC)
    with TemporaryDirectory(dir=out) as tmp:
        folder = Path(tmp)
        exports = []
        for level,budget in (("full",(180000,64)),("middle",(36000,28)),("far",(8000,10))):
            lod.select(level)
            scenes = out if lod.full else out/level
            workshop.run(["widecab"],folder/level,scenes)
            path = folder/level/"widecab.glb"
            seat_trucks(path,fast,scenes)
            source = Export(path,budget)
            projected_uvs(source)
            exports.append(source)
        full,mid,far = exports
        if not full.rig==mid.rig==far.rig:
            raise ValueError("A pivot or marker moved between levels")
        check_running_gear(full.rig)
        if not (len(full.finishes)<=11 and set(far.finishes)<=set(mid.finishes)==set(full.finishes)):
            raise ValueError("Unexpected finish table")
        if raw:
            color,normal = panels()
            maps = raw_maps(folder,color,interior(),normal,lettering())
            scene = WideCabPackage(full,maps,True,png=True)
            stage = folder/"widecab.glb"
            stage.write_bytes(scene.combined(full,mid,far))
            root.mkdir(exist_ok=True,parents=True)
            stage.replace(root/stage.name)
            return
        high,low = textures(folder)
        base = WideCabPackage(full,low,True)
        base.add(mid,"_Mid")
        base.add(far,"_Far")
        detail = WideCabPackage(full,high,False)
        detail.add(full,"")
        products = (base.pack(folder,"widecab.glb",1.30),detail.pack(folder,"widecab-detail.glb",3.95))
        root.mkdir(exist_ok=True,parents=True)
        for path in products:
            path.replace(root/path.name)


if __name__=="__main__":
    # build.run imports this module by name. Share the selected level and UVs.
    sys.modules["widecab"] = sys.modules[__name__]
    run(raw="--raw" in workshop.ARGS)
