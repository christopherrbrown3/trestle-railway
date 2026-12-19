"""Streamlined 4-8-4 No. 917. See northern_parts for drawings and finish references."""
from math import cos, sin, sqrt

from geometry import (
    X, Y, Z, CREAM, NICKEL, box, disk, frame, loft, marker,
    panel, part, place, revolve,
)
from northern_cab import cab
from northern_parts import (
    BELT, BRASS, CENTRE, EDGE, GOLD, IRON, JET, SEAM, SIDE, SILVER, TRIM,
    baluster, belt, bolt, coupler, herald, lod, rail, sign, simplify_fittings, slab, studs, tube,
)
from northern_running import DRIVERS, running_gear

AXIS = 3.194
DOOR = 8.016
RADIUS = 1.248
# Covering diameter increases towards the firebox. The taper stops at the
# first parallel course. Breaks line up with the bands around the jacket.
COURSES = [(-6.072,1.363),(-4.396,1.363),(-3.03,1.348),(-1.543,1.335),
           (-0.22,1.294),(1.186,1.263),(2.611,1.248),(4.12,1.248),
           (5.687,1.248),(6.982,1.248),(DOOR,1.248)]


def boiler():
    n = lod(72,40,20)
    with place((0,AXIS,0),-Z,Y,X):
        revolve((0,0,0),COURSES,JET,"Satin",n)
        if lod.near:
            for x,r in COURSES[1:]:
                revolve((0,0,x),[(-0.023,r),(-0.016,r+0.012),
                                 (0.017,r+0.012),(0.024,r)],IRON,"Satin",n,False)
                if lod.full:
                    revolve((0,0,x),[(0.024,r+0.003),(0.032,r+0.003)],SEAM,"Satin",n,False)
    # Steam collector and sand boxes are underneath the removable skyline cover.
    if lod.full:
        for x,r in ((-1.46,0.508),(1.17,0.454),(3.538,0.362)):
            with place((x,4.184,0),X,-Z,Y):
                revolve((0,0,0),[(0,r*1.12),(0.283,r),(0.439,r),(0.534,r*0.86),
                                  (0.572,r*0.65),(0.598,r*0.25)],IRON,"Satin",32)
                revolve((0,0,0.592),[(0,0.221),(0.034,0.212)],TRIM,"Satin",20)
    for s in (-1,1):
        for x in DRIVERS:
            tube([(x-0.385,2.194,s*1.02),(x-0.882,1.86,s*0.944),
                  (x-0.872,0.816,s*0.826),(x-0.59,0.147,s*0.741)],0.017,TRIM)
        if not lod.near:
            tube([(-6.07,3.98,1.19*s),(7.42,3.94,1.152*s),(7.75,3.76,1.252*s),
                  (8.37,2.826,1.29*s),(8.70,2.222,1.244*s),(8.845,1.19,1.17*s)],0.028,NICKEL)
            continue
        # Polished handrail steps down to the pilot at the smokebox.
        path = [(-5.833,3.843,1.147),(-5.724,3.987,1.215),(-3.035,3.997,1.204),(-0.22,3.957,1.178),
                (2.61,3.925,1.143),(7.16,3.925,1.143),(7.48,3.886,1.173),
                (7.73,3.748,1.229),(8.343,2.825,1.273),(8.7,2.222,1.241),
                (8.845,1.185,1.172)]
        baluster([(x,y,s*z) for x,y,z in path],0.024,SILVER)
        for x,y,z in path[1:-1]+[(5.687,3.925,1.143),(4.12,3.925,1.143),
                                (1.186,3.94,1.161),(-1.5,3.98,1.19),(-4.39,3.996,1.21)]:
            rail((x,y-0.088,s*(z-0.206)),(x,y,s*z),0.024,TRIM)
            rail((x-0.03,y,s*z),(x+0.03,y,s*z),0.038,EDGE)
        if lod.full:
            # External reach pipe, washout plugs and sand lines under the running board.
            tube([(-5.76,3.68,s*1.166),(-5.666,3.79,s*1.292),(-2.02,3.79,s*1.27),(0.734,3.746,s*1.237),
                  (1.18,3.565,s*1.226),(6.727,3.565,s*1.226),(7.04,3.352,s*1.194)],
                 0.029,IRON)
            for x,r in COURSES[1:-1]:
                with place((x,3.067,s*(r+0.004)),s*X,Y,s*Z):
                    revolve((0,0,0),[(-0.039,0.049),(0.021,0.049)],TRIM,"Alloy",12)
                    bolt(0,0,0.022,0.032,NICKEL)
                    for y in (0.206,0.419,0.719):
                        z = sqrt(r*r-(3.067+y-AXIS)**2)-r
                        bolt(0,y,z+0.015,0.012,TRIM,"Satin")
            for x in (-4.721,-2.39,3.47,6.327):
                with place((x,3.529,s*(1.334 if x<0 else 1.236)),X*s,Y,Z*s):
                    box((0,0,0),(0.295,0.086,0.098),IRON,r=0.022,n=2)
                    panel((0,-0.012,0.051),(0.239,0.031),SEAM)


