"""Fittings that more than one model carries: footings, lamps, sheaves, casks, wheels."""
from math import cos, pi, sin, tau

from joinery import (O, SIDES, X, Y, Z, beam, bench, block, board, bolt, corner, lathe, lod, painted, ring,
                     slab, tube)
from mathutils import Vector
from trims import RECTS

LENSES = ("clear","approach","stop","lamp")


def panel(name, points, uv=((0,1),(1,1),(1,0),(0,0)), index=None):
    """One flat face mapped by hand onto part of a strip. Corners run counter-clockwise."""
    rect = RECTS[name][0] if index is None else board(name,index)[0]
    bench.surface(points,[tuple(range(len(points)))],[tuple(corner(rect,s,t) for s,t in uv)],painted(name))


def pier(x, z, top, low, high, foot=-.35, cap=True):
    """Poured footing with battered sides. The moss line of the sheet sits at the ground."""
    rect = RECTS["stone"][0]
    c = .028 if lod.full else 0
    def half(y):
        return low+(high-low)*(y-foot)/(top-foot)
    # Close up, a row just below the ground keeps the sheet's true scale above it.
    rows = [(foot,low)]+([(-.08,half(-.08)),(top-c,half(top-c)),(top,high-c)] if c else [(top,half(top))])
    span = max(.8,2.06*low)
    slip = [bench.rng.uniform(.01,.99-2*low/span) for _ in range(4)]
    # Half the faces are mirrored, so neighbours do not share their stains.
    turned = bench.rng.random(4)<.5
    for k,(right,out) in enumerate(((X,Z),(-Z,X),(-X,-Z),(Z,-X))):
        points = []
        for y,h in rows:
            points += [Vector((x,y,z))+right*h*s+out*h for s in SIDES]
        faces = [(2*i,2*i+1,2*i+3,2*i+2) for i in range(len(rows)-1)]
        def spot(y, h, s):
            u = slip[k]+(low+h*s)/span
            return corner(rect,1-u if turned[k] else u,min(1,.90-y/.8))
        bench.surface(points,faces,[(spot(*rows[i],-1),spot(*rows[i],1),spot(*rows[i+1],1),spot(*rows[i+1],-1))
                                    for i in range(len(rows)-1)])
    if cap:
        h = high-c
        u,v = .05+2*h/span,.02
        panel("stone",[(x-h,top,z+h),(x+h,top,z+h),(x+h,top,z-h),(x-h,top,z-h)],
              ((.05,v+min(.44,h/span)),(u,v+min(.44,h/span)),(u,v),(.05,v)))


def glowing(cell, profile, sides, reach=None, arc=(0,tau), day=0.0, night=1.0, skin=.7, tinted=False):
    """A lit surface turned about local Y. Brightness falls from the centre of its lens cell.

    Lit parts use their vertex colour as data: light by day, light by night and the
    grey of the unlit surface. `tinted` parts take the colour of each placement.
    """
    rect = RECTS["lens"][0]
    row = LENSES.index(cell)
    reach = reach or max(r for _,r in profile)
    points,faces,corners = [],[],[]
    def spot(r, a):
        k = min(r/reach,1)*.47
        return corner(rect,.5+k*sin(a),(row+.5+k*cos(a))/4)
    n = sides+1
    for h,r in profile:
        for i in range(n):
            a = arc[0]+(arc[1]-arc[0])*i/sides
            points.append(Vector((r*sin(a),h,r*cos(a))))
    for j in range(len(profile)-1):
        for i in range(sides):
            ids = [(j,i),(j,i+1),(j+1,i+1),(j+1,i)]
            if profile[j][1]<1e-6:
                ids = [(j,i),(j+1,i+1),(j+1,i)]
            elif profile[j+1][1]<1e-6:
                ids = [(j,i),(j,i+1),(j+1,i)]
            faces.append(tuple(p*n+q for p,q in ids))
            corners.append(tuple(spot(profile[p][1],arc[0]+(arc[1]-arc[0])*q/sides) for p,q in ids))
    with bench.lit():
        bench.surface(points,faces,corners,1.0 if tinted else 0.0,[(day,night,skin)]*len(points))


def shaded_lamp(radius=.19):
    """Enamelled dome over a warm bulb. The origin is the neck, the light falls down local Y."""
    r = radius
    sides = lod(20,10,6)
    with bench.shaded(.44,.56,.46):
        lathe([(-.62*r,r),(-.55*r,1.0*r),(-.36*r,.80*r),(-.13*r,.40*r),(.02,.22*r),(.09,.20*r)] if lod.full else
              [(-.60*r,r),(-.36*r,.80*r),(.02,.22*r)],sides,"case",around=1,caps=(False,True))
    # The enamel inside is white and catches the bulb.
    if lod.near:
        glowing("lamp",[(-.16*r,.0),(-.16*r,.38*r),(-.38*r,.77*r),(-.61*r,.985*r)] if lod.full else
                [(-.2*r,0),(-.58*r,.97*r)],sides,reach=r*1.18,night=.42)
        bulb = [(-.62*r,0),(-.60*r,.12*r),(-.50*r,.21*r),(-.38*r,.20*r),(-.18*r,.10*r)]
        glowing("lamp",bulb if lod.full else [(-.60*r,0),(-.42*r,.2*r),(-.2*r,.08*r)],lod(10,5,4),reach=r*2.4)
    else:
        glowing("lamp",[(-.58*r,0),(-.57*r,.97*r)],sides,reach=r*1.18,night=.8)


