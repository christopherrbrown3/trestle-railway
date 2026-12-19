"""Laurel Gap, No. 1590. Original round-end lounge for the Ridge & Hollow.

Reference for the curved end, rear door, shades and outboard marker lanterns:
https://morningsunbooks.com/products/observation-car-color-portfolio-volume-4-n-w-ri-ebook
"""
from math import cos, pi, sin
from geometry import (
    X, Y, Z, NICKEL, PAINT, box, disk, marker, panel, part,
    place, revolve, rod, surface,
)
from northern_parts import (
    BRASS, EDGE, GOLD, IRON, JET, SEAM, baluster, bolt, lod, rail, sign,
)
from daycoach import (
    UV, HEAD, SILL, SIDE, LINING, IVORY, PITCH, ROUND, OAK, WOOD, cabin,
    chair, drawgear, end_door, equipment, finish, glazing, nameboard, occupant,
    plaque, shade, shell, windows,
)


def lounge():
    """Club chairs, maple drinks tables and pleated reading lamps in the tail."""
    for i in range(-2,6):
        x = i*PITCH
        for s in (-1,1):
            for d in (-1,1):
                chair(x-d*.537,s*.869,d,True)
            if lod.full or i<=0:
                box((x,2.009,s*1.061),(.502,.064,.592),OAK,LINING,
                    r=.028 if lod.full else 0,n=2)
                box((x,1.685,s*1.061),(.136,.656,.146),WOOD,LINING)
                if lod.full:
                    with place((x,2.043,s*1.1),X,-Z,Y):
                        for k in (-1,1):
                            disk((.124*k,0,0),.078,IVORY,LINING,12)
                            revolve((.124*k,0,.001),[(0,.039),(.073,.049)],IVORY,LINING,10)
    for j in range(3):
        x = -6.055-j*1.917
        for s in (-1,1):
            chair(x+s*.198,s*.967,-s,True)
            with place((x-s*.423,0,s*1.031),X,-Z,Y):
                revolve((0,0,0),[(1.328,.194),(1.38,.119),(1.938,.068),(1.988,.253)],
                        WOOD,LINING,lod(16,4,4))
                revolve((0,0,1.973),[(0,.294),(.059,.294)],OAK,LINING,lod(20,6,4))
                revolve((0,0,2.023),[(0,.094),(.031,.094),(.059,.019),(.246,.014)],
                        BRASS,LINING,lod(12,4,4))
                n = lod(32,8,4)
                rings = []
                for r,h in ((.184,2.252),(.115,2.465)):
                    rings.extend([((r+.008*(k%2))*cos(2*pi*k/n),(r+.008*(k%2))*sin(2*pi*k/n),h)
                                  for k in range(n)])
                surface(rings,[(i,(i+1)%n,n+(i+1)%n,n+i) for i in range(n)],"ffd789","CeilingLights")
                if lod.full:
                    for y,r in ((2.244,.19),(2.456,.124)):
                        revolve((0,0,y),[(0,r),(.015,r)],BRASS,LINING,20)
    # Wrap a curved banquette inside the panoramic windows.
    for i in range(7):
        a = (i-3)*pi/8
        with place((ROUND-1.14*cos(a),0,1.14*sin(a)),-Z*cos(a)-X*sin(a),Y,X*cos(a)-Z*sin(a)):
            box((0,1.608,.21),(.494,.524,.524),WOOD,LINING)
            box((0,1.831,.21),(.478,.156,.521),"984034",LINING,r=lod(.039,0,0),n=1)
            box((0,2.066,0),(.478,.493,.15),"984034",LINING,r=lod(.056,0,0),n=1)
            if lod.full:
                box((0,2.291,0),(.482,.037,.163),OAK,LINING)
                for u in (-.147,0,.147):
                    disk((u,2.114,.077),.012,BRASS,LINING,7)
    for index,group in enumerate(("PassengersA","PassengersB")):
        with part(group,parent="Body"):
            for j,i in enumerate(((-2,-1,0,1,3,4),(-2,0,1,2,4,5))[index]):
                s = (-1,1)[(index+j)%2]
                d = (-1,1,1,-1,1,-1)[j]
                occupant(i*PITCH-d*.537,s*.869,d,(j+index)%5,j%3==0)
            for j in range(3):
                s = (1,-1)[(j+index)%2]
                occupant(-6.055-j*1.917+s*.198,s*.967,-s,(j+index+1)%5,j==1)


def rear_lantern(label, p, r):
    marker("RearLamp"+label,p)
    with place(p,Z,Y,-X):
        n = lod(20,10,6)
        if lod.near:
            revolve((0,0,0),[(-.19,r*.81),(-.135,r*1.25),(-.03,r*1.25),(-.019,r)],
                    IRON,"Alloy",n)
            revolve((0,0,0),[(-.041,r*1.22),(-.027,r*1.29),(-.006,r*1.13),(-.004,r*.93)],
                    BRASS,"Alloy",n,False)
        else:
            revolve((0,0,0),[(-.19,r*1.2),(-.019,r*1.2)],EDGE,"Alloy",n)
        disk((0,0,0),r,"b42f20","RearLights",n)
        if lod.full:
            disk((-.018,.015,.001),r*.49,"de5839","RearLights",n)
            for s in (-1,1):
                bolt(s*r*1.155,0,-.016,.009,GOLD)


