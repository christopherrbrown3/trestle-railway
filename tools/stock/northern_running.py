"""Running gear for the 4-8-4 and its six-wheel tender trucks."""
from math import asin, cos, pi, sin, sqrt
from mathutils import Vector

from chassis import CAST
from geometry import (
    X, Y, Z, ALLOY, NICKEL, STEEL, box, disk, loft, marker, panel, part, parts,
    pipe, place, plate, revolve, rod,
)
from northern_parts import (
    BRASS, EDGE, IRON, JET, SILVER, TRIM, angles, bolt, lod, outline, rail,
    slab, studs, tube,
)

DRIVERS = (2.955,0.985,-0.985,-2.955)
RADIUS = 0.889
THROW = 0.4064  # Half the 32-inch stroke
MAIN = "Driver2"
WEB = "565856"
TYRE = "a9a59b"
FLUTE = "92928c"


def tyre(r, n, driver=False):
    """Turn the flange, tread and retaining lip, leaving the wheel centre open."""
    lip = r-(0.103 if driver else 0.068)
    profile = [(0.620,r+0.024),(0.642,r+0.024),(0.6605,r),(0.7745,r)]
    if lod.full:
        profile = [(0.613,lip),(0.613,r+0.014),*profile,(0.785,r-0.012),
                   (0.785,r-0.057),(0.78,r-0.063),(0.78,lip)]
    elif lod.near:
        profile += [(0.779 if driver else 0.793,lip)]
    else:
        profile = [profile[0],*profile[2:]]
        if driver:
            profile.append((0.779,lip))
    revolve((0,0,0),profile,TYRE,CAST,n,False)
    if lod.full or (driver and lod.near):
        revolve((0,0,0),[(0.612,lip+0.012),(0.786,lip+0.01),(0.793,lip-0.026),
                         (0.622,lip-0.026)],WEB,CAST,n,False)


def axle(radius):
    rod((0,0,-0.96),(0,0,0.96),0.094,STEEL,CAST,lod(14,8,4))
    n = lod(28,16,8)
    for s in (-1,1):
        with place((0,0,0),s*X,Y,s*Z):
            tyre(radius,n)
            if lod.full:
                revolve((0,0,0),[(0.632,radius-0.07),(0.764,radius-0.07),
                                 (0.738,radius-0.119),(0.727,0.204),(0.807,0.153),
                                 (0.886,0.136)],IRON,CAST,n)
                studs((0,0,0.742),radius-0.15,8,0.017,TRIM,CAST)
            else:
                disk((0,0,0.748),radius-0.06,IRON,CAST,n)


def leaf_spring(x, y, z, length):
    for i in range(lod(5,2,1)):
        h = length/2-i*0.049
        centre = y-0.026*i
        path = [(x+t*h,centre+0.062*t*t) for t in (-1,-0.5,0,0.5,1)]
        slab(path+[(a,b-0.022) for a,b in path[::-1]],z-0.052,z+0.052,IRON,CAST)
    box((x,y-0.047,z),(0.148,0.16,0.135),WEB,CAST)


def truck_brake(x, side, radius, z, top):
    """Hang the outer shoes around the tread, leaving 69 mm above the rail."""
    a = x+side*(radius+0.06)
    if x*side>0:
        inner,outer = radius+0.023,radius+0.102
        bottom = -asin((radius-0.069)/outer)
        n = lod(8,3,2)
        arc = [bottom+(0.205-bottom)*i/n for i in range(n+1)]
        shoe = [(x+side*r*cos(t),radius+r*sin(t))
                for r,angles in ((inner,arc),(outer,reversed(arc))) for t in angles]
        slab(shoe,0.663,0.809,"544b40",CAST)
    elif lod.near:
        box((a,radius,0.736),(0.084,0.233,0.146),"544b40",CAST)
    if not lod.near:
        # Keep the hangers as open triangular sections in the distant truck.
        rod((a,radius-0.14,0.84),(a,radius+0.19,z),0.049,IRON,CAST,3,False)
        rod((a,radius+0.18,z),(x+side*0.158,top-0.148,z),0.051,IRON,CAST,3,False)
        return
    if lod.full:
        rail((a,radius+0.36,0.84),(a,radius-0.14,0.84),0.035,IRON,CAST)
    else:
        box((a,radius+0.11,0.84),(0.071,0.50,0.07),IRON,CAST)
    rod((a,radius+0.18,z),(a,radius+0.18,0.84),0.046,STEEL,CAST,lod(8,4,3))
    rod((a,radius+0.18,z),(x+side*0.158,top-0.148,z),0.051,IRON,CAST,lod(8,5,3))


