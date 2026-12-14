"""Running gear, couplings and fabricated underframes shared across the fleet."""
from math import sin,cos,tau
from geometry import (
    X,Y,Z,ALLOY,BLACK,CREAM,GOLD,NICKEL,RUBBER,STEEL,box,disk,loft,
    part,pipe,place,revolve,rod,section,
)

CAST = "Chassis"


def wheelset(radius,small):
    """Coned steel tyres with inner flanges, a dark wheel web and exposed hubs."""
    rod((0,0,-0.94),(0,0,0.94),0.081,STEEL,CAST,8)
    for side in (1,-1):
        with place((0,0,0),X*side,Y,Z*side):
            segments = 14 if small else 20
            revolve((0,0,0),[(0.405,radius+0.024),(0.427,radius+0.024),
                             (0.445,radius),(0.561,radius),(0.576,radius-0.011),
                             (0.576,radius-0.051)],ALLOY,CAST,segments,False)
            revolve((0,0,0),[(0.405,radius-0.005),(0.554,radius-0.006)],BLACK,CAST,segments)
            revolve((0,0,0),[(0.56,radius-0.051),(0.579,radius-0.051),
                             (0.579,radius-0.082),(0.556,radius-0.097)],"645c51",CAST,segments,False)
            revolve((0,0,0),[(0.552,0.168),(0.615,0.134)],STEEL,CAST,10)
            for i in range(6):
                a = i*tau/6
                x,y = 0.199*cos(a),0.199*sin(a)
                disk((x,y,0.565),0.021,"89765b",CAST,5)
            # Wheel inspection mark. Rotation is visible even at a shallow viewing angle.
            box((0,radius-0.042,0.583),(0.022,0.078,0.009),"dcceaa",CAST)


def bogie(pivot,span,radius,small=False):
    """Model one truck, then link its meshes into the second pivot at export."""
    with part("FrontBogie",(pivot,0,0)):
        box((0,0.665,0),(1.16,0.38,0.75),BLACK,CAST)
        for side in (1,-1):
            with place((0,0,0),X*side,Y,Z*side):
                box((0,radius+0.19,0.83),(span+0.41,0.22,0.20),STEEL,CAST,r=0.067,n=1)
                box((0,radius+0.214,0.955),(span+0.35,0.046,0.055),"635f59",CAST)
                box((0,radius+0.13,0.763),(0.91,0.55,0.21),RUBBER,CAST,r=0.09,n=1)
                for s in (1,-1):
                    x = s*span*0.5
                    box((x,radius+0.035,0.87),(0.35,0.37,0.23),"484946",CAST,r=0.09,n=2)
                    revolve((x,radius,0.98),[(0,0.142),(0.052,0.14),(0.087,0.111)],
                            "65645e",CAST,8)
                    disk((x,radius,1.07),0.08,STEEL,CAST,8)
                    disk((x,radius,1.072),0.037,"ab8956",CAST,6)
                    # Spring seats, coils and trailing links
                    spring = x*0.49
                    box((spring,radius-0.108,0.913),(0.322,0.069,0.197),ALLOY,CAST)
                    rod((spring,radius-0.08,0.901),(spring,radius+0.184,0.901),0.086,BLACK,CAST,6)
                    for j in range(4 if not small else 2):
                        y = radius-0.051+j*(0.053 if not small else 0.112)
                        rod((spring,y,0.91),(spring,y+0.027,0.91),0.108,"655f58",CAST,6,False)
                    rod((x,radius-0.07,0.983),(spring,radius-0.157,0.983),0.037,STEEL,CAST)
                    rod((x+s*0.201,0.715,0.85),(x+s*0.372,0.305,0.85),0.042,"605e58",CAST)
                    box((x+s*(radius+0.031),radius,0.695),(0.111,0.264,0.144),"5e5347",CAST)
                    if not small:
                        for xx in (-0.095,0.095):
                            disk((x+xx,radius+0.161,0.991),0.018,NICKEL,CAST,6)
                        rod((x-0.29*s,0.405,0.95),(x-0.157*s,0.868,0.95),0.045,"a67546",CAST)
                        rod((x-0.242*s,0.58,0.95),(x-0.157*s,0.868,0.95),0.054,"705441",CAST)
                box((0,0.553,0.981),(0.48,0.2,0.106),"555650",CAST,r=0.046,n=1)
                for j in (-1,0,1):
                    disk((0.158*j,0.555,1.037),0.031,"98886f",CAST,6)
                rod((0.89,0.294,0.896),(-0.89,0.294,0.896),0.023,"85725e",CAST)
    for name,s in (("FrontAxleA",1),("FrontAxleB",-1)):
        with part(name,(s*span*0.5,radius,0),"FrontBogie"):
            wheelset(radius,small)


