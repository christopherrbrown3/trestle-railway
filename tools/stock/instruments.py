"""Analogue instruments, brass-edged Bakelite toggles and engraved legends."""
from math import sin,cos,pi
from geometry import (
    X,Y,Z,ALLOY,BLACK,GOLD,NICKEL,RUBBER,STEEL,box,disk,frame,
    local_part,panel,place,plate,revolve,rod,
)

DIAL = "Instruments"
AGES = "ddcc9e"
# Strokes for the middle level. A phone at reduced resolution drops anything thinner.
BOLD = 1.7
# Original fine line engraving. Coordinates on a 4 x 6 drafting grid.
GLYPHS = {
    "0":"10 30 41 45 36 16 05 01 10",
    "1":"05 26 20|00 40",
    "2":"05 16 36 45 44 00 40",
    "3":"05 16 36 45 44 33 13|33 42 41 30 10 01",
    "4":"36 02 42|36 30",
    "5":"46 06 03 33 42 41 30 00",
    "6":"46 16 05 01 10 30 41 42 33 03",
    "7":"06 46 10",
    "8":"13 04 05 16 36 45 44 33 13 02 01 10 30 41 42 33",
    "9":"00 30 41 45 36 16 05 04 13 43",
    "/":"00 46",
    "k":"06 00|44 02|22 40",
    "m":"00 04 14 23 20|23 34 44 40",
    "h":"06 00|04 34 43 40",
    "b":"06 00 30 41 43 34 04",
    "a":"04 34 43 40 10 01 12 42",
    "r":"00 04|03 24 44",
    "A":"00 16 36 40|12 32",
    "B":"00 06 36 45 44 33 03|33 42 41 30 00",
    "D":"00 06 26 45 41 20 00",
    "E":"46 06 00 40|03 33",
    "F":"00 06 46|03 33",
    "H":"00 06|03 43|46 40",
    "I":"06 46|26 20|00 40",
    "K":"06 00|46 02|13 40",
    "L":"06 00 40",
    "M":"00 06 23 46 40",
    "N":"00 06 40 46",
    "O":"10 30 41 45 36 16 05 01 10",
    "P":"00 06 36 45 44 33 03",
    "R":"00 06 36 45 44 33 03|23 40",
    "S":"45 36 16 05 04 13 33 42 41 30 10 01",
    "T":"06 46|26 20",
    "U":"06 01 10 30 41 46",
    "V":"06 20 46",
}


def legend(text,x,y,z,h,color=AGES,weight=1):
    k = h/6
    x0 = x-(3.16*len(text)-1.16)*k
    for j,c in enumerate(text):
        for line in GLYPHS[c].split("|"):
            points = [(x0+k*(6.32*j+int(v[0])),y+k*(int(v[1])-3)) for v in line.split()]
            for (a,b),(u,v) in zip(points,points[1:]):
                w = k*0.431*weight/((u-a)**2+(v-b)**2)**0.5
                dx,dy = (u-a)*w,(v-b)*w
                plate([(a-dx+dy,b-dy-dx,z),(u+dx+dy,v+dy-dx,z),
                       (u+dx-dy,v+dy+dx,z),(a-dx-dy,b-dy+dx,z)],color,DIAL)


def numeral(text,a,h,reach,z,color=AGES):
    """A bold figure of height h at angle a, as far out as its width allows inside `reach`."""
    w = (6.32*len(text)-2.32)*h/6
    out = reach-(abs(sin(a))*w+abs(cos(a))*h)/2
    legend(text,-sin(a)*out,cos(a)*out,z,h,color,BOLD)


def screw(x,y,z,r=0.007):
    disk((x,y,z),r,NICKEL,"Alloy",8)
    a = 11*x-37*y
    with place((x,y,z+0.0004),X*cos(a)+Y*sin(a),Y*cos(a)-X*sin(a),Z):
        panel((0,0,0),(r*1.52,r*0.29),"46423d")


def needle(r):
    # Zero lies at seven and a half o'clock. The speed indicator rotates around local Z.
    plate([(-r*0.047,-r*0.19,0),(r*0.047,-r*0.19,0),
           (r*0.016,r*0.826,0),(-r*0.016,r*0.826,0)],"e97437",DIAL)