def suspension(span, spacing, count, radius, end):
    """The pilot has inboard boxes. The trailing and tank trucks have equalizers."""
    pilot = end=="Pilot"
    z = 0.49 if pilot else 1.063
    top = {"Front":1.056,"Pilot":1.115,"Trailing":1.26}[end]
    h = radius
    for x in ((-0.8,0.8) if count==3 else (0,)):
        box((x,(h+top)/2,0),(0.41,top-h,2*z),JET,CAST)
    for s in (-1,1):
        with place((0,0,0),s*X,Y,s*Z):
            # The bottom brake pull rod is part of the truck's outline.
            if not lod.full:
                rail((-span/2+0.02,0.235,z-0.12),(span/2-0.02,0.235,z-0.12),0.022,WEB,CAST)
            box((0,top-0.114,z),(span+0.43,0.176,0.205),IRON,CAST,
                r=0.048 if lod.near else 0,n=1)
            for i in range(count):
                x = i*spacing-span/2
                for side in (-1,1):
                    truck_brake(x,side,radius,z,top)
                reach = 0 if lod.near else 0.115
                box((x,h+0.126,z+reach/2),(0.47,top-h-0.018,0.247+reach),IRON,CAST,
                    r=lod(0.088,0.063,0),n=2 if lod.full else 1)
                if not lod.near:
                    disk((x,h,z+0.24),0.164,WEB,CAST,6)
                    continue
                # Cast pedestals with a raised retaining flange and axlebox lid.
                for side in (-1,1):
                    box((x+side*0.224,h+0.059,z+0.067),(0.062,0.46,0.17),TRIM,CAST)
                box((x,h-0.164,z+0.072),(0.55,0.063,0.16),WEB,CAST)
                revolve((x,h,z+0.11),[(0,0.183),(0.068,0.183),(0.092,0.157)],
                        WEB,CAST,lod(16,8,8))
                disk((x,h,z+0.203),0.124,JET,CAST,lod(16,8,8))
                if not lod.full:
                    revolve((x,h,z+0.204),[(0,0.093),(0.03,0.087)],TRIM,CAST,8)
                if lod.full:
                    revolve((x,h,z+0.205),[(0,0.096),(0.026,0.084)],TRIM,CAST,12)
                    studs((x,h,z+0.206),0.143,8,0.015,EDGE,CAST)
                    studs((x,h,z+0.232),0.055,4,0.014,EDGE,CAST)
                    for side in (-1,1):
                        u = x+side*0.19
                        bolt(u,h-0.163,z+0.155,0.02,EDGE,CAST)
                        bolt(u,top-0.136,z+0.115,0.017,WEB,CAST)
            if not lod.near:
                continue
            for i in range(count-1):
                x = (i+0.5)*spacing-span/2
                beam = [(-0.63,0.23),(-0.47,0.23),(-0.34,0.03),(0.34,0.03),
                        (0.47,0.23),(0.63,0.23),(0.46,-0.107),(-0.46,-0.107)]
                slab([(x+a,h+b) for a,b in beam],z-0.08,z+0.1,TRIM,CAST)
                leaf_spring(x,h+0.325,z+0.012,0.85)
                if lod.full:
                    for side in (-1,1):
                        u = x+side*0.38
                        box((u,h+0.237,z+0.109),(0.088,0.33,0.063),IRON,CAST,r=0.035)
                        for y in (h+0.375,h+0.112):
                            bolt(u,y,z+0.141,0.029,EDGE,CAST)
                    # Coils, seats and underhung brake linkage.
                    for dx in (-0.142,0.142):
                        tube([(x+dx+0.081*cos(a*4),h+0.03+0.16*a/(2*pi),
                               z+0.081*sin(a*4)) for a in angles(33)],0.017,WEB,CAST)
                    rail((x-0.78,0.235,z-0.12),(x+0.78,0.235,z-0.12),0.022,WEB,CAST)
    if end=="Trailing":
        for s in (-1,1):
            rail((1.02,0.85,s*z),(2.027,1.17,s*0.363),0.082,IRON,CAST)


def truck(pivot, spacing, radius=0.457, count=2, end="Front"):
    # The stock exporter mirrors the entire FrontBogie hierarchy onto the rear.
    name = end+("Bogie" if end=="Front" else "Truck")
    span = (count-1)*spacing
    # At distance a plain disc can ride on its truck. The engine's wheelsets are plain
    # turned work below the full level, whose roll does not show, so they ride there too.
    # Keep each axle pivot for a seamless switch back to independently rolling wheels.
    roll = lod.near if end=="Front" else lod.full
    with part(name,(pivot,0,0)):
        suspension(span,spacing,count,radius,end)
        for i in range(count):
            p = (span/2-i*spacing,radius,0)
            if not roll:
                with place(p):
                    axle(radius)
            with part(end+"Axle"+"ABC"[i],p,name):
                if roll:
                    axle(radius)


