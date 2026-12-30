"""No. 917's cab. Right-hand engineer looking past the backhead.

Control grouping, sliding lights and colour informed by the cab photograph at
https://www.rrpicturearchives.net/showPicture.aspx?id=61977 and the DHR plan.
"""
from math import cos, pi, sin

from geometry import (
    X, Y, Z, CREAM, GLASS, NICKEL, STEEL, box, disk, frame,
    local_part, marker, panel, part, pipe, place, revolve, rod,
)
from instruments import BOLD, legend, needle, numeral, screw
from northern_parts import (
    BRASS, EDGE, GOLD, IRON, JET, SEAM, TRIM, baluster, bolt, handwheel,
    lod, rail, sign, slab, tube,
)

LINING = "344f42"
TEAK = "9b6032"
RIM = "d7a861"
OXIDE = "9d462c"
COPPER = "af693e"
DIAL = "Instruments"
BACK = -6.328


def shell():
    # Open rear gangway and working clearances at the drawbar.
    box((-7.436,2.081,0),(2.914,0.607,3.131),JET)
    box((-8.365,1.463,0),(1.044,0.659,1.381),IRON)
    box((-9.102,2.355,0),(0.467,0.091,1.174),TRIM,"Alloy")
    box((-7.397,2.382,0),(2.987,0.044,3.109),"564535","Interior")
    box((-6.025,2.812,0),(0.176,0.826,3.19),JET)
    box((-6.039,3.678,0),(0.208,1.664,2.165),JET)
    box((-6.051,4.348,0),(0.204,0.361,3.15),JET)
    for s in (-1,1):
        box((-8.794,3.307,s*1.257),(0.157,1.884,0.709),JET)
        box((-7.442,2.752,s*1.545),(2.878,0.769,0.069),JET)
        box((-8.758,3.643,s*1.57),(0.237,1.057,0.089),JET)
        slab([(-6.534,3.109),(-6.262,3.109),(-5.893,4.245),(-6.534,4.245)],
             *sorted((s*1.524,s*1.614)),JET)
        with place((-6.951,3.608,s*1.603),X*s,Y,Z*s):
            panel((0,0,-0.022),(0.838,1.054),GLASS,"Glass")
            frame((0,0,0.015),(0.884,1.068),0.063,JET,r=0.061,n=2,depth=0.094)
            with place((0,0,-0.074),-X,Y,-Z):
                frame((0,0,0.01),(0.883,1.057),0.059,LINING,r=0.058,n=2,depth=0.033)
        box((-6.326,3.064,s*1.348),(0.565,0.321,0.532),JET)
        box((-6.316,4.222,s*1.308),(0.616,0.194,0.595),JET)
        box((-7.421,4.185,s*1.561),(2.986,0.193,0.115),JET)
        # A narrow forward light beside the jacket and a recessed sliding sash.
        with place((-6.463,3.697,1.352*s),-Z,Y,X):
            panel((0,0,-0.037),(0.524,1.014),GLASS,"Glass")
            for u in (-0.259,0.259):
                box((u,0,0),(0.053,1.084,0.181),JET)
            if lod.near:
                frame((0,0,0.096),(0.536,1.001),0.035,IRON,r=0.044,depth=0.094)
                with place((0,0,-0.101),-X,Y,-Z):
                    frame((0,0,0),(0.538,1.022),0.04,LINING,r=0.046,depth=0.043)
                    frame((0,0,0.004),(0.481,0.951),0.011,BRASS,"Alloy",r=0.019)
                    if lod.full:
                        for u in (-0.245,0.245):
                            for y in (-0.401,0.0,0.401):
                                screw(u,y,0.006,0.008)
                        rail((-0.185,0.449,0.034),(0.101,0.343,0.034),0.009,IRON)
                        rail((-0.078,0.354,0.034),(0.181,0.337,0.034),0.014,SEAM)
                        bolt(-0.186,0.449,0.036,0.025,EDGE)
        with place((-8,3.608,1.593*s),s*X,Y,s*Z):
            frame((0,0,0.038),(1.402,1.066),0.067,JET,r=0.06,n=1,depth=0.11)
            panel((0.454*s,0,0.004),(0.336,0.924),GLASS,"Glass")
            if lod.near:
                frame((0.454*s,0,0.017),(0.382,0.962),0.032,TEAK,r=0.008,n=1,depth=0.047)
                for y in (-0.145,0.153):
                    box((0.454*s,y,0.021),(0.338,0.026,0.041),BRASS,"Alloy")
                box((0,-0.506,0.019),(1.371,0.029,0.115),EDGE,"Alloy")
                box((0.579*s,0.58,0.023),(2.871,0.069,0.163),IRON,r=0.026,n=1)
                baluster([(-0.789*s,-1.897,-0.017),(-0.789*s,-1.897,0.073),
                          (-0.789*s,0.354,0.073),(-0.789*s,0.354,0.011)],0.016,NICKEL)
                if lod.full:
                    for u in (-0.579,0.579):
                        for y in (-0.512,0.49):
                            bolt(u,y,0.041,0.011,EDGE)
                    sign("RHRR",(0,-0.595,0.03),0.087,BRASS,3.1)
        if lod.near:
            # Inside sill, green side sheet, rear grab, step irons and footplates.
            box((-7.461,2.772,s*1.516),(2.729,0.677,0.044),LINING,"Interior")
            box((-7.933,3.133,s*1.536),(1.534,0.046,0.183),TEAK,"Interior")
            box((-8.654,3.315,s*1.28),(0.131,1.836,0.565),LINING,"Interior")
        baluster([(-8.859,2.302,1.327*s),(-9.011,2.38,1.327*s),
                  (-9.011,3.821,1.327*s),(-8.825,3.948,1.327*s)],0.021,EDGE)
        for i in range(4):
            box((-8.679,0.528+i*0.326,s*1.209),(0.417,0.064,0.492),TRIM)
        for x in (-8.871,-8.477):
            rail((x,0.495,s*1.328),(x,1.776,s*1.328),0.032,IRON)
    # Rolled, projecting cab roof with a separate underside.
    with place((0,0,0),-Z,Y,X):
        left = [(1.631,4.138),(1.62,4.286),(1.56,4.432),(1.392,4.568),
                (1.049,4.705),(0.653,4.781),(0.225,4.821)]
        if not lod.near:
            left = left[::2]
        crown = left+[(-x,y) for x,y in left[::-1]]
        roof = crown+[(x*0.97,y-0.068) for x,y in crown[::-1]]
        slab(roof,-9.027,-5.89,JET)
        if lod.near:
            for x in (-8.929,-7.203,-5.961):
                tube([(u,y+0.007,x) for u,y in crown],0.013,TRIM)
            slab([(u*0.961,y-0.074) for u,y in crown]+[(u*0.961,y-0.092)
                 for u,y in crown[::-1]],-8.92,-6.115,"746d59","Interior")
            for s in (-1,1):
                for x in (-8.252,-7.53):
                    box((0.71*s,4.768,x),(0.544,0.118,0.626),IRON,r=0.04)
                    if lod.full:
                        for j in range(4):
                            box(((0.542+j*0.118)*s,4.829,x),(0.057,0.016,0.463),TRIM)
                    else:
                        box((0.719*s,4.829,x),(0.411,0.016,0.463),TRIM)
        else:
            for s in (-1,1):
                box((s*0.716,4.776,-7.901),(0.499,0.1,1.341),IRON)
    if lod.full:
        for i in range(12):
            box((-7.494,2.411,(i-5.5)*0.248),(2.778,0.028,0.234),
                ("694f38","71563e","65503b")[i%3],"Interior")
        for s in (-1,1):
            with place((-7.64,2.403,s*1.182),X,-Z,Y):
                revolve((0,0,0),[(0,0.219),(0.039,0.238),(0.071,0.09),
                        (0.476,0.083),(0.493,0.189)],IRON,"Alloy",22)
                box((0,0,0.551),(0.571,0.552,0.129),"5e3724","Interior",0.074,4,0.029)
                box((-0.296,0,0.838),(0.097,0.576,0.573),"5e3724","Interior",0.04,3,0.018)
                for u in (-0.193,0.193):
                    rail((-0.213,u,0.481),(-0.351,u,1.015),0.022,TRIM)
            for j in range(4):
                rail((-8.57,4.436,s*(0.983+0.078*j)),(-6.105,4.436,s*(0.983+0.078*j)),
                     0.022,TRIM)
            box((-7.011,4.575,0.691*s),(0.511,0.128,0.226),TRIM,"Alloy",0.048)
    for s in (-1,1):
        box((-7.011,4.515,0.691*s),(0.434,0.059,0.187),CREAM,"CeilingLights",lod(0.026,0,0))


