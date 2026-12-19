"""No. 917's tank and coal bunker. The front length datum is the drawbar pin."""
from math import cos, pi, sin
from random import Random
from geometry import (
    X, Y, Z, CREAM, NICKEL, box, disk, frame, loft, marker,
    part, place, plate, revolve,
)
from northern_parts import (
    BELT, BRASS, CENTRE, EDGE, GOLD, IRON, JET, SEAM, SIDE, TRIM,
    angles, baluster, belt, bolt, coupler, handwheel, lod, rail, sign,
    simplify_fittings, studs, tube,
)
from northern_running import truck

FRONT = 6.483
REAR = -6.512
DECK = 3.561
RIM = 4.462


def tank():
    # The curved bunker shoulder fairs into the straight edge of the water deck.
    # X, height at inner lip, radius of rolled top, inward extent of side sheet.
    rows = [(REAR,DECK,0.081,0.124),(-3.483,DECK,0.081,0.124),
            (-3.132,DECK+0.021,0.091,0.156),(-2.763,DECK+0.089,0.128,0.186),
            (-1.09,4.217,0.378,0.491),(-0.724,4.364,0.463,0.558),
            (-0.468,4.432,0.514,0.611),(-0.239,RIM,0.533,0.624),
            (5.172,RIM,0.533,0.624),(5.268,4.147,0.389,0.46),
            (5.361,3.989,0.287,0.345),(5.577,3.791,0.177,0.24),
            (5.838,3.667,0.114,0.174),(6.177,3.578,0.079,0.142),
            (FRONT,DECK,0.079,0.142)]
    if not lod.near:
        rows = [rows[i] for i in (0,2,4,7,8,9,11,14)]
    box(((FRONT+REAR)/2,2.244,0),(FRONT-REAR,2.454,3.061),JET)
    box((0,1.055,0),(13.163,0.167,3.176),IRON,r=0.049 if lod.near else 0)
    box((-3.422,3.507,0),(6.191,0.092,3.043),IRON)
    for s in (-1,1):
        with place((0,0,0),-Z,Y,X):
            rings = []
            for x,y,r,w in rows:
                arc = []
                for i in range(lod(10,5,3)+1):
                    a = i/lod(10,5,3)*pi/2
                    arc.append((SIDE-r+r*cos(a),y-r+r*sin(a)))
                row = [(SIDE,CENTRE+BELT/2),*arc,(SIDE-w,y),(SIDE-w,3.169),(1.503,CENTRE+BELT/2)]
                if not lod.near:
                    row = [row[0],arc[0],arc[2],(SIDE-w,y),(SIDE-w,3.169)]
                rings.append([(a*s,b,x) for a,b in row[::s]])
            loft(rings,JET)
        box(((REAR+FRONT)/2,1.6315,s*1.5555),(FRONT-REAR,1.237,0.129),JET)
        with place((0,0,s*(SIDE+0.011)),X*s,Y,Z*s):
            sign("RIDGE & HOLLOW",(0,CENTRE,0.004),0.322,GOLD,7.96,1.46)
            if lod.near:
                box((0,1.079,-0.017),(13.013,0.064,0.043),IRON)
                for x in (-6.392,6.327):
                    box((s*x,1.58,-0.012),(0.019,1.038,0.023),TRIM)
                if lod.full:
                    for i in range(85):
                        bolt(-6.371+i*0.151,1.088,0.008,0.009,TRIM)
                    for i in range(10):
                        x = -6.214+1.376*i
                        for y,h in ((1.71,1.084),(3.142,0.438)):
                            box((x,y,-0.009),(0.009,h,0.007),IRON)
                    for x in (5.932,-6.136):
                        frame((x*s,1.524,-0.005),(0.482,0.575),0.018,IRON,r=0.029)
                        for h in (1.394,1.634):
                            box(((x+0.231)*s,h,0),(0.024,0.102,0.032),TRIM)
                        bolt((x-0.143)*s,1.511,0,0.023,EDGE)
                    sign("RHRR",(5.847*s,2.069,0),0.105,BRASS,3)
        if lod.near:
            tube([(x,y-0.018,s*(SIDE-w)) for x,y,r,w in rows],0.023,TRIM)
        for x in (-6.328,6.217):
            if lod.near:
                rail((x,1.146,s*1.492),(x,0.571,s*1.492),0.024,IRON)
                rail((x+0.36,1.146,s*1.492),(x+0.36,0.571,s*1.492),0.024,IRON)
            else:
                box((x+0.18,0.787,s*1.486),(0.36,0.46,0.028),IRON)
            box((x+0.18,0.591,1.434*s),(0.413,0.061,0.211),TRIM)
    belt([((x,CENTRE-BELT/2),(x,CENTRE+BELT/2)) for x in (REAR,0,FRONT)])
    # Transverse partitions isolate the bunker, water deck and coal gates.
    for x,h in ((-0.337,4.46),(5.167,4.472),(6.225,3.532)):
        box((x,(h+3.37)/2,0),(0.098,h-3.37,2.481 if x!=6.225 else 3.062),JET)
    box((2.411,3.519,0),(5.587,0.131,2.596),SEAM)
    for z in (-0.989,0.989):
        box((2.416,4.394,z),(5.617,0.272,0.072),IRON)
        if lod.near:
            rail((-0.428,4.531,z),(5.235,4.531,z),0.021,TRIM)
            if lod.full:
                for i in range(9):
                    x = -0.281+i*0.677
                    box((x,4.448,z),(0.063,0.157,0.106),TRIM)
                    with place((x,4.481,z),X if z>0 else -X,Y,Z if z>0 else -Z):
                        bolt(0,0,0.053,0.012,EDGE)
            else:
                box((2.42,4.42,z),(5.55,0.19,0.108),IRON)