def driver(i, s):
    """Cast tapered spokes, a crescent balance weight and a turned crank boss."""
    n = lod(64,32,16)
    dx,dy = (THROW,0) if s==1 else (0,THROW)
    with place((0,0,0),X*s,Y,Z*s):
        tyre(RADIUS,n,True)
        revolve((0,0,0),[(0.62,0.242),(0.786,0.269),(0.824,0.226)],WEB,CAST,lod(36,16,8))
        if lod.near:
            for a in angles(16):
                with place((0,0,0),X*cos(a)+Y*sin(a),Y*cos(a)-X*sin(a),Z):
                    if lod.full:
                        shape = [(0.194,0.104),(0.295,0.059),(0.654,0.033),
                                 (0.735,0.048),(0.79,0.082)]
                        # A thin visible flange turns into the heavier hub.
                        rings = []
                        for u,w in shape:
                            rings.append([(u,y,z) for y,z in ((w,0.635),(w,0.75),
                                          (w*0.72,0.78),(-w*0.72,0.78),(-w,0.75),(-w,0.635))])
                        loft(rings,WEB,CAST,False)
                    else:
                        slab([(0.21,0.08),(0.79,0.03),(0.79,-0.03),(0.21,-0.08)],
                             0.637,0.767,WEB,CAST)
            disk((0,0,0.826),0.119,TRIM,CAST,lod(24,12,6))
            bolt(0,0,0.827,0.032,EDGE,CAST)
        else:
            disk((0,0,0.73),0.791,IRON,CAST,n)
        # Driver 2 balances the extra mass of both connecting rods.
        with place((0,0,0),X if s>0 else Y,Y if s>0 else -X,Z):
            sweep = (1.075,1.37,1.16,1.06)[i-1]
            steps = lod(29,11,6)
            arc = [(-0.787*cos(a),0.787*sin(a))
                   for a in ((j/steps*2-1)*sweep for j in range(steps+1))]
            slab(arc+[(-0.36 if i!=2 else -0.219,0)],0.62,0.801,"61605a",CAST)
            slab([(0.103,-0.21),(THROW,-0.205),(THROW,0.205),(0.103,0.21)],
                 0.627,0.808,WEB,CAST)
            revolve((THROW,0,0),[(0.616,0.211),(0.81,0.211),(0.863,0.171)],
                    WEB,CAST,lod(32,12,8))
            revolve((THROW,0,0),[(0.837,0.135),(0.993,0.135)],EDGE,CAST,lod(28,12,6))
        if lod.full:
            studs((0,0,0.825),0.163,6,0.012,TRIM,CAST)
    if i==2:
        # The crank must turn with the wheel, so the casting is on Driver2.
        with place((dx,dy,1.224*s),X*s,Y,Z*s):
            off = Vector((s*(-dy*0.45-dx),dx*0.45-dy,0))
            web((0,0,0),off,0.127,0.092,WEB,CAST)
            for p,r in (((0,0,0),0.145),(off,0.088)):
                revolve(p,[(-0.061,r),(0.054,r),(0.067,r*0.88)],EDGE,CAST,lod(24,12,6))
            rail(off+Z*0.04,off+Z*0.131,0.061,EDGE,CAST)
            if not lod.near:
                # Retain the moving return-crank bearing when the link drops out.
                revolve(off,[(0.079,0.097),(0.151,0.097)],NICKEL,CAST,6)
            if lod.full:
                studs((0,0,0.068),0.083,6,0.016,TRIM,CAST)


def web(a, b, height, depth, color=SILVER, finish="Alloy"):
    """Flanged, drop-forged section. The recessed channel follows the beam."""
    a,b = Vector(a),Vector(b)
    axis = b-a
    length = axis.length
    u = axis.normalized()
    with place(a,u,Z.cross(u),Z):
        h,d = height/2,depth/2
        if not lod.near:
            box((length/2,0,0),(length,height,depth),color,finish)
            return
        x = min(length*0.28,height*0.94)
        pts = [(0,h*1.44),(x,h),(length-x,h),(length,h*1.44)]
        slab(pts+[(u,-v) for u,v in pts[::-1]],-d,d,color,finish)
        if height<0.11:
            return
        panel((length/2,0,d+0.001),(length-1.56*x,height*0.59),FLUTE,finish,
              r=h*0.35 if lod.full else 0)
        if lod.full:
            for s in (-1,1):
                box((length/2,s*h*0.845,d),(length-1.74*x,h*0.34,0.026),
                    "e3dfd6",finish,0.008,1,0.003)


def bearing(p, r, depth, bolts=0):
    """Stepped Timken-style cover with a lock ring, grease fitting and cap screws."""
    with place(p):
        n = lod(28 if r>0.12 else 16,14 if r>0.12 else 10,6)
        d = depth/2
        revolve((0,0,0),[(-d,r),(d,r),(d+0.012,r*0.9)],SILVER,"Alloy",n)
        if lod.near:
            disk((0,0,d+0.013),r*0.837,TRIM,"Alloy",n)
            # At middle distance the raised hub includes the bolt heads.
            cap = 0.029 if not lod.full and r>0.2 else 0.013
            revolve((0,0,d+0.014),[(0,r*0.739),(cap,r*0.684)],NICKEL,"Alloy",n)
        if lod.full:
            disk((0,0,d+0.028),r*0.495,EDGE,"Alloy",n)
            bolt(0,0,d+0.029,r*0.168,TRIM)
            if bolts:
                studs((0,0,d+0.028),r*0.413,bolts,r*0.086,TRIM)
                studs((0,0,d+0.028),r*0.687,10,r*0.042,IRON)
        if lod.full or (lod.near and r>0.2):
            box((0,r,0),(r*0.34,r*0.13,d*1.16),EDGE,"Alloy")


def joint(a, b, length_a, length_b):
    delta = b-a
    along = (delta.length_squared+length_a**2-length_b**2)/(2*delta.length)
    u = delta.normalized()
    return a+along*u+sqrt(length_a**2-along**2)*Vector((-u.y,u.x,0))


def link(name, a, b, s, width, depth, start_radius, end_radius, pin=None):
    delta = b-a
    with part(name,a,"Body"):
        marker((name,name+"End"),delta)
        if pin is not None:
            marker((name,name+"Pin"),pin-a)
        # The two far valve-gear draws go to the sliding crossheads instead.
        if not lod.near and not name.startswith("MainRod"):
            return
        with place((0,0,0),s*X,Y,s*Z):
            p = Vector((s*delta.x,delta.y,0))
            web((0,0,0),p,width,depth)
            bearing((0,0,0),start_radius,depth*1.17,6 if width>0.15 else 0)
            bearing(p,end_radius,depth*1.13)
            if pin is not None:
                # Clevis and valve cross-pin, carried by the valve stem's crosshead.
                q = Vector((s*(pin.x-a.x),pin.y-a.y,0))
                rail(q-Z*0.173,q+Z*0.017,0.034,EDGE)
                bearing(q,0.057,0.084)
                if lod.full:
                    for t in (-1,1):
                        web(q+Z*0.047+X*0.025*t,p*0.73+Z*0.047+X*0.019*t,
                            0.016,0.011,EDGE)


