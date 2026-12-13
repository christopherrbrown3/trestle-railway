"""No. 614, the Trestle mountain line's double-cab electric."""
from math import cos,pi,sin
from mathutils import Vector
from geometry import (
    X,Y,Z,ALLOY,BLACK,CREAM,GLASS,GOLD,NICKEL,PAINT,RUBBER,SLATE,STEEL,
    box,disk,frame,glass,loft,marker,panel,part,pipe,place,plate,revolve,rod,
    section,shoulders,surface,
)
from chassis import bogie,coupling,steps,underframe
from lettering import crest,plate_number,word
from roof import machinery

RED = "Enamel"
SIDE = 1.326
NOSE = 5.51
SILL = 2.235
LINTEL = 3.316
CROWN = 5.316
MID = (SILL+LINTEL)/2
FRONT_UP = (Y*(LINTEL-SILL)+X*(CROWN-NOSE)).normalized()
FRONT_OUT = (-Z).cross(FRONT_UP)
CAB = "Satin"


def body():
    with place((0,0,0),X,-Z,Y):
        def outline(x,y,dr=0):
            return section((0,0,y),2*(x+dr),2*(SIDE+dr),0.344+dr,5)
        loft([outline(5.435,1.096,-0.053),outline(NOSE,1.186),outline(NOSE,2.183),
              outline(NOSE,SILL)],PAINT,RED,False)
        plate(outline(5.435,1.096,-0.053)[::-1],STEEL)
        # A broad ivory waistband and a hairline below the windows follow the corners.
        for y,h,color in ((1.272,0.112,CREAM),(1.358,0.017,GOLD),(2.168,0.026,CREAM)):
            loft([outline(NOSE,y-h/2,0.005),outline(NOSE,y+h/2,0.005)],color,cap=False)
        loft([outline(CROWN,LINTEL),outline(CROWN,3.456),
              outline(CROWN-0.033,3.504,-0.048)],PAINT,RED)
        loft([outline(CROWN,3.388,0.016),outline(CROWN,3.43,0.016)],NICKEL,"Alloy",False)
        # These four tapered one-piece pillars align the inclined cab face with the roof.
        lower,upper = outline(NOSE,SILL),outline(CROWN,LINTEL)
        for j in range(4):
            start = j*6
            corners = lower[start:start+6] + upper[start:start+6]
            surface(corners,[(i,i+1,i+7,i+6) for i in range(5)],PAINT,RED)
            liner = (outline(NOSE,SILL,-0.033)[start:start+6] +
                     outline(CROWN,LINTEL,-0.033)[start:start+6])
            surface(liner,[(i,i+6,i+7,i+1) for i in range(5)],"444440")
    box((0,MID,0),(6.264,LINTEL-SILL,2*SIDE),PAINT,RED)


def grilles(x):
    y,z = 2.761,SIDE
    panel((x,y,z+0.012),(1.468,0.853),"612d27",r=0.057)
    frame((x,y,z+0.034),(1.439,0.828),0.045,PAINT,RED,r=0.044,depth=0.027)
    panel((x,y,z+0.018),(1.364,0.744),BLACK)
    for i in range(10):
        h = y-0.328+i*0.072
        # Stamped louvres. The gap between each pair of folded lips stays dark.
        points = [(a,h+b,z+c) for a in (x-0.67,x+0.67)
                  for b,c in ((-0.021,0.061),(0.015,0.047),(0.027,0.016))]
        surface(points,[(0,3,4,1),(1,4,5,2)],"ccbeb8",RED)
    for a in (-0.43,0,0.43):
        box((x+a,y,z+0.057),(0.021,0.742,0.025),PAINT,RED)


