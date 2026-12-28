"""The town sheet: every surface of the depot, the company houses, the store and the chapel.

One 2048 px square holds colour, relief and roughness for all of them at 291 px to the
metre. Long strips run the whole width, so a wall repeats its brick only every 7 m and a
board is never stretched. X follows the grain and Y runs down, except on the roofs, where
X runs from the ridge to the eave.
"""
from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path

import numpy as np

from brush import Patch, ink, mix, smooth

_spec = spec_from_file_location("yard_trims",Path(__file__).resolve().parents[1]/"trackside/trims.py")
yard = module_from_spec(_spec)
_spec.loader.exec_module(yard)
painted,weathered,steel,arrises = yard.painted,yard.weathered,yard.steel,yard.arrises

SIZE = 2048
GUTTER = 8
RUN = 7.04              # metres in the full width of the sheet
COURSE = RUN/96         # one course of brick, 73 mm
COURSES = 18
SLATES = 7
PANE = 4                # rooms behind the windows

RECTS = {
    "brick":   ((0,0,2048,384),(RUN,COURSE*COURSES)),
    "board":   ((8,392,2032,220),(6.985,.756)),     # five clapboards
    "coat":    ((8,616,2032,216),(6.985,.7425)),    # three painted sticks, in the placement's colour
    "plank":   ((8,836,2032,168),(6.985,.5775)),    # three bare boards
    "tin":     ((8,1008,2032,296),(6.985,1.0175)),  # two roof pans, ridge on the left
    "slate":   ((8,1488,1008,408),(3.465,1.4)),
    "paver":   ((1024,1488,1016,304),(3.52,1.053)),
    "stone":   ((8,1904,500,136),(1.72,.468)),
    "lime":    ((516,1904,500,136),(1.72,.468)),
    "room":    ((1024,1800,480,240),(4.0,2.0)),     # four rooms side by side
    "iron":    ((1512,1800,200,112),(.80,.45)),
    "brass":   ((1512,1920,96,56),(.33,.19)),
    "enamel":  ((1616,1920,96,56),(.33,.19)),
    "slag":    ((1512,1984,96,56),(.33,.19)),
    "bulb":    ((1616,1984,96,56),(.33,.19)),
    "trunk":   ((1720,1800,160,112),(.80,.56)),
    "coal":    ((1888,1800,152,112),(.76,.56)),
    "cloth":   ((1720,1920,160,120),(.80,.60)),
    "ends":    ((1888,1920,120,120),(.24,.24)),
    "depot":   ((8,1312,472,88),(3.93,.73)),
    "road":    ((8,1408,472,48),(3.12,.32)),
    "tickets": ((488,1312,232,48),(1.58,.33)),
    "freight": ((488,1368,232,48),(1.58,.33)),
    "waiting": ((488,1424,232,48),(1.58,.33)),
    "bill0":   ((728,1312,104,160),(.60,.92)),
    "bill1":   ((840,1312,104,160),(.60,.92)),
    "bill2":   ((952,1312,104,160),(.60,.92)),
    "clock":   ((1064,1312,160,160),(.80,.80)),
    "coalco":  ((1232,1312,808,88),(5.6,.61)),
    "goods":   ((1232,1408,520,64),(4.2,.52)),
    "church":  ((1760,1408,280,64),(1.6,.366)),
}
# The same strip under two names: "coat" takes the placement's own colour, "paint" keeps its tint.
RECTS["paint"] = RECTS["coat"]
RECTS["siding"] = RECTS["board"]
BOARDS = {"board":5,"siding":5,"coat":3,"paint":3,"plank":3,"tin":2}