def skyline():
    # Transverse profile C–H. The leading fairing rolls down into the door.
    def ribs(x, w, h):
        pts = [(1.112,3.831),(1.106,4.032),(1.003,4.172),(0.941,4.524),
               (0.914,4.628),(0.861,4.695),(0.761,4.756),(0.584,4.798),
               (0.313,4.824)]
        if not lod.full:
            pts = [pts[i] for i in ((0,1,2,4,5,6,8) if lod.near else (0,2,4,8))]
        row = [(-a*w,3.831+(b-3.831)*h,x) for a,b in pts]
        return row[::-1]+[(-a,b,c) for a,b,c in row]
    with place((0,0,0),-Z,Y,X):
        rows = [ribs(x,w,h) for x,w,h in [(-6.312,1.086,1),(-2,1.046,1),
                (2.62,1,1),(7.512,1,1),(7.752,0.977,0.982),(7.924,0.946,0.903),
                (8.038,0.878,0.758),(8.103,0.74,0.529)]]
        loft(rows,JET)
        if lod.full:
            for x,w in [(-4.38,1.07),(-3.03,1.058),(-1.54,1.043),(-0.22,1.03),
                        (1.19,1.02),(2.61,1.01),(4.12,1.01),(5.69,1.01),(7.03,1.01)]:
                loft([ribs(x+t,w,1.007) for t in (-0.009,0.009)],IRON,"Satin",False)
    # Rolled ribs across the brow.
    if lod.near:
        for j in range(4):
            m = lod(10,6,2)
            tube([(8.126-0.006*j*j-0.102*t*t,4.493+j*0.073-0.109*t*t,t*0.878)
                  for t in (k/m for k in range(-m,m+1))],0.018,TRIM)
    else:
        for j in (0,2):
            tube([(8.126-0.006*j*j-0.102*t*t,4.493+j*0.073-0.109*t*t,t*0.878)
                  for t in (-1,-0.5,0,0.5,1)],0.022,TRIM)
    for s in (-1,1):
        lamp = (7.867,4.397,0.997*s)
        marker("FrontLamp"+("R" if s>0 else "L"),lamp)
        with place(lamp,-Z,Y,X):
            revolve((0,0,0),[(-0.283,0.038),(-0.14,0.086),(-0.021,0.095),
                             (-0.012,0.092)],IRON,"Alloy",lod(24,12,6))
            disk((0,0,0),0.067,CREAM,"FrontLights",lod(24,12,6))
            if lod.near:
                revolve((0,0,0),[(-0.024,0.093),(0,0.091),(0.003,0.072)],
                        NICKEL,"Alloy",lod(24,12,6),False)
                rail((0,-0.029,-0.117),(s*0.159,-0.049,-0.112),0.037,TRIM)
        if lod.near:
            tube([(-5.764,4.084,1.129*s),(-3,4.084,1.091*s),
                  (2.64,4.084,1.081*s),(7.66,4.084,1.075*s)],0.012,TRIM)
        if lod.full:
            for i in range(79):
                x = -5.67+i*0.169
                with place((x,4.103,(1.068+max(0,2.6-x)*0.009)*s),X*s,Y,Z*s):
                    bolt(0,0,0.005,0.012,TRIM,"Satin")
        if lod.near:
            for x in (0.164,0.95):
                with place((x,4.46,0.997*s),X*s,Y,Z*s):
                    if not lod.full:
                        box((0,0,-0.023),(0.72,0.373,0.047),IRON)
                        bolt(0,0,0.018,0.027,EDGE)
                        continue
                    frame((0,0,0),(0.72,0.373),0.017,TRIM,r=0.031,depth=0.047)
                    panel((0,0,-0.003),(0.691,0.345),"292d31",r=0.012)
                    bolt(0,0,0.018,0.027,EDGE)
    with place((0,4.824,0),X,-Z,Y):
        # Recessed stack, rolled rim, inspection lids and safety-valve well.
        n = lod(48,24,10)
        revolve((6.44,0,0),[(-0.11,0.431),(0.027,0.426),(0.041,0.408),
                            (0.041,0.367),(0.013,0.356)],IRON,"Alloy",n,False)
        disk((6.44,0,0.012),0.36,"090a0a","Satin",n)
        marker("Stack",(6.44,0,0.041))
        if lod.near:
            for x in (-1.46,1.17,3.54,5.09):
                revolve((x,0,0),[(-0.016,0.255),(0.012,0.255),(0.02,0.24)],IRON,"Satin",n)
                if lod.full:
                    studs((x,0,0.02),0.21,8,0.009,TRIM)
                baluster([(x-0.073,0,0.021),(x-0.073,0,0.047),
                          (x+0.073,0,0.047),(x+0.073,0,0.021)],0.007,EDGE)
            panel((-3.377,0,0.008),(1.094,0.789),SEAM,r=0.114)
            for i in range(3):
                revolve((-3.711+i*0.332,0,0),[(0,0.114),(0.042,0.114),
                        (0.05,0.101)],EDGE,"Alloy",lod(16,8,6))
                disk((-3.711+i*0.332,0,0.051),0.082,SEAM,"Satin",lod(16,8,6))
        if lod.full:
            # Roof-plate joints with small quarter-turn catches, boxed stack
            # skirt and a grating over the safety-valve recess.
            for x in (-5.419,-2.126,0.146,2.898,4.489,5.68,7.217):
                for s in (-1,1):
                    box((x,s*0.412,-0.003),(0.503,0.168,0.024),IRON,r=0.039)
                    for u in (-0.189,0.189):
                        bolt(x+u,s*0.401,0.011,0.013,EDGE)
            for x in (-3.866,-3.56,-3.236,-2.925):
                rail((x,-0.356,0.015),(x,0.356,0.015),0.011,TRIM)
        elif lod.near:
            for x in (-5.419,-2.126,0.146,2.898,4.489,5.68,7.217):
                for s in (-1,1):
                    box((x,s*0.412,0.002),(0.503,0.168,0.026),IRON)
        if lod.near:
            frame((6.44,0,0.012),(1.112,0.971),0.029,TRIM,r=0.198,depth=0.051)
            for s in (-1,1):
                for t in (-1,1):
                    bolt(6.44+0.464*s,0.376*t,0.014,0.018,EDGE)
    # Steam chime and pipe alongside the skyline, clear of the loading gauge.
    with place((-4.74,4.235,1.018),X,-Z,Y):
        rail((0,0,-0.163),(0,0,0.308),0.053,BRASS)
        revolve((0,0,0),[(0.285,0.108),(0.349,0.107),(0.364,0.064),
                         (0.389,0.064),(0.394,0.102),(0.593,0.102),
                         (0.617,0.076)],BRASS,"Alloy",lod(24,12,6))
        marker("Whistle",(0,0,0.617))
        if lod.full:
            tube([(0,0,0.182),(-0.082,0,0.182),(-0.11,0,0.248),
                  (-0.31,0,0.248),(-0.38,0.217,0.213)],0.022,EDGE)


