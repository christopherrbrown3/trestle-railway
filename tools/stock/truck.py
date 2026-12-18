"""Ridge & Hollow standard-gauge running gear, end fittings and cab pivots."""
from chassis import CAST
from geometry import (
    X, Y, Z, ALLOY, BLACK, CREAM, NICKEL, STEEL, box, disk, local_part,
    loft, marker, panel, part, place, revolve, rod, section,
)

HALF_GAUGE = 1.435/2


def wheelset(radius, segments=12):
    rod((0,0,-0.99),(0,0,0.99),0.09,STEEL,CAST,6)
    for s in (-1,1):
        with place((0,0,0),X*s,Y,Z*s):
            revolve((0,0,0),[(0.620,radius+0.024),(0.642,radius+0.024),
                             (HALF_GAUGE-0.057,radius),(HALF_GAUGE+0.057,radius)],
                    ALLOY,CAST,segments)
            disk((0,0,0.776),radius*0.88,STEEL,CAST,segments)


def truck(pivot, spacing, radius=0.457, count=2, end="Front", segments=12):
    # The exporter instances FrontBogie at the rear. Steam trucks are independent.
    name = end+("Bogie" if end=="Front" else "Truck")
    span = (count-1)*spacing
    with part(name,(pivot,0,0)):
        top = {"Pilot":1.80, "Trailing":1.46}.get(end,1.14)
        # A six-wheel truck straddles its middle axle.
        for x in ((-0.89,0.89) if count==3 else (0,)):
            box((x,(radius+top)/2,0),(0.57,top-radius,1.98),BLACK,CAST)
        for s in (-1,1):
            box((0,radius+0.14,s*1.02),(span+0.46,0.26,0.23),STEEL,CAST)
    for i in range(count):
        x = span/2-i*spacing
        with part(end+"Axle"+"ABC"[i],(x,radius,0),name):
            wheelset(radius,segments)
            for s in (-1,1):
                with place((0,0,s*1.14),X*s,Y,Z*s):
                    disk((0,0,0),0.143,"726859",CAST,8)


def couplers(length, offset=0, finish="Satin", drawbar=None):
    for s,end in ((1,"Front"),(-1,"Rear")):
        x = s*length/2-offset
        marker(end+"Coupler",(x,0.876,0))
        with place((x,0.876,0),s*X,Y,s*Z):
            box((-0.44,0,0),(0.72,0.17,0.18),STEEL,finish)
            box((-0.71,0.16,0),(0.39,0.41,0.45),BLACK,finish)
            if end==drawbar:
                box((-0.08,0,0),(0.16,0.12,0.26),BLACK,finish)
            else:
                box((-0.115,0,-0.056),(0.23,0.26,0.21),"695746",finish)
                box((-0.128,0,0.112),(0.174,0.21,0.13),STEEL,finish)


def lamps(end, centre, pair):
    s = 1 if end=="Front" else -1
    x,y,z = pair
    for label,p in (("T",centre),("R",pair),("L",(x,y,-z))):
        marker(end+"Lamp"+label,p)
        with place(p,-s*Z,Y,s*X):
            disk((0,0,0),0.143 if label=="T" else 0.083,CREAM,end+"Lights",10)


def desk(x,y,z,steam=False):
    """Face the engineer looking along +X. Needles turn in the local XY plane."""
    names = ["Speedometer","BrakeGauge","AirGauge"]
    if steam:
        names.append("BoilerGauge")
    with place((x,y,z),Z,Y,-X):
        box((0,-0.12,-0.08),(1.06,0.51,0.16),STEEL)
        for i,name in enumerate(names):
            u = (i-(len(names)-1)/2)*0.235
            disk((u,0,0.003),0.10,CREAM,"Instruments",12)
            if name=="BoilerGauge":
                panel((u+0.073,0.032,0.005),(0.023,0.012),"c93622","Instruments")
            with local_part(name,(u,0,0.009),"Body"):
                panel((0,0.036,0),(0.009,0.082),BLACK,"Instruments")
            disk((u,0,0.015),0.10,NICKEL,"DialGlass",12)
    for i,name in enumerate(["Throttle","Reverser","BrakeValve"] if steam else ["Throttle"]):
        with part(name,(x-0.09,y-0.26,z-0.29+i*0.29),"Body"):
            box((0,0.095,0),(0.035,0.19,0.036),NICKEL,"Alloy")


def load(x, y, length, width, rise):
    with part("Load",parent="Body"):
        with place((x,y,0),X,-Z,Y):
            loft([section((0,0,0),length,width),section((0,0,rise*0.55),length*0.93,width*0.84),
                  section((0,0,rise),length*0.66,width*0.25)],"252428","Coal")