# The Baker gear, in the body's side elevation. In mid gear the yoke's hanger pin
# lines up with the joint of the connecting link and bell crank, so the swing links
# rock about it and the valve gets lap and lead alone. Thrown forward or back, the
# hanger leaves that line and the bell crank adds the port opening. The yoke turns
# about the swing links' central lower pin, which keeps the lead constant.
YOKE = Vector((2.61,1.32,0))
SWING = 0.44            # Hanger pin to the connecting link's middle pin
CONNECT = 0.60          # Connecting link, bell crank joint to eccentric rod
REACH = 0.68            # Yoke pivot to the reach rod's pin
TIE = (-0.29,0.18)      # Bar between the yoke's legs, clear of the links at every stroke
CRANK = Vector((3.02,1.87,0))
DROP = 0.49             # Bell crank's hanging arm, to the radius rod
ECCENTRIC_ROD = 1.655
STEM = 1.602            # Valve stem centre line
LEVER = (0.16,0.86)     # Combination lever above and below the valve stem's pin
UNION = 0.64
GEAR = 1.265            # Centre plane of the gear, between the yoke's legs
OUTER = 1.33            # Plane of the eccentric rod, radius rod and combination lever
REAR = Vector((-4.1,2.02,0))    # Reach rod's rear joint, inside the cab skirt


def lever_rest(valve, wrist, reach):
    """Lean the combination lever until its top meets the radius rod."""
    up,down = LEVER
    def points(lean):
        foot = Vector((0,STEM-down*cos(lean),0))
        foot.x = wrist.x+sqrt(UNION**2-(foot.y-wrist.y)**2)
        along = Vector((sin(lean),cos(lean),0))
        return foot,foot+down*along,foot+(up+down)*along
    low,high = -0.7,0.7
    for _ in range(60):
        lean = (low+high)/2
        if (points(lean)[2]-valve).length<reach:
            low = lean
        else:
            high = lean
    return points(low)


def baker(side, s, axle, eccentric, wrist):
    """One side of the Baker motion at rest in mid gear, each link on its own pivot."""
    out = Vector((0,0,s*OUTER))
    mid = Vector((0,0,s*GEAR))
    hanger = YOKE+Y*SWING
    foot = joint(hanger,axle+eccentric-out,CONNECT,ECCENTRIC_ROD)
    link("EccentricRod"+side,axle+eccentric,foot+out,s,0.078,0.061,0.097,0.082)

    name = "ExpansionLink"+side
    delta = foot-hanger
    with part(name,hanger+mid,"Body"):
        marker((name,name+"End"),delta)
        marker((name,name+"Die"),delta*(SWING/CONNECT))
        if lod.near:
            connecting_link(delta,s)

    name = "SwingLink"+side
    with part(name,hanger+mid,"Body"):
        marker((name,name+"End"),delta*(SWING/CONNECT))
        if lod.near:
            swing_links(delta*(SWING/CONNECT),s)

    valve = CRANK-Y*DROP
    name = "BellCrank"+side
    with part(name,CRANK+mid,"Body"):
        marker((name,name+"End"),valve-CRANK)
        marker((name,name+"In"),hanger-CRANK)
        if lod.near:
            bell_crank(hanger-CRANK,s)

    # The radius rod's length puts the lever upright near mid stroke.
    top = Vector((5.11,STEM+LEVER[0],0))
    toe,pin,top = lever_rest(valve,wrist,(top-valve).length)
    link("RadiusRod"+side,valve+out,top+out,s,0.086,0.059,0.076,0.073)
    link("CombinationLever"+side,top+out,toe+out,s,0.079,0.07,0.074,0.068,pin+out)
    name = "ValveStem"+side
    with part(name,pin+Vector((0,0,s*1.182)),"Body"):
        if lod.full:
            valve_stem()
    name = "UnionLink"+side
    with part(name,Vector((wrist.x,wrist.y,s*OUTER)),"Body"):
        marker((name,name+"End"),toe-Vector((wrist.x,wrist.y,0)))
        if lod.full:
            with place((0,0,0),s*X,Y,s*Z):
                web((0,0,0),(s*(toe.x-wrist.x),toe.y-wrist.y,0),0.081,0.068)
    if lod.near:
        gear_frame(s)
    else:
        x = YOKE.x
        box((x,1.905,s*1.326),(0.878,0.636,0.206),IRON,CAST)
        box((x,1.425,s*1.301),(0.41,0.453,0.085),WEB,CAST)
        # Represent the lower edge of the valve gear with the hanger's return.
        # Leave the driver crank free to turn behind it.
        slab([(1.016,0.935),(2.334,1.138),(2.518,1.254),(2.518,1.342),
              (2.312,1.231),(1.016,1.064)],s*1.393-0.012,s*1.393+0.012,TRIM,CAST)
        box((2.49,1.296,s*1.354),(0.108,0.072,0.089),WEB,CAST)


def ease(points):
    """Round the corners of a casting's edge up close, keeping both of its ends."""
    pts = [Vector((*p,0)) for p in points]
    for _ in range(2 if lod.full else 0):
        cut = [pts[0]]
        for a,b in zip(pts,pts[1:]):
            cut += [a*0.75+b*0.25,a*0.25+b*0.75]
        pts = [*cut,pts[-1]]
    return [(p.x,p.y) for p in pts]