def nose():
    depth = 1.362
    with place((DOOR,AXIS,0),-Z,Y,X):
        n,rows = lod(96,48,24),lod(24,11,6)
        cap = [(depth*sin(i*1.408/rows),RADIUS*cos(i*1.408/rows))
               for i in range(rows+1)]
        revolve((0,0,0),cap,"1a1d21","Alloy",n)
        if lod.near:
            revolve((0,0,0),[(0,1.256),(0.056,1.256),(0.067,1.25)],SEAM,"Satin",n,False)
            revolve((0,0,0),[(0.072,1.251),(0.092,1.251)],TRIM,"Alloy",n,False)
        # Hinged front opens behind the twin sealed beams and number boards.
        for s in (-1,1):
            angle = s*0.482
            with place((0.52*s,0.0,1.258),X*cos(angle)-Z*sin(angle),Y,
                       X*sin(angle)+Z*cos(angle)):
                box((0,0,-0.036),(0.359,0.223,0.091),EDGE,"Alloy",r=0.018,n=1)
                panel((0,0,0.011),(0.333,0.201),SEAM)
                sign("917",(0,0,0.015),0.127,"fff2d6",1.32,0.951)
                if lod.full:
                    for u in (-0.151,0.151):
                        bolt(u,0,0.014,0.007,NICKEL)
        n = lod(60,28,12)
        revolve((0,0,0),[(1.278,0.254),(1.339,0.256),(1.377,0.238),
                          (1.387,0.212),(1.387,0.187),(1.373,0.178)],
                SILVER,"Alloy",n,False)
        disk((0,0,1.369),0.195,IRON,"Satin",n)
        marker("FrontLampT",(0,0,1.426))
        for t in (-1,1):
            if lod.near:
                revolve((0,0.085*t,1.371),[(0,0.088),(0.024,0.084),(0.022,0.07)],
                        BRASS,"Alloy",lod(32,14,8),False)
            revolve((0,0.085*t,1.373),[(0,0.075),(0.025,0.071),(0.034,0.043),
                    (0.036,0.016)],"ffedba","FrontLights",lod(28,12,6))
        if lod.full:
            studs((0,0,1.384),0.221,12,0.019,TRIM)
            revolve((0,0,1.39),[(0,0.194),(0.02,0.151),(0.024,0.086),
                    (0.026,0.04)],"919a9f","DialGlass",48)
            for s in (-1,1):
                rail((0.224*s,0,1.351),(0.26*s,0,1.372),0.017,TRIM)
        elif lod.near:
            revolve((0,0,1.39),[(0,0.194),(0.026,0.04)],"919a9f","DialGlass",16)
        if lod.near:
            baluster([(-0.072,1.187,0.33),(-0.066,1.267,0.349),
                      (0.066,1.267,0.349),(0.072,1.187,0.33)],0.018,EDGE)
            # Grab iron follows the compound curve. The feet enter the door.
            line = [(x,-0.568,depth*sqrt(1-(x*x+0.568**2)/RADIUS**2)+0.094)
                    for x in (i*0.069 for i in range(-12,13))]
            tube(line,0.021,SILVER)
            for x,y,z in line[::6]:
                d = depth*sqrt(1-(x*x+y*y)/RADIUS**2)
                rail((x,y,d-0.023),(x,y,z),0.023,EDGE)
                rail((x,y,d-0.026),(x,y,d+0.032),0.044,EDGE)
        else:
            tube([(x,-0.568,depth*sqrt(1-(x*x+0.568**2)/RADIUS**2)+0.094)
                  for x in (i*0.207 for i in range(-4,5))],0.021,SILVER)
            for x in (-0.828,0.828):
                rail((x,-0.568,0.693),(x,-0.568,0.902),0.023,EDGE)
        # Put the fictional clipped shield between the lamp and grab iron.
        with place((0,-0.375,1.324),X,Y*0.948+Z*0.318,Z*0.948-Y*0.318):
            herald((0,0,0),0.246)