def tail():
    # Five planar lights on chords, set into a semicircular sill. The centre
    # one belongs to the rear door. The 113 mm sill return covers each chord.
    for i in range(-2,3):
        a = i*pi/5
        normal = -X*cos(a)+Z*sin(a)
        right = X*sin(a)+Z*cos(a)
        with place(X*ROUND+normal*(SIDE*cos(pi/10)),right,Y,normal):
            half = SIDE*sin(pi/10)
            w = .521 if not i else .682
            middle = (HEAD+SILL)/2
            for k in (-1,1):
                width = half-w/2
                box((k*(w+width)/2,middle,-.051),(width,HEAD-SILL,.103),PAINT,"Enamel")
                if lod.near and i:
                    for j in range(lod(4,1,0)):
                        u = k*(w/2-.074+j*.02)
                        box((u,middle,-.082-.016*(j%2)),(.046,HEAD-SILL,.022),
                            "deaf69" if j%2 else IVORY,LINING)
            glazing(0,w,middle,HEAD-SILL,0,.078)
            if i:
                shade(0,w,0,i+3)
            else:
                rail((-.363,2.485,.058),(.363,2.485,.058),.02,NICKEL)
                for k in (-1,1):
                    rail((k*.363,2.485,-.003),(k*.363,2.485,.064),.027,EDGE)
                    if lod.near:
                        box((k*.377,2.551,.003),(.025,.953,.016),BRASS,"Alloy")
                if lod.near:
                    box((-.347,2.18,.03),(.135,.031,.044),NICKEL)
    # A clipped lightbox with a cast bezel, black face and backlit gold herald.
    with place((ROUND-SIDE,1.665,0),Z,Y,-X):
        box((0,0,-.004),(.802,.808,.174),IRON,r=.111,n=1)
        box((0,0,.081),(.761,.762,.049),BRASS,"Alloy",r=.098,n=1)
        panel((0,0,.107),(.713,.713),SEAM,r=.084,n=1)
        if lod.near:
            plaque((0,0,.111),(.659,.659),"crest")
            if lod.full:
                for x in (-.324,.324):
                    for y in (-.257,.257):
                        bolt(x,y,.107,.016,EDGE)
        else:
            sign("R&H",(0,0,.117),.17,GOLD,2,1.15,"CeilingLights")
        for s in (-1,1):
            box((s*.233,-.436,-.015),(.057,.089,.172),IRON)
    rear_lantern("T",(-12.631,3.251,0),.088)
    for k in (-1,1):
        rear_lantern("R" if k>0 else "L",(-12.051,3.069,k*1.241),.086)
        with place((-11.919,3.074,k*1.241),X,-Z,Y):
            n = lod(20,8,5)
            revolve((0,0,0),[(-.184,.123),(-.125,.135),(-.097,.092),(.105,.092),
                              (.133,.13),(.166,.07)],BRASS,"Alloy",n)
            if lod.near:
                revolve((0,0,0),[(.166,.079),(.187,.079),(.206,.032)],IRON,"Alloy",lod(12,6,4))
                rod((.018,k*.037,-.16),(.138,k*.123,-.16),.025,IRON)
        if lod.near:
            with place((ROUND,0,0),k*X,Y,k*Z):
                baluster([(-.39*k,1.301,1.395),(-.391*k,1.301,1.474),
                          (-.737*k,1.301,1.323),(-.727*k,1.301,1.243)],.018,EDGE)


def build():
    UV.clear()
    with part("Body"):
        marker("Eye",(1.15,2.55,.97))
        shell(ROUND)
        drawgear()
        equipment()
        bays = [(-9.913+i*1.917,1.568) for i in range(3)]
        bays += [(i*PITCH,1.417) for i in range(-2,6)]
        for s in (-1,1):
            with place((0,0,0),s*X,Y,s*Z):
                windows(ROUND,bays,s)
                if lod.near:
                    for x,name,size in ((0,"LAUREL GAP",(2.748,.348)),
                                        (s*9.325,"1590",(.823,.262))):
                        nameboard((x,1.657,SIDE+.001),size)
                        plaque((x,1.657,SIDE+.003),size,name)
                else:
                    panel((0,1.656,SIDE+.011),(2.673,.212),JET)
                    panel((0,1.656,SIDE+.015),(2.127,.048),GOLD,"Alloy")
        end_door(1)
        tail()
        if lod.near:
            cabin(ROUND)
            lounge()
        else:
            for group in ("PassengersA","PassengersB"):
                with part(group,parent="Body"):
                    pass
    finish()
