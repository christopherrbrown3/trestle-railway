"""Ridge & Hollow 3001–3006, standard-gauge three-bay coal hoppers.

Build with build.py -- hopper and npm run stock:pack -- hopper. All geometry,
lettering, surface maps and coal are original. The wider middle panels, end
cage and slope sheets follow this reference. Dimensions follow plan 2.1.
https://www.bowser-trains.com/docs/instructions/100%20Ton%20Hopper.pdf
"""
from math import cos, pi, sin
from random import Random

from chassis import CAST
from geometry import (
    X, Y, Z, PAINT, STEEL, batch, box, disk, loft, marker, panel, part, pipe,
    place, plate, revolve, rod, section, surface,
)
from daycoach import ALPHABET
from instruments import GLYPHS
from northern_parts import (
    EDGE, IRON, JET, TRIM, bolt, handwheel, lod, outline, slab, studs,
)
from truck import HALF_GAUGE

# Plan 2.1. The pivot midpoint is the length centre, at rail height.
LENGTH, CENTRES, OFFSET, SPACING, RADIUS = 15.50, 11.00, 0, 1.78, .457
END, SIDE, TOP = 7.126, 1.471, 3.84
THROAT, PITCH = 1.24, 2.88
POSTS = [-1.23-.96*i for i in reversed(range(6))]+[0]+[1.23+.96*i for i in range(6)]
SHELL = "Enamel"
RUST, OXIDE, SOOT = "995737", "704331", "232225"
WHITE, SAFETY = "eee9d9", "efb448"
# Livery paint. The sheet lays dust and rust over it, and the ribs catch more of both.
# The end frame reads the same dirt across the car instead of along it.
RIB, CAGE = "fefefe", "fdfdfd"
PAINTED = (PAINT, RIB, CAGE)
UV = {}
# Full-size texels. The existing serial window in finish.ts advances 110 texels
# for each car. Reuse the zero in "30" so the last digit shares that window
# with four bits of the side sheets. The end boards use only the digit.
STEP = 110
STENCILS = {text:(22+STEP*i,680,118+STEP*i,756) for i,text in enumerate(("RH","RR","30"))}
STENCILS.update({f"0{i+1}":(348+STEP*i,678,384+STEP*i,730) for i in range(6)})
# From the track, left to right. Centre and extent in the weathered strip,
# quarter turn and destination in the number slot. Turn the wide panels sideways
# to get 80 texels along each, with the original digit still at full size.
# Keep their corners in the open steel. Baking them underneath the post feet
# would shade the entire drawing as if it were behind the post.
PATCHES = {
    1: ((331,181,36,32,False,(348,734,372,758)), (512,174,144,56,True,(390,678,418,758))),
   -1: ((512,174,144,56,True,(422,678,450,758)), (317,167,10,24,False,(376,734,386,758))),
}
THREE = ("0,7.3 0,8.4 .9,9.5 2.1,10 4.9,10 6.2,9.4 7,8.2 7,6.5 6,5.1 "
         "7,4.1 7,1.9 6.2,.7 5,0 2,0 .8,.7 0,2 0,2.8 1.9,2.8 2,2.2 2.7,1.6 "
         "4.4,1.6 5.1,2.3 5.1,3.6 4.4,4.3 2.4,4.3 2.4,5.9 4.4,5.9 5.1,6.6 "
         "5.1,7.8 4.4,8.4 2.7,8.4 1.9,7.7 1.9,7.3")
# Angular cuts for the map-free distant boards.
DISTANT = {
    "R":("0,0 0,10 7,10 7,4 5,4 7,0 5,0 3,4 2,4 2,6 5,6 5,8 1.99,8 1.99,0",),
    "H":ALPHABET["H"],
    "3":("0,0 7,0 7,10 0,10 0,8 5,8 5,6 2,6 2,4 5,4 5,2 0,2",),
    "0":("0,0 7,0 7,10 0,10 0,5 2,5 2,8 5,8 5,2 2,2 2,4.99 0,4.99",),
    "1":("1,8 3,10 5,10 5,0 3,0 3,8",),
}


def artwork(text,distant=False):
    for i,c in enumerate(text):
        paths = (THREE,) if c=="3" else ALPHABET[c]
        for path in (DISTANT[c] if distant else paths):
            points = [tuple(map(float,p.split(","))) for p in path.split()]
            yield [(.055+.89*(x+10*i)/(10*len(text)-3),.11+.078*y) for x,y in outline(points)]