def valance():
    # The stripe is paint on the skirt, not a decal in front of the boiler.
    # Cubic top and bottom edges continue round the steps at its leading end.
    def path(points, t):
        a,b,c,d = points
        return tuple((1-t)**3*x+3*t*(1-t)**2*y+3*(1-t)*t*t*z+t**3*w
                     for x,y,z,w in zip(a,b,c,d))

    low,high = CENTRE-BELT/2,CENTRE+BELT/2
    stations = [((x,low),(x,high)) for x in (-8.893,-6.01,-4.72,-3.24,0,3.32,5.7,7.016)]
    edges = [
        (((7.016,low),(7.383,low),(7.61,2.078),(7.798,1.704)),
         ((7.016,high),(7.631,high),(8.042,2.563),(8.334,1.991))),
        (((7.798,1.704),(8.138,1.029),(8.213,0.789),(8.571,0.789)),
         ((8.334,1.991),(8.611,1.406),(8.682,1.189),(9.043,1.189))),
    ]
    n = lod(18,8,4)
    for a,b in edges:
        stations.extend((path(a,i/n),path(b,i/n)) for i in range(1,n+1))
    stations.append(((9.043,0.789),(9.048,1.188)))
    belt(stations)
    lower = [a for a,b in stations]
    upper = [b for a,b in stations]
    profile = lower+upper[::-1]
    for s in (-1,1):
        slab(profile,*sorted((s*1.55,s*1.558)),JET)
        # Flared rear skirt and cutaway above the last driver.
        skirt = [(-8.894,low),(-8.894,1.771),(-8.71,1.693),(-6.273,1.55),
                 (-4.247,1.456),(-4.064,1.48),(-3.932,1.557),(-3.791,1.756),
                 (-3.617,1.959),(-3.431,2.082),(-3.139,2.179),(-2.83,low)]
        slab(skirt,*sorted((s*1.501,s*SIDE)),JET)
        # Running board with the step wells set between the valance and pilot fairing.
        box((0.52,2.871,s*1.341),(13.08,0.072,0.531),IRON)
        box((1.791,low+0.041,s*1.32),(10.46,0.081,0.567),JET)
        for j in range(4):
            x,y = 8.868-0.218*j,1.192+0.364*j
            box((x-0.157,y,1.37*s),(0.392,0.051,0.438),IRON)
            box((x-0.332,y+0.194,1.37*s),(0.041,0.358,0.438),JET)
            if lod.full:
                for i in range(4):
                    box((x-0.021-i*0.063,y+0.029,s*1.37),(0.019,0.012,0.396),TRIM)
                box((x+0.039,y,1.37*s),(0.018,0.043,0.421),EDGE)
        with place((0,0,s*(SIDE+0.016)),s*X,Y,s*Z):
            sign("917",(-7.727*s,CENTRE,0.004),0.35,GOLD,3.8,1.23)
            sign("RHRR",(-0.059*s,CENTRE,0.004),0.275,GOLD,5.8,1.29)
            if lod.near:
                for path in (lower[7:],upper[7:]):
                    tube([(x*s,y,-0.018) for x,y in path],0.012,IRON)
                tube([(x*s,y,-0.009) for x,y in skirt[1:-1]],0.018,IRON)
                for x in (-8.8,-6.121,-4.739,-3.253,-1.64,1.564,3.188,4.82,6.494):
                    for y in (low+0.058,high-0.058):
                        bolt(x*s,y,0.002,0.011,"aa7552")
                    if lod.full and x<-3.4:
                        box((x*s,1.967,-0.011),(0.021,0.527,0.017),TRIM)
                        for i in range(4):
                            bolt(x*s,1.739+0.135*i,-0.002,0.017,TRIM)
                if lod.full:
                    for x in (-7.367,-4.109):
                        panel((x*s,2.127,-0.009),(1.34,0.109),SEAM,r=0.052)
                    for x in (-6.36,5.94):
                        frame((x*s,CENTRE,0.001),(0.575,0.455),0.009,"8c4939",r=0.028)
                for x,y in ((8.817,0.872),(8.842,1.035),(8.35,1.507)):
                    bolt(x*s,y,0.002,0.019,EDGE)
        if lod.full:
            with place((0,2.91,s*1.47),X,-Z,Y):
                # Expanded-metal tread punched in staggered rows.
                for i in range(112):
                    for j in (-1,0,1):
                        panel((-5.791+i*0.114+abs(j)*0.048,j*0.082,0),(0.066,0.028),SEAM)
        if lod.near:
            # The builder's plates stand proud of the jacket in high front views.
            with place((7.219,3.282,1.26*s),s*X,Y,s*Z):
                n = lod(36,14,0)
                revolve((0,0,0),[(-0.072,0.144),(0.008,0.143)],BRASS,"Alloy",n)
                disk((0,0,0.009),0.134,SEAM,"Satin",n)
                if lod.full:
                    sign("RHRR",(0,0.036,0.011),0.051,GOLD,2)
                    sign("917",(0,-0.041,0.012),0.044,CREAM,2)
                for u in (-0.111,0.111):
                    bolt(u,0,0.01,0.008,GOLD)