def engine_room():
    for x in (-2.209,2.209):
        grilles(x)
        plate_number((x,1.768,SIDE+0.016))
        for j in (-1,1):
            for k in range(4):
                disk((x+0.686*j,2.423+0.219*k,SIDE+0.048),0.012,GOLD,"Alloy",6)
    for x in (-0.72,0.72):
        # Short windows into the machinery space, backed by the dark equipment cabinets.
        panel((x,2.791,SIDE+0.005),(1.226,0.729),"23363b",r=0.092)
        glass((x,2.791,SIDE+0.032),(1.224,0.725),0.089)
        box((x,2.797,SIDE+0.057),(0.031,0.634,0.032),ALLOY,"Alloy")
        box((x,3.162,SIDE+0.045),(1.268,0.032,0.076),PAINT,RED)
    crest((-1.067,1.738,SIDE+0.017),0.665)
    word("TRESTLE",(0.322,1.853,SIDE+0.015),0.334,CREAM,1.77)
    word("BERGBAHN",(0.322,1.554,SIDE+0.015),0.103,CREAM,3.45)
    for i in (-1,1):
        panel((0.322+0.717*i,1.553,SIDE+0.017),(0.501,0.019),GOLD)
    # Slab sides carry flush maintenance seams and the small works labels.
    for x in (-3.036,-1.413,1.413,3.036):
        panel((x,2.338,SIDE+0.011),(0.009,1.886),"846b66",RED)
    for x in (-2.773,2.773):
        panel((x,1.544,SIDE+0.012),(0.276,0.155),BLACK)
        for i in range(3):
            panel((x,1.498+0.041*i,SIDE+0.016),(0.201 if i else 0.124,0.011),CREAM)


def cab_side(s):
    # Side windows and entrance apertures. No solid proxy hides behind the glazing.
    x = s*3.512
    w = 0.746
    z = SIDE
    box((s*3.913,MID,z-0.052),(0.078,LINTEL-SILL,0.104),PAINT,RED)
    a = s*4.444
    window_w = 0.994
    for y in (SILL+0.036,LINTEL-0.036):
        box((a,y,z-0.042),(window_w,0.074,0.084),PAINT,RED)
    for i,d in enumerate((0,-0.066)):
        surface([(s*4.937,SILL,z+d),(s*(NOSE-0.344),SILL,z+d),
                 (s*(CROWN-0.344),LINTEL,z+d),(s*4.937,LINTEL,z+d)],
                [(0,1,2,3) if s*(-1)**i>0 else (3,2,1,0)],PAINT,RED)
    shoulders((a,MID,z),(window_w,1.012),0.085)
    glass((a,MID,z),(window_w,1.012),0.085)
    box((a-0.137*s,MID,z),(0.049,0.951,0.064),NICKEL,"Alloy")
    box((a,3.309,z+0.02),(1.132,0.024,0.088),NICKEL,"Alloy")
    # Inset cab door, separate chrome grab irons and a silver waist stripe.
    frame((x,2.224,z+0.016),(w+0.038,2.046),0.026,"432a25",r=0.043,n=2,depth=0.026)
    box((x,1.792,z-0.002),(w-0.013,1.139,0.051),PAINT,RED)
    for side in (-1,1):
        box((x+side*0.311,2.747,z-0.012),(0.121,1.126,0.071),PAINT,RED)
        box((x+side*0.355,3.244,z-0.017),(0.059,0.149,0.062),PAINT,RED)
    box((x,3.21,z-0.016),(w,0.211,0.072),PAINT,RED)
    shoulders((x,2.744,z),(0.528,0.793),0.09)
    glass((x,2.744,z+0.014),(0.528,0.793),0.09)
    panel((x,2.168,z+0.026),(w-0.022,0.026),CREAM)
    panel((x,1.272,z+0.026),(w-0.022,0.112),CREAM)
    panel((x,1.358,z+0.026),(w-0.022,0.017),GOLD)
    box((x+0.247*s,2.068,z+0.037),(0.069,0.188,0.045),ALLOY,"Alloy",r=0.017,n=1)
    rod((x+0.075*s,2.102,z+0.081),(x+0.267*s,2.102,z+0.081),0.019,NICKEL)
    for y in (1.612,2.095,2.934):
        box((x-0.347*s,y,z+0.034),(0.044,0.113,0.038),ALLOY,"Alloy")
    steps(x,z)
    # Unobtrusive corner handrails and the folded mirrors.
    mirror_x = 4.784*s
    pipe([(mirror_x,2.956,z),(mirror_x+0.091*s,3.012,z+0.189),
          (mirror_x+0.117*s,2.919,z+0.233)],0.016,"807c72")
    with place((mirror_x+0.117*s,2.798,z+0.233),X*0.473+Z*(s*0.881),Y,Z*0.473-X*(s*0.881)):
        box((0,0,0),(0.158,0.269,0.052),STEEL,"Alloy",r=0.031,n=2)
        panel((0,0,0.028),(0.133,0.241),NICKEL,"Alloy",r=0.021)