def coal():
    # A continuous faceted bed closes gaps between angular lumps. Local seed
    # means the same load every time, independent of other workshop assets.
    random = Random(917)
    colors = ("17181a","202125","25272c","16171a","191a1d","292b2e","303135")
    def mound(u,v):
        crown = (1-u*u)*(1-v*v)
        return 4.266+crown*(0.241+0.039*sin(7*u+v)+0.029*sin(17*u-3*v))
    with part("Load",parent="Body"):
        nx,nz = 41,13
        bed = []
        for i in range(nx+1):
            row = []
            for j in range(nz+1):
                u,v = 2*i/nx-1,2*j/nz-1
                if 0<i<nx and 0<j<nz:
                    u += random.uniform(-0.58,0.58)/nx
                    v += random.uniform(-0.56,0.56)/nz
                row.append((2.42+u*2.757,mound(u,v)+random.uniform(-0.04,0.019),v*1.006))
            bed.append(row)
        # Sample a single load. Keep the same high stones when the bed coarsens.
        steps,rows = lod(41,17,7),lod(13,7,3)
        facets = [random.choice(colors) for _ in range(2*nx*nz)]
        for i in range(steps):
            u,v = round(i*nx/steps),round((i+1)*nx/steps)
            for j in range(rows):
                p,q = round(j*nz/rows),round((j+1)*nz/rows)
                a,b,c,d = bed[u][p],bed[u][q],bed[v][q],bed[v][p]
                plate([a,b,c],facets[2*(u*nz+p)],"Coal")
                plate([c,d,a],facets[2*(u*nz+p)+1],"Coal")
        for i in range(844):
            u,v = random.uniform(-0.96,0.96),random.uniform(-0.905,0.905)
            x,y,z = 2.42+u*2.757,mound(u,v)-0.024,v*1.006
            d = random.uniform(0.042,0.114)
            theta = random.random()*pi
            pts = [(x,y-0.044,z)]
            for a in angles(5):
                t = a+theta
                pts.append((x+d*cos(t)*random.uniform(0.67,1.48),
                            y+d*random.uniform(-0.39,0.25),z+d*sin(t)*random.uniform(0.74,1.11)))
            pts.append((x+0.028*cos(theta),min(4.59,y+d*random.uniform(0.43,1.0)),z+d*0.21))
            chips = [random.choice(colors) for _ in range(5)]
            if not lod.full and pts[6][1] < (4.486 if lod.near else 4.579):
                if not lod.near or i%11:
                    continue
            for k in range(5):
                a,b = k+1,(k+1)%5+1
                plate([pts[b],pts[a],pts[6]],chips[k],"Coal")
                if lod.full:
                    plate([pts[a],pts[b],pts[0]],colors[0],"Coal")