def pilot():
    # A chevron in plan. The centre nose slopes back to clear the opening door.
    def section(y, x, width, depth):
        return [(x,y,0),(x-0.238,y,width),(x-depth,y,width),
                (x-depth,y,-width),(x-0.238,y,-width)]
    loft([section(2.724,8.227,1.117,1.104),section(2.319,8.617,1.158,1.371),
          section(1.657,9.101,1.179,1.582),section(1.181,9.355,1.182,1.744)],JET)
    box((7.936,1.487,0),(1.305,0.627,1.893),JET)
    box((8.694,1.064,0),(0.743,0.259,3.196),IRON,r=0.067,n=2)
    # Built-up pilot with a real cutout for the knuckle.
    for s in (-1,1):
        with place((0,0,0),X*s,Y,Z*s):
            slab([(s*x,y) for x,y in ((8.647,0.233),(9.588,0.233),
                  (9.363,1.183),(8.537,1.183))],0.334,0.926,JET)
            slab([(s*x,y) for x,y in ((8.328,0.891),(8.697,0.219),(9.361,0.219),
                  (9.018,0.91))],0.923,1.421,IRON)
            if lod.near:
                for j in range(2):
                    box(((9.261-0.163*j)*s,0.347+0.302*j,1.173),
                        (0.096,0.147,0.415),SEAM)
                baluster([(9.013*s,1.182,1.536),(9.059*s,1.248,1.49),
                          (9.059*s,1.248,1.095),(9.11*s,1.157,1.016)],0.021,EDGE)
                tube([(9.598*s,0.234,0.909),(9.38*s,1.166,0.909),
                      (9.286*s,1.204,0.909)],0.018,TRIM)
                # Perforated grilles on the sloping apron.
                for j in range(11):
                    h = 1.293+j*0.047
                    for i in range(min(6,11-j)):
                        z = 0.704+i*0.066+(j%2)*0.03
                        x = 9.355-0.532*(h-1.181)-0.203*z
                        with place((x*s,h,z),-s*Z+0.203*X,Y-(s*0.532)*X,X*s):
                            panel((0,0,0.01),(0.048,0.029),SEAM)
                for j in range(3):
                    box((9.068*s,0.998+j*0.057,1.385),(0.026,0.031,0.329),SEAM)
                if lod.full:
                    for j in range(7):
                        rail(((9.382-0.028*j)*s,
                              0.376+j*0.094,0.318),((9.487-0.025*j)*s,
                              0.376+j*0.094,0.343),0.022,TRIM)
        if lod.near:
            # Front air and signal hoses, capped angular cocks, and locking pins.
            baluster([(9.27,0.924,0.413*s),(9.504,0.814,0.433*s),
                      (9.646,0.474,0.503*s),(9.637,0.302,0.638*s),
                      (9.527,0.342,0.735*s)],0.032,SEAM)
            rail((9.458,0.85,0.429*s),(9.592,0.632,0.475*s),0.051,TRIM)
            rail((9.527,0.342,0.735*s),(9.589,0.411,0.78*s),0.049,EDGE)
        else:
            tube([(9.33,0.932,s*0.41),(9.6,0.63,s*0.46),(9.64,0.321,s*0.63),
                  (9.56,0.379,s*0.77)],0.041,SEAM)
        if lod.full:
            with place((9.583,0.759,0.766*s),-Z,Y,X):
                for j in range(7):
                    bolt(0.095*s,-0.412+j*0.113,0.021-0.027*j,0.014,TRIM)
        if lod.near:
            # Paired seam at the centre fold, where the lower apron opens.
            tube([(9.335,1.204,0.039*s),(9.11,1.664,0.039*s),
                  (8.784,2.102,0.039*s)],0.012,TRIM)
    box((9.321,0.398,0),(0.556,0.339,0.793),JET,r=0.065)
    box((9.074,1.124,0),(0.642,0.151,1.857),JET,r=0.039)
    box((9.161,0.781,0),(0.28,0.649,0.827),SEAM)
    if lod.near:
        tube([(9.61,0.235,-0.898),(9.629,0.235,0),(9.61,0.235,0.898)],0.027,TRIM)
        tube([(9.366,1.181,-0.884),(9.419,1.186,0),(9.366,1.181,0.884)],0.023,TRIM)
    baluster([(9.384,1.173,-0.812),(9.453,1.264,-0.812),
              (9.45,1.264,0.812),(9.38,1.173,0.812)],0.021,EDGE)