def ticked(name, r, maximum, count, every, figure, scale=1):
    """Ticks and figures over the 270 degree sweep. The boiler's limit is red."""
    for i in range(count+1):
        a = (0.75-1.5*i/count)*pi
        long = i%every==0
        red = name=="BoilerGauge" and i*maximum/count==300
        with place((0,0,0),X*cos(a)+Y*sin(a),Y*cos(a)-X*sin(a),Z):
            length = (0.206 if red else 0.125 if long else 0.067)*r
            panel((0,r*0.887-length/2,0.015),((0.053 if red else 0.024*scale)*r,length),
                  "ff4e30" if red else CREAM,DIAL)
        # Keep the intermediate long marks on the fine scale, but leave a full
        # division of air between inscriptions, even around the crown.
        if long and (not lod.full or i%(2*every)==0):
            figure(str(round(i*maximum/count)),a,"ff714b" if red else CREAM)


def gauge(name, p, r, maximum):
    """Local +Y needle. Dial sweep, revolutions and pivot match the steam adapter."""
    n = lod(40,26,8)
    unit = "MPH" if maximum==100 else "PSI"

    def engraved(text, a, color):
        # Sit three-digit inscriptions a little further in from the ticks.
        h,reach = (0.122,0.552) if len(text)==3 else (0.15,0.579)
        legend(text,-sin(a)*r*reach,cos(a)*r*reach,0.016,r*h,color,1.2)

    def bold(text, a, color):
        # Half as many figures, drawn larger for a phone and clear of every tick.
        numeral(text,a,r*0.195,r*0.71,0.016,color)

    with place(p):
        if lod.full:
            # The dial covers the front and the panel closes the case behind.
            revolve((0,0,0),[(-0.135,1.13*r),(0,1.13*r),(0.009,1.04*r)],IRON,"Alloy",32,False)
            revolve((0,0,0),[(0.006,1.074*r),(0.023,r*1.054),(0.025,r),
                    (0.021,r*0.939)],RIM,"Alloy",n,False)
        elif lod.near:
            # The case and one turned rim. The bands behind the rim never show.
            revolve((0,0,0),[(-0.135,1.13*r),(0,1.13*r)],IRON,"Alloy",n,False)
            revolve((0,0,0),[(0,1.13*r),(0.024,r*1.035),(0.014,r*0.939)],RIM,"Alloy",n,False)
        disk((0,0,0.013),0.964*r,"232724",DIAL,n)
        if lod.full:
            count = 50 if maximum==100 else 40
            ticked(name,r,maximum,count,5,engraved)
            legend(unit,-r*0.026,-r*0.304,0.016,r*0.113,CREAM,1.2)
            if name=="Speedometer":
                panel((0,-r*0.639,0.015),(0.734*r,0.189*r),CREAM,DIAL)
                legend("01917",0,-r*0.633,0.016,r*0.112,SEAM)
        elif lod.near:
            # The same scales for a phone and Economy, as one draw with the lining.
            count = 20 if maximum==100 else 16
            ticked(name,r,maximum,count,4,bold,1.8)
            legend(unit,0,-r*0.655,0.016,r*0.165,CREAM,BOLD)
        with local_part(name,(0,0,0.019),"Body"):
            if lod.near:
                needle(r)
        if lod.near:
            revolve((0,0,0),[(0.019,r*0.094),(0.022,r*0.083)],RIM,"Alloy",lod(12,8,0))
        if lod.full:
            revolve((0,0,0),[(0.024,r*0.96),(0.028,r*0.738),
                    (0.03,r*0.36)],"858f8d","DialGlass",n)
            for s in (-1,1):
                screw(r*0.28*s,-r*0.219,0.018,0.004)
        elif not lod.near:
            disk((0,0,0.024),r,"858f8d","DialGlass",8)