def lamp(x,y,z,w,label):
    with place((x,y,z)):
        revolve((0,0,0),[(-0.127,w*1.169),(0.032,w*1.174),(0.068,w*1.052)],
                PAINT,RED,20)
        revolve((0,0,0),[(0.061,w*1.061),(0.079,w*1.073),(0.103,w*0.941),
                         (0.106,w*0.772),(0.088,w*0.737)],NICKEL,"Alloy",20,False)
        disk((0,0,0.088),w*0.82,RUBBER,"Satin",20)
        revolve((0,0,0),[(0.091,w*0.729),(0.109,w*0.666),(0.121,w*0.344)],
                "fce5b0",label+"Lights",20)
        marker(label+"Lamp"+("L" if x<0 else "R" if x>0 else "T"),(0,0,0.136))


def end_face(label):
    coupling(NOSE,6,True)
    with place((NOSE,0,0),-Z,Y,X):
        for side in (-1,1):
            lamp(side*0.866,1.665,0.026,0.181,label)
            # A small jewelled marker lens inside the waist lamp.
            x = side*0.562
            revolve((x,1.669,0),[(0,0.087),(0.038,0.081),(0.057,0.069)],ALLOY,"Alloy",12)
            disk((x,1.669,0.058),0.055,"94211a",n=12)
            pipe([(side*0.257,2.044,0),(side*0.286,2.044,0.076),
                  (side*0.961,2.044,0.076),(side*1.019,2.044,0)],0.019,NICKEL)
            box((side*0.89,1.154,0.042),(0.298,0.072,0.148),STEEL,"Alloy")
        word("614",(0,1.609,0.014),0.324,CREAM,1.36)
        crest((0,1.984,0.017),0.352)
        for s in (-1,1):
            for j in range(2):
                panel((s*0.333,1.988+j*0.061,0.012),(0.253-j*0.078,0.021),CREAM)
        lamp(0,3.506,CROWN-NOSE+0.032,0.158,label)
    with place(((NOSE+CROWN)/2,MID,0),-Z,FRONT_UP,FRONT_OUT):
        face_h = (LINTEL-SILL)/FRONT_UP.y
        box((0,0,-0.031),(0.089,face_h,0.062),PAINT,RED)
        for i in (-1,1):
            x = 0.505*i
            for edge in (-1,1):
                box((x,edge*(face_h/2-0.036),-0.036),(0.958,0.074,0.071),PAINT,RED)
                box((x+edge*0.467,0,-0.032),(0.03,face_h,0.066),PAINT,RED)
            shoulders((x,0,0),(0.927,face_h-0.124),0.112,n=4)
            glass((x,0,0),(0.927,face_h-0.124),0.112,n=4)
            with place((x,0,-0.031),-X,Y,-Z):
                frame((0,0,0.004),(0.964,face_h-0.09),0.066,"4f514d",r=0.132,n=4,depth=0.02)
                shoulders((0,0,0.005),(0.964,face_h-0.09),0.132,"4f514d","Satin",4)
            # Wipers park along the lower edge, below the driver's central sightline.
            u = x+0.269*i
            rod((u,-0.501,0.011),(u,-0.501,0.089),0.041,SLATE,n=8)
            rod((u,-0.494,0.068),(x-0.087*i,-0.319,0.071),0.013,STEEL)
            rod((x+0.224*i,-0.395,0.083),(x-0.377*i,-0.243,0.083),0.015,RUBBER)
            rod((u+0.04*i,-0.494,0.069),(x-0.055*i,-0.316,0.072),0.009,ALLOY)


def gauge(x,y,r,detailed):
    revolve((x,y,0),[(-0.026,r*1.1),(0.011,r*1.1),(0.018,r)],NICKEL,"Alloy",18)
    disk((x,y,0.02),r*0.94,BLACK,CAB,18)
    marks = 31 if detailed else 13
    for i in range(marks):
        a = (0.75+1.5*i/(marks-1))*pi
        length = 0.18 if i%5==0 else 0.092
        with place((x-r*0.803*sin(a),y+r*0.803*cos(a),0.021),
                   X*cos(a)+Y*sin(a),Y*cos(a)-X*sin(a),Z):
            panel((0,0,0),(r*0.041,r*length),CREAM if i<marks-4 else "d95631")
    plate([(x-r*0.715,y+r*0.384,0.024),(x+0.03*r,y-r*0.076,0.024),
           (x+0.037*r,y+r*0.043,0.024)],"f4712e")
    disk((x,y,0.025),r*0.111,NICKEL,"Alloy",8)
    if detailed:
        word("614",(x,y-0.423*r,0.024),0.197*r,CREAM)