def gooseneck(a, b, rise, radius=.013, skin="black"):
    """A bent conduit from a wall plate at a, up and over, down to a lamp neck at b."""
    a,b = Vector(a),Vector(b)
    n = lod(12,5,3)
    knots = []
    for i in range(n+1):
        t = i/n
        s = 1-(1-t)**1.7
        knots.append(Vector((a.x+(b.x-a.x)*s,a.y+(b.y-a.y)*t*t+rise*sin(pi*min(1,t*1.0))**.9,a.z+(b.z-a.z)*s)))
    tube(knots,radius*lod(1,1.1,1.5),lod(8,4,3),skin,caps=(False,False))


def sheave(centre, radius=.115, width=.05):
    """A grooved wheel on an axle along X."""
    with bench.at(centre,-Y,X):
        w,r = width/2,radius
        if lod.full:
            lathe([(-w,.02),(-w,.30*r),(-w*.55,.34*r),(-w*.55,.78*r),(-w,.84*r),(-w,r),(-w*.35,.86*r),(w*.35,.86*r),
                   (w,r),(w,.84*r),(w*.55,.78*r),(w*.55,.34*r),(w,.30*r),(w,.02)],18,"iron",around=1)
        else:
            lathe([(-w,0),(-w,r*.96),(w,r*.96),(w,0)],lod(18,8,5),"iron",around=1)


def cask(height, radius, bulge=1.12, skin="red", hoops=(.08,.30,.70,.92), staves=16, lid=True, wall=.025):
    """Coopered barrel or pail, each stave its own board."""
    n = lod(staves,8,6)
    rows = lod(6,2,1)
    def r(t):
        return radius*(1+(bulge-1)*4*t*(1-t)) if bulge>=1 else radius*(1-(1-bulge)*(1-t))
    if not lod.full:
        # Farther off the staves share one smooth skin.
        lathe([(height*j/rows,r(j/rows)) for j in range(rows+1)],n,skin,around=2,lengthwise=True)
        disc("planks" if lid else "black",0,0,height*(1 if lid else .9),r(1)*.98,n)
        for t in ((hoops[1],hoops[2]) if lod.near and lid else ()):
            lathe([(t*height-.03,r(t)+.006),(t*height+.03,r(t)+.006)],n,"bar",around=1)
        return
    for i in range(n):
        a,b = tau*i/n,tau*(i+1)/n
        rect,(length,_) = board(skin)
        start = bench.rng.uniform(0,max(length-height,.01))
        points,faces,corners = [],[],[]
        for j in range(rows+1):
            t = j/rows
            points += [Vector((r(t)*sin(q),t*height,r(t)*cos(q))) for q in (a,b)]
            if j:
                k = 2*(j-1)
                faces.append((k,k+1,k+3,k+2))
                s0,s1 = (start+(j-1)/rows*height)/length,(start+t*height)/length
                corners.append((corner(rect,s0,0),corner(rect,s0,1),corner(rect,s1,1),corner(rect,s1,0)))
        bench.surface(points,faces,corners,painted(skin))
    for t in hoops:
        y,w,e = t*height,.022,.004
        lathe([(y-w,r(t-w/height)),(y-w,r(t-w/height)+e),(y+w,r(t+w/height)+e),(y+w,r(t+w/height))],n,"bar",around=1)
    top = r(1)
    if lid:
        disc("planks",0,0,height-.03,top-wall,n)
        lathe([(height,top),(height,top-wall),(height-.03,top-wall)],n,skin,around=1)
    else:
        lathe([(height,top),(height,top-wall),(height*.12,radius*.9*(bulge if bulge<1 else 1)-wall)],n,"planks",around=2)
        disc("black",0,0,height*.55,r(.55)-wall,n)


def disc(name, x, z, y, radius, sides, index=1, out=1):
    """A flat round of boards or plate facing up, or down with out=-1."""
    rect,(w,h) = board(name,index)
    points = [Vector((x+radius*sin(tau*i/sides),y,z+radius*cos(tau*i/sides))) for i in range(sides)]
    boards = name in ("planks","timber")
    def spot(p):
        u,v = (p.x-x)/w,(p.z-z)/h
        return corner(rect,.5+u,min(max(.5+(p.z-z)/(2*radius)*.96,0),1) if boards else .5+v)
    order = list(range(sides)) if out>0 else list(range(sides))[::-1]
    bench.surface(points,[tuple(order)],[tuple(spot(points[i]) for i in order)],painted(name))


def handwheel(radius=.17, wire=.013, spokes=4):
    """A valve wheel lying flat about local Y."""
    n = lod(20,8,6)
    ring([Vector((radius*sin(tau*i/n),0,radius*cos(tau*i/n))) for i in range(n)],wire*lod(1,1.3,1.6),"red",lod(6,4,3))
    for i in range(spokes if lod.near else 0):
        a = tau*i/spokes+.4
        tube([(0,-.03,0),(radius*sin(a),0,radius*cos(a))],wire*.7,lod(6,3,3),"red",caps=(False,False))
    lathe([(-.05,.026),(.02,.030),(.035,.018)],lod(10,5,4),"iron",caps=(True,True))


def turnbuckle(a, b, radius=.013):
    """A tie rod with its turnbuckle in the middle."""
    a,b = Vector(a),Vector(b)
    tube([a,b],radius*lod(1,1.25,1.5),lod(8,4,3),"bar",index=0,caps=(False,False))
    if lod.full:
        mid,along = (a+b)/2,(b-a).normalized()
        side = along.cross(Y).normalized()
        for s in SIDES:
            tube([mid-along*.13+side*s*.012,mid-along*.09+side*s*.034,mid+along*.09+side*s*.034,mid+along*.13+side*s*.012],
                 .010,5,"iron")
        for s in SIDES:
            tube([mid+along*s*.10,mid+along*s*.15],.027,6,"iron")