def auxiliaries():
    # Cross-compound pumps set inboard of the step wells. Reservoirs, feed
    # lines and the ashpan hang between the last driver and the cab.
    box((-6.829,1.51,0),(3.385,0.471,1.685),JET)
    box((-5.08,1.868,0),(2.479,1.281,1.879),IRON,r=0.128)
    box((-5.27,1.27,0),(1.76,0.13,1.53),"e56222","Firebox")
    marker("FireboxGlow",(-5.27,1.20,0))
    for s in (-1,1):
        if not lod.near:
            # The reservoir projects under the sweeping cab skirt.
            rail((-7.61,1.51,s*1.16),(-4.59,1.51,s*1.16),0.212,IRON)
            continue
        with place((7.283,1.012,s*0.82),X,-Z,Y):
            for i,r in ((0,0.152),(1,0.189)):
                x = 0.378*i-0.17
                revolve((x,0,0),[(0,r),(0.389,r),(0.417,r*0.68),
                        (0.698,r*0.68),(0.732,r),(1.057,r)],IRON,"Alloy",lod(18,8,6))
                if lod.full:
                    for d in [0.019+j*0.039 for j in range(10)]+[0.723,0.995,1.056]:
                        revolve((x,0,d),[(0,r+0.013),(0.018,r+0.013)],TRIM,"Alloy",16,False)
                    rail((x,-0.138*s,0.414),(x,-0.138*s,0.73),0.029,NICKEL)
                    tube([(x,0,1.049),(x,0,1.174),(x,-0.246*s,1.174),
                          (x-0.196,-0.314*s,1.227)],0.041,"766553")
        with place((-5.894,1.506,s*1.163),-Z,Y,X):
            revolve((0,0,0),[(-1.714,0.077),(-1.659,0.189),(-1.57,0.219),
                    (1.211,0.219),(1.274,0.181),(1.319,0.098)],IRON,"Satin",lod(26,12,8))
            for x in (-1.301,-0.182,0.852):
                revolve((0,0,x),[(0,0.227),(0.078,0.227)],TRIM,"Alloy",lod(20,10,6),False)
        if not lod.full:
            for i in (1,2):
                z = (1.387-i*0.074)*s
                tube([(-8.926,1.243,z),(-8.61,1.243,z),(-8.39,1.52,z)],0.022,TRIM)
        for i in ((0,1,2,3) if lod.full else (0,3)):
            z = (1.387-i*0.074)*s
            baluster([(-8.926,1.243,z),(-8.61,1.243,z),(-8.39,1.52,z),
                      (-7.519,1.52,z),(-4.563,1.269,z),(-4.17,1.269,z),
                      (-3.96,1.431,z),(-3.838,1.757,z),(-3.479,2.093,z),
                      (1.747,2.156,z)],0.033 if i==0 else 0.022,TRIM)
            if lod.full:
                for x in (-7.415,-6.819,-5.739,-4.749):
                    y = 1.52-0.085*(x+7.519)
                    rail((x,y,z),(x+0.058,y-0.005,z),0.042,EDGE)
        if lod.full:
            for i in range(9):
                box((-6.097+i*0.217,1.293,0.949*s),(0.113,0.092,0.028),"eb7332","Firebox")


def build():
    with part("FrontBogie",(DRIVERS[0],0,0)):
        pass  # Empty guide, repeated as RearBogie by the exporter.
    with part("Body"):
        coupler(19.20,1,offset=-0.26)
        boiler()
        skyline()
        nose()
        valance()
        pilot()
        auxiliaries()
        cab()
        running_gear()
        simplify_fittings()