def water_deck():
    with place((-4.626,DECK,0),X,-Z,Y):
        # Recessed filler with two hinged leaves, clamps and a narrow foot walk.
        if not lod.near:
            box((0,0,0.117),(1.17,2.29,0.234),TRIM)
            for s in (-1,1):
                box((0,s*0.371,0.276),(0.396,0.052,0.14),IRON)
                rail((-1.45,s*1.22,0.143),(1.525,s*1.21,0.134),0.03,IRON)
            box((3.378,0,0.258),(1.36,1.92,0.52),IRON)
            return
        box((0,0,0.074),(1.119,2.267,0.176),IRON,r=0.187,n=lod(5,2,1))
        box((0,0,0.169),(1.168,2.304,0.058),TRIM,r=0.178,n=lod(5,2,1))
        for s in (-1,1):
            box((0,s*0.562,0.206),(1.066,1.101,0.052),JET,r=0.097,n=lod(4,1,1))
            baluster([(-0.176,s*0.344,0.228),(-0.176,s*0.344,0.329),
                      (0.176,s*0.344,0.329),(0.176,s*0.344,0.228)],0.022,EDGE)
            for x in (-0.353,0.353):
                box((x,s*1.053,0.236),(0.091,0.228,0.034),TRIM)
                rail((x-0.083,s*1.111,0.254),(x+0.083,s*1.111,0.254),0.029,EDGE)
                bolt(x,s*0.966,0.257,0.016,NICKEL)
            if lod.full:
                frame((0,s*0.562,0.233),(0.929,0.949),0.033,TRIM,r=0.173,n=4,depth=0.012)
                for i in range(12):
                    bolt(-0.56,s*(0.026+i*0.084),0.199,0.012,IRON)
        for x in (-1.284,2.257):
            box((x,0,0.019),(0.639,2.772,0.064),JET)
            if lod.full:
                for i in range(21):
                    box((x,-1.31+i*0.132,0.056),(0.562,0.076,0.017),IRON)
        box((3.378,0,0.24),(1.302,1.886,0.512),IRON,r=0.059,n=1)
        box((3.378,0,0.498),(1.363,1.921,0.064),TRIM,r=0.037,n=1)
        for s in (-1,1):
            rail((-1.817,s*1.46,0.031),(1.387,s*1.46,0.031),0.024,TRIM)
            for j in range(3):
                x = -1.208+j*0.981
                baluster([(x-0.157,s*1.337,0.007),(x-0.157,s*1.337,0.174),
                          (x+0.157,s*1.337,0.174),(x+0.157,s*1.337,0.007)],0.022,TRIM)
            tube([(-1.537,s*1.191,0.029),(-1.486,s*1.191,0.127),
                  (-1.037,s*1.236,0.163),(1.28,s*1.236,0.162),
                  (1.782,s*1.072,0.038)],0.028,EDGE)
            if lod.full:
                for i in range(17):
                    bolt(-1.765+i*0.193,s*1.42,0.023,0.017,TRIM)