def fire_door():
    with place((0,2.864,0.026)):
        box((0,0,0),(0.847,0.654,0.135),IRON,r=0.15,n=lod(5,2,1))
        box((0,0,0.078),(0.648,0.427,0.063),"ff752a","Firebox",r=0.084,n=lod(5,2,1))
        if not lod.near:
            return
        frame((0,0,0.128),(0.782,0.547),0.086,TRIM,"Alloy",0.137,3,0.053)
        for s in (-1,1):
            box((0.213*s,0,0.155),(0.298,0.398,0.054),STEEL,"Alloy",r=0.067)
            box((0.384*s,0,0.146),(0.081,0.313,0.088),EDGE,"Alloy",r=0.036)
            if lod.full:
                for j in range(5):
                    panel((s*0.206,-0.118+0.058*j,0.183),(0.162,0.016),SEAM)
                    bolt(0.396*s,-0.114+0.054*j,0.198,0.012,BRASS)
                for y in (-0.228,0.229):
                    for x in (0.106,0.227,0.306):
                        bolt(x*s,y,0.129,0.013,NICKEL)
                baluster([(s*0.358,0.16,0.209),(s*0.386,0.256,0.263),
                          (s*0.227,0.346,0.263),(0,0.346,0.191)],0.018,EDGE)
        if lod.full:
            rail((-0.337,0.284,0.132),(0.337,0.284,0.132),0.032,BRASS)
            box((0,-0.319,0.212),(0.816,0.052,0.409),"51473f","Alloy",r=0.013)
            for i in range(8):
                box((-0.312+0.086*i,-0.284,0.253),(0.019,0.016,0.279),IRON)


