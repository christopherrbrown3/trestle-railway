"""Seated miniature figures. Two independent groups share a single finish."""
from math import sin, cos, tau
from geometry import X,Y,Z,box,loft,part,pipe,place,rod,surface

# Coat, complexion, hair and hat/scarf colours.
WARDROBE = [
    ("344454","dda67a","4b3828","b76936"),
    ("7c392f","b87954","251c19","c99f62"),
    ("65784e","e3ba91","a99988","7b5436"),
    ("836a45","86563e","261e1c","bf803e"),
    ("44696c","d7986a","855335","c1b69e"),
]


def form(sections,color,n=8):
    """Elliptical profiles defined by height, fore/aft shift, depth and breadth."""
    loft([[(x+a*cos(i*tau/n),y,-b*sin(i*tau/n)) for i in range(n)]
          for y,x,a,b in sections],color,"Interior")


def seated(style,yaw,reading):
    coat,skin,hair,trim = WARDROBE[style]
    # The lap and lower legs disappear behind the painted waist panel.
    form([(-0.014,0.019,0.13,0.142),(0.199,0.004,0.114,0.132),
          (0.309,0.021,0.111,0.159),(0.365,0.024,0.066,0.09)],coat)
    form([(0.334,0.031,0.082,0.098),(0.39,0.035,0.058,0.065)],trim,6)
    for side in (-1,1):
        hand = (0.265,0.194 if reading else 0.086,side*0.103)
        pipe([(0.019,0.285,side*0.126),(0.056,0.124,side*0.162),hand],0.043,coat,"Interior",n=6)
        rod(hand,(0.298,hand[1]+0.012,side*0.076),0.031,skin,"Interior",5)
    tilt = -0.334 if reading else yaw*0.18
    ahead = X*cos(yaw)+Z*sin(yaw)
    with place((0.058,0.362,0),ahead*cos(tilt)+Y*sin(tilt),Y*cos(tilt)-ahead*sin(tilt),
               Z*cos(yaw)-X*sin(yaw)):
        # A tapered jaw, projecting nose and offset crown give a profile at window scale.
        form([(0.001,0.029,0.05,0.046),(0.058,0.013,0.079,0.075),
              (0.136,0,0.083,0.081),(0.182,-0.015,0.054,0.059)],skin,8)
        for side in (-1,1):
            # Tiny painted eyes and brows, kept just inside the hairline.
            for y,dy in ((0.091,0.004),(0.107,0.002)):
                points = [(0.083,y-dy,side*0.024),(0.073,y-dy,side*0.046),
                          (0.071,y+dy,side*0.046),(0.082,y+dy,side*0.024)]
                surface(points,[(3,2,1,0) if side>0 else (0,1,2,3)],"3b2d26","Interior")
            rod((0.001,0.089,side*0.071),(-0.003,0.059,side*0.077),0.012,skin,"Interior",5)
        surface([(0.082,0.108,0),(0.084,0.065,-0.018),(0.084,0.065,0.018),
                 (0.108,0.072,0)],[(0,1,3),(0,3,2),(1,2,3)],skin,"Interior")
        form([(0.035 if style in (1,4) else 0.072,-0.048,0.041,0.063),
              (0.139,-0.008,0.098,0.091),(0.194,-0.009,0.066,0.066),
              (0.207,-0.013,0.034,0.036)],hair,8)
        if style in (0,2):
            form([(0.137,0.009,0.128,0.118),(0.151,0.01,0.129,0.116),
                  (0.157,-0.005,0.089,0.091),(0.222,-0.008,0.081,0.079)],trim,8)
    if reading:
        with place((0.295,0.227,0),X*0.75-Y*0.661,Y*0.75+X*0.661,Z):
            box((0,0,0),(0.015,0.175,0.237),"dfd4bc","Interior")
            box((0.009,0.041,0),(0.007,0.031,0.185),"70664e","Interior")


def populate(pitch):
    # Bay, direction, side of aisle, wardrobe index, head turn and reading pose.
    for name,occupants in (
        ("PassengersA",[(0,1,1,2,0.18,False),(2,-1,-1,4,-0.09,True),
                        (4,1,1,0,0.05,False),(4,-1,1,1,-0.33,False),
                        (6,-1,-1,3,0.23,False)]),
        ("PassengersB",[(1,1,1,4,0.12,False),(1,-1,1,2,-0.06,False),
                        (3,-1,-1,1,0.68,False),(5,-1,1,0,0.04,True),
                        (7,1,-1,2,-0.11,False)]),
    ):
        with part(name,parent="Body"):
            for bay,direction,side,style,yaw,reading in occupants:
                x = (bay-3.5)*pitch-direction*0.366
                with place((x,1.924,side*0.77),X*direction,Y,Z*direction):
                    box((0.137,-0.013,0),(0.359,0.156,0.293),"353633","Interior")
                    seated(style,yaw,reading)
