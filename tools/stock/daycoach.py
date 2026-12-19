"""85-foot lightweights with vestibules, a low arch roof and two seating groups."""
from geometry import (
    X, Y, Z, BLACK, CREAM, GLASS, GOLD, PAINT, STEEL, box, loft, marker, panel,
    part, place, plate,
)
from herald import JET, lettering
from truck import couplers, truck


def shell(stations, bottom, top, roof=False):
    """Longitudinal loft from (x, half-width) stations, including the round tail."""
    profile = [(bottom,-1),(top,-1),(top,1),(bottom,1)]
    if roof:
        profile = [(bottom,-1),(bottom+0.13,-0.98),(top-0.083,-0.77),
                   (top,-0.39),(top,0.39),(top-0.083,0.77),
                   (bottom+0.13,0.98),(bottom,1)]
    loft([[(x,y,z*w) for y,z in profile] for x,w in stations],
         JET if roof else PAINT,"Satin" if roof else "Enamel")


def saloon(stations, number, round_end=False):
    back,front = stations[0][0],stations[-1][0]
    mid,length = (back+front)/2,front-back
    couplers(25.90)
    marker("Eye",(1.15,2.55,0.97))
    shell(stations,1.12,2.17)
    shell(stations,3.13,3.61)
    shell(stations,3.61,4.09,True)
    box((0,0.84,0),(13.57,0.68,2.42),BLACK)
    box((mid,3.18,0),(length-1.75,0.08,2.35),CREAM,"Interior")
    box((mid,3.126,0),(length-0.45,0.04,0.45),CREAM,"CeilingLights")
    for s in (-1,1):
        for (a,w),(b,v) in zip(stations,stations[1:]):
            # Stop the continuous glazing at each vestibule.
            if not round_end:
                a = max(a,-10.865)
            b = min(b,10.865)
            points = [(a,2.17,s*w),(b,2.17,s*v),(b,3.13,s*v),(a,3.13,s*w)]
            plate(points if s>0 else points[::-1],GLASS,"Glass")
            box((a,2.65,s*(w-0.032)),(0.094,0.97,0.09),PAINT,"Enamel")
        with place((0,0,s*1.512),X*s,Y,Z*s):
            for y in (2.08,3.51):
                panel((0,y,0),(21.64,0.043),GOLD)
        for i in range(-6,7):
            box((i*1.64,2.65,s*1.45),(0.194,0.98,0.14),PAINT,"Enamel")
            box((i*1.64-0.69,2.22,s*0.90),(0.16,0.80,0.84),"794735","Interior")
    lettering((0,3.33,1.516),number,0.21)
    for group,s in (("PassengersA",1),("PassengersB",-1)):
        with part(group,parent="Body"):
            for i in (-5,-2,0,2,4):
                x,z = i*1.64+0.56*s,0.99*s*(-1)**i
                box((x,2.36,z),(0.32,0.50,0.45),STEEL,"Interior")
                box((x,2.72,z),(0.21,0.24,0.20),"c08f70","Interior")


def vestibule(s):
    with place((0,0,0),X*s,Y,Z*s):
        box((11.68,2.65,0),(1.63,0.96,3.02),PAINT,"Enamel")
        box((12.57,2.29,0),(0.29,2.31,1.33),BLACK)
        box((12.73,2.35,0),(0.05,2.01,1.12),STEEL)
        for side in (-1,1):
            with place((11.72,2.46,side*1.515),X*side,Y,Z*side):
                panel((0,0,0),(0.95,2.05),BLACK)
                panel((0,0.015,0.003),(0.87,1.93),PAINT,"Enamel")
                panel((0,0.24,0.006),(0.61,0.69),STEEL)
                panel((0,0.24,0.009),(0.61,0.69),GLASS,"Glass")


def build():
    with part("Body"):
        saloon([(-12.5,1.51),(12.5,1.51)],"1501")
        vestibule(1)
        vestibule(-1)
    truck(18.10/2,2.74)