def plumbing():
    # The water column has a fixed guard and blow-down taps. Only the indicated
    # level scales with WaterGlass, and its lower face lies at the node origin.
    box((0.369,3.556,0.063),(0.12,0.605,0.096),IRON,"Alloy")
    panel((0.369,3.556,0.114),(0.072,0.551),"bdd6be",DIAL)
    with local_part("WaterGlass",(0.369,3.286,0.139),"Body"):
        if lod.near:
            box((0,0.27,0),(0.046,0.54,0.038),"46c9ba","DialGlass")
    if not lod.near:
        return
    for s in (-1,1):
        x = 0.369+0.046*s
        rail((x,3.26,0.158),(x,3.838,0.158),0.009,RIM)
        y = 3.556+s*0.297
        rail((0.369,y,-0.024),(0.369,y,0.175),0.042,BRASS)
        if lod.full:
            handwheel((0.369,y,0.191),0.051,OXIDE)
    if not lod.full:
        return
    for i in range(13):
        panel((0.395,3.314+i*0.04,0.166),(0.032 if i%3==0 else 0.017,0.004),SEAM)
    for s in (-1,1):
        for i in range(4):
            x = s*(0.476+i*0.144)
            baluster([(x,4.319-i*0.047,-0.066),(x,4.319-i*0.047,0.087),(x,3.951,0.087),
                      (s*(0.216+i*0.118),3.951-i*0.056,0.087+i*0.028),
                      (s*(0.216+i*0.118),3.703,0.089+i*0.028),
                      (s*(0.216+i*0.118),3.703,-0.075)],0.014,COPPER)
        baluster([(0.573*s,2.422,0.151),(0.573*s,3.046,0.151),
                  (0.468*s,3.226,0.165),(0.468*s,4.137,0.165),
                  (0.468*s,4.137,-0.032)],0.023,RIM)
        for i in range(4):
            x,y = s*(0.145+i*0.231),4.04-0.047*i
            revolve((x,y,0),[(0,0.074),(0.096,0.074),(0.12,0.053),
                    (0.137,0.037),(0.188,0.023)],BRASS,"Alloy",16)
            handwheel((x,y,0.206),0.09,OXIDE if i%2 else "655344")
        for i in range(9):
            bolt(1.011*s,2.503+i*0.133,0.01,0.016,EDGE)
    for i in range(5):
        x = -0.953+0.128*i
        baluster([(x,2.411,0.102),(x,3.626-i*0.076,0.102),
                  (x,3.626-i*0.076,-0.137)],0.029,COPPER)
        for y in (2.45,3.042):
            rail((x,y,0.102),(x,y+0.042,0.102),0.038,BRASS)
        for y in (2.72,3.181-i*0.045):
            rail((x,y,0.069),(x,y,0.233),0.051,BRASS)
            handwheel((x,y,0.269),0.057,OXIDE if y<3 else TRIM)
    baluster([(-0.947,3.836,-0.147),(-0.947,3.836,0.116),
              (-0.061,3.836,0.116),(-0.061,3.836,-0.036)],0.037,RIM)
    # Injector manifold and steam heat feed. The high fittings return into
    # the backhead, with unions where the copper meets the brass.
    for j in range(4):
        x = -0.80+0.226*j
        rail((x,3.804,0.116),(x,3.871,0.116),0.049,BRASS)
        rail((x,3.838,0.151),(x,3.838,0.189),0.027,RIM)
        bolt(x,3.838,0.191,0.026,EDGE)
    baluster([(-0.261,3.818,0.101),(-0.261,3.326,0.101),(-0.078,3.251,0.101),
              (0.21,3.251,0.101),(0.21,3.034,0.108)],0.021,COPPER)
    for x in (-0.261,-0.078,0.21):
        rail((x,3.256,0.116),(x,3.256,0.239),0.035,BRASS)
        handwheel((x,3.256,0.247),0.064,TRIM)
    for i in range(3):
        x = -0.869+i*0.282
        y = 3.582
        revolve((x,y,0),[(0,0.139),(0.146,0.137),(0.157,0.126)],BRASS,"Alloy",28)
        disk((x,y,0.16),0.112,"ddd4ae",DIAL,28)
        for j in range(21):
            a = (0.75-1.5*j/20)*pi
            with place((x,y,0.162),X*cos(a)+Y*sin(a),Y*cos(a)-X*sin(a),Z):
                panel((0,0.092,0),(0.004,0.022 if j%5==0 else 0.012),SEAM,DIAL)
            if j%5==0:
                legend(str(j*10),x-0.067*sin(a),y+0.067*cos(a),0.163,0.014,SEAM)
        legend("PSI",x,y-0.037,0.163,0.014,SEAM)
        rail((x,y,0.164),(x-0.048+i*0.043,y+0.069,0.164),0.004,SEAM)
        bolt(x,y,0.166,0.011,IRON)