def taper(a, b, wide, narrow, depth, color=NICKEL):
    """Forged arm drawn down from its hub, with a milled channel on its outer face."""
    a,b = Vector(a),Vector(b)
    length = (b-a).length
    u = (b-a).normalized()
    with place(a,u,Z.cross(u),Z):
        edge = waist(length,wide,narrow,0.074,0.066) if length>0.2 else [(0,wide),(length,narrow)]
        slab([*edge,*((x,-y) for x,y in edge[::-1])],-depth,depth,color,"Alloy")
        if lod.full:
            start,end = 0.075,length-0.068
            if end-start<0.1:
                return
            w,v = wide*0.52,narrow*0.52
            rim = [(start,w),(end,v),(end,-v),(start,-w)]
            plate([(x,y,depth+0.0012) for x,y in outline(rim)],FLUTE,"Alloy")
            for t in (-1,1):
                rail((start,t*w,depth),(end,t*v,depth),0.0045,SILVER)


def waist(length, wide, narrow, start, end):
    """Edge of an arm between two bosses, drawn in a little just clear of them. The baked
    shade is held at the vertices, and those at the ends are buried in the bosses."""
    drawn = [(x,(wide+(narrow-wide)*x/length)*0.95) for x in (start,length-end)]
    return [(0,wide),*(drawn if lod.full else ()),(length,narrow)]


def pin_cap(x, y, z, r, color=TRIM, finish=CAST, head=NICKEL):
    """Collar and hexagon head on a pin's outer end."""
    profile = [(0,r),(0.011,r),(0.016,r*0.9)] if lod.full else [(0,r),(0.016,r)]
    revolve((x,y,z),profile,color,finish,lod(18,8,6))
    bolt(x,y,z+0.016,r*0.5,head,finish)


def connecting_link(delta, s):
    """The gear connecting rod: bell crank above, swing links between, eccentric rod below."""
    with place((0,0,0),s*X,Y,s*Z):
        p = Vector((delta.x*s,delta.y,0))
        m = p*(SWING/CONNECT)
        web((0,0,0),p,0.068,0.034,NICKEL)
        n = lod(18,8,6)
        for q,r in ((Vector(),0.047),(m,0.048),(p,0.057)):
            if q is m and not lod.full:
                continue    # Hidden between the swing links.
            revolve(q,[(-0.019,r),(0.019,r)],SILVER,"Alloy",n)
        # The lower pin reaches out to the eccentric rod's bearing.
        rail(p-Z*0.026,p+Z*0.05,0.036,EDGE)


def swing_links(delta, s):
    """Paired links hung from the yoke, one on each face of the connecting link."""
    with place((0,0,0),s*X,Y,s*Z):
        p = Vector((delta.x*s,delta.y,0))
        if not lod.full:
            # Plain bars that run on to where the full links' bosses end.
            u = p.normalized()
            with place((0,0,0),u,Z.cross(u),Z):
                a,b = -0.04,p.length+0.04
                for t in (-1,1):
                    slab([(a,0.031),(b,0.031),(b,-0.031),(a,-0.031)],
                         t*0.055-0.0125,t*0.055+0.0125,SILVER,"Alloy")
            rail(p+Z*0.06,p+Z*0.09,0.034,TRIM)
            return
        for t in (-1,1):
            web(Z*0.055*t,p+Z*0.055*t,0.05,0.023,SILVER)
            for q in (Vector(),p):
                revolve(q+Z*0.055*t,[(-0.014,0.044),(0.014,0.044)],SILVER,"Alloy",18)
        rail(p-Z*0.078,p+Z*0.078,0.026,EDGE)
        pin_cap(p.x,p.y,0.069,0.034,TRIM,"Alloy")


def bell_crank(joint_pin, s):
    """Forked arm back to the connecting link and a long arm hanging to the radius rod."""
    with place((0,0,0),s*X,Y,s*Z):
        p = Vector((joint_pin.x*s,joint_pin.y,0))
        v = Vector((0,-DROP,0))
        n = lod(24,8,6)
        # Without their bosses the middle level's arms run on to the same ends.
        taper((0,0,0),v if lod.full else v*1.118,0.052,0.036,0.024)
        # The fork's cheeks run on from the arm, astride the connecting link's head.
        taper((0,0,0),p*0.72,0.052,0.039,0.0215)
        for t in (-1,1):
            taper(p*0.56+Z*0.029*t,p*(1 if lod.full else 1.09)+Z*0.029*t,0.043,0.032,0.0072)
            if lod.full:
                revolve(p+Z*0.029*t,[(-0.009,0.043),(0.009,0.043)],SILVER,"Alloy",18)
        if lod.full:
            rod(p-Z*0.0405,p+Z*0.0405,0.025,EDGE,"Alloy",18)
        revolve((0,0,0),[(-0.057,0.066),(0.057,0.066)],SILVER,"Alloy",n)
        if lod.full:
            # The radius rod's bearing hides the outer end of its pin.
            revolve(v,[(-0.026,0.058),(0.03,0.058)],SILVER,"Alloy",n)
            rail(v-Z*0.04,v+Z*0.05,0.034,EDGE)
            for q in (Vector((0.045*s,0.052,0)),v+Vector((0,-0.056,0))):
                box(q,(0.026,0.022,0.03),EDGE,"Alloy",0.006,1)


