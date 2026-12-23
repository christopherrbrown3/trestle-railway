"""Railroad crossing sign, lettered on both faces for a road that comes from either side."""
from math import pi

from fittings import panel, pier
from joinery import SIDES, X, Y, Z, beam, bench, block, board, bolt, corner, lod, placard
from mathutils import Vector

SEED = 38
REACH = .40
ARM,DEEP,THICK = 1.86,.234,.028
CENTRE = 3.03
TOP = 3.62
POST = .152
FRONT = POST/2+.002


def post():
    beam((0,TOP,0),(0,-.45,0),POST,POST,"post",face=Z,start=.02,bevel=.009,ends=None,
         rings=lod(9,2,2),wear=.3)
    if not lod.near:
        return
    # The head is cut to a low point to shed water. It has weathered to bare wood.
    tip = Vector((0,TOP+.050,0))
    a = POST/2-(.006 if lod.full else 0)
    loop = [Vector((-a,TOP,a)),Vector((a,TOP,a)),Vector((a,TOP,-a)),Vector((-a,TOP,-a))]
    rect,_ = board("planks",1)
    bench.surface(loop+[tip],[(i,(i+1)%4,4) for i in range(4)],
                  [(corner(rect,.30,.2),corner(rect,.34,.2),corner(rect,.32,.8))]*4)


def arms():
    """Two boards on each face. The near one reads CROSSING, the far one RAIL ROAD."""
    for turn in (0,pi):
        with bench.turned(turn):
            slope,fall = (X+Y).normalized(),(X-Y).normalized()
            with bench.at((0,CENTRE,FRONT),slope,Z.cross(slope),Z):
                placard("crossing",(ARM,DEEP,THICK),back="planks" if lod.near else None)
            with bench.at((0,CENTRE,FRONT),fall,Z.cross(fall),Z):
                half = (ARM-DEEP)/2
                share = half/ARM
                for s in SIDES:
                    with bench.at((s*(DEEP+half)/2,0,0)):
                        placard("railroad",(half-.003,DEEP,THICK),span=(0,share) if s<0 else (1-share,1),
                                back="planks" if lod.near else None)
            for s in SIDES:
                for t in SIDES:
                    bolt((s*.034+t*.024,CENTRE+t*.050,FRONT+THICK),Z,.0105)
    if lod.full:
        # Blocks hold the two faces apart near the tips of the arms.
        for s in SIDES:
            for t in SIDES:
                along = Vector((s,t,0)).normalized()
                with bench.at(along*.70+Y*CENTRE,along,Z.cross(along),Z):
                    block((0,0,0),(.075,.11,POST+.003),"planks",bevel=.005,omit=("z","-z"))


def plates():
    for turn in (0,pi):
        with bench.turned(turn), bench.at((0,2.02,FRONT-.001)):
            if lod.near:
                placard("caution",(.50,.38,.010),bevel=.002,edge="post",back="black" if lod.full else None)
            else:
                panel("caution",[(-.25,-.19,.01),(.25,-.19,.01),(.25,.19,.01),(-.25,.19,.01)])
            for x in SIDES:
                for y in SIDES:
                    bolt((x*.045,y*.158,.010),Z,.0065)


def footing():
    """Poured collar, sunk past any frost heave."""
    pier(0,0,.08,.215,.205,foot=-.28)


def build():
    post()
    arms()
    plates()
    footing()