def steam_valve():
    """A copper riser from the sill to the header, with a shutoff at eye level.

    Set the bend above the speedometer so the engineer sees the whole dial
    past the pipe when leaning out. All parts share the cab's existing draws.
    """
    x,y,z = 1.335,3.765,0.238
    line = [(1.197,3.213,z),(1.197,3.488,z),(x,3.615,z),(x,4.148,z)]
    paint = "b4442c"
    if not lod.full:
        pipe(line,0.017,COPPER,"Alloy",7)
        rod((x,y,z),(x,y,z+0.076),0.029,BRASS,"Alloy",6,False)
        revolve((x,y,z+0.077),[(-0.006,0.067),(0.006,0.064),
                (0.004,0.054)],paint,"Alloy",20,False)
        for i in range(5):
            a = i*2*pi/5
            with place((x,y,z+0.077),X*cos(a)+Y*sin(a),Y*cos(a)-X*sin(a),Z):
                panel((0.034,0,0),(0.049,0.011),paint,"Alloy")
        disk((x,y,z+0.079),0.016,RIM,"Alloy",6)
        return
    baluster(line,0.016,COPPER)
    # Hex unions, turned shoulders and a gland nut behind the painted wheel.
    for u,h in ((1.197,3.265),(x,3.696),(x,3.834),(x,4.083)):
        with place((u,h,z),X,-Z,Y):
            revolve((0,0,0),[(-0.022,0.017),(-0.014,0.024),(0.014,0.024),
                    (0.022,0.017)],RIM,"Alloy",6,False)
    rod((x,y-0.058,z),(x,y+0.058,z),0.023,BRASS,"Alloy",10)
    revolve((x,y,z),[(-0.022,0.026),(0.022,0.031),(0.036,0.022),
            (0.047,0.022),(0.054,0.011),(0.077,0.011)],BRASS,"Alloy",10)
    # This rim is only an arm's length from the camera. Round both edges
    # and dish the spokes in to a washer and the hex at the end of the stem.
    with place((x,y,z+0.079)):
        revolve((0,0,0),[(-0.006,0.062),(-0.003,0.068),(0.003,0.068),
                (0.006,0.062),(0.003,0.056),(-0.004,0.056),(-0.006,0.062)],
                paint,"Alloy",32,False)
        for i in range(5):
            a = i*2*pi/5
            rod((0,0,-0.011),(0.062*cos(a),0.062*sin(a),0),0.0045,paint,"Alloy",6,False)
        revolve((0,0,0),[(-0.016,0.014),(0.003,0.014),(0.006,0.011)],paint,"Alloy",12)
        disk((0,0,0.0065),0.011,BRASS,"Alloy",12)
        bolt(0,0,0.0065,0.008,NICKEL)