def yoke_leg(s, z, outer):
    """Cast A-frame leg: a post from foot to pins and two stays back to the tie bar."""
    top = REACH if outer else SWING
    edge = [(0.047,0),(0.034,0.16),(0.036,0.32),(0.048,SWING)]
    if outer:
        edge += [(0.032,0.55),(0.041,REACH)]
    edge = ease(edge)
    crown = [(0.027,top+0.043),(-0.027,top+0.043)]
    foot = [(-0.03,-0.045),(0.03,-0.045)]
    pts = edge+crown+[(-x,y) for x,y in edge[::-1]]+foot
    slab([(x*s,y) for x,y in pts],z-0.018,z+0.018,WEB,CAST)
    if outer or lod.full:
        # Slimmer than the post, and buried in its bosses at both ends.
        for y,wide in ((0,0.036),(SWING,0.039)):
            a,b = Vector((0,y,0)),Vector((TIE[0]*s,TIE[1],0))
            u = (b-a).normalized()
            v = Z.cross(u)
            edge = waist((b-a).length,wide,0.022,0.075,0.05)
            slab([((a+u*x+v*y).x,(a+u*x+v*y).y) for x,y in
                  (*edge,*((x,-y) for x,y in edge[::-1]))],z-0.013,z+0.013,WEB,CAST)
    if not (outer or lod.full):
        return
    n = lod(24,8,6)
    # The bracket hides the outer foot at a distance.
    for y,r in (*(((0,0.054),) if lod.full else ()),(SWING,0.056),
                *(((REACH,0.05),) if outer else ())):
        revolve((0,y,z),[(-0.021,r),(0.021,r)],TRIM,CAST,n)
    revolve((TIE[0]*s,TIE[1],z-0.021),[(0,0.037),(0.042,0.037)],TRIM,CAST,n)
    if lod.full:
        # Raised rib down the middle of the casting, on the face that shows.
        rib = [(0.014,0.066),(0.012,0.373),(-0.012,0.373),(-0.014,0.066)]
        slab([(x*s,y) for x,y in rib],z+0.017,z+0.024,TRIM,CAST)
        if outer:
            slab([(x*s,y) for x,y in ((0.012,0.509),(0.01,0.619),(-0.01,0.619),
                                      (-0.012,0.509))],z+0.017,z+0.024,TRIM,CAST)
            bolt(TIE[0]*s,TIE[1],z+0.021,0.02,EDGE,CAST)


def reverse_gear():
    """Both reverse yokes and reach rods. The reverser throws the two sides together, so
    each pair is one centre-line part, and its Chassis finish follows the rails."""
    pin = Vector((0,REACH,0))
    with part("ReverseYoke",YOKE,"Body"):
        marker(("ReverseYoke","ReverseYokeHanger"),(0,SWING,0))
        marker(("ReverseYoke","ReverseYokeEnd"),pin)
        if lod.near:
            for s in (-1,1):
                with place((0,0,0),s*X,Y,s*Z):
                    yoke_leg(s,GEAR+0.145,True)
                    yoke_leg(s,GEAR-0.145,False)
                    rail((TIE[0]*s,TIE[1],GEAR-0.145),(TIE[0]*s,TIE[1],GEAR+0.145),
                         0.024,WEB,CAST)
                    # The hanger pin is in two halves, clear of the bell crank's fork.
                    for t in ((-1,1) if lod.full else (1,)):
                        rail((0,SWING,GEAR+t*0.046),(0,SWING,GEAR+t*0.16),0.029,EDGE,CAST)
                    pin_cap(0,SWING,GEAR+0.166,0.041)
    with part("ReachRod",YOKE+pin,"Body"):
        end = REAR-YOKE-pin
        marker(("ReachRod","ReachRodEnd"),end)
        if lod.near:
            for s in (-1,1):
                with place((0,0,0),s*X,Y,s*Z):
                    z = GEAR+0.145
                    for t in (-1,1):
                        box((-0.055*s,0,z+t*0.029),(0.19,0.068,0.011),EDGE,CAST,
                            r=0.03 if lod.full else 0,n=5)
                    box((-0.13*s,0,z),(0.074,0.062,0.059),EDGE,CAST)
                    if lod.full:
                        with place((-0.166*s,0,z),Z*s,Y,-X*s):
                            revolve((0,0,0),[(0,0.0325),(0.05,0.0325),(0.08,0.027)],EDGE,CAST,18)
                    if lod.full:
                        rail((0,0,z-0.036),(0,0,z+0.036),0.023,EDGE,CAST)
                    pin_cap(0,0,z+0.035,0.034)
                    rail((-0.15*s,0,z),(end.x*s,end.y,1.455),0.027,EDGE,CAST)


