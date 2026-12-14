"""B 214, an eight-bay compartment coach with a glazed vestibule at each end."""
from geometry import (
    X,Y,Z,ALLOY,CREAM,GOLD,NICKEL,PAINT,RUBBER,STEEL,box,disk,frame,
    glass,marker,panel,part,place,revolve,rod,shoulders,
)
from chassis import bogie,coupling,steps,underframe
from lettering import crest,word
from roof import barrel
from passengers import populate

SIDE = 1.304
END = 7.028
PITCH = 1.364
PANEL = PITCH*4
SILL = 1.827
LINTEL = 2.916
MID = (SILL+LINTEL)/2
OPENING = LINTEL-SILL
RED = "Enamel"
WOOD = "Interior"


def shell():
    with place((0,0,0),X,-Z,Y):
        box((0,0,1.408),(2*END,2*SIDE,0.635),PAINT,RED,r=0.236,n=3)
        box((0,0,1.776),(2*END,2*SIDE,0.102),CREAM,r=0.236,n=3)
        box((0,0,1.828),(10.932,2.546,0.018),"564a3c",WOOD)
        box((0,0,1.228),(2*END+0.01,2*SIDE+0.01,0.058),CREAM,r=0.239,n=3)
        box((0,0,1.697),(2*END+0.014,2*SIDE+0.014,0.019),GOLD,r=0.239,n=3)
        box((0,0,3.026),(2*END,2*SIDE,0.223),CREAM,r=0.236,n=3)
        box((0,0,3.126),(2*END+0.015,2*SIDE+0.015,0.065),PAINT,RED,r=0.238,n=3)
        box((0,0,3.164),(2*END+0.036,2*SIDE+0.036,0.043),NICKEL,"Alloy",r=0.238,n=3)
        box((0,0,2.944),(10.913,2.337,0.055),"b99a66",WOOD)
    barrel(7.009,1.296,3.167,0.383)
    for i in range(-3,4):
        x = i*1.739
        box((x,3.564,0),(0.451,0.077,0.422),"525a58","Alloy",r=0.029,n=1)
        box((x,3.617,0),(0.541,0.065,0.481),"8c928e","Alloy",r=0.026,n=1)


def seating(x,i):
    # Pair of facing bench seats under each window, a shelf, racks and a ceiling light.
    box((x,2.892,0),(0.516,0.058,0.327),"ffdfab","CeilingLights")
    for side in (-1,1):
        for s in (-1,1):
            z = 0.823*side
            box((x+s*0.543,1.975,z),(0.131,0.49,0.759),"735843",WOOD,r=0.044,n=1)
            box((x+s*0.466,1.831,z),(0.329,0.194,0.719),"684238",WOOD)
            box((x+s*0.539,2.177,z),(0.146,0.094,0.687),"ceb285",WOOD)
        box((x,1.974,side*1.123),(0.404,0.048,0.386),"c59461",WOOD)
        box((x,1.887,side*1.184),(0.102,0.166,0.067),"745138",WOOD)
        if (i*side)%5==2:
            box((x+0.329,2.679,side*1.041),(0.411,0.205,0.328),"8a6744",WOOD,r=0.027,n=1)
            box((x+0.299,2.679,side*1.042),(0.034,0.211,0.336),"463d30")


def windows():
    for i in range(8):
        x = (i-3.5)*PITCH
        p = (x,MID,SIDE)
        size = (1.184,OPENING)
        shoulders(p,size,0.108,CREAM,"Satin",n=2)
        glass(p,size,0.108,n=2)
        box((x,2.623,SIDE-0.003),(1.103,0.042,0.079),ALLOY,"Alloy")
        box((x,2.618,SIDE+0.031),(1.103,0.015,0.019),NICKEL,"Alloy")
        # Different blind positions break the repeated reflection in the upper lights.
        shade = [0.063,0.176,0.087,0.226,0.166,0.057,0.171,0.071][i]
        box((x,2.889-shade/2,SIDE-0.075),(1.117,shade,0.046),"c9a273",WOOD)
        box((x,2.896-shade,SIDE-0.055),(1.117,0.029,0.044),"724b31",WOOD)
    for i in range(-4,5):
        x = i*PITCH
        box((x,MID,SIDE-0.057),(0.181,OPENING,0.114),CREAM)
        box((x,MID,SIDE-0.125),(0.122,OPENING,0.045),"95653f",WOOD)
    rod((-5.492,2.584,0.894),(5.492,2.584,0.894),0.018,GOLD)
    box((0,2.566,1.062),(10.983,0.022,0.326),"795732",WOOD)
    crest((-1.227,1.47,SIDE+0.012),0.358)
    word("TRESTLE",(-0.31,1.473,SIDE+0.012),0.195,CREAM,2.761)
    word("B214",(1.246,1.471,SIDE+0.012),0.13,CREAM,1.746)
    for s in (-1,1):
        word("2",(s*5.082,1.488,SIDE+0.015),0.264)
        for i in range(4):
            panel((s*(4.301+i*0.117),1.465,SIDE+0.024),(0.061,0.071),CREAM)