def cab(front):
    box((3.091,2.318,0),(0.123,2.046,2.531),"53554c")
    box((3.167,1.882,0),(0.091,1.864,0.65),"79664e")
    box((3.67,1.159,0),(1.004,0.129,2.562),"44403a")
    box((4.451,3.318,0),(1.779,0.037,2.46),"ddcdac")
    box((4.294,3.286,0),(0.516,0.055,0.315),"f8dda6","CeilingLights")
    # Oiled timber console, ribbed seat, switchboard.
    for side in (-1,1):
        box((4.135,1.742,side*1.281),(2.075,0.979,0.081),"57544a")
        box((4.165,2.23,side*1.229),(2.059,0.047,0.181),"756449")
        z = 0.523*side
        box((4.136,1.368,z),(0.277,0.478,0.293),STEEL)
        box((4.133,1.629,z),(0.549,0.143,0.483),"473c32",r=0.062)
        box((3.936,1.932,z),(0.137,0.626,0.523),"503c30",r=0.06)
        box((3.924,2.28,z),(0.135,0.147,0.384),"4d382c",r=0.053)
    box((5.371,1.856,0),(0.192,0.724,2.03),"444238")
    box((5.094,1.826,0),(0.611,0.687,2.157),"686b5b")
    box((5.106,2.123,0),(0.786,0.098,2.214),"895f3c",r=0.031)
    box((5.301,2.236,0.384),(0.311,0.215,1.373),"3a3f39",r=0.029)
    box((5.067,2.173,0.428),(0.522,0.021,1.284),"2d3430")
    # A raked instrument panel with a tachometer and brake gauges.
    with place((5.084,2.283,0.388),Z,Y*0.92+X*0.392,X*(-0.92)+Y*0.392):
        box((0,0,-0.033),(1.389,0.304,0.064),"353e3a",r=0.041,n=2)
        gauge(0.059,0,0.117,front)
        gauge(-0.195,0,0.093,False)
        gauge(0.313,0,0.087,False)
        for j in range(3):
            for i in range(2):
                x,y = -0.589+j*0.104,0.067-i*0.129
                disk((x,y,0.006),0.039,BLACK,"Alloy",8)
                disk((x,y,0.01),0.025,("af341c","d99f32","5c9c77")[j],"CeilingLights",8)
        for j in range(3):
            x = 0.471+j*0.079
            disk((x,0.049,0.007),0.027,NICKEL,"Alloy",8)
            rod((x,0.049,0.011),(x,0.124,0.049),0.012,BLACK,n=6)
            panel((x,-0.049,0.009),(0.066,0.024),CREAM)
    with place((4.907,2.171,-0.179),X,-Z,Y):
        revolve((0,0,0),[(0,0.147),(0.127,0.14),(0.166,0.111)],STEEL,"Alloy",12)
        disk((0,0,0.171),0.104,GOLD,"Alloy",12)
        rod((0,0,0.186),(-0.174,0.139,0.211),0.022,GOLD)
        rod((-0.174,0.139,0.19),(-0.174,0.139,0.325),0.034,"6e3621",n=9)
    pipe([(5.181,2.184,0.969),(5.156,2.289,0.978),(5.143,2.328,1.017),
          (5.143,2.328,1.161),(5.176,2.169,1.174)],0.017,GOLD)
    if front:
        marker("Eye",(4.287,2.726,0.48))


def build():
    with part("Body"):
        body()
        underframe(5.462,1.262)
        machinery()
        for side in (1,-1):
            with place((0,0,0),X*side,Y,Z*side):
                engine_room()
                cab_side(1)
                cab_side(-1)
                end_face("Front" if side>0 else "Rear")
                cab(side>0)
    bogie(3.3,2.043,0.446)
