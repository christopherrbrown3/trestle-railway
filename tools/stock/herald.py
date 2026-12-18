"""Original Ridge & Hollow blockout plates. Use the workshop's sign alphabet."""
from geometry import X, Y, Z, GOLD, PAINT, panel, place, plate
from instruments import GLYPHS
from lettering import word

JET = "1c1c1b"


def stripe(x, y, z, width):
    for s in (-1,1):
        with place((x,y,s*z),X*s,Y,Z*s):
            panel((0,0,0),(width,0.57),GOLD)
            panel((0,0,0.004),(width,0.50),PAINT,"Enamel")


def badge(p, size):
    """Clipped plaque with stepped mountain peaks and a river."""
    with place(p,X*size,Y*size,Z*size):
        panel((0,0,0),(1,1),JET,r=0.13,n=1)
        for x,y in ((-0.17,0.12),(0.17,0.04)):
            for j in range(3):
                panel((x,y+j*0.079,0.009),(0.38-j*0.11,0.08),GOLD)
        plate([(-0.39,-0.06,0.01),(-0.12,-0.13,0.01),(0.12,-0.064,0.01),
               (0.39,-0.12,0.01),(0.39,-0.062,0.01),(0.12,0,0.01),
               (-0.12,-0.07,0.01),(-0.39,0,0.01)],GOLD)
        word("RH",(0,-0.295,0.012),0.21,GOLD)


def lettering(p, number, height=0.23, color=GOLD, finish="Satin", road=True):
    """Two readable sides. Stroke digits use the workshop instrument grid."""
    x,y,z = p
    for s in (-1,1):
        with place((x,y,z*s),X*s,Y,Z*s):
            if road and finish=="Satin":
                word("RHRR",(-2.25*height,0,0),height,color)
            value = ("RHRR" if road and finish!="Satin" else "") + number
            k = height/6
            start = (2.1*height if road and finish=="Satin" else 0) - (3*len(value)-1)*k
            for i,c in enumerate(value):
                for stroke in GLYPHS[c].split("|"):
                    points = [(start+(6*i+int(v[0]))*k,(int(v[1])-3)*k) for v in stroke.split()]
                    for (a,b),(u,v) in zip(points,points[1:]):
                        scale = k*0.48/((u-a)**2+(v-b)**2)**0.5
                        dx,dy = (u-a)*scale,(v-b)*scale
                        plate([(a-dx-dy,b-dy+dx,0),(a-dx+dy,b-dy-dx,0),
                               (u+dx+dy,v+dy-dx,0),(u+dx-dy,v+dy+dx,0)],color,finish)