def underframe(length,width):
    """Length to the buffer beam, half width at the sill."""
    with place((0,0,0),X,-Z,Y):
        loft([section((0,0,0.865),2*length-0.045,2*width-0.134,0.269),
              section((0,0,0.924),2*length,2*width,0.298),
              section((0,0,1.113),2*length,2*width,0.298)],"393938")
        box((0,0,1.09),(2*length+0.018,2*width+0.021,0.053),"5d5145","Alloy",0.3)
    for s in (1,-1):
        with place((0,0,0),s*X,Y,s*Z):
            box((0,0.601,0.645),(2.37,0.516,0.735),BLACK,r=0.072,n=1)
            for j in (-1,0,1):
                box((j*0.769,0.609,1.031),(0.734,0.437,0.06),"484743",r=0.024,n=1)
                box((j*0.769,0.679,1.076),(0.253,0.043,0.061),ALLOY,"Alloy")
                if j==0:
                    box((j*0.769,0.538,1.067),(0.137,0.069,0.022),"ac8352","Alloy")
            for i in (-1,1):
                x = i*1.522
                rod((x-0.283,0.604,0.768),(x+0.283,0.604,0.768),0.19,"494540","Alloy",9)
                for dx in (-0.18,0.18):
                    rod((x+dx,0.604,0.768),(x+dx+0.042,0.604,0.768),0.202,ALLOY,"Alloy",9,False)
            pipe([(-1.77,0.696,0.937),(-1.35,0.696,1.083),(-1.253,0.829,1.112),
                  (1.519,0.829,1.112),(1.691,0.67,0.91)],0.023,"8d6244")


def coupling(nose,end,snowplow=False):
    """Face the end of the vehicle. Z runs from the headstock out to the coupling face."""
    with place((nose,0,0),-Z,Y,X):
        ext = end-nose
        if snowplow:
            for side in (-1,1):
                # Swept snowplough under the central buffer with a replaceable cutting edge.
                ex = X*0.975-Z*(side*0.222)
                ez = Z*0.975+X*(side*0.222)
                with place((0,0,0.266),ex,Y,ez):
                    box((side*0.601,0.406,0),(1.206,0.444,0.076),"444542",r=0.029,n=1)
                    box((side*0.602,0.187,0.03),(1.224,0.079,0.087),ALLOY,"Alloy")
                    for i in range(5):
                        disk((side*(0.19+0.224*i),0.193,0.075),0.017,"4e4944","Alloy",6)
                    box((side*0.796,0.386,0.045),(0.041,0.315,0.079),STEEL)
        box((0,0.853,-0.014),(1.94,0.237,0.172),STEEL,r=0.045,n=1)
        box((0,0.775,0.061),(0.61,0.44,0.188),BLACK,r=0.042,n=1)
        revolve((0,0.78,0),[(0.127,0.17),(0.198,0.165),(ext-0.074,0.128)],"625e55","Alloy",10)
        box((0,0.78,ext-0.067),(0.563,0.295,0.134),"393836","Alloy",r=0.069,n=2,bevel=0.018)
        box((0,0.78,ext-0.008),(0.245,0.121,0.018),RUBBER,"Alloy",r=0.04,n=1)
        for side in (-1,1):
            box((side*0.749,0.922,0.068),(0.168,0.118,0.233),"6d675c","Alloy")
            pipe([(side*0.735,0.923,0.169),(side*0.674,0.692,0.255),
                  (side*0.591,0.41,0.265),(side*0.466,0.383,0.278),
                  (side*0.395,0.48,0.292),(side*0.393,0.739,0.302)],0.034,RUBBER,"Satin")
            rod((side*0.732,0.93,0.177),(side*0.706,0.825,0.211),0.049,GOLD)
            box((side*0.805,0.968,0.193),(0.166,0.032,0.032),"ac2718" if side==1 else CREAM)
            rod((side*0.392,0.64,0.304),(side*0.392,0.744,0.304),0.05,"897855")
            if snowplow:
                pipe([(side*0.485,0.918,0.115),(side*0.436,0.774,0.179),
                      (side*0.412,0.554,0.212),(side*0.26,0.51,0.228),
                      (side*0.22,0.612,0.282)],0.028,"77573e")


def steps(x,z,rail=True):
    for h in (0.421,0.658,0.894):
        box((x,h,z-0.044),(0.721,0.065,0.243),STEEL,"Alloy")
        box((x,h+0.028,z+0.074),(0.724,0.033,0.033),NICKEL,"Alloy")
    for side in (-1,1):
        box((x+side*0.336,0.744,z-0.105),(0.049,0.691,0.152),"413e38")
        if rail:
            xx = x+side*0.439
            pipe([(xx,1.219,z),(xx,1.255,z+0.098),(xx,1.317,z+0.114),
                  (xx,2.167,z+0.114),(xx,2.207,z+0.089),(xx,2.22,z)],
                 0.021,"e2d8c5","Alloy",7)
