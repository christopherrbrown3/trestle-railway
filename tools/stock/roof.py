"""Rolled roof sheets, porcelain switchgear and riveted current collectors."""
from geometry import (
    X,Y,Z,ALLOY,BLACK,GOLD,NICKEL,SLATE,STEEL,box,disk,loft,pipe,place,revolve,rod,
)

PAN = "993728"
COPPER = "a16b43"


def barrel(half,width,y,rise):
    # Cross-section of a pressed roof. The ends roll down over the cab.
    profile = [(1.0,0),(0.977,0.367),(0.906,0.669),(0.761,0.872),
               (0.553,0.97),(0.341,1.0),(0,1.012)]
    profile += [(-x,t) for x,t in reversed(profile[:-1])]
    with place((0,y,0),-Z,Y,X):
        def ring(x,k):
            return [(a*width*k,b*rise*k,x) for a,b in profile]
        loft([ring(-half,0.803),ring(-half+0.143,0.976),ring(-half+0.314,1.0),
              ring(half-0.314,1.0),ring(half-0.143,0.976),ring(half,0.803)],
             "818787","Alloy")
        for sign in (1,-1):
            x = sign*(width-0.013)
            box((x,0.051,0),(0.058,0.098,2*half-0.192),"6d7070","Alloy")
        for i in range(-int(half)+1,int(half)):
            if i==0:
                continue
            x = i*1.074
            loft([ring(x-0.017,1.012),ring(x+0.017,1.012)],"666b69","Alloy",False)


def porcelain(x,y,z,h=0.216):
    with place((x,y,z),X,-Z,Y):
        revolve((0,0,0),[(0,0.079),(0.021,0.079),(0.028,0.046),(h-0.012,0.049),
                         (h,0.07)],"6c4031","Alloy",7)
        for i in range(3):
            a = (i+0.91)*h/4
            revolve((0,0,0),[(a,0.082),(a+0.031,0.048)],"9a543b","Alloy",7,False)


def collector(raised):
    # Paired diamond frames. The horn tips slope down clear of the contact wire.
    height = 4.881 if raised else 4.358
    base = 4.057
    middle = (base+height)/2
    extent = 0.974 if raised else 1.047
    for side in (-1,1):
        z = side*0.353
        for sign in (-1,1):
            x = sign*0.635
            porcelain(x,3.808,z,0.188)
            box((x,4.012,0),(0.088,0.057,1.027),"6c5341","Alloy")
        box((0,4.021,z),(1.907,0.091,0.061),STEEL,"Alloy")
        for sign in (-1,1):
            x = sign*extent
            rod((sign*0.057,base,z),(x,middle,z),0.043,PAN)
            rod((x,middle,z),(sign*0.064,height,z*0.61),0.032,PAN)
            rod((x,middle,z-0.052),(x,middle,z+0.052),0.069,ALLOY,n=8)
            rod((x,middle,z*1.156),(x,middle,z*1.208),0.041,GOLD,n=8)
            rod((x*0.347,base+0.015,z-0.081),(x*0.866,base+0.015,z-0.081),
                0.036,SLATE)
        rod((-0.167,base,0.332*side),(0.167,base,-0.332*side),0.022,PAN)
    for sign in (-1,1):
        rod((sign*0.066,base,-0.411),(sign*0.066,base,0.411),0.045,PAN)
        rod((sign*extent,middle,-0.382),(sign*extent,middle,0.382),0.028,PAN)
        rod((0.066*sign,height,-0.388),(0.066*sign,height,0.388),0.024,ALLOY)
        for side in (-1,1):
            rod((sign*extent*0.869,middle+(height-middle)*0.119,side*0.336),
                (sign*0.162,height-(height-middle)*0.114,-side*0.231),0.014,PAN)
            rod((sign*0.064,height,side*0.244),(sign*0.132,height+0.071,side*0.408),
                0.026,ALLOY)
            rod((sign*0.617,base+(middle-base)*0.621,side*0.353),
                (sign*0.073,base,-side*0.353),0.018,PAN)
        xx = sign*0.141
        pipe([(xx,height-0.084,-0.874),(xx,height+0.021,-0.721),
              (xx,height+0.078,-0.607),(xx,height+0.078,0.607),
              (xx,height+0.021,0.721),(xx,height-0.084,0.874)],0.024,"615b54")
        box((xx,height+0.103,0),(0.081,0.032,1.248),"403e38","Alloy")


def machinery():
    barrel(5.293,1.306,3.43,0.354)
    for side in (-1,1):
        with place((0,0,0),X*side,Y,Z*side):
            with place((3.196,0,0)):
                box((0,3.78,0),(2.382,0.059,1.051),"646b6b","Alloy")
                collector(side==1)
            # Louvered air inlets and the circuit breaker.
            box((0.969,3.862,0),(1.381,0.205,0.951),"616763","Alloy",r=0.048,n=1)
            box((0.969,3.957,0),(1.451,0.074,1.006),"85887f","Alloy",r=0.032,n=1)
            for i in range(10):
                x = 0.383+i*0.129
                box((x,3.882,0.477),(0.056,0.095,0.067),BLACK)
                box((x,4.005,0),(0.027,0.034,0.933),"6a695f","Alloy")
            # Twin high-voltage runs along the shoulders.
            for x in (-3.594,-1.753,0.039,1.689,3.574):
                porcelain(x,3.742,0.796)
            pipe([(-3.808,4.036,0.362),(-3.581,3.987,0.796),
                  (3.576,3.987,0.796),(3.731,4.044,0.387)],0.026,COPPER)
            box((0,3.677,1.049),(8.733,0.052,0.215),"4b4f4b","Alloy")
            for i in range(3):
                z = 0.966+i*0.078
                box((0,3.711,z),(8.732,0.033,0.048),"93816c","Alloy")
            # Compact warning horns above each driving position.
            for i in range(2):
                x,z = 4.584,0.408+0.219*i
                with place((x,3.875,z),-Z,Y,X):
                    revolve((0,0,0),[(0,0.041),(0.296,0.049),(0.374,0.093)],
                            NICKEL,"Alloy",9)
                    disk((0,0,0.376),0.077,BLACK,"Satin",9)
                box((x+0.079,3.806,z),(0.075,0.166,0.072),SLATE,"Alloy")
    porcelain(0,3.779,-0.248,0.354)
    porcelain(0,3.779,0.248,0.354)
    rod((0,4.137,-0.26),(0,4.137,0.26),0.035,COPPER)