def printed(points,tile):
    """The edge of a print and its neighbour share positions but have different UVs."""
    a,b,c,d = tile
    start = len(batch(SHELL).vertices)
    plate(points,PAINT,SHELL)
    for i,(u,v) in enumerate(((c,b),(a,b),(a,d),(c,d)),start):
        UV[i] = (tuple(batch(SHELL).vertices[i]),(u/1024,v/1024))


def mark(x,y,z,w,h,text):
    if not lod.near or (lod.full and text!="01"):
        for path in artwork(text,not lod.near):
            plate([(x+(u-.5)*w,y+(v-.5)*h,z) for u,v in path],WHITE,SHELL)
    elif text=="01":
        a,b,c,d = STENCILS["30"]
        # The second glyph's origin is 10/17 of the ink width from the first.
        left = a+(c-a)*.89*10/17
        printed(section((x-w/4,y,z),w/2,h),(left,b,left+(c-a)/2,d))
        printed(section((x+w/4,y,z),w/2,h),STENCILS[text])
    else:
        printed(section((x,y,z),w,h),STENCILS[text])


def lettering():
    for x,top,number in ((-4.59,"RH","30"),(-3.63,"RR","01")):
        mark(x,2.99,SIDE+.006,.682,.501,top)
        mark(x,2.457,SIDE+.006,.682,.501,number)
        for h in (2.144,3.295):
            panel((x,h,SIDE+.005),(.658,.024),WHITE,SHELL)
    if lod.full:
        for i,row in enumerate(("LD LMT","LT WT","201500","61500","BLT 05 68","RHRR")):
            x = (-4.59,-3.63,4.59)[i//2]
            k = .013 if i<4 else .010
            for j,c in enumerate(row):
                if c==" ":
                    continue
                for line in ("06 10 23 30 46" if c=="W" else GLYPHS[c]).split("|"):
                    pts = [(x+k*(6*(j-len(row)/2)+1+int(v[0])),
                            1.872-.145*(i%2)+k*int(v[1])) for v in line.split()]
                    for (a,b),(u,v) in zip(pts,pts[1:]):
                        r = k*.463/((u-a)**2+(v-b)**2)**.5
                        dx,dy = (u-a)*r,(v-b)*r
                        plate([(a+dy-dx,b-dx-dy,SIDE+.005),(u+dy+dx,v-dx+dy,SIDE+.005),
                               (u-dy+dx,v+dx+dy,SIDE+.005),(a-dy-dx,b+dx-dy,SIDE+.005)],
                              "c3bdb3",SHELL)


def wheels():
    """Turned flange, polished tyre, dished web and a rotating journal cap."""
    rod((0,0,-1.056),(0,0,1.056),.083,STEEL,CAST,lod(12,6,4),False)
    for s in (-1,1):
        with place((0,0,0),s*X,Y,s*Z):
            n = lod(32,16,8)
            tread = [(HALF_GAUGE-.057,RADIUS),(HALF_GAUGE+.057,RADIUS)]
            flange = [(.62,RADIUS+.024),(.64,RADIUS+.024)]
            if not lod.near:
                revolve((0,0,0),[flange[0],*tread],TRIM,CAST,n)
                continue
            if lod.full:
                revolve((0,0,0),[(.616,.386),*flange,*tread,(.783,.444),(.783,.386)],
                        "76746e",CAST,n,False)
                revolve((0,0,0),[(.616,.387),(.783,.387),(.745,.312),(.733,.216),
                                 (.797,.134),(.88,.125)],IRON,CAST,n)
                box((0,.41,.785),(.023,.046,.006),"dbc593",CAST)
            else:
                revolve((0,0,0),[*flange,*tread,(.78,.384)],"76746e",CAST,n,False)
                revolve((0,0,0),[(.62,.385),(.78,.385)],IRON,CAST,n)
                revolve((0,0,0),[(.78,.137),(.88,.127)],IRON,CAST,8,False)
            revolve((0,0,0),[(1.085,.113),(1.15,.105)],"64584e",CAST,lod(16,8,6))
            if lod.full:
                studs((0,0,1.15),.059,3,.019,EDGE,CAST)
                disk((0,0,1.151),.026,JET,CAST,10)


def side_frame():
    """Openings through the casting between the journal saddles and bolster."""
    for s in (-1,1):
        with place((0,0,0),s*X,Y,s*Z):
            box((0,.51,1.012),(.536,.407,.175),JET,CAST)
            box((0,.221,1.025),(.687,.129,.242),IRON,CAST)
            box((0,.72,1.025),(.683,.176,.253),TRIM,CAST,r=.037 if lod.full else 0,n=1)
            if lod.near:
                for u in (-.174,0,.174):
                    rod((u,.274,1.1),(u,.634,1.1),.061,JET,CAST,6)
                    if lod.full:
                        pipe([(u+.073*cos(t*pi/4),.292+t*.0101,1.101+.073*sin(t*pi/4))
                              for t in range(33)],.018,"746458",CAST,4)
                    else:
                        box((u,.322,1.153),(.104,.032,.059),"6a594e",CAST)
                        for j in range(1,4):
                            panel((u,.317+.089*j,1.183),(.15,.032),"6a594e",CAST)
            for d in (-1,1):
                x = d*SPACING/2
                profile = [(.246,.792),(.826,.728),(1.083,.658),(1.083,.358),
                           (.927,.313),(.686,.363),(.323,.156),(.246,.156)]
                if lod.near:
                    # The inside edge of the lower chord returns to the spring pocket.
                    profile += [(.246,.267),(.65,.478),(.65,.586),
                                (.375,.635),(.375,.38),(.246,.32)]
                    slab([(d*u,y) for u,y in profile],.905,1.094,"514943",CAST)
                    box((d*.314,.451,1.016),(.127,.435,.207),IRON,CAST)
                    if lod.full:
                        slab([(d*u,y) for u,y in ((.284,.779),(.883,.714),(1.063,.659),
                              (1.06,.696),(.886,.752),(.284,.82))],.892,1.121,TRIM,CAST)
                        for y in (.385,.614):
                            bolt(d*.313,y,1.117,.027,EDGE,CAST)
                    rod((d*.304,.232,1.113),(d*.701,.443,1.113),.028,TRIM,CAST,lod(6,4,3))
                    revolve((x,RADIUS,0),[(1.089,.151),(1.126,.14),(1.126,.113)],
                            TRIM,CAST,lod(16,8,4),False)
                else:
                    plate([(d*u,y,1.097) for u,y in outline(profile)[::d]],TRIM,CAST)
                    plate([(d*1.083,y,z) for y,z in
                           [(.358,.905),(.658,.905),(.658,1.097),(.358,1.097)][::d]],TRIM,CAST)
                    disk((x,RADIUS,1.145),.138,"64584e",CAST,6)
                # The outer hangers also set the end of each truck's envelope.
                u = x+d*(RADIUS+.071)
                box((u,.43,HALF_GAUGE),(.086,.253,.123),"5f5147",CAST)
                rod((u,.465,.831),(x+.14*d,.661,1.016),.039,TRIM,CAST,lod(6,4,3),False)
                if s>0:
                    rod((u,.428,-.847),(u,.428,.847),.036,IRON,CAST,lod(6,4,3),False)
                # Shoe at the inboard face of each wheel, brake beam and safety loop.
                a = x-d*(RADIUS+.072)
                if lod.near:
                    rod((a,.358,.822),(a,.732,.935),.035,TRIM,CAST,lod(7,4,3))
                    box((a,.453,HALF_GAUGE),(.089,.204,.135),"584436",CAST)
                if s>0:
                    rod((a,.336,-.841),(a,.336,.841),.035,TRIM,CAST,lod(8,4,3),False)
                    with place((a,0,0),-Z,Y,X):
                        if lod.near:
                            slab([(-.174,.346),(-.118,.068),(.118,.068),(.174,.346),
                                  (.135,.346),(.088,.107),(-.088,.107),(-.135,.346)],
                                 -.022,.022,IRON,CAST)
                        else:
                            box((0,.209,0),(.266,.282,.046),IRON,CAST)


def trucks():
    with part("FrontBogie",(CENTRES/2,0,0)):
        box((0,.76,0),(.374,.286,2.064),JET,CAST)
        box((0,.947,0),(.478,.191,.593),IRON,CAST)
        side_frame()
        for letter,x in (("A",SPACING/2),("B",-SPACING/2)):
            p = (x,RADIUS,0)
            with part("FrontAxle"+letter,p,"FrontBogie"):
                if lod.near:
                    wheels()
            # As on B3 and B4, plain distant discs travel with the truck.
            if not lod.near:
                with place(p):
                    wheels()


def hoppers():
    """Three open wells, each with two doors either side of the centre sill."""
    for x in (-PITCH,0,PITCH):
        with place((x,0,0),X,-Z,Y):
            rim = section((0,0,THROAT),PITCH,2*SIDE)
            gate = section((0,0,.344),1.056,2.102)
            loft([gate,rim],"f4eee4" if lod.near else "413a35",SHELL,False)
            loft([rim,gate],"e2dbce" if lod.near else "5a4639",SHELL,False)
            if not lod.near:
                box((0,0,.311),(1.146,2.14,.103),"443932",SHELL)
                for s in (-1,1):
                    with place((0,1.176*s,.291),-s*X,Z,s*Y):
                        panel((0,0,.081),(1.135,.147),OXIDE,SHELL)
                        plate([(-.568,-.074,-.081),(.568,-.074,-.081),
                               (.568,-.074,.081),(-.568,-.074,.081)],IRON,SHELL)
            else:
                for s in (-1,1):
                    box((0,.535*s,.311),(1.146,1.07,.103),"443932",SHELL)
                    for u in (-.458,0,.458):
                        box((u,.535*s,.235),(.068,1.1,.063),OXIDE,SHELL)
                    for u in (-.436,.436):
                        rod((u,.951*s,.294),(u,1.178*s,.294),.065,TRIM,SHELL,8)
                    with place((0,s*1.127,.329),-s*X,Z,s*Y):
                        box((0,0,0),(1.23,.112,.123),IRON,SHELL)
                        for u in (-.468,.468):
                            box((u,-.023,lod(.086,.101,0)),(.163,.206,.084),OXIDE,SHELL)
                            if lod.full:
                                bolt(u,-.048,.132,.031,EDGE,SHELL)
                        if lod.full:
                            rod((-.49,.091,.034),(.49,.091,.034),.024,TRIM,SHELL,6)
                            for u in (-.325,.329):
                                rod((u,.098,.043),(u+.113,.305,.061),.022,RUST,SHELL)
    box((0,1.169,0),(14.464,.252,.309),SOOT,SHELL)
    for s in (-1,1):
        with place((0,0,0),s*X,Y,s*Z):
            # The upper valley follows the closed ridge between adjacent wells.
            with place((PITCH/2,0,0)):
                slab([(-.33,1.24),(0,1.65),(.33,1.24)],-1.445,1.445,"544336",SHELL)
                if lod.near:
                    box((0,1.651,0),(.077,.059,2.894),OXIDE,SHELL)
                    for k in (-1,1):
                        rod((0,1.467,.058*k),(0,3.393,1.437*k),.048,"574739",SHELL,6)
                        box((0,3.377,1.427*k),(.205,.268,.061),RUST,SHELL)
            # Steeper sheets over the trucks leave daylight for the brake rig.
            slab([(1.5*PITCH-.03,THROAT),(END-.026,3.472),(END-.026,3.373),
                  (1.5*PITCH+.092,THROAT)],-1.446,1.446,"e1dbd6" if lod.near else "504139",SHELL)
            if lod.near:
                for z in (-.918,.918):
                    rod((5.475,1.12,z),(5.475,2.12,z),.053,IRON,SHELL,5)
                    rod((4.488,1.23,z),(7.063,3.286,z),.042,OXIDE,SHELL,5)
                    rod((4.287,1.245,z),(7.029,3.43,z),.033,OXIDE,SHELL,5)
                box((5.725,2.384,0),(.054,.051,2.884),"745442",SHELL)


def wall(s):
    """Cut the marks into the sheet itself. No decal faces above the steel."""
    if not lod.near:
        box((0,2.482,SIDE-.016),(2*END,2.566,.032),PAINT,SHELL)
        return
    inside,outside = [section((0,2.482,z),2*END,2.566) for z in (SIDE-.032,SIDE)]
    loft([inside,outside],PAINT,SHELL,False)
    plate(inside[::-1],PAINT,SHELL)
    # The broad mark spans the two centre bays, behind the middle post.
    # Move the join out to the next post beyond them. Invert the projection
    # in hopper_levels.coordinates so the weathering joins up.
    join = -s*2.19
    spans = ((-END,join),(join,END))
    for (left,right),(u,v,w,h,turn,tile) in zip(spans,PATCHES[s],strict=True):
        outer = section(((left+right)/2,2.482,SIDE),right-left,2.566)
        centre = (s*(u-512)*END/492,3.765-(v-15)*2.566/198,SIDE)
        inner = section(centre,w*END/492,h*2.566/198)
        for i in range(4):
            plate([outer[i-1],outer[i],inner[i],inner[i-1]],PAINT,SHELL)
        # Match the quarter turn of the artwork in print_atlas.
        printed(inner[-1:]+inner[:-1] if turn else inner,tile)


def side(s):
    wall(s)
    lettering()
    box((0,1.144,1.46),(2*END+.234,.246,.194),RIB,SHELL,bevel=.013 if lod.near else 0)
    box((0,TOP-.059,1.494),(2*END+.174,.118,.176),RIB,SHELL,bevel=.014 if lod.near else 0)
    if lod.near:
        for h in (1.032,1.247):
            box((0,h,1.555),(14.432,.028,.044),"664b39",SHELL)
        box((0,3.819,1.58),(14.392,.018,.021),"83604a",SHELL)
    for x in POSTS:
        if lod.near:
            # Pressed hat channel with rolled edges and a flat foot to each side.
            with place((x,1.25,0),X,-Z,Y):
                path = [(-.107,SIDE-.003),(-.107,1.491),(-.064,1.491),
                        (-.047,1.57),(-.033,1.586),(.033,1.586),
                        (.047,1.57),(.064,1.491),(.107,1.491),(.107,SIDE-.003)]
                if not lod.full:
                    path = [path[j] for j in (0,4,5,9)]
                # Omit the back of each channel buried in the side sheet.
                # Those triangles pay for the insets and split number boards.
                n = len(path)
                faces = [(i,i+1,i+1+n,i+n) for i in range(n-1)]
                faces.extend([tuple(reversed(range(n))),tuple(range(n,2*n))])
                surface([(a,-z,h) for h in (0,2.482) for a,z in path],faces,RIB,SHELL)
            if lod.full:
                for d in (-1,1):
                    for j in range(13):
                        disk((x+d*.084,1.326+j*.194,1.493),.015,"806250",SHELL,6)
                box((x,1.34,1.58),(.145,.17,.023),OXIDE,SHELL,bevel=.008)
                bolt(x,1.34,1.592,.012,TRIM,SHELL)
        else:
            panel((x,2.49,1.561),(.11,2.48),RIB,SHELL)
    # Reflectors on the webs, set in from the moving ladders and stirrups.
    for x in (-5.55,-2.674,0,2.674,5.55):
        panel((x,1.14,1.561),(.312,.065),SAFETY,SHELL)
    for d in (-1,1):
        x = 6.781*d
        if lod.near:
            for u in (x-.236,x+.236):
                box((u,2.488,1.514),(.041,2.48,.083),RIB,SHELL)
            for i in range(9 if d==1 else 2):
                h = 1.213+i*.294
                rod((x-.255,h,1.568),(x+.255,h,1.568),.018,"8c735b",SHELL,lod(7,4,3))
            if lod.full:
                for u in (x-.236,x+.236):
                    for j in range(5):
                        bolt(u,1.327+j*.561,1.555,.015,TRIM,SHELL)
        # Suspended stirrup beneath each corner.
        if lod.near:
            slab([(x-.253,1.152),(x-.253,.564),(x-.213,.517),(x+.213,.517),
                  (x+.253,.564),(x+.253,1.152),(x+.207,1.152),(x+.207,.57),
                  (x-.207,.57),(x-.207,1.152)],1.428,1.561,IRON,SHELL)
            box((x,.759,1.495),(.479,.036,.124),TRIM,SHELL)
        else:
            box((x,.793,1.493),(.475,.552,.079),IRON,SHELL)


def knuckle(s):
    p = (s*LENGTH/2-OFFSET,.876,0)
    marker(("Front" if s==1 else "Rear")+"Coupler",p)
    with place(p,s*X,Y,s*Z):
        box((-.669,0,0),(.396,.322,.427),IRON,SHELL)
        box((-.379,0,0),(.502,.156,.182),"53473f",SHELL)
        with place((0,0,0),X,-Z,Y):
            if not lod.near:
                slab([(0,.14),(-.067,.18),(-.246,.119),(-.27,-.096),
                      (-.1,-.186),(0,.03)],-.128,.128,OXIDE,SHELL)
                return
            slab([(0,.14),(-.067,.18),(-.246,.119),(-.27,-.096),(-.1,-.186),
                  (-.071,-.139),(-.153,-.018),(-.106,.04),(-.028,.02),(0,.054)],
                 -.128,.128,"70513b",SHELL)
            revolve((-.136,.084,.128),[(0,.038),(.016,.037)],TRIM,SHELL,8)
            for z in (-.092,.092):
                box((-.239,0,z),(.192,.239,.03),"846048",SHELL,r=.046,n=1)


def end(brake):
    """View looking along the centre sill, through the open end cage."""
    box((0,3.592,END-.031),(2.888,.414,.054),CAGE,SHELL)
    box((0,TOP-.058,END+.033),(2.825,.116,.108),CAGE,SHELL,bevel=.013 if lod.near else 0)
    box((0,1.14,END+.037),(2.913,.223,.177),CAGE,SHELL)
    box((0,1.128,CENTRES/2),(2.864,.187,.364),"373134",SHELL)
    if lod.near:
        mark(.531,3.615,END+.004,.168,.127,"RH")
        mark(.703,3.615,END+.004,.168,.127,"RR")
        mark(.531,3.477,END+.004,.168,.121,"30")
        mark(.703,3.477,END+.004,.168,.121,"01")
    for d in (-1,1):
        box((d*1.433,2.479,END+.029),(.105,2.514,.113),CAGE,SHELL)
        box((d*.389,2.44,END+.028),(.082,2.478,.084),CAGE,SHELL)
        if lod.near:
            rod((d*.374,3.328,END+.021),(d*1.38,1.218,END+.021),.039,"62493c",SHELL,5)
            box((d*.847,2.488,END+.068),(.041,2.485,.061),CAGE,SHELL)
            for i in range(9 if d==-1 else 2):
                y = 1.213+i*.294
                rod((d*.838,y,END+.113),(d*1.448,y,END+.113),.019,"90765e",SHELL,lod(6,4,3))
            if lod.full:
                for j in range(5):
                    bolt(d*.847,1.32+j*.563,END+.103,.017,TRIM,SHELL)
                rod((d*.38,3.346,END-.076),(d*.38,1.174,5.564),.047,TRIM,SHELL,5)
            for u in (.506,1.29):
                bolt(d*u,1.117,END+.126,.032,OXIDE,SHELL)
            # Lifting eyes and uncoupling levers mounted to the end beam.
            with place((d*1.277,.966,END+.038)):
                if lod.full:
                    revolve((0,0,0),[(-.038,.097),(.038,.097),(.038,.051),
                                      (-.038,.051),(-.038,.097)],OXIDE,SHELL,10,False)
                else:
                    revolve((0,0,0),[(-.038,.097),(.038,.097)],OXIDE,SHELL,8)
        else:
            box((d*1.277,.966,END+.038),(.183,.18,.069),OXIDE,SHELL)
    if lod.near:
        pipe([(-1.198,.803,7.298),(-1.198,1.099,7.298),(-.277,1.092,7.324),
              (-.104,.986,7.408),(-.086,.997,7.601)],.018,"735442",SHELL,lod(7,4,3))
    else:
        box((-1.198,.955,7.296),(.039,.304,.039),"735442",SHELL)
        box((-.721,1.092,7.303),(1.002,.036,.036),"735442",SHELL)
    if brake:
        box((0,2.717,END+.092),(.843,.303,.09),"3b3535",SHELL)
        box((0,2.704,END+.195),(.282,.321,.133),IRON,SHELL)
        box((0,2.099,END+.197),(1.452,.059,.367),TRIM,SHELL)
        if lod.near:
            handwheel((0,2.778,END+.307),.258,"995634",SHELL)
            rod((.066,1.205,7.264),(.066,2.619,7.264),.018,RUST,SHELL,6)
            for d in (-1,1):
                rod((d*.389,1.809,7.165),(d*.51,2.082,7.46),.031,IRON,SHELL,5)
            for position in (6.049,6.607):
                box((0,1.199,position),(1.364,.075,.104),IRON,SHELL)
            # Air reservoir and brake cylinder sit under the end slope sheet.
            for x,r,y in ((-.54,.197,1.696),(.527,.126,1.568)):
                revolve((x,y,0),[(5.89,r*.7),(5.98,r),(6.713,r),(6.793,r*.7)],
                        "3e3731",SHELL,lod(14,7,4))
                for z in (6.049,6.607):
                    box((x,y*.5+.611,z),(.083,y-1.196,.066),IRON,SHELL)
                    if lod.full:
                        revolve((x,y,z),[(-.021,r+.012),(.021,r+.012)],OXIDE,SHELL,14,False)
            if lod.full:
                for i in range(14):
                    box((0,2.133,7.18+i*.024),(1.428,.012,.012),"736251",SHELL)
                pipe([(-.54,1.7,6.762),(-.54,1.7,6.903),(.202,1.7,6.903),
                      (.202,1.472,6.903),(.537,1.472,6.903),(.537,1.472,6.647)],
                     .025,TRIM,SHELL)
        else:
            revolve((0,2.778,END),[(.285,.267),(.327,.267)],"804729",SHELL,8)


def coal():
    # The loading chute leaves three uneven humps. Keep the crest of the bed
    # at every level and vary the fracture planes down each slope.
    rng = Random(3001)
    palette = ("303134","27282c","494a52","25262a","36363d","3b3e45","55575d")
    xs = [(-7.078,3.624),(-6.41,3.826),(-5.52,4.01),(-4.467,4.111),
          (-3.382,4.069),(-2.246,3.977),(-1.25,4.067),(-.146,4.137),
          (1.104,4.059),(2.121,3.961),(3.557,4.078),(4.398,4.122),
          (5.681,4.017),(6.415,3.813),(7.078,3.624)]
    step,nz = lod(6,6,1),lod(18,10,4)
    bed = []
    for i in range((len(xs)-1)*step+1):
        k = min(i//step,len(xs)-2)
        a,h = xs[k]
        b,t = xs[k+1]
        row = []
        for j in range(nz+1):
            f = i/step-k
            v = 2*j/nz-1
            if j not in (0,nz//2,nz):
                v += rng.uniform(-.6,.6)/nz
                if i%step and lod.full:
                    f += rng.uniform(-.3,.3)/step
            x = a+f*(b-a)
            z = v*1.449+(1-abs(v))*(.074*sin(x*1.72)+.051*sin(x*3.45))
            height = h+f*(t-h)
            y = height-(height-3.633)*abs(v)
            if j!=nz//2 and lod.near:
                y += rng.uniform(-.013,.002)
            row.append((x,y,z))
        bed.append(row)
    with part("Load",parent="Body"):
        for left,right in zip(bed,bed[1:]):
            for j in range(nz):
                a,b,c,d = left[j],left[j+1],right[j+1],right[j]
                if rng.random()<.5:
                    a,b,c,d = b,c,d,a
                plate([a,b,c],rng.choice(palette),"Coal")
                plate([c,d,a],rng.choice(palette),"Coal")
                # Loose fragments break up the bed. Keep them below the
                # envelope of the three peaks at the detail switch.
                if (lod.full and abs(a[0])<6.35 and nz*.12<j<nz*.88 and
                        abs(j-nz/2)>2 and rng.random()<.27):
                    x,y,z = [(l+r)*.5 for l,r in zip(a,c)]
                    radius = rng.uniform(.037,.087)
                    theta = rng.random()*pi
                    crown = (x+.007,y+radius*.13,z)
                    rim = [(x+radius*cos(t+theta),y-.039+rng.uniform(-.01,.021),
                            z+radius*.81*sin(t+theta)) for t in (0,1.75,3.04,4.89)]
                    for first,last in zip(rim,rim[1:]+rim[:1]):
                        plate([last,first,crown],rng.choice(palette),"Coal")


def build():
    UV.clear()
    with part("Body"):
        marker("Eye",(6.888,3.925,.92))
        hoppers()
        for s in (-1,1):
            knuckle(s)
            with place((0,0,0),X*s,Y,Z*s):
                side(s)
            with place((0,0,0),-Z*s,Y,X*s):
                end(s<0)
        coal()
    trucks()
