"""Small timber yards for the company houses, on the same sheet as the porches.

+Z looks down toward the lane. Each plan leaves both the front steps and back door clear.
"""
from math import cos, pi, sin

from joinery import SIDES, Y, Z, beam, bench, block, board, bolt, corner, lod, tube
from shell import place


def rails():
    """Two weathered chestnut rails per bay, with the second bay settling at its end."""
    for i,top in enumerate((1.05,1.13,.94)):
        x = i*1.91
        lean = (.018,-.014,.049)[i]
        with bench.shaded(.8+.09*i):
            beam((x,-.21,0),(x+lean,top,0),.135,.126,"plank",bevel=.012,
                 cap=(False,True),keep=(0,1,2,3) if lod.near else (0,2))
    for i,(a,b) in enumerate(((.90,.93),(.93,.78))):
        for y in ((0,-.43) if lod.near else (0,)):
            with bench.shaded(.76+.18*i,.78+.15*i,.8+.18*i):
                beam((i*1.91-.02,a+y,.078),((i+1)*1.91+.044,b+y,.078),.127,.047,
                     "plank",face=Z,sag=.04 if lod.full else 0,bevel=.007,
                     ends="ends" if lod.full else None,keep=(0,1,2,3) if lod.full else (0,1,2))
            if lod.full:
                bolt((i*1.91+.018,a+y,.104),Z,.01,washer=False)


def privy():
    """Battened boards, vent under the high eave, strap hinges and a rusty shed roof."""
    # The outhouse door looks down the path between the house and the fence.
    for i in range(4):
        with bench.turned(i*pi/2):
            side = i%2
            run = 1.30 if side else 1.14
            face = .57 if side else .65
            if not lod.full:
                rect,_ = board("plank")
                edge = run/2+.022
                high = 2.12+.19*cos(i*pi/2)*face-(.115 if i==0 and lod.near else 0)
                pitch = .19*sin(i*pi/2)*edge
                points = [(-edge,-.14,face),(edge,-.14,face),(edge,high-pitch,face),(-edge,high+pitch,face)]
                with bench.shaded(.75,.71,.65):
                    bench.surface(points,[(0,1,2,3)],[[corner(rect,u,v) for u,v in ((0,0),(0,1),(.4,1),(.4,0))]])
                continue
            n = round(run/.145)
            for j in range(n):
                x = run*((j+.5)/n-.5)
                z = cos(i*pi/2)*face-sin(i*pi/2)*x
                high = 2.12+.19*z
                if i==0 and lod.near:
                    high -= .115
                t = bench.rng.uniform(.60,.92)
                with bench.shaded(t,t*.96,t*.87):
                    beam((x,-.14,face),(x,high,face),run/n+.001,.045,"plank",face=Z,
                         bevel=.004,ends=None,keep=(0,1,3) if lod.full else (0,))
                if j:
                    x -= run/(2*n)
                    beam((x,.01,face+.026),(x,high,face+.026),.033,.018,"plank",
                         face=Z,bevel=0,ends=None,keep=(0,1,3))
    with bench.turned(-.188,origin=(0,2.146,0),axis="X"):
        with bench.shaded(.67,.52,.45):
            block((0,0,0),(1.39,.085,1.65),"tin",bevel=.014)
            if lod.full:
                for x in (-.41,0,.41):
                    beam((x,.05,-.81),(x,.05,.81),.021,.024,"tin",face=Y,bevel=.004)
    if not lod.near:
        return
    with bench.shaded(.17):
        block((0,2.12,.565),(1.115,.28,.03),"plank",bevel=0,omit=("x","-x","y","-y","-z"))
    for s in SIDES:
        beam((s*.468,-.07,.696),(s*.468,2.22,.696),.115,.074,"plank",face=Z,bevel=.008)
    with bench.shaded(.55,.43,.35):
        beam((-.43,.25,.72),(.43,1.68,.72),.106,.044,"plank",face=Z,bevel=.005)
        for y in (.25,1.7):
            beam((-.44,y,.72),(.44,y,.72),.129,.046,"plank",face=Z,bevel=.006)
            if lod.full:
                beam((-.50,y,.748),(-.115,y,.748),.044,.013,"iron",face=Z,bevel=.003)
                bolt((-.153,y,.757),Z,.011,washer=False)
    if lod.full:
        block((.36,1,.74),(.038,.17,.06),"iron",bevel=.006)
        block((0,.041,.91),(.86,.145,.34),"stone",bevel=.035,omit=("-y",))