def end_sheets():
    for s in (-1,1):
        x = FRONT if s>0 else REAR
        with place((x,0,0),-s*Z,Y,s*X):
            box((0,2.274,0),(3.19,2.502,0.067),JET,r=0.094 if lod.near else 0,n=lod(4,2,1))
            box((0,0.978,0.019),(3.236,0.261,0.257),IRON,r=0.038 if lod.near else 0,n=1)
            for t in (-1,1):
                u = t*1.354
                if lod.near:
                    baluster([(u,1.204,0.027),(u,1.204,0.141),
                              (u,3.157,0.141),(u,3.157,0.022)],0.025,TRIM)
                    disk((u,0.978,0.151),0.073,SEAM,"Satin",14)
                    tube([(t*0.879,0.861,0.009),(t*0.833,0.561,0.143),
                          (t*0.522,0.311,0.237),(t*0.354,0.567,0.312)],0.042,IRON)
                    rail((t*0.344,0.544,0.315),(t*0.365,0.653,0.338),0.058,BRASS)
                else:
                    rail((u,1.20,0.136),(u,3.157,0.136),0.025,TRIM)
                    tube([(t*0.879,0.861,0.009),(t*0.833,0.561,0.143),
                          (t*0.522,0.311,0.237),(t*0.354,0.642,0.332)],0.052,IRON)
                if lod.full:
                    for i in range(16):
                        bolt(t*1.513,1.226+i*0.143,0.034,0.014,TRIM)
                    for j in (1.67,2.48):
                        rail((u,j,0.013),(u,j,0.137),0.026,TRIM)
            if s>0:
                # Coal gates and tool lockers facing the footplate.
                if not lod.near:
                    box((0,2.573,0.087),(1.19,1.707,0.162),IRON)
                    continue
                box((0,2.573,0.044),(1.19,1.707,0.156),IRON,r=0.076,n=1)
                if not lod.full:
                    revolve((-0.914,2.019,0.206),[(-0.02,0.201),(0.02,0.22),
                            (0.02,0.182),(-0.02,0.201)],"9d462c","Alloy",12,False)
                    rail((-1.11,2.019,0.206),(-0.716,2.019,0.206),0.022,"9d462c")
                for t in (-1,1):
                    box((t*0.291,2.583,0.131),(0.539,1.523,0.042),JET,r=0.021,n=1)
                    frame((t*0.92,2.803,0.087),(0.54,0.726),0.043,TRIM,r=0.044,depth=0.093)
                    for j in (1.951,2.698,3.198):
                        box((t*0.534,j,0.164),(0.231,0.081,0.048),TRIM)
                        bolt(t*0.598,j,0.191,0.016,EDGE)
                    rail((t*0.134,2.479,0.186),(t*0.134,2.827,0.186),0.023,EDGE)
                if lod.full:
                    handwheel((-0.914,2.019,0.206),0.201,"9d462c")
                    rail((-0.914,2.019,0.211),(-0.914,2.019,-0.031),0.039,EDGE)
            else:
                for t in (-1,1):
                    baluster([(t*0.247,1.127,0.01),(t*0.247,1.162,0.197),
                              (t*0.247,3.664,0.197),(t*0.247,3.728,-0.207),
                              (t*0.247,3.546,-0.207)],0.028,IRON)
                    if lod.near:
                        for y in (1.73,2.79,3.419):
                            rail((t*0.247,y,0.193),(t*0.247,y,0.021),0.021,TRIM)
                for i in range(0,9,1 if lod.near else 4):
                    rail((-0.247,1.259+i*0.281,0.191),(0.247,1.259+i*0.281,0.191),0.018,EDGE)
                sign("917",(-0.826,2.544,0.044),0.251,GOLD,2.2,1.187)
                if lod.near:
                    sign("RHRR",(-0.826,2.833,0.044),0.119,GOLD,5)
                    baluster([(-1.465,1.181,0.076),(-1.465,1.244,0.176),
                              (1.467,1.244,0.176),(1.467,1.181,0.077)],0.023,TRIM)
                    tube([(0.884,3.123,0.061),(0.884,3.461,0.069),
                          (1.132,3.481,0.052),(1.132,3.543,-0.113)],0.019,EDGE)
                # Off-centre backup lamp clears the ladder.
                for name,u,y,r in (("T",0.821,3.029,0.172),("R",1.379,3.337,0.075),
                                   ("L",-1.379,3.337,0.075)):
                    n = lod(32,16,8)
                    profile = [(0.013,r),(0.197,r),(0.223,r*0.916)]
                    revolve((u,y,0),profile if lod.near else profile[::2],IRON,"Satin",n)
                    if lod.near:
                        revolve((u,y,0.222),[(0,r*0.924),(0.017,r*0.876),
                                (0.018,r*0.752)],EDGE,"Alloy",n,False)
                    disk((u,y,0.241),0.771*r,CREAM,"RearLights",n)
                    marker("RearLamp"+name,(u,y,0.253))
                    if lod.full:
                        studs((u,y,0.239),r*0.814,8,r*0.063,TRIM)


def underframe():
    box((0,0.928,0),(12.98,0.291,0.809),JET)
    box((0,0.765,0),(4.057,0.266,0.81),IRON)
    if not lod.near:
        for s in (-1,1):
            box((0,0.668,s*0.827),(1.947,0.351,0.325),IRON)
            box((0,0.822,s*1.324),(12.661,0.047,0.04),IRON)
    if lod.near:
        for s in (-1,1):
            rail((-6.375,0.838,s*1.337),(6.334,0.838,s*1.337),0.023,TRIM)
            for x in (-1.582,-0.087,1.412):
                rail((x,0.786,s*1.327),(x,1.083,s*1.327),0.021,TRIM)
            with place((0,0.648,s*0.827),-Z,Y,X):
                revolve((0,0,0),[(-1.078,0.074),(-0.979,0.173),(-0.873,0.205),
                        (0.876,0.205),(1.02,0.144),(1.064,0.069)],IRON,"Satin",lod(24,12,6))
                for x in (-0.692,0.62):
                    revolve((0,0,x),[(0,0.218),(0.084,0.218)],TRIM,"Alloy",lod(24,12,6),False)
                tube([(0,0,1.057),(0,0,1.357),(0,0.27,1.451),
                      (0,0.397,1.451)],0.039,TRIM)


def build():
    with part("Body"):
        marker("Eye",(5.93,3.97,1.17))
        coupler(14.07,-1)
        tank()
        water_deck()
        end_sheets()
        underframe()
        coal()
    truck(8.30/2,1.60,count=3)
    if not lod.near:
        simplify_fittings()
