"""Open three-bay hopper. The same GLB runs empty by hiding Load."""
from geometry import X, Y, Z, PAINT, box, loft, marker, part, place, section
from herald import lettering
from truck import couplers, load, truck


def build():
    with part("Body"):
        marker("Eye",(6.98,3.78,0.95))
        # One body batch leaves six running-gear calls and one removable load.
        couplers(15.50,finish="Enamel")
        for s in (-1,1):
            box((0,1.13,s*1.41),(14.74,0.28,0.18),"b4b4b4","Enamel")
            box((0,2.53,s*1.471),(14.22,2.52,0.09),PAINT,"Enamel")
            box((0,3.78,s*1.49),(14.37,0.12,0.20),PAINT,"Enamel")
            box((s*7.06,2.53,0),(0.10,2.52,2.93),PAINT,"Enamel")
            box((s*6.0,1.12,0),(2.58,0.23,2.84),"888587","Enamel")
            for i in range(-6,7):
                box((i*1.16,2.53,s*1.55),(0.08,2.47,0.08),PAINT,"Enamel")
            with place((s*5.86,1.24,0),X*s,Y,Z*s):
                loft([[(x,y,z) for x,y in ((-1.26,0),(1.16,2.46),(1.16,2.57),(-1.26,0.11))]
                      for z in (-1.435,1.435)],"979697","Enamel")
        for x in (-3.08,0,3.08):
            with place((x,0,0),X,-Z,Y):
                loft([section((0,0,0.33),1.02,1.78),section((0,0,1.28),3.08,2.92)],
                     "bfbebe","Enamel",False)
                box((0,0,0.32),(1.18,1.91,0.14),"989898","Enamel")
        lettering((-5.22,2.95,1.522),"3001",0.121,"141414","Enamel")
        load(0,3.65,13.90,2.86,0.49)
    truck(11/2,1.78)