def controls():
    # Speed dial under the forward light, three pressure gauges to its left.
    with place((BACK,0,0),Z,Y,-X):
        box((0.79,3.491,0.079),(0.592,0.657,0.176),JET,r=0.05)
        for name,x,y,z,r,scale in (
            ("Speedometer",1.336,3.382,0.026,0.122,100),
            ("BoilerGauge",0.918,3.642,0.219,0.139,400),
            ("BrakeGauge",0.632,3.348,0.219,0.107,160),
            ("AirGauge",0.918,3.348,0.219,0.112,160),
        ):
            gauge(name,(x,y,z),r,scale)
        if lod.near:
            steam_valve()
            box((1.336,3.338,-0.088),(0.318,0.349,0.164),LINING,r=0.019)
            box((1.336,3.525,-0.011),(0.334,0.021,0.118),TRIM,"Alloy")
            box((0.786,2.809,0.271),(0.51,0.806,0.521),IRON,"Satin",0.047)
            box((1.282,2.583,0.388),(0.375,0.339,0.653),LINING,r=0.055)
            box((1.282,2.736,0.41),(0.364,0.057,0.623),TRIM,"Alloy",0.014)
        plates = ((0.918,3.477,"BOILER"),(0.632,3.195,"BRAKE"),(0.918,3.195,"AIR"))
        if lod.near and not lod.full:
            # Three gauges in psi need their names. The faces of the same brass plates.
            for x,y,label in plates:
                panel((x,y,0.2455),(0.193,0.044),BRASS)
                legend(label,x,y,0.248,0.022,SEAM,1.4)
        if lod.full:
            for x,y,label in (*plates,(0.644,3.787,"RHRR")):
                box((x,y,0.205),(0.193,0.044,0.081),BRASS,r=0.009,n=1)
                sign(label,(x,y,0.248),0.024,SEAM,finish=DIAL)
            for i in range(6):
                y = 2.524+0.106*i
                revolve((0.971,y,0.52),[(0,0.034),(0.031,0.034),
                        (0.045,0.025)],RIM,"Alloy",12)
                disk((0.971,y,0.568),0.021,OXIDE if i==4 else CREAM,"Satin",12)
            for y in (2.649,2.946):
                rail((0.608,y,0.487),(0.608,y,0.713),0.052,BRASS)
                handwheel((0.608,y,0.746),0.097,TRIM)
            for x in (1.221,1.416):
                baluster([(x,3.17,-0.062),(x,3.012,-0.062),(x,2.918,0.276),
                          (x,2.691,0.276)],0.02,COPPER)
            for u in (0.584,0.786,0.991):
                screw(u,3.161,0.534,0.011)
            panel((0.709,3.116,0.534),(0.21,0.057),GOLD)
            sign("BRAKE",(0.709,3.116,0.536),0.025,SEAM,finish=DIAL)
            sign("917",(0.646,3.582,0.176),0.071,RIM,1.7)
    for name,x,y,z,h in (("Throttle",-6.772,3.167,0.494,0.51),
                         ("Reverser",-6.901,2.782,1.33,0.387),
                         ("BrakeValve",-6.958,2.852,0.812,0.252)):
        if lod.near:
            rail((x,y,z-0.094),(x,y,z+0.093),0.061,BRASS)
            box((x,y-0.082,z),(0.184,0.17,0.134),TRIM,"Alloy",0.036)
        if lod.full:
            # Quadrant detents and side plates sit either side of each lever.
            for s in (-1,1):
                with place((x,y,z+0.068*s),X*s,Y,Z*s):
                    for i in range(13):
                        a = (i-6)*0.098 if name=="Reverser" else i*0.098
                        u,v = sin(a)*s,cos(a)
                        rail((u*0.132,v*0.132,0),(u*0.155,v*0.155,0),0.006,EDGE)
                    bolt(0,0,0.029,0.023,NICKEL)
            rail((x+0.034,y-0.071,z),(x+0.32,y-0.071,z),0.032,IRON)
        with part(name,(x,y,z),"Body"):
            if not lod.near:
                continue
            box((0,h/2,0),(0.039,h,0.031),NICKEL,"Alloy",r=0.012 if lod.full else 0)
            rail((0,h,0),(0,h,0.154),0.018,NICKEL)
            revolve((0,h,0),[(0.019,0.024),(0.033,0.031),(0.141,0.033),
                    (0.16,0.021)],TEAK if name!="Reverser" else JET,"Alloy",lod(16,8,6))
            if lod.full:
                bolt(0,h,0.162,0.013,BRASS)


def cab():
    shell()
    with place((BACK,0,0),Z,Y,-X):
        box((0,3.343,-0.202),(2.102,2.119,0.42),JET,r=0.488,n=lod(8,4,1))
        if lod.near:
            frame((0,3.346,0.012),(2.052,2.038),0.034,IRON,r=0.455,n=6)
        fire_door()
        plumbing()
    controls()
    marker("Eye",(-7.17,3.79,1.39))
    marker("EyeTarget",(22.83,1.62,1.58))