def strips(name, count):
    """Split a rectangle into boards with a gutter between them."""
    (left,top,w,h),(width,height) = RECTS[name]
    pitch = h//count
    clear = pitch-GUTTER if count>1 else h
    return [((left,top+i*pitch+(GUTTER//2 if count>1 else 0),w,clear),(width,height*clear/h))
            for i in range(count)]


def patch(name, seed, color, rough=.85, kind=Patch):
    rect,size = RECTS[name]
    return kind(rect,size,seed,color,rough)


class Loop(Patch):
    """A strip whose right edge runs into its left one."""
    def _cells(self, dx, dy, u, v):
        n = max(1,int(round(self.width/dx)))
        x = np.broadcast_to(self.x if u is None else u,self.shape)*n/self.width
        y = np.broadcast_to(self.y if v is None else v,self.shape)/dy
        i,j = np.floor(x).astype(np.int32),np.floor(y).astype(np.int32)
        fx,fy = x-i,y-j
        fx,fy = fx*fx*(3-2*fx),fy*fy*(3-2*fy)
        j -= j.min()
        grid = self.rng.standard_normal((j.max()+2,n)).astype(np.float32)
        a,b = i%n,(i+1)%n
        low = grid[j,a]*(1-fx)+grid[j,b]*fx
        high = grid[j+1,a]*(1-fx)+grid[j+1,b]*fx
        return low*(1-fy)+high*fy


def brickwork():
    """Common bond: five courses of stretchers, then one of headers. Hand-set, so no two agree."""
    p = patch("brick",11,"8f8474",.93,Loop)
    row = np.clip((p.y[:,0]/COURSE).astype(int),0,COURSES-1)
    face = np.full(p.shape,9.,dtype=np.float32)
    tone,warm,proud,burnt = (np.zeros(p.shape,dtype=np.float32) for _ in range(4))
    wobble = .0011*p.noise(.05,.02)
    for c in range(COURSES):
        rows = np.where(row==c)[0]
        header = c%6==2
        n = 64 if header else 32
        pitch = RUN/n
        shift = (.25 if header else .5*(c%2))
        x = (p.x[0]/pitch+shift)%n
        k = np.floor(x).astype(int)%n
        jitter = p.rng.uniform(-.0022,.0022,n)[k]
        dx = np.abs((x-np.floor(x)-.5)*pitch+jitter)
        dy = np.abs((p.y[rows,0]/COURSE-c-.5)*COURSE)[:,None]+p.rng.uniform(-.0012,.0012,n)[k][None,:]
        # Metres outside the brick. Negative is on its face.
        face[rows] = np.maximum(dx[None,:]-(pitch/2-.0052),dy-(COURSE/2-.0052))
        tone[rows] = p.rng.standard_normal(n)[k]
        warm[rows] = p.rng.standard_normal(n)[k]
        proud[rows] = p.rng.uniform(-1,1,n)[k]
        burnt[rows] = (p.rng.random(n)<(.34 if header else .09))[k]
    face += wobble
    on = smooth(.0018,-.0022,face)
    grit = p.noise(.006,.006,2)
    broad = p.noise(.5,.4,2)
    t = np.clip(.5+.23*tone+.10*grit+.10*broad,0,1)[...,None]
    clay = mix(mix(ink("6a3428"),ink("8d4a37"),np.clip(t*2,0,1)),ink("a9634a"),np.clip(t*2-1,0,1))
    clay = mix(clay,ink("97543a"),(.45*smooth(.6,1.9,warm))[...,None])
    clay = mix(clay,ink("5e3a35"),(.55*smooth(.7,1.9,-warm))[...,None])
    clay = mix(clay,ink("43302d"),(.72*burnt)[...,None])
    joint = mix(ink("857767"),ink("b3a48e"),np.clip(.5+.22*grit+.25*broad,0,1)[...,None])
    p.rgb[:] = mix(joint,clay,on[...,None])
    p.relief += .0052*on+.0011*proud*on+.0006*grit
    # Arrises knocked off here and there, and lime washed out over the face below.
    chip = smooth(1.15,1.6,.9*p.noise(.02,.014,2)+.45*smooth(-.012,0,face))*on
    p.tint("a8705a",.5*chip)
    p.relief -= .003*chip
    p.tint("c0b3a0",.24*smooth(.9,2.2,p.noise(.16,.22,3))*on)
    p.tint("2c2422",.20*smooth(.5,1.9,p.noise(.30,.5,3)))
    p.cavity(.010,.004,.42)
    p.rough += -.05*on*burnt
    return p


def siding():
    """Clapboards in worn white lead. Each house gives them its colour."""
    faces = []
    for i,(rect,size) in enumerate(strips("board",5)):
        p = Patch(rect,size,31+i,rough=.88)
        painted(p,"bdb9ae","dedbd1","f1efe7",wood=("4a4239","7a7065","a69c8c"),wear=[-.42,-.26,-.46,-.12,-.34][i],
                edges=.45,fleck=(.16,.005),cover=.3,ring=.012,pith=[1.6,.4,-.7,2.2,.6][i],checks=5,
                knots=[(),((2.2,.05,.009),),((5.1,.08,.010),),(),((1.1,.07,.008),(4.0,.04,.009))][i])
        for x in np.arange(.20,p.width,.4064):       # studs at sixteen inches
            y = p.height*.80+p.rng.uniform(-.004,.004)
            x += p.rng.uniform(-.008,.008)
            p.tint("7a5138",.45*p.runs([(x,y)],.05,.004,.001))
            p.head(x,y,.0035,.0008,"8a7a68")
        p.shade(1-.12*smooth(.45,1.7,p.noise(.6,.03,2)))
        p.shade(1-.30*smooth(p.height*.93,p.height,p.y))
        faces.append(p)
    return faces


def sticks():
    """Painted trim: posts, sashes, brackets, cornices."""
    faces = []
    for i,(rect,size) in enumerate(strips("coat",3)):
        p = Patch(rect,size,51+i,rough=.80)
        painted(p,"bfbbb0","e0ddd3","f2f0e9",wood=("463e36","766c60","a2978a"),wear=[-.34,-.16,-.26][i],
                edges=.75,fleck=(.15,.0055),cover=.45,ring=.016,pith=[.4,1.4,-.5][i],checks=[5,8,6][i],
                knots=[((1.9,.10,.012),),(),((4.6,.06,.013),)][i])
        p.tint("857d6c",.16*smooth(.5,1.8,p.noise(.45,.07,2)))
        arrises(p,.009,.003,.28,"8d8372")
        p.cavity(.006,.003,.35)
        faces.append(p)
    return faces


def planks():
    faces = []
    for i,(rect,size) in enumerate(strips("plank",3)):
        p = Patch(rect,size,71+i,rough=.92)
        weathered(p,*[("3d342b","726657","a2967f"),("40372e","7a6d5c","aa9d87"),
                      ("362e26","685c4d","978a75")][i],contrast=1.1,
                  **[dict(ring=.017,pith=.45,checks=8,knots=((.8,.10,.014),(4.4,.05,.013))),
                     dict(ring=.011,pith=1.5,checks=11),
                     dict(ring=.018,pith=.2,checks=8,knots=((2.7,.11,.017),))][i])
        p.tint("4c4032",.40*smooth(.3,1.6,p.noise(.5,.08)))
        arrises(p,.008,.004,.35,"a79c88")
        for x in np.arange(.3,p.width,.61):
            for y in (.25*p.height,.75*p.height):
                p.tint("5b3a25",.45*smooth(.03,.002,np.hypot((p.x-x)/1.6,p.y-y)))
                p.head(x,y,.0045,-.001,"33271f")
        p.cavity(.006,.0025,.5)
        faces.append(p)
    return faces


def pans():
    """Terne roofing: old paint, thin near the ridge, rust that runs for the eave."""
    faces = []
    for i,(rect,size) in enumerate(strips("tin",2)):
        p = Patch(rect,size,91+i,rough=.62)
        broad = p.noise(.8,.3,3)
        fine = p.noise(.02,.012,2)
        t = np.clip(.5+.20*broad+.07*fine,0,1)[...,None]
        p.rgb[:] = mix(mix(ink("8f8d87"),ink("b3b1aa"),np.clip(t*2,0,1)),ink("cfcdc5"),np.clip(t*2-1,0,1))
        run = p.noise(1.6,.018,2)+.6*p.noise(.7,.05,2)
        worn = .55*p.noise(.10,.03,3)+.5*run+.35*broad+(.10 if i else -.22)
        for x in (1.72,3.44,5.16):                  # cross seams hold the wet
            d = p.x-x
            p.relief += .003*smooth(.012,.004,np.abs(d))
            p.shade(1-.38*np.where(d>0,np.exp(-np.clip(d,0,9)/.018),0))
            worn = worn+.8*np.where(d>-.01,np.exp(-np.clip(d,0,9)/.22),0)*smooth(-.4,1.2,p.noise(.2,.02))
        edge = np.minimum(p.y,p.height-p.y)
        worn = worn+.35*smooth(.03,0,edge)
        halo,bare = smooth(.55,1.7,worn),smooth(1.35,1.75,worn)
        p.tint("a07a5c",.55*halo)
        p.tint("6e4229",.80*bare)
        p.tint("8c5430",.5*bare*smooth(0,1.4,fine))
        p.relief += .0012*p.noise(.5,.16,2)-.0004*bare
        p.rough += .26*bare+.12*halo
        p.shade(1-.30*smooth(.4,1.9,p.noise(2.2,.03,2)))
        faces.append(p)
    return faces


def slates():
    """Buckingham slate, seven courses. Thickness, slipped corners and lichen."""
    p = patch("slate",111,"5b6066",.74)
    exposure = p.height/SLATES
    course = np.clip((p.y[:,0]/exposure).astype(int),0,SLATES-1)
    fall = (p.y/exposure)%1
    tone,hue,gap = (np.zeros(p.shape,dtype=np.float32) for _ in range(3))
    butt = np.zeros(p.shape,dtype=np.float32)
    for c in range(SLATES):
        rows = np.where(course==c)[0]
        n = 14
        # Every other course starts half a slate along. The strip ends on a joint.
        edges = (np.arange(-1,n+2)+.5*(c%2))*p.width/n+np.r_[0,0,p.rng.uniform(-.012,.012,n-1),0,0]
        k = np.clip(np.searchsorted(edges,p.x[0])-1,0,n+1)
        near = np.min(np.abs(p.x[0][None,:]-edges[:,None]),axis=0)
        tone[rows] = p.rng.standard_normal(n+2)[k]
        hue[rows] = p.rng.standard_normal(n+2)[k]
        butt[rows] = p.rng.uniform(0,.016,n+2)[k]
        gap[rows] = smooth(.006,.002,near)
    cleft = p.noise(.05,.03,3)
    t = np.clip(.5+.24*tone+.10*cleft,0,1)[...,None]
    p.rgb[:] = mix(mix(ink("3b4046"),ink("5a6067"),np.clip(t*2,0,1)),ink("7d8288"),np.clip(t*2-1,0,1))
    p.tint("5d525c",.55*smooth(.7,1.8,hue))
    p.tint("59645a",.50*smooth(.8,1.9,-hue))
    p.tint("7a6a57",.55*smooth(1.7,2.1,np.abs(hue)))
    drop = fall*exposure
    head = drop<butt                       # the slate above ends a little lower here
    p.relief += .009*np.where(head,1.0,np.clip(drop/exposure,0,1))-.008*gap+.0009*cleft
    p.shade(1-.52*np.where(drop>=butt,np.exp(-np.clip(drop-butt,0,1)/.012),0))
    p.shade(1-.60*gap)
    p.tint("9a9c98",.25*smooth(exposure*.86,exposure*.99,drop))
    spots = smooth(1.5,2.3,p.noise(.018,.018,2)+.6*p.noise(.35,.30))
    p.tint("8f9280",.42*spots)
    p.tint("2c2e30",.30*smooth(.4,1.7,p.noise(.12,.6,2)))
    p.rough += .16*spots
    return p


def paving():
    """Platform brick laid flat in running bond, polished by boots along the middle."""
    p = patch("paver",131,"6f675c",.86)
    n,rows = 16,10
    pitch,course = p.width/n,p.height/rows
    r = np.clip((p.y[:,0]/course).astype(int),0,rows-1)
    face,tone,hue,tilt = (np.zeros(p.shape,dtype=np.float32) for _ in range(4))
    for c in range(rows):
        band = np.where(r==c)[0]
        x = p.x[0]/pitch+.5*(c%2)
        k = np.floor(x).astype(int)
        dx = np.abs(x-k-.5)*pitch
        dy = np.abs(p.y[band,0]-(c+.5)*course)[:,None]
        face[band] = np.maximum(dx[None,:]-(pitch/2-.0035),dy-(course/2-.0035))
        tone[band] = p.rng.standard_normal(n+1)[k]
        hue[band] = p.rng.standard_normal(n+1)[k]
        tilt[band] = p.rng.uniform(-1,1,n+1)[k]
    face += .001*p.noise(.04,.03)
    on = smooth(.0025,-.005,face)
    grit = p.noise(.005,.005,2)
    t = np.clip(.5+.22*tone+.09*grit,0,1)[...,None]
    clay = mix(mix(ink("5e3d33"),ink("7f5646"),np.clip(t*2,0,1)),ink("9b725d"),np.clip(t*2-1,0,1))
    clay = mix(clay,ink("6b5a52"),(.5*smooth(.5,1.8,hue))[...,None])
    p.rgb[:] = mix(mix(ink("4b453c"),ink("7e7565"),np.clip(.5+.3*grit,0,1)[...,None]),clay,on[...,None])
    p.relief += .004*on+.0014*tilt*on
    p.tint("8f8676",.28*smooth(.2,1.8,p.noise(.5,.4,3)))
    p.tint("2b2622",.35*smooth(.9,2.0,p.noise(.18,.14,3)))
    p.tint("4d5232",.5*(1-on)*smooth(.6,1.5,p.noise(.3,.2,2)))
    p.cavity(.008,.003,.4)
    p.rough -= .14*on*smooth(-.4,1.2,p.noise(.6,.5))
    return p


def rubble(name, seed, tones, tooling):
    """Quarried stone with no joints. Every block is modelled and cut from another part."""
    p = patch(name,seed,tones[1],.92)
    a,b,c = p.noise(.30,.10,3),p.noise(.05,.03,3),p.noise(.007,.007,2)
    t = np.clip(.5+.20*a+.14*b+.09*c,0,1)[...,None]
    p.rgb[:] = mix(mix(ink(tones[0]),ink(tones[1]),np.clip(t*2,0,1)),ink(tones[2]),np.clip(t*2-1,0,1))
    p.tint("8a5f3c",.38*smooth(.8,2.0,p.noise(.22,.05,3)))
    p.tint("4a443b",.34*smooth(.6,1.9,p.noise(.10,.12,3)))
    p.tint("6f7258",.30*smooth(1.0,2.0,p.noise(.06,.05,3)))
    p.relief += tooling*(.0045*b+.0016*c)+.0005*c
    if tooling<1:                                   # sawn stone still shows the drag of the chisel
        p.relief += .0009*np.sin((p.x+.35*p.y)*2*np.pi/.016+.6*b)
    p.cavity(.012,.004,.35)
    return p


def rooms():
    """What a window shows from outside: a shade, a pair of curtains, a lamp-lit wall."""
    p = patch("room",171,"1d1a17",.12)
    w = p.width/PANE
    u = (p.x/w)%1
    k = np.floor(p.x/w).astype(int)[0]
    v = p.y/p.height
    p.rgb[:] = mix(ink("51463a"),ink("2c2620"),smooth(.1,1,np.broadcast_to(v,p.shape))[...,None])
    fold = .5+.5*np.sin(u*2*np.pi*13+1.1*np.sin(v*3))
    cloth = mix(ink("a3967b"),ink("d8ccb0"),np.broadcast_to(fold,p.shape)[...,None])
    side = np.minimum(u,1-u)
    part = .13+.16*v**1.5
    curtain = (side<part)&(k==1)[None,:]
    lace = (v>.52)&(v<.99)&((k==2)[None,:])
    rows = np.broadcast_to(v,p.shape)
    p.rgb[:] = np.where(curtain[...,None],cloth*(.55+.45*smooth(0,.10,part-side))[...,None],p.rgb)
    weave = .84+.10*np.sin(p.x*2*np.pi/.017)*np.sin(p.y*2*np.pi/.017)
    # Sprigs worked into the net, and a scalloped hem.
    sprig = np.hypot(((p.x/.125+.5*(np.floor(p.y/.11)%2))%1-.5)*.125,((p.y/.11)%1-.5)*.11)
    weave += .16*smooth(.030,.022,sprig)-.14*smooth(.012,.008,sprig)
    weave *= .80+.20*np.sin(u*2*np.pi*9+.8)
    p.rgb[:] = np.where(lace[...,None],cloth*weave[...,None]*.80,p.rgb)
    # A roller shade, drawn to a different height on each side of the building.
    drawn = np.array([.34,.16,.22,.0])[k][None,:]
    shade = rows<drawn
    buff = ink("a8925f")*(.75+.2*rows/np.maximum(drawn,.01))[...,None]
    p.rgb[:] = np.where(shade[...,None],buff,p.rgb)
    p.shade(1-.5*np.where(rows>=drawn,np.exp(-(rows-drawn)/.012),0)*(drawn>0))
    # Shelves and a picture rail, only just there.
    dim = (k==3)[None,:]&(np.abs(((v*5)%1)-.5)>.46)
    p.tint("57493a",.8*dim)
    p.tint("6d5a43",.6*((k==3)[None,:]&(((u*9)%1)<.62)&(((v*5)%1)>.56-.2*np.sin(np.floor(u*9)*7))
                        &(((v*5)%1)<.96)&(v>.2)))
    p.relief += .0007*p.noise(.35,.28)+.0002*p.noise(.09,.08)      # drawn glass is never flat
    p.rough[:] = .10
    p.tint("6d675a",.22*smooth(.90,1,rows)+.10*smooth(.93,1,2*np.abs(u-.5)))
    return p


def fittings():
    out = []
    p = patch("iron",181,"2b2927",.55)
    steel(p,"1e1d1c","302e2b","4c4843",rust=.40,streak=.2,gloss=.50)
    out.append(p)
    p = patch("brass",182,"9a7a3c",.36)
    t = np.clip(.5+.24*p.noise(.05,.04,3),0,1)[...,None]
    p.rgb[:] = mix(ink("5c4722"),ink("b8944e"),t)
    out.append(p)
    p = patch("enamel",183,"e8e4d8",.30)
    p.shade(1-.12*smooth(.2,1.8,p.noise(.06,.05,3)))
    p.tint("6b4a33",.8*smooth(1.75,1.9,p.noise(.02,.02,2)))
    out.append(p)
    p = patch("slag",184,"3a352f",.98)
    p.rgb[:] = mix(ink("221f1c"),ink("585046"),np.clip(.5+.25*p.noise(.02,.02,3),0,1)[...,None])
    p.relief += .004*p.noise(.02,.02,3)
    out.append(p)
    p = patch("bulb",185,"ffffff",.2)
    out.append(p)
    # A steamer trunk: canvas, hardwood slats, brass at the corners.
    p = patch("trunk",186,"5a4a36",.80)
    p.rgb[:] = mix(ink("3f4637"),ink("6d7058"),np.clip(.5+.2*p.noise(.12,.10,3)+.1*p.noise(.006,.006),0,1)[...,None])
    for y in (.07,.28,.49):
        near = np.abs(p.y-y)
        p.tint("7d5c37",.95*smooth(.030,.026,near))
        p.relief += .004*smooth(.030,.024,near)
        p.shade(1-.4*np.exp(-np.clip(p.y-y-.028,0,9)/.008)*(p.y>y+.028))
    for x in (.02,.40,.78):
        near = np.abs(p.x-x)
        p.tint("3a2a1f",.9*smooth(.024,.020,near))
        p.relief += .003*smooth(.024,.02,near)
        for y in np.arange(.03,.56,.05):
            p.head(x,y,.006,.002,"a88a4c")
    p.shade(1-.3*smooth(.3,1.8,p.noise(.08,.07,3)))
    out.append(p)
    p = patch("coal",187,"17171a",.55)
    p.rgb[:] = mix(ink("0c0c0e"),ink("37363a"),np.clip(.35+.26*p.noise(.05,.04,3),0,1)[...,None])
    p.relief += .012*p.noise(.05,.05,3)
    p.rough[:] = np.clip(.55+.18*p.noise(.04,.04,2),.25,.9)
    out.append(p)
    p = patch("cloth",188,"dad5c8",.95)
    p.shade(1-.05*(np.sin(p.x*2*np.pi/.012)*np.sin(p.y*2*np.pi/.012)))
    p.shade(1-.16*smooth(-.4,1.6,p.noise(.16,.5,2)))
    out.append(p)
    p = patch("ends",189,"7d6c57",.92)
    r = np.hypot(p.x-.09,p.y-.15)
    ring = .5+.5*np.sin(r*2*np.pi/.009+.8*p.noise(.04,.04))
    p.rgb[:] = mix(ink("55483a"),ink("9a8a71"),np.clip(ring*.6+.2+.12*p.noise(.02,.02),0,1)[...,None])
    out.append(p)
    return out


def enamelled(name, seed, field, letters, lines, text, border=True):
    """A painted board. `lines` are (words, middle, height, width) as shares of the board."""
    p = patch(name,seed,field,.55)
    p.shade(1+.05*p.noise(.6,.05,3))
    if border:
        inset = .032 if p.height>.4 else .022
        edge = np.minimum(np.minimum(p.x,p.width-p.x),np.minimum(p.y,p.height-p.y))
        p.tint(letters,.85*smooth(.007,.004,np.abs(edge-inset)))
    for words,y,h,w in lines:
        p.tint(letters,.97*text(words,p.w,p.h,(p.w*.5,p.h*y),p.h*h,p.w*w if w else None,.012))
    worn = smooth(1.0,1.9,p.noise(.10,.02,3)+.3*p.noise(.5,.2))
    p.tint("5a4b3c",.42*worn)
    p.shade(1-.18*smooth(.3,1.8,p.noise(.05,.30,2)))
    p.rough += .3*worn
    return p


def bills(text):
    """Three notices for the wall, all of the railroad's own printing."""
    out = []
    for i,(paper,inks,lines) in enumerate((
            ("cfc3a2","7a2a1d",(("LAUREL GAP",.10,.085,.80),("LIMITED",.215,.11,.74),("DAILY",.80,.055,.34),
                                ("RIDGE & HOLLOW R.R.",.905,.045,.80))),
            ("c9c2ae","23303a",(("TIME TABLE",.09,.075,.78),("No. 41",.18,.05,.30))),
            ("c7a45a","2b211a",(("MINERS'",.10,.07,.6),("PICNIC",.215,.13,.82),("AND BRASS BAND",.33,.05,.78),
                                ("SATURDAY",.80,.075,.70),("ALL WELCOME",.90,.045,.6))))):
        p = patch(f"bill{i}",211+i,paper,.90)
        for words,y,h,w in lines:
            p.tint(inks,.9*text(words,p.w,p.h,(p.w*.5,p.h*y),p.h*h,p.w*w,.01))
        u,v = p.x/p.width,p.y/p.height
        if i==0:                                    # the viaduct at evening
            box = (u>.09)&(u<.91)&(v>.31)&(v<.74)
            t = np.clip((v-.31)/.43,0,1)
            sky = mix(ink("dc9a4c"),ink("ecd29a"),np.broadcast_to(t,p.shape)[...,None])
            p.rgb[:] = np.where(box[...,None],sky,p.rgb)
            ridge = .56+.03*np.sin(u*9)+.02*np.sin(u*23+1)
            p.tint("6d4a4e",.95*(box&(v>ridge)))
            p.tint("34302f",.95*(box&(v>.65+.03*np.sin(u*7+2))))
            p.tint("2a1d1b",.95*(box&(((v>.485)&(v<.505))|((v>.5)&(np.abs(((u*5.2)%1)-.5)>.45)))))
            p.tint("7a2a1d",.95*(box&(v>.455)&(v<.485)&(u>.32)))
        elif i==1:
            row = np.floor((v-.25)/.034)
            print_ = (v>.25)&(v<.93)&(((v-.25)/.034)%1<.45)&(u>.10)&(u<.90)&(((u*6)%1)<.72)
            p.tint(inks,.62*print_*(.6+.4*np.sin(row*5.1+np.floor(u*6)*2.7)))
            p.tint(inks,.8*(np.abs(u-.5)<.004)*(v>.24)*(v<.94))
        else:
            box = (u>.12)&(u<.88)&(v>.42)&(v<.72)
            p.tint(inks,.75*(box&(np.abs(np.sin(u*22)*.05+.57-v)<.06)))
        p.tint("8a7a5a",.35*smooth(.3,1.8,p.noise(.12,.10,3)))
        edge = np.minimum(np.minimum(p.x,p.width-p.x),np.minimum(p.y,p.height-p.y))
        p.tint("6f5f44",.5*smooth(.012,0,edge+.004*p.noise(.03,.03)))
        out.append(p)
    return out


def dial():
    p = patch("clock",221,"e9e2cd",.40)
    x,y = p.x-p.width/2,p.y-p.height/2
    r,a = np.hypot(x,y)/(p.width/2),np.arctan2(x,-y)
    minute = np.abs(((a/(2*np.pi)*60+.5)%1)-.5)*2*np.pi/60*r
    hour = np.abs(((a/(2*np.pi)*12+.5)%1)-.5)*2*np.pi/12*r
    p.tint("1b1916",.95*(((r>.84)&(r<.92)&(minute<.008))|((r>.66)&(r<.92)&(hour<.026))))
    p.tint("1b1916",.95*(np.abs(r-.94)<.008))
    p.tint("7a6a4c",.35*smooth(.6,1.0,r)*smooth(-.4,1.4,p.noise(.2,.2,2)))
    p.tint("22201c",smooth(.965,.985,r))
    return p


def sheet(text):
    green,cream = "1f2b25","c6b78c"
    return [
        brickwork(),*siding(),*sticks(),*planks(),*pans(),slates(),paving(),
        rubble("stone",151,("7a6a55","a08c6f","bfab8b"),1.0),
        rubble("lime",152,("948b7b","b7ad9a","d0c7b4"),.35),
        rooms(),*fittings(),
        enamelled("depot",201,green,cream,(("LAUREL GAP",.5,.50,.80),),text),
        enamelled("road",202,"5a2219",cream,(("RIDGE & HOLLOW R.R.",.5,.52,.82),),text),
        enamelled("tickets",203,green,cream,(("TICKETS",.5,.52,.50),),text),
        enamelled("freight",204,green,cream,(("FREIGHT",.5,.52,.50),),text),
        enamelled("waiting",205,green,cream,(("WAITING ROOM",.5,.50,.78),),text),
        *bills(text),dial(),
        enamelled("coalco",206,"d9d0b8","3a2219",(("RIDGE & HOLLOW COAL CO.",.5,.52,.86),),text),
        enamelled("goods",207,"d9d0b8","2a3630",(("GENERAL MERCHANDISE",.5,.50,.82),),text),
        enamelled("church",208,"e6e2d6","2b2823",(("LAUREL GAP CHAPEL",.5,.46,.82),),text,border=False),
    ]


def compose(patches):
    """Blit every patch, then run its border out into the gutter. A loop has no left or right border."""
    color = np.empty((SIZE,SIZE,3),dtype=np.float32)
    color[:] = ink("5a5148")
    normal = np.zeros((SIZE,SIZE,3),dtype=np.float32)
    normal[...,2] = 1
    rough = np.full((SIZE,SIZE),.85,dtype=np.float32)
    g = GUTTER//2
    for p in patches:
        relief = np.pad(p.relief,((0,0),(1,1)),mode="wrap" if isinstance(p,Loop) else "edge")
        dy,dx = (d[:,1:-1] for d in np.gradient(relief))
        n = np.stack((-dx*p.w/p.width,dy*p.h/p.height,np.ones(p.shape,dtype=np.float32)),axis=-1)
        n /= np.linalg.norm(n,axis=-1,keepdims=True)
        rows,columns = (np.arange(max(a-g,0),min(a+size+g,SIZE)) for a,size in ((p.top,p.h),(p.left,p.w)))
        area = np.ix_(rows,columns)
        pick = np.ix_(np.clip(rows-p.top,0,p.h-1),np.clip(columns-p.left,0,p.w-1))
        color[area] = np.clip(p.rgb,0,1)[pick]
        normal[area] = n[pick]
        rough[area] = np.clip(p.rough,.06,1)[pick]
    return color,normal,rough