def gauge(x,y,r,speedometer=False,front=False,brake=False):
    n = 40 if speedometer and front else 26
    with place((x,y,0)):
        # Turned outer ring and recessed shadowed inner lip.
        revolve((0,0,0),[(-0.013,r*1.082),(0.007,r*1.081),(0.012,r*1.031),
                         (0.016,r*1.003),(0.016,r*0.954),(0.011,r*0.917),
                         (0.005,r*0.913)],"aaa48e","Alloy",n,False)
        disk((0,0,0.003),r*0.928,"202728","Satin",n)
        revolve((0,0,0),[(0.004,r*0.906),(0.005,r*0.891)],"6d5b42","Alloy",n,False)
        count = 45 if speedometer else 30
        for i in range(count+1):
            a = (0.75-1.5*i/count)*pi
            with place((0,0,0),X*cos(a)+Y*sin(a),Y*cos(a)-X*sin(a),Z):
                major = i%5==0
                length = r*(0.127 if major else 0.059)
                panel((0,r*0.862-length*0.5,0.004),(r*(0.031 if major else 0.019),length),
                      AGES if i<count*0.86 else "cc5b2f",DIAL)
            if i%5==0 and front:
                legend(str(i*2 if speedometer else i//5),
                       -sin(a)*r*0.585,cos(a)*r*0.585,0.005,r*(0.113 if speedometer else 0.146))
        if front:
            legend("km/h" if speedometer else "bar",0,-r*0.331,0.005,r*0.129)
            if speedometer:
                # Odometer window recessed just below the hand's pivot.
                panel((0,-r*0.611,0.004),(r*0.744,r*0.189),RUBBER)
                frame((0,-r*0.611,0.005),(r*0.744,r*0.189),r*0.014,ALLOY,"Alloy",r=0)
                legend("10614",0,-r*0.611,0.006,r*0.103)
        if front:
            name = "Speedometer" if speedometer else "BrakeGauge" if brake else "AirGauge"
            with local_part(name,(0,0,0.008),"Body"):
                needle(r)
        else:
            a = -1.344 if brake else 0.564
            with place((0,0,0.008),X*cos(a)+Y*sin(a),Y*cos(a)-X*sin(a),Z):
                needle(r)
        revolve((0,0,0.009),[(0,r*0.088),(0.002,r*0.088),(0.004,r*0.069)],
                GOLD,"Alloy",12)
        disk((0,0,0.014),r*0.041,STEEL,"Alloy",10)
        if front:
            # The convex crystal catches a soft reflection as the cab turns.
            revolve((0,0,0),[(0.014,r*0.934),(0.017,r*0.752),(0.019,r*0.387),
                             (0.0194,r*0.14)],"768789","DialGlass",n)


def pilot(x, y, row, column, front):
    """Recessed jewel, nickel trim, dark inner seal and a domed cover."""
    label = (("R","0","V"),("BAT","LAMP","P"))[row][column]
    tint = (("a32d18","eb9a24","19884d"),("32695f","cf8724","ad311c"))[row][column]
    revolve((x,y,0),[(0,0.036),(0.007,0.036),(0.012,0.032),(0.012,0.026)],
            "87816f","Alloy",20,False)
    revolve((x,y,0.011),[(0,0.027),(0.004,0.026),(0.004,0.023)],
            "292520","Satin",20,False)
    if front:
        with local_part("Pilot"+label,(x,y,0.012),"Body"):
            revolve((0,0,0),[(0,0.023),(0.005,0.022),(0.009,0.019),
                 (0.012,0.014),(0.014,0.008),(0.0145,0.003)],tint,"PilotLights",24)
        legend(label,x,y-0.051,0.001,0.013)
    else:
        disk((x,y,0.014),0.023,tint,"Satin",14)


def panel_controls(front):
    box((0,0,-0.033),(1.389,0.304,0.064),"454d47",r=0.04,n=3,bevel=0.009)
    gauge(0.059,0,0.116,True,front)
    gauge(-0.195,0,0.091,False,front,True)
    gauge(0.313,0,0.087,False,front)
    if front:
        frame((0,0,0.0001),(1.369,0.283),0.003,"9d947c","Alloy",r=0.031,n=3)
        for s in (-1,1):
            for i in (-0.66,-0.349,-0.061,0.228,0.413,0.66):
                screw(i,s*0.122,0.001)
        for x,label in ((-0.195,"BREMSE"),(0.313,"LUFT")):
            panel((x,0.119,0.0006),(0.121,0.026),"262723")
            legend(label,x,0.119,0.0013,0.012)
    for j in range(3):
        for i in range(2):
            pilot(-0.589+j*0.104,0.071-i*0.121,i,j,front)
    for j,label in enumerate(("P","S","L")):
        x = 0.477+j*0.073
        revolve((x,0.024,0),[(0,0.028),(0.007,0.027),(0.011,0.024)],
                NICKEL,"Alloy",12)
        if front and j!=1:
            with local_part("Toggle"+label,(x,0.024,0.012),"Body"):
                revolve((0,0,0),[(0,0.009),(0.05,0.009)],NICKEL,"Alloy",10)
                revolve((0,0,0),[(0.032,0.012),(0.035,0.014),(0.074,0.014),(0.077,0.01)],
                        "3b2b20","Alloy",12)
                disk((0,0,0.0775),0.006,NICKEL,"Alloy",12)
        else:
            direction = 1 if j!=1 else -1
            rod((x,0.024,0.012),(x,0.024+0.059*direction,0.042),0.009,NICKEL,n=9)
            rod((x,0.024+0.029*direction,0.029),(x,0.024+0.068*direction,0.046),
                0.014,"27201b",n=10)
        panel((x,-0.084,0.002),(0.057,0.035),BLACK)
        if front:
            legend(label,x,-0.084,0.003,0.019)