def gear_frame(s):
    """Fixed bracket: a head on the running board, the yoke's feet and the bell crank."""
    x = YOKE.x
    box((x,2.054,s*1.09),(1.21,0.167,0.53),JET,CAST)
    # Two rear hangers swept forward under the yoke. The outer one stands clear of the
    # reach rod, which passes between it and the head.
    curve = [(-0.40,1.93),(-0.41,1.78),(-0.36,1.55),(-0.24,1.415),(-0.06,1.378),
             (0.036,1.361),(0.058,1.32),(0.036,1.279),(-0.02,1.262),(-0.27,1.29),
             (-0.45,1.46),(-0.55,1.76),(-0.58,1.93)]
    curve = ease(curve) if lod.full else [curve[i] for i in (1,3,5,7,9,10,11)]
    heel = [(0.02,1.284),*(p for p in curve[len(curve)//2:] if p[0]<-0.01)]
    heel.append((-0.58,2.133))
    with place((x,0,0),X*s,Y,Z*s):
        for z,top in ((1.07,1.975),(1.466,2.137)):
            pts = [(-0.40,top),*curve,(-0.58,top)]
            slab([(u*s,v) for u,v in pts],z-0.014,z+0.014,IRON,CAST)
            if lod.full:
                revolve((0,YOKE.y,z+0.013),[(0,0.05),(0.012,0.05)],TRIM,CAST,24)
                # Rolled flange on the hanger's back edge.
                tube([(u*s,v,z) for u,v in heel],0.018,IRON,CAST)
        if lod.full:
            rail((0,YOKE.y,1.052),(0,YOKE.y,1.147),0.031,EDGE,CAST)
        rail((0,YOKE.y,1.385),(0,YOKE.y,1.476),0.031,EDGE,CAST)
        pin_cap(0,YOKE.y,1.49 if lod.full else 1.479,0.038)
        box((-0.49*s,2.101,1.4025),(0.18,0.072,0.099),JET,CAST)
        if lod.full:
            for u in (-0.555,-0.425):
                bolt(u*s,2.101,1.48,0.017,EDGE,CAST)
        # Bell crank bearings, one each side of its hub.
        u = CRANK.x-x
        for z in (GEAR-0.0765,GEAR+0.0765):
            slab([((u+a)*s,v) for a,v in ((-0.12,1.976),(-0.068,1.88),(-0.05,1.82),
                  (0,1.798),(0.05,1.82),(0.068,1.88),(0.15,1.976))],
                 z-0.0115,z+0.0115,IRON,CAST)
        pin_cap(u*s,CRANK.y,GEAR+0.088,0.046)
        if lod.full:
            for a in (-0.53,-0.27,0.0,0.27,0.53):
                bolt(a*s,2.089,1.355,0.017,EDGE,CAST)
            for a in (-0.06,0.09):
                bolt((u+a)*s,1.943,GEAR+0.088,0.014,EDGE,CAST)


def valve_stem():
    """Stem and its small crosshead, sliding between the guide bars."""
    box((0,0,0),(0.082,0.146,0.098),TRIM,"Alloy")
    rod((0,0,0),(0.46,0,0),0.033,SILVER,"Alloy",18)
    # Nut and turned tail behind the block.
    rod((-0.059,0,0),(-0.036,0,0),0.036,EDGE,"Alloy",6)
    rod((-0.071,0,0),(-0.05,0,0),0.02,SILVER,"Alloy",14)


def cylinder(s):
    """Lagging around the 27-inch cylinder and piston valve, with domed heads."""
    with place((6.177,0.889,s*1.12),-Z,Y,X):
        n = lod(40,16,8)
        for y,r in ((0,0.433),(0.713,0.287)):
            revolve((0,y,0),[(-0.579,r),(0.597,r)],IRON,CAST,n)
            revolve((0,y,0),[(0.593,r*1.02),(0.639,r*1.02),
                              (0.657,r*0.954),(0.693,r*0.81),
                              (0.731,r*0.46),(0.744,r*0.242)],WEB,CAST,n)
            if lod.near:
                revolve((0,y,-0.672),[(0,r*0.734),(0.072,r*0.73),
                                      (0.078,r),(0.112,r)],TRIM,CAST,n)
                revolve((0,y,0.745),[(0,r*0.18),(0.014,r*0.153)],ALLOY,CAST,12)
            if lod.full:
                studs((0,y,0.658),r*0.906,16 if y==0 else 10,0.019,EDGE,CAST)
        # The outer jacket wraps both units. Leave the turned covers exposed.
        path = [(0.033,-0.426),(0.216,-0.388),(0.361,-0.259),(0.444,-0.093),
                (0.448,0.11),(0.426,0.637),(0.383,0.817),(0.26,0.956),
                (0.094,1.015),(-0.151,1.011),(-0.266,0.886),(-0.284,0.537),
                (-0.223,0.294),(-0.134,-0.397)]
        slab([(-s*x,y) for x,y in path],-0.581,0.58,"505151",CAST)
        if lod.near:
            for y in (0,0.713):
                revolve((0,y,-0.804),[(0,0.122),(0.054,0.122),
                                      (0.086,0.151),(0.141,0.153)],WEB,CAST,14)
        if lod.full:
            for d in (-0.567,0.526):
                pipe([(-s*x,y,d) for x,y in path[:10]],0.012,EDGE,CAST,6)
            tube([(0.007,0.95,0.137),(0.007,1.174,0.137),
                  (s*0.28,1.174,0.137),(s*0.44,1.366,0.137)],0.059,TRIM,CAST)
    with place((6.177,0.889,0),s*X,Y,s*Z):
        if lod.full:
            for x in (-0.506,-0.439,0.439,0.506):
                for y in (-0.042,0.621):
                    bolt(x,y,1.563,0.021,EDGE,CAST)
            box((0,0.281,1.57),(0.239,0.119,0.018),EDGE,CAST,r=0.057)
            panel((0,0.281,1.581),(0.209,0.097),IRON,CAST,0.045)
            for u in (-0.072,0.072):
                bolt(u,0.281,1.582,0.008,NICKEL,CAST)
        # Drain cocks on both ends feed the outlet at the rig marker.
        for x in (-0.455,0.455):
            rail((x,-0.377,1.228),(x,-0.483,1.228),0.043,BRASS,CAST)
            tube([(x,-0.461,1.228),(-0.037*s,-0.461,1.228),
                  (-0.037*s,-0.49,1.37)],0.024,EDGE,CAST)
    marker("Cock"+("R" if s>0 else "L"),(6.14,0.399,s*1.37))
    # Twin slide bars and the forward valve spindle.
    for y in (0.682,1.096):
        box((4.568,y,1.12*s),(1.976,0.087,0.202),EDGE,CAST)
        if lod.full:
            box((4.549,y,1.226*s),(1.904,0.034,0.016),TYRE,CAST)
    if not lod.full:
        rail((4.972,STEM,1.182*s),(5.694,STEM,1.182*s),0.048,EDGE,CAST)
    else:
        # Valve spindle guide and bolted gland, behind the combination lever.
        for y in (1.511,1.693):
            box((5.176,y,1.184*s),(0.672,0.032,0.122),EDGE,CAST)
        for x in (4.878,5.408):
            box((x,1.598,1.182*s),(0.055,0.223,0.127),TRIM,CAST)
            with place((x,1.598,1.247*s),s*X,Y,s*Z):
                for y in (-0.076,0.076):
                    bolt(0,y,0,0.016,NICKEL,CAST)
        # Packing nut where the stem enters the chest.
        with place((5.349,STEM,1.182*s),-Z,Y,X):
            revolve((0,0,0),[(0,0.044),(0.006,0.052),(0.034,0.052)],TRIM,CAST,18)
        rail((4.878,1.686,1.164*s),(4.762,2.271,1.164*s),0.031,WEB,CAST)
        tube([(4.117,2.223,1.179*s),(4.236,1.943,1.176*s),(4.729,1.86,1.177*s),
              (5.245,1.853,1.177*s),(5.412,1.684,1.161*s)],0.017,BRASS,CAST)
    if lod.near:
        for x in (3.682,5.281):
            box((x,0.889,0.994*s),(0.147,0.718,0.101),IRON,CAST)
            rail((x,1.207,s*1.011),(x-0.108,2.293,s*1.031),0.076,WEB,CAST)
            for y in (0.682,1.096):
                box((x,y,1.12*s),(0.13,0.137,0.248),TRIM,CAST)


def motion(side, s):
    dx,dy = (THROW,0) if s==1 else (0,THROW)
    axle = Vector((DRIVERS[1],RADIUS,0))
    crank = Vector((dx,dy,s*1.12))
    eccentric = Vector((-dy*0.45,dx*0.45,s*1.33))
    marker((MAIN,"Crank"+side),crank)
    marker((MAIN,"Eccentric"+side),eccentric)
    pin = axle+crank
    wrist = Vector((pin.x+sqrt(3.45**2-dy**2),RADIUS,pin.z))
    with part("SideRod"+side,pin,"Body"):
        with place((0,0,-s*0.163),s*X,Y,s*Z):
            pins = [((x-DRIVERS[1])*s,0,0) for x in DRIVERS]
            for a,b in zip(pins,pins[1:]):
                web(a,b,0.196,0.107)
            for p in pins:
                bearing(p,0.267,0.165,6)
    link("MainRod"+side,pin,wrist,s,0.201,0.122,0.242,0.143)
    with part("Crosshead"+side,wrist,"Body"):
        crosshead(s)
    baker(side,s,axle,eccentric,wrist)
    cylinder(s)


def crosshead(s):
    with place((0,0,0),s*X,Y,s*Z):
        box((0,0,-0.029),(0.397,0.311,0.183),WEB,"Alloy",r=0.05 if lod.near else 0,n=1)
        rail((s*0.146,0,0),(s*1.71,0,0),0.063,SILVER)
        for y in (-0.14,0.14):
            box((0,y,0),(0.417,0.057,0.226),EDGE,"Alloy")
        rail((0,0,0.054),(0,0,0.21),0.087,NICKEL)
        if not lod.full:
            # The full union link rocks on its own pivot.
            web((0,0,0.21),(0.63*s,-0.11,0.21),0.081,0.068)
        bearing((0,0,0.21),0.107,0.086,4)
        if lod.full:
            for x in (-0.16,0.16):
                for y in (-0.14,0.14):
                    bolt(x,y,0.114,0.014)


def running_gear():
    for i,x in enumerate(DRIVERS,1):
        with part("Driver"+str(i),(x,RADIUS,0),"Body"):
            rail((0,0,-0.783),(0,0,0.783),0.121,STEEL,CAST)
            for s in (-1,1):
                driver(i,s)
    for s,side in ((1,"R"),(-1,"L")):
        box((0.22,1.336,s*0.49),(10.32,0.931,0.163),JET,CAST)
        box((0,0.706,s*0.474),(8.23,0.207,0.202),IRON,CAST)
        if lod.near:
            for x in DRIVERS:
                leaf_spring(x,1.868,s*0.479,1.41)
                for t in (-1,1):
                    rail((x+0.64*t,1.899,s*0.49),(x+0.73*t,1.143,s*0.49),0.043,WEB,CAST)
                # Brake hangers sit between adjacent tyres, clear of the rods.
                u = x-0.972
                box((u,0.974,s*0.712),(0.112,0.38,0.154),TRIM,CAST)
                rail((u,0.812,s*0.825),(u-0.048,1.915,s*0.825),0.049,WEB,CAST)
                for v in ((0.84,1.309,1.764) if lod.full else (0.84,)):
                    rail((u,v,s*0.734),(u,v,s*0.886),0.06,EDGE,CAST)
        else:
            for x in DRIVERS:
                rail((x-0.972,0.795,s*0.843),(x-1.02,1.915,s*0.82),0.058,WEB,CAST)
        motion(side,s)
    reverse_gear()
    # The yoke throws its links well clear of the connecting links and bell cranks.
    for name in ("ReverseYoke","ReachRod","SwingLinkR","SwingLinkL"):
        parts[name].swing = "yoke"
    for name in ("ExpansionLinkR","ExpansionLinkL","BellCrankR","BellCrankL"):
        parts[name].swing = "link"
    truck(6.36,1.80,end="Pilot")
    truck(-5.95,1.60,0.533,end="Trailing")