def line_height(x):
    return 1.845-.165*(1-(x/2.29)**2)-.016*x


def cloth(left, width, drop, tone, shirt=False):
    """Wind lifts the free hem. The shirt has short sleeves and a narrow body below them."""
    rect,_ = board("cloth")
    cols = lod(12,4,4 if shirt else 2)
    points,faces,maps = [],[],[]
    across = [i/cols for i in range(cols+1)]
    down = [0,.29,1] if shirt or lod.full else [0,1]
    for j,t in enumerate(down):
        for i,u in enumerate(across):
            x = left+width*u
            y = line_height(x)-drop*t+.03*sin(pi*u)*t-.015*sin(u*13)*t
            flutter = sin(x*9-.5*t)+.38*cos(x*21+t)
            z = (.007+.038*t)*flutter+.14*t*t
            points.append((x+.035*t,y,z))
            if not i or not j or (shirt and j==2 and (u<=.25 or u>.75)):
                continue
            a = len(points)-1
            face = (a,a-cols-1,a-cols-2,a-1)
            uv = tuple(corner(rect,.03+.94*(k%(cols+1))/cols,.03+.94*down[k//(cols+1)]) for k in face)
            faces.append(face)
            maps.append(uv)
    with bench.shaded(*tone):
        bench.surface(points,faces,maps)
        # A separate back so the two sides each bake their own light and normals.
        bench.surface([(x,y,z-.002) for x,y,z in points],[f[::-1] for f in faces],[uv[::-1] for uv in maps])
    if lod.full:
        for x in (left+.056,left+width-.046):
            with bench.turned(.14,origin=(x,line_height(x),.008),axis="Z"):
                block((0,.008,0),(.022,.094,.039),"plank",bevel=.003)


def washing():
    for s in SIDES:
        x = s*2.29
        beam((x-.038*s,-.20,0),(x,1.98,0),.094,.10,"plank",bevel=.009,cap=(False,True))
    if lod.near:
        n = lod(16,5,2)
        knots = [(x,line_height(x),0) for x in (4.58*i/n-2.29 for i in range(n+1))]
        tube(knots,.009,lod(5,3,3),"plank",caps=(False,False))
    cloth(-2.08,.91,.80,(.27,.42,.52),True)
    cloth(-1.02,1.43,1.14,(.95,.92,.86))
    cloth(.59,.52,.66,(.64,.30,.20))
    cloth(1.21,.80,.63,(.76,.80,.73),True)


def yards(kind, kindling):
    """The same few parts in different places. All fit the 10.4 by 11.6 m house lot."""
    if kind=="HouseA":
        place("rails",rails,(-4.92,0,5.45))
        place("rails",rails,(1.02,0,5.45))
        place("rails",rails,(4.98,0,5.34),pi/2)
        place("privy",privy,(-4.14,0,-4.46),.085)
        place("wash",washing,(4.05,0,-.38),1.32)
    elif kind=="HouseB":
        place("rails",rails,(-4.95,0,5.5))
        place("rails",rails,(-5.03,0,1.57),-pi/2)
        place("rails",rails,(-5.03,0,-2.35),-pi/2)
        place("wash",washing,(-4.17,0,.03),-1.78)
        place("kindling",kindling,(3.14,0,2.12),pi/2)
    else:
        place("rails",rails,(1.10,0,5.51))
        place("privy",privy,(4.08,0,-4.40),-.16)
