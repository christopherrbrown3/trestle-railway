"""No. 515. Six-axle wide nose, raised cab, narrow hood and flared radiator."""
from geometry import (
    X, Y, Z, BLACK, GLASS, PAINT, STEEL, box, loft, marker, panel, part,
    place, plate, rod, section,
)
from herald import badge, lettering
from truck import couplers, desk, lamps, truck


def build():
    with part("Body"):
        couplers(22.30)
        box((0,1.35,0),(21.64,0.57,3.09),PAINT,"Enamel")
        box((0,0.77,0),(7.36,0.98,2.53),STEEL,r=0.23,n=1)
        for s in (-1,1):
            box((s*10.92,0.73,0),(0.14,1.06,2.94),BLACK)
            with place((0,0,s*1.548),X*s,Y,Z*s):
                panel((0,1.39,0),(21.62,0.122),PAINT)
            for x in (9.95,-10.0):
                for dx in (-0.40,0.40):
                    box((x+dx,0.86,s*1.38),(0.06,0.74,0.30),BLACK)
                for i in range(3):
                    box((x,0.55+i*0.31,s*1.38),(0.86,0.062,0.34),STEEL)
        # Engine room, equipment cabinet and overhanging radiator.
        box((-2.21,2.92,0),(14.80,2.61,1.94),PAINT,"Enamel")
        box((4.20,2.89,0),(2.17,2.56,2.46),PAINT,"Enamel")
        with place((-7.41,3.48,0),X,-Z,Y):
            loft([section((0,0,0),4.53,2.01),section((0,0,0.55),4.53,3.11),
                  section((0,0,0.89),4.53,3.11)],PAINT,"Enamel")
        for s in (-1,1):
            for i in range(7):
                box((-9.26+0.62*i,4.17,s*1.558),(0.55,0.26,0.016),STEEL)
        box((0.21,4.31,0),(2.18,0.26,1.72),PAINT,"Enamel")
        box((0.31,4.53,0),(0.64,0.22,0.46),STEEL)
        marker("Exhaust",(0.31,4.64,0))
        # Full-width cab and a short sloping, clipped nose below the windscreen.
        box((6.70,2.02,0),(2.94,0.80,3.10),PAINT,"Enamel")
        box((5.29,3.36,0),(0.12,1.96,3.10),PAINT,"Enamel")
        box((8.11,2.82,0),(0.12,0.83,3.10),PAINT,"Enamel")
        with place((0,0,0),X,-Z,Y):
            loft([section((6.74,0,4.28),3.28,3.13),section((6.74,0,4.65),3.28,2.42)],
                 PAINT,"Enamel")
            loft([section((8.86,0,1.61),2.33,2.95,0.41,1),
                  section((8.74,0,3.04),2.09,2.57,0.36,1)],PAINT,"Enamel")
        for s in (-1,1):
            box((6.70,2.82,s*1.49),(2.89,0.83,0.12),PAINT,"Enamel")
            with place((6.73,3.75,s*1.542),X*s,Y,Z*s):
                panel((0,0,0),(2.85,1.08),GLASS,"Glass")
                badge((0,-1.18,0.015),0.72)
            for x in (5.44,6.56,8.07):
                box((x,3.76,s*1.49),(0.16,1.13,0.136),PAINT,"Enamel")
        plate([(8.17,3.22,1.51),(8.17,3.22,-1.51),(8.06,4.31,-1.51),
               (8.06,4.31,1.51)],GLASS,"Glass")
        rod((8.17,3.22,0),(8.06,4.31,0),0.056,BLACK,"Satin")
        box((6.67,4.26,0),(2.56,0.064,2.74),"bead90","Interior")
        lettering((-1.47,2.95,0.98),"515",0.50,PAINT)
        marker("Eye",(6.82,3.76,0.89))
        marker("EyeTarget",(36.82,1.55,0.89))
        desk(7.78,3.27,0.89)
        lamps("Front",(9.93,2.44,0),(10.83,1.46,1.17))
        lamps("Rear",(-9.69,3.25,0),(-10.83,1.46,1.17))
    truck(13.21/2,2.07,0.508,3)
