"""Streamlined 4-8-4 No. 917. The origin bisects the coupled wheelbase."""
from math import sqrt
from mathutils import Vector
from chassis import CAST
from geometry import (
    X, Y, Z, ALLOY, BLACK, GLASS, NICKEL, STEEL, box, loft, marker, panel, part,
    place, revolve, rod,
)
from herald import JET, badge, lettering, stripe
from truck import couplers, desk, lamps, truck, wheelset

DRIVERS = (2.955,0.985,-0.985,-2.955)
RADIUS = 0.889
THROW = 0.4064  # Half the 32-inch stroke
MAIN = "Driver2"


def link(name, a, b, radius=0.038):
    delta = b-a
    with part(name,a,"Body"):
        rod((0,0,0),delta,radius,NICKEL,n=5)
        marker((name,name+"End"),delta)


def motion(side, s):
    # Quartered cranks. Solve the wrist point separately on each side so that
    # both big ends describe the same 3.45 m link throughout the stroke.
    dx,dy = (THROW,0) if s==1 else (0,THROW)
    axle = Vector((DRIVERS[1],RADIUS,0))
    crank = Vector((dx,dy,s*1.12))
    eccentric = Vector((-dy*0.45,dx*0.45,s*1.33))
    marker((MAIN,"Crank"+side),crank)
    marker((MAIN,"Eccentric"+side),eccentric)
    pin = axle+crank
    wrist = Vector((pin.x+sqrt(3.45**2-dy**2),RADIUS,pin.z))
    with part("SideRod"+side,pin,"Body"):
        box((-0.985,0,-0.12*s),(5.95,0.129,0.10),ALLOY,"Alloy")
    link("MainRod"+side,pin,wrist,0.084)
    with part("Crosshead"+side,wrist,"Body"):
        box((0,0,0),(0.38,0.31,0.31),STEEL,"Alloy")
        box((0.82,0,0),(1.64,0.108,0.11),NICKEL,"Alloy")
        box((0.31,-0.11,s*0.21),(0.67,0.07,0.07),NICKEL,"Alloy")

    # Walschaerts gear in mid gear. The die sits at the fixed trunnion.
    pivot = Vector((2.61,1.58,s*1.33))
    # Intersection of a 0.42 m rocking arm and the return rod at travel zero.
    delta = axle+eccentric-pivot
    along = (delta.length_squared+0.42**2-1.64**2)/(2*delta.length)
    u = delta.normalized()
    lower = pivot+along*u+sqrt(0.42**2-along**2)*Vector((-u.y,u.x,0))
    link("EccentricRod"+side,axle+eccentric,lower)
    link("ExpansionLink"+side,pivot,lower)
    marker(("ExpansionLink"+side,"ExpansionLink"+side+"Die"),(0,0,0))
    foot = wrist+Vector((0.63,-0.11,s*0.21))
    # Intersect the radius rod with the combination lever at the valve end.
    delta = foot-pivot
    along = (delta.length_squared+2.51**2-1.02**2)/(2*delta.length)
    u = delta.normalized()
    top = pivot+along*u+sqrt(2.51**2-along**2)*Vector((-u.y,u.x,0))
    link("RadiusRod"+side,pivot,top)
    link("CombinationLever"+side,top,foot)
    box((5.93,0.94,s*1.13),(1.28,0.93,0.82),STEEL,CAST)
    box((4.49,1.14,s*1.12),(1.69,0.11,0.15),ALLOY,CAST)
    box((2.61,1.63,s*1.21),(0.15,0.38,0.31),STEEL,CAST)
    box((0,1.18,s*0.49),(9.32,0.45,0.16),BLACK,CAST)
    marker("Cock"+side,(6.14,0.48,s*1.37))


def cab():
    box((-7.36,2.29,0),(3.09,1.74,3.32),JET)
    box((-7.36,4.47,0),(3.10,0.36,3.36),JET)
    box((-7.36,4.29,0),(2.91,0.04,2.87),"d3bea1","Interior")
    box((-8.84,3.72,0),(0.13,1.20,3.31),JET)
    box((-9.12,2.45,0),(0.44,0.08,1.16),STEEL)
    for s in (-1,1):
        with place((-7.33,3.72,s*1.635),X*s,Y,Z*s):
            panel((0,0,0),(2.95,1.17),GLASS,"Glass")
        with place((-5.81,3.72,s*1.37),-Z,Y,X):
            panel((0,0,0),(0.55,1.16),GLASS,"Glass")
        for x in (-8.47,-7.51,-5.95):
            box((x,3.72,s*1.55),(0.27,1.20,0.23),JET)
    lettering((-7.04,2.92,1.67),"917",0.25,road=False)
    marker("Eye",(-6.93,3.79,1.39))
    marker("EyeTarget",(23.07,1.62,1.58))
    desk(-6.14,3.22,1.06,True)
    with part("WaterGlass",(-6.23,2.98,0.44),"Body"):
        box((0,0.27,0),(0.044,0.54,0.043),"87bab4","DialGlass")
    box((-6.23,2.87,0),(0.12,0.42,0.61),"ff752a","Firebox")
    box((-5.27,1.27,0),(1.76,0.13,1.53),"e56222","Firebox")
    marker("FireboxGlow",(-5.27,1.20,0))


def build():
    with part("FrontBogie",(DRIVERS[0],0,0)):
        pass  # Empty guide, repeated as RearBogie by the exporter.
    with part("Body"):
        couplers(19.20,offset=-0.26,drawbar="Rear")
        # Circular casing and bullet nose, low skirts and a swept pilot.
        with place((0,3.23,0),-Z,Y,X):
            revolve((0,0,0),[(-6.14,1.23),(7.14,1.23),(8.14,1.15),(8.89,0.83),
                             (9.22,0.42),(9.27,0.26)],JET,"Satin",16)
            badge((0,-0.56,9.18),0.45)
        box((0.88,4.43,0),(12.96,0.33,0.94),JET)
        box((0.93,2.21,0),(13.69,0.87,3.25),JET)
        loft([[(x,y,z) for x,y in ((6.53,0.29),(9.44,0.29),(9.18,1.51),
                                   (7.69,2.64),(6.53,2.64))]
              for z in (-1.53,1.53)],JET)
        cab()
        stripe(-0.56,2.37,1.67,16.64)
        lamps("Front",(9.28,3.23,0),(8.16,2.16,1.55))
        rod((6.44,4.47,0),(6.44,4.86,0),0.34,BLACK,"Satin",8)
        marker("Stack",(6.44,4.86,0))
        rod((-4.74,4.42,0.36),(-4.74,4.83,0.36),0.08,NICKEL,n=5)
        marker("Whistle",(-4.74,4.83,0.36))
        for i,x in enumerate(DRIVERS,1):
            with part("Driver"+str(i),(x,RADIUS,0),"Body"):
                wheelset(RADIUS,12)
                for s,dx,dy in ((1,THROW,0),(-1,0,THROW)):
                    box((dx,dy,s*0.9),(0.18,0.18,0.37),ALLOY,CAST)
                    if i==2:
                        rod((dx,dy,s*1.06),(-dy*0.45,dx*0.45,s*1.33),
                            0.058,ALLOY,CAST,5)
        motion("R",1)
        motion("L",-1)
    truck(6.36,1.80,end="Pilot",segments=8)
    truck(-5.95,1.60,0.533,end="Trailing",segments=8)