def vestibule(label):
    # Partition separates the end vestibule from the compartment.
    box((5.482,MID,0),(0.068,OPENING,2.417),"88643e",WOOD)
    box((5.426,MID,0),(0.054,OPENING,0.816),"704d34")
    box((5.394,MID,0),(0.038,0.797,0.593),"384543")
    # Roll the same corner radius through the window belt, sill and cornice.
    with place((0,0,0),X,-Z,Y):
        box((END-0.614,0,MID),(1.228,2*SIDE,OPENING),CREAM,r=0.236,n=3)
    for side in (-1,1):
        z = side*(SIDE-0.06)
        box((5.691,MID,z),(0.313,OPENING,0.121),CREAM)
        with place((0,0,0),X*side,Y,Z*side):
            x = side*6.191
            box((x,2.004,SIDE-0.037),(0.919,1.892,0.157),"a9a89b","Alloy")
            frame((x,2.012,SIDE+0.052),(0.933,1.916),0.033,"3e3e36",r=0.039,n=1)
            panel((x,2.382,SIDE+0.046),(0.715,0.881),"273638",r=0.068,n=2)
            glass((x,2.382,SIDE+0.072),(0.708,0.865),0.089,n=2)
            box((x,2.391,SIDE+0.107),(0.039,0.787,0.054),NICKEL,"Alloy")
            box((x,1.494,SIDE+0.046),(0.037,0.848,0.031),"5b5b4f","Alloy")
            for i in range(3):
                box((x,1.246+i*0.111,SIDE+0.054),(0.775,0.029,0.042),NICKEL,"Alloy")
            box((x+0.246,1.843,SIDE+0.076),(0.176,0.044,0.07),STEEL,"Alloy")
            steps(x,SIDE+0.046)
    coupling(END,7.5)
    with place((END,0,0),-Z,Y,X):
        for x in (-0.978,0.978):
            panel((x,2.349,0.007),(0.359,0.751),"293337",r=0.053)
            frame((x,2.349,0.026),(0.399,0.79),0.044,NICKEL,"Alloy",0.059,n=2)
            revolve((x,1.564,0.006),[(0,0.111),(0.074,0.097)],STEEL,"Alloy",10)
            disk((x,1.564,0.082),0.074,"9d3028",label+"Lights",10)
        box((0,2.045,0.046),(1.392,1.986,0.163),RUBBER,r=0.093,n=2)
        box((0,2.048,0.133),(0.982,1.728,0.038),"565751",r=0.068)
        panel((0,2.357,0.157),(0.582,0.724),"233536",r=0.055)
        for i in range(4):
            frame((0,2.049,0.149+i*0.065),(1.342,1.94),0.122,
                  "464444" if i==3 else "312f2f",r=0.102,n=1,depth=0.074)
        box((0,1.073,0.185),(1.374,0.076,0.495),STEEL,"Alloy")


def build():
    with part("Body"):
        marker("Eye",(4.484,2.345,0.554))
        underframe(6.973,1.247)
        shell()
        for i in range(8):
            seating((i-3.5)*PITCH,i)
        for side in (-1,1):
            with place((0,0,0),X*side,Y,Z*side):
                windows()
                vestibule("Front" if side>0 else "Rear")
    populate(PITCH)
    bogie(5,1.746,0.382,True)
