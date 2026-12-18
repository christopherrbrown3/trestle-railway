"""No. 917's six-axle tender. The drawbar pin is the front length datum."""
from geometry import X, Y, Z, BLACK, box, loft, marker, part, place, section
from herald import JET, lettering, stripe
from truck import couplers, lamps, load, truck


def build():
    with part("Body"):
        marker("Eye",(5.93,3.97,1.17))
        couplers(14.07,drawbar="Front")
        box((0,1.125,0),(13.18,0.31,3.26),BLACK)
        box((0,2.39,0),(13.10,2.26,3.24),JET)
        stripe(0,2.43,1.625,13.10)
        lettering((0,2.43,1.636),"917",0.30)
        # The front half flares up into the bunker and slopes down to the tank.
        for s in (-1,1):
            loft([[(x,y,s*1.50+d) for x,y in ((-2.47,3.51),(6.42,3.51),
                                              (6.42,4.41),(-1.12,4.41))]
                  for d in (-0.085,0.085)],JET)
        box((6.35,3.95,0),(0.14,0.90,2.95),JET)
        box((-4.22,3.61,0),(2.87,0.18,1.21),BLACK)
        lamps("Rear",(-6.56,3.12,0),(-6.56,2.62,1.39))
        load(2.47,3.51,7.60,2.83,1.08)
    truck(8.30/2,1.60,count=3)
