"""The trackside sheet: every surface of the tank, signal, crossing sign and mail cart.

One 2048 px square holds colour, relief and roughness for all four models, so a
yard full of them shares three maps. Rectangles are (left, top, width, height) in
pixels with the real size in metres. Members take the strip that suits them:
timber runs along X, gravity runs down Y.
"""
import numpy as np

from brush import Patch, blur, ink, lumber, mix, smooth

SIZE = 2048
GUTTER = 8

# The tub, in metres. The painter needs the hoops to hang shadows and rust below them.
STAVES = 24             # on the strip, about 13 cm wide each
SECTOR = 3.2            # a sixth of the way round. Every other sector is mirrored
WALL = 4.4
# Heights above the foot of the staves. Water pressure sets the spacing.
HOOPS = (.16,.40,.66,.94,1.24,1.57,1.93,2.33,2.78,3.46,4.12)
NAME = (2.84,3.40)      # the lettered band between two hoops

RECTS = {
    "staves":  ((8,8,1024,704),(SECTOR,WALL)),
    "roof":    ((1040,8,560,520),(1.0,3.75)),       # X is a sixth of the way round
    "spout":   ((1040,536,560,176),(3.2,.80)),
    "gauge":   ((1608,8,48,704),(.26,3.9)),
    "case":    ((1664,8,216,384),(.66,1.17)),
    "side":    ((1888,8,152,384),(.46,1.17)),
    "disc":    ((1664,400,272,272),(.96,.96)),
    "timber":  ((8,720,2032,320),(6.77,1.28)),      # four faces of 72 px
    "name":    ((8,1048,2032,96),(2*SECTOR,NAME[1]-NAME[0])),
    "planks":  ((1040,1152,1000,168),(3.4,.66)),    # three boards
    "railroad":((8,1152,976,120),(1.9,.234)),
    "crossing":((8,1280,976,120),(1.9,.234)),
    "post":    ((1040,1328,1000,64),(4.0,.16)),
    "mast":    ((8,1400,2032,64),(6.0,.46)),        # Y goes all the way round
    "bed":     ((1040,1472,1000,64),(2.2,.16)),
    "green":   ((1040,1544,1000,64),(2.2,.14)),
    "red":     ((1040,1616,1000,40),(2.4,.10)),
    "bar":     ((1040,1664,1000,64),(3.4,.10)),     # two iron straps of 28 px
    "black":   ((8,1472,512,264),(1.7,.88)),
    "iron":    ((528,1472,456,264),(1.5,.87)),
    "stone":   ((8,1744,288,288),(.80,.80)),
    "canvas":  ((304,1744,416,288),(1.34,.93)),
    "trunk":   ((728,1744,304,288),(.92,.62)),
    "lens":    ((1944,400,64,256),(.25,1.0)),       # white, approach, stop, lamp
    "sill":    ((1040,1736,1000,64),(2.2,.14)),
    "pouch":   ((1040,1808,416,232),(1.34,.75)),
    "ends":    ((1464,1808,112,112),(.32,.32)),
    "grate":   ((1584,1808,128,128),(.60,.60)),
    "plate":   ((1720,1808,144,88),(.36,.22)),
    "leather": ((1720,1904,144,32),(.60,.05)),
    "caution": ((1872,1808,168,128),(.50,.38)),
    "rope":    ((1464,1944,576,16),(2.4,.03)),
    "chain":   ((1464,1968,576,24),(2.4,.05)),
    "paper":   ((1944,664,96,44),(.72,.26)),        # a front page, then the folded edges
}


def patch(name, seed, color, rough=.85):
    rect,size = RECTS[name]
    return Patch(rect,size,seed,color,rough)


def strips(name, count):
    """Split a rectangle into boards with a gutter between them."""
    (left,top,w,h),(width,height) = RECTS[name]
    pitch = h//count
    clear = pitch-GUTTER if count>1 else h
    return [((left,top+i*pitch+(GUTTER//2 if count>1 else 0),w,clear),(width,height*clear/h))
            for i in range(count)]


def arrises(p, reach=.012, drop=.005, wear=.5, color="8f8069"):
    """Rounded long edges. The bare corner is paler than the face beside it."""
    edge = np.minimum(p.y,p.height-p.y)+.0025*p.noise(.12,.02)
    t = smooth(reach,0,edge)
    p.relief -= drop*t*t
    p.tint(color,wear*smooth(.25,.9,t)*smooth(-1.2,.9,p.noise(.35,.01)))


def weathered(p, dark, body, pale, contrast=1.0, **grain):
    tone,crack = lumber(p,**grain)
    t = np.clip(.5+contrast*(.30*tone+.20*p.noise(1.1,p.height*.8)),0,1)
    lo = mix(ink(dark),ink(body),smooth(0,.55,t)[...,None])
    p.rgb[:] = mix(lo,ink(pale),(.9*smooth(.5,1,t))[...,None])
    p.shade(1-.68*crack)
    return tone,crack


def timber():
    """Creosoted structural timber gone brown and grey. The right end is the foot of a post."""
    faces = []
    makes = [dict(ring=.021,pith=.35,knots=((1.35,.14,.019),(4.4,.21,.023)),checks=7),
             dict(ring=.013,pith=1.5,checks=11),
             dict(ring=.024,pith=.72,knots=((2.9,.09,.026),),checks=6),
             dict(ring=.016,pith=-.5,checks=9,knots=((5.2,.17,.016),))]
    for i,((rect,size),make) in enumerate(zip(strips("timber",4),makes)):
        p = Patch(rect,size,410+i,rough=.86)
        dark,body,pale = [("2a211b","544437","8a7a66"),("2d241d","5b4b3d","94866f"),
                          ("261f1a","4d3f33","82725e"),("2b231d","564739","8d7e68")][i]
        weathered(p,dark,body,pale,**make)
        # Creosote bleeds along the grain; sun has bleached what the rain reaches.
        bleed = smooth(.1,1.5,p.noise(.9,.06)+.35*p.noise(.18,.018))
        p.tint("211912",.55*bleed)
        p.tint("a19279",.34*smooth(.35,1.7,p.noise(.7,.09)-.6*bleed))
        # Iron salts below old spikes.
        for _ in range(5):
            x,y = p.rng.uniform(.3,p.width-1.3),p.rng.uniform(.2,.8)*p.height
            d = np.hypot((p.x-x)/5,p.y-y)
            p.tint("2a2224",.5*smooth(.024,.003,d))
            p.tint("7a4a2c",.35*smooth(.02,.0,np.hypot((p.x-x+.03)/7,p.y-y)))
            p.head(x,y,.0085,.0015,"4a3428")
        arrises(p,.014,.006,.55)
        # Splash and moss at the foot, black damp just above the footing.
        up = p.width-p.x
        damp = smooth(.95,.0,up+.16*p.noise(.12,.05))
        p.shade(1-.46*damp)
        p.tint("6e5b43",.52*smooth(.62,.05,up+.13*p.noise(.05,.025)))
        moss = smooth(.50,.0,up+.16*p.noise(.06,.03,2))*smooth(-.2,1.0,p.noise(.022,.013,2))
        p.tint("454a2a",.62*moss)
        p.tint("6a6c3a",.30*moss*smooth(.2,1.3,p.noise(.011,.009)))
        p.relief += .0025*moss*(1+.5*p.noise(.012,.012))
        p.cavity(.007,.003,.55)
        p.rough += .06*moss-.10*bleed
        faces.append(p)
    return faces


def planks():
    """Silvered decking, ladder rails and crates, never painted."""
    faces = []
    for i,(rect,size) in enumerate(strips("planks",3)):
        p = Patch(rect,size,520+i,rough=.9)
        weathered(p,*[("3b332b","70665a","a59b8a"),("40372d","7b6f60","aea491"),
                      ("352d26","665b4e","988d7b")][i],contrast=1.15,
                  **[dict(ring=.017,pith=.45,checks=8,knots=((.8,.10,.016),(2.45,.06,.013))),
                     dict(ring=.011,pith=1.4,checks=10),
                     dict(ring=.019,pith=.2,checks=7,knots=((1.7,.11,.02),))][i])
        p.tint("4c4032",.45*smooth(.3,1.6,p.noise(.5,.08)))
        arrises(p,.010,.005,.45,"a79c88")
        for x in (.05,p.width-.05):
            for y in (.27*p.height,.73*p.height):
                p.tint("5b3a25",.5*smooth(.03,.002,np.hypot((p.x-x)/1.6,p.y-y)))
                p.head(x,y,.006,.001,"3a2c23")
        p.cavity(.006,.0025,.55)
        faces.append(p)
    return faces


def tub():
    """A sixth of the wall. Staves, open joints, seepage, lime, algae and rust from the hoops."""
    p = patch("staves",77,"6d4534",.84)
    pitch = p.width/STAVES
    u = p.x/pitch
    k = np.floor(u).astype(int)[0]
    f = (u-np.floor(u)-.5)*pitch            # metres from the middle of a stave
    up = p.height-p.y                       # height above the foot

    def each(low, high):
        return p.rng.uniform(low,high,STAVES)[k][None,:]

    # Each stave starts its own grain somewhere else in the tree.
    shift = each(0,40)
    across = np.broadcast_to(p.x,p.shape)
    fibre = .8*p.noise(.0038,.50,u=across,v=p.y+shift)+.6*p.noise(.011,.75,u=across,v=p.y+2.1*shift)
    fine = p.noise(.0032,.07,u=across,v=p.y+1.7*shift)
    wide = p.noise(.8,.7,2)
    tone = each(-1.5,1.5)
    wood = np.clip(.5+.20*fibre+.11*fine+.10*tone+.13*wide,0,1)[...,None]
    p.rgb[:] = mix(mix(ink("332b24"),ink("675a4c"),np.clip(wood*2,0,1)),ink("948877"),
                   np.clip(wood*2-1,0,1))
    # Mineral red gone brown, whole under the eave and worn to the wood where rain runs.
    worn = (.60*fibre+.44*fine+.62*wide+.40*tone+.34*p.noise(.11,.30)
            +.95*smooth(2.1,.1,up)-1.25*smooth(3.1,4.3,up)+.12)
    paint = 1-smooth(-.05,1.25,worn)
    hue = mix(ink("492d25"),ink("77564a"),np.clip(.5+.20*fibre+.14*tone+.24*wide,0,1)[...,None])
    p.rgb += (hue-p.rgb)*(.86*paint)[...,None]
    p.rough += -.12*paint
    p.relief += .0006*paint+.0012*each(-1,1)-.0009*(f/(pitch/2))**2+.0003*fibre
    joint = smooth(pitch*.5-.0060,pitch*.5-.0018,np.abs(f))
    open_ = each(.35,1)
    p.relief -= .0055*joint*mix(.6,1,open_)
    p.shade(1-.60*joint*mix(.55,1,open_))
    # Seepage finds a few joints. It wets the staves on either side in broken vertical threads.
    wet = np.zeros(p.shape,dtype=np.float32)
    lime = np.zeros(p.shape,dtype=np.float32)
    thread = .55*p.noise(.0050,1.3)+.45*p.noise(.017,.8)
    for at in 1+p.rng.choice(STAVES-1,6,replace=False):
        top = p.rng.choice(HOOPS[1:9],p=np.array((3,3,3,2,2,1,1,1))/16)-.02
        t = np.clip((top-up)/max(top,.3),0,1)
        d = np.abs(p.x-at*pitch)
        reach = p.rng.uniform(.03,.11)*(.25+.75*np.sqrt(t))
        run = (up<top)*smooth(1.25,.25,d/reach+.42*thread+.3*t*t*p.rng.uniform(0,1))
        run = run*p.rng.uniform(.45,1)
        wet = np.maximum(wet,run)
        rim = np.exp(-((d/reach-.95)/.28)**2)*(up<top)*smooth(-.5,1.2,thread+.5*fine)
        lime = np.maximum(lime,rim*p.rng.uniform(.1,.9)*smooth(0,.12,t))
    foot = smooth(.75,.0,up+.20*p.noise(.0762,.35)+.12*thread)
    wet = np.maximum(wet,.75*foot)
    p.shade(1-.34*wet)
    p.tint("241f1a",.20*wet)
    p.tint("b1ab9c",.44*lime*(1-.5*wet))
    algae = np.clip(wet*smooth(-.1,1.3,p.noise(.0062,.12)+.6*p.noise(.05,.10,2)),0,1)*smooth(2.6,.2,up)
    p.tint("33381f",.62*algae)
    p.tint("5a6035",.30*algae*smooth(.3,1.4,p.noise(.012,.02)))
    p.rough = p.rough-.42*wet*(1-.5*algae)+.08*lime
    # The hoops are modelled. Their shadow, trapped dirt and rust are painted.
    rust = np.zeros(p.shape,dtype=np.float32)
    for y in HOOPS:
        below = y-up
        under = np.where(below>0,np.exp(-np.clip(below,0,9)/.016),0)
        over = np.where(below<=0,np.exp(np.clip(below,-9,0)/.014),0)
        p.shade(1-.50*under-.24*over)
        p.tint("9a917f",.18*over**.6*smooth(-.4,.9,p.noise(.09,.02)))
        starts = [(p.rng.uniform(0,p.width),p.height-y) for _ in range(13)]
        rust = np.maximum(rust,p.runs(starts,.42,.012,.003))
        rust = np.maximum(rust,.50*under**.33*smooth(-.2,1.3,p.noise(.10,.05)))
    rust *= smooth(-1.5,.4,thread)
    p.tint("80492a",.60*rust*(1-.45*wet))
    p.tint("4d2c1d",.32*rust*smooth(.4,.9,rust))
    # Soot below the eave.
    p.shade(1-.32*smooth(.40,.0,p.height-up+.1*p.noise(.12,.10)))
    p.cavity(.010,.0045,.35)
    return p


def lettered(wall, text):
    """The name is painted on the staves themselves, so it shares their joints and stains.

    It covers two sectors of the wall, the second one mirrored like the wall around it.
    """
    rect,size = RECTS["name"]
    p = Patch(rect,size,78)
    top = (WALL-NAME[1])/WALL*wall.h
    rows = np.clip((np.arange(p.h)+.5)*(NAME[1]-NAME[0])/WALL*wall.h/p.h+top-.5,0,wall.h-1.001)
    low = rows.astype(int)
    part = (rows-low).astype(np.float32)[:,None]
    u = (np.arange(p.w)+.5)/p.w*2
    columns = np.clip((np.where(u<1,u,2-u)*wall.w).astype(int),0,wall.w-1)
    for source,target in ((wall.rgb,p.rgb),(wall.relief,p.relief),(wall.rough,p.rough)):
        a,b = source[low][:,columns],source[low+1][:,columns]
        t = part[...,None] if source.ndim==3 else part
        target[:] = a+(b-a)*t
    mask = text("RIDGE & HOLLOW",p.w,p.h,(p.w*.500,p.h*.5),p.h*.74,p.w*.56,.014)
    pitch = p.width/(2*STAVES)
    f = np.abs(p.x/pitch-np.floor(p.x/pitch)-.5)*2
    keep = smooth(1.05,-.25,.50*p.noise(.0045,.24)+.42*p.noise(.18,.12,2)+.38*p.noise(pitch,2.))
    alpha = mask*mix(.36,.92,keep)*(1-.80*smooth(.88,.99,f))
    p.tint("d3c6aa",alpha)
    return p


def shingles():
    """A sixth of the roof. Courses keep a true width, so joints crowd out toward the peak."""
    p = patch("roof",91,"6f665b",.92)
    slope = p.y                              # metres down from the peak
    exposure = .139
    course = np.floor(slope/exposure).astype(int)[:,0]
    t = (slope/exposure-np.floor(slope/exposure))
    tone = np.zeros(p.shape,dtype=np.float32)
    gap = np.zeros(p.shape,dtype=np.float32)
    butt = np.zeros(p.shape,dtype=np.float32)
    warm = np.zeros(p.shape,dtype=np.float32)
    for c in range(course.max()+1):
        rows = np.where(course==c)[0]
        arc = max((c+.6)*exposure*.89*np.pi/3,.05)
        n = max(2,int(round(arc/.125)))
        widths = p.rng.uniform(.6,1.4,n)
        edges = np.cumsum(widths/widths.sum())+p.rng.uniform(0,1)
        x = p.x[0]
        order = np.sort(edges%1)
        k = np.searchsorted(order,x)%n
        near = np.min(np.abs((x[None,:]-order[:,None]+.5)%1-.5),axis=0)*arc
        tone[rows] = p.rng.standard_normal(n)[k]
        warm[rows] = p.rng.standard_normal(n)[k]
        gap[rows] = smooth(.0065,.0015,near)
        butt[rows] = (p.rng.uniform(-.011,.011,n)[k])
    grain = p.noise(.012,.35)
    body = np.clip(.5+.17*tone+.16*grain+.14*p.noise(.16,.5,2),0,1)[...,None]
    p.rgb[:] = mix(mix(ink("3d352d"),ink("756a5c"),np.clip(body*2,0,1)),ink("a79d8c"),
                   np.clip(body*2-1,0,1))
    p.tint("70503a",.32*smooth(.5,1.9,warm))
    drop = t*exposure+butt
    p.relief += .012*np.clip(drop/exposure,0,1)-.007*gap+.0006*grain
    edge = np.where(drop<.012+butt*0,np.exp(-np.clip(drop,0,1)/.012),0)
    p.shade(1-.56*edge)
    p.shade(1-.62*gap)
    p.tint("b0a694",.32*smooth(exposure*.80,exposure*.98,drop)*smooth(-.3,1,grain))
    damp = smooth(.1,1.5,p.noise(.10,.9)+.5*p.noise(.03,.3))
    p.tint("2e2822",.42*damp)
    moss = smooth(.55,1.6,.75*p.noise(.20,.55,2)+.75*(gap+edge)+.45*p.noise(.02,.03)
                  -.25+.45*slope/p.height)
    p.tint("454a2b",.70*moss)
    p.tint("6b6d3c",.35*moss*smooth(.1,1.3,p.noise(.012,.012)))
    p.relief += .004*moss*(1+.6*p.noise(.012,.012))
    p.rough -= .08*damp
    return p


def painted(p, dark, body, fade, wood=("3a3129","6e6253","9a8d79"), wear=.35, edges=.9, fleck=(.05,.006),
            cover=0.0, **grain):
    """Old paint on a board: chalky, dirty along the grain, gone from the corners first."""
    tone,crack = weathered(p,*wood,**grain)
    edge = np.minimum(p.y,p.height-p.y)
    chip = (.52*p.noise(*fleck,2)+.30*tone+.36*p.noise(.35,.05)
            +edges*smooth(.016,.0,edge)+wear)
    film = 1-smooth(.72,1.02,chip)
    lip = smooth(.5,.72,chip)*film
    chalk = np.clip(.5+.26*p.noise(.5,.06,2)+.12*tone,0,1)[...,None]
    hue = mix(mix(ink(dark),ink(body),np.clip(chalk*2,0,1)),ink(fade),np.clip(chalk*2-1,0,1))
    if cover:
        # A thick coat hides the grain. It is only seen where the coat has gone.
        hue = mix(hue,ink(body),cover)
    p.rgb += (hue-p.rgb)*(film*.97)[...,None]
    p.shade(1-.20*lip)
    p.shade(1-.42*(1-.6*cover)*crack*film)
    p.relief += .0009*film
    p.rough += -.26*film
    return film


def signboard(name, seed, word, text):
    """A crossbuck arm. Black block letters on white, checked and stained by its own bolts."""
    p = patch(name,seed,"d9d3c2",.86)
    film = painted(p,"c5c0b4","e8e4da","f3f0e8",wood=("463e36","7a7064","a2978a"),wear=.02,edges=.70,
                   fleck=(.15,.0055),cover=.55,ring=.018,pith=.4 if seed%2 else 1.2,checks=6,knots=((1.42,.07,.011),))
    height = p.h*.60
    y = p.h*.5
    if word=="RAILROAD":
        half = p.w*(1-.234/p.width)/2
        ink_ = np.maximum(text("RAIL",p.w,p.h,(half*.52,y),height,half*.83,.02),
                          text("ROAD",p.w,p.h,(p.w-half*.52,y),height,half*.83,.02))
    else:
        ink_ = text(word,p.w,p.h,(p.w*.5,y),height,p.w*.865,.02)
    faded = smooth(1.5,-.4,.55*p.noise(.03,.008,2)+.40*p.noise(.3,.05))
    p.tint("1b1a19",ink_*film*mix(.62,.96,faded))
    p.rough += .05*ink_
    arrises(p,.009,.004,.35,"8d8372")
    # Rain carries rust from the bolts. The arm hangs at 45 degrees, so stains cross the board.
    for x in (p.width*.5-.05,p.width*.5+.05,.10,p.width-.10):
        d = np.hypot(p.x-x,p.y-p.height*.5)
        lean = 1 if word=="RAILROAD" else -1
        s = (p.x-x)*lean+(p.y-p.height*.5)
        across = np.abs((p.x-x)*lean-(p.y-p.height*.5))
        p.tint("8a5a37",.42*np.where(s>0,np.exp(-np.clip(s,0,9)/.07),0)*smooth(.022,.004,across))
        if x<p.width*.3 or x>p.width*.7:
            p.head(x,p.height*.5,.010,.003,"5a4030")
    p.tint("857d6c",.20*smooth(.5,1.8,p.noise(.45,.07,2)))
    p.cavity(.006,.003,.4)
    return p


def post():
    """White sign post. Left is the top; the last metre is creosoted and splashed with mud."""
    p = patch("post",141,"d9d3c2",.86)
    up = p.width-p.x
    painted(p,"c1bcaf","e5e1d6","f2efe7",wood=("463e36","7a7064","a2978a"),wear=.02+.36*smooth(1.9,1.0,up),edges=.8,
            fleck=(.17,.0055),cover=.5,ring=.019,pith=.4,checks=7,knots=((1.5,.05,.012),(2.7,.11,.013)))
    black = smooth(1.02,.98,up+.004*p.noise(.02,.01))
    # Worn thin along the grain all over, never through to white: four faces share this strip.
    chips = smooth(.3,1.9,.8*p.noise(.09,.0045,3)+.35*p.noise(.02,.004)+.5*smooth(.35,0,up))
    p.tint("211f1d",.95*black)
    p.tint("6d655a",.55*black*chips)
    p.rough -= .1*black*(1-chips)
    p.tint("7c6b52",.60*smooth(.62,.0,up+.16*p.noise(.05,.02)))
    p.tint("74705f",.30*smooth(1.75,1.0,up+.3*p.noise(.1,.03))*(1-black))
    for x in (.50,.58,.66):                      # bolts behind the arms
        d = np.abs(p.y-p.height*.5)
        s = p.x-x
        p.tint("85573a",.40*np.where(s>0,np.exp(-np.clip(s,0,9)/.16),0)*smooth(.020,.004,d))
    arrises(p,.010,.004,.4,"8d8372")
    p.cavity(.006,.003,.45)
    return p


def steel(p, dark, body, fade, rust=.35, streak=.30, gravity="y", gloss=.42):
    """Painted plate. Paint chalks, chips to bare rust and bleeds below the chips."""
    broad = p.noise(.32,.26,3)
    fine = p.noise(.014,.014,2)
    t = np.clip(.5+.22*broad+.04*fine,0,1)[...,None]
    p.rgb[:] = mix(mix(ink(dark),ink(body),np.clip(t*2,0,1)),ink(fade),np.clip(t*2-1,0,1))
    p.rough[:] = gloss+.12*np.clip(.5+.3*broad,0,1)
    long_ = (.016,.34) if gravity=="y" else (.34,.016)
    wide_ = (.09,.30) if gravity=="y" else (.30,.09)
    run = smooth(.7,2.3,p.noise(*long_)+.8*p.noise(*wide_,2))
    p.tint("55534e" if np.mean(ink(body))>.3 else "6c675e",streak*run)
    spots = .44*p.noise(.014,.014,3)+.22*p.noise(.05,.05,2)+.46*p.noise(.17,.17,2)
    chip = smooth(1.62-rust,1.70-rust,spots)
    halo = smooth(1.02-rust,1.72-rust,spots)
    stain = halo*smooth(-.4,1.2,p.noise(*long_))
    p.tint("755036",.42*stain)
    p.tint("40302a",.88*chip)
    p.tint("7b5036",.55*chip*smooth(-.2,1.4,fine))
    p.relief -= .0008*chip
    p.rough += .40*chip+.18*stain
    return chip


def oxide(p, scale=1.0, dark="272220", body="483830", powder="6f4d38", amount=.42):
    """Bare iron left out for forty years: black scale, brown rust, orange bloom in the pits."""
    a = p.noise(.10*scale,.10*scale,4)
    b = p.noise(.018*scale,.018*scale,3)
    c = p.noise(.006*scale,.006*scale,2)
    t = np.clip(amount+.20*a+.09*b+.04*c,0,1)[...,None]
    p.rgb[:] = mix(mix(ink(dark),ink(body),np.clip(t*2,0,1)),ink(powder),np.clip(t*2-1,0,1))
    p.tint("8a5a3a",.34*smooth(1.1,2.3,b+.6*c+.5*a))
    p.relief += .0008*b*scale+.0004*c*scale
    p.rough[:] = np.clip(.62+.30*t[...,0],0,1)


def spout():
    """Riveted sheet-iron pipe. X runs from the hinge to the lip, Y goes round it."""
    p = patch("spout",201,"2c2a28")
    steel(p,"1f1e1d","2f2d2a","4a4640",rust=.56,streak=.22,gravity="x",gloss=.50)
    lap = p.height*.02
    seam = np.abs(p.y-lap)
    p.relief += .0025*(p.y>lap)*smooth(.10,.0,p.y-lap)
    p.shade(1-.45*smooth(.008,.0,seam))
    rings = (.10,.86,1.64,2.42,3.10)
    for x in rings:
        d = p.x-x
        p.relief += .003*smooth(.030,.022,np.abs(d))
        p.tint("7d4829",.55*np.where(d<0,np.exp(np.clip(d,-9,0)/.10),0)*smooth(-.6,1,p.noise(.3,.012)))
        for y in np.arange(.025,p.height,.05):
            p.head(x,y,.0085,.003,"4a3a30")
    # Hard water dries white around the lip.
    tip = p.width-p.x
    p.tint("a9a596",.52*smooth(.55,.02,tip+.18*p.noise(.10,.012))*smooth(-.5,1,p.noise(.2,.010)))
    p.tint("7d4829",.5*smooth(.10,.0,tip))
    p.cavity(.010,.003,.5)
    return p


def gauge(text):
    """Tell-tale board. The figures are feet of water."""
    p = patch("gauge",211,"d6d0c0",.85)
    turned = Patch((0,0,p.h,p.w),(p.height,p.width),211,rough=.85)
    painted(turned,"a59e8c","d2cbba","e6e1d3",wear=.02,edges=.7,ring=.02,pith=.4,checks=5)
    arrises(turned,.010,.004,.4,"8d8372")
    p.rgb[:],p.relief[:],p.rough[:] = (np.swapaxes(m,0,1) for m in (turned.rgb,turned.relief,turned.rough))
    up = p.height-p.y
    worn = mix(.55,.96,smooth(1.4,-.5,p.noise(.02,.05,2)))
    foot = .305
    for i in range(1,13):
        y = i*foot
        p.tint("1c1b1a",worn*smooth(.011,.007,np.abs(up-y))*(p.x>.150)*(p.x<.245))
        p.tint("1c1b1a",worn*smooth(.007,.004,np.abs(up-y+foot/2))*(p.x>.195)*(p.x<.245))
        px = (1-y/p.height)*p.h
        p.tint("1c1b1a",worn*text(str(i),p.w,p.h,(p.w*.30,px),.125*p.h/p.height,None,.02))
    p.tint("6d6655",.35*smooth(1.0,.0,up+.4*p.noise(.05,.3)))
    p.cavity(.006,.003,.4)
    return p


def relay_case(text):
    """Front of the instrument case: louvres, strap hinges, hasp and stencilled number."""
    p = patch("case",221,"9a9f9f")
    steel(p,"7b8081","989d9d","b3b7b5",rust=.27,streak=.24)
    w,h = p.width,p.height
    inset = np.minimum(np.minimum(p.x-.035,w-.035-p.x),np.minimum(p.y-.04,h-.05-p.y))
    p.relief += .007*smooth(-.002,.004,inset)
    p.shade(1-.58*smooth(.006,.0,np.abs(inset)))
    for y0 in (.115,.885):
        for j in range(5):
            y = y0+j*.031
            inside = (p.x>w*.27)&(p.x<w*.73)
            t = (p.y-y)/.024
            slat = inside&(t>0)&(t<1)
            p.relief += np.where(slat,.0085*t,0)
            p.shade(np.where(inside,1-.72*np.exp(-np.clip((p.y-y-.024)/.004,-3,3)**2),1))
    for y in (.21,.585,.96):
        near = (np.abs(p.y-y)<.017)&(p.x<.155)&(p.x>.012)
        p.relief += np.where(near,.004,0)
        p.shade(1-.40*smooth(.007,.0,np.abs(np.abs(p.y-y)-.017))*(p.x<.157)*(p.x>.012))
        for x in (.058,.10,.14):
            p.head(x,y,.006,.0025)
        p.tint("7a4728",.42*np.where(p.y>y,np.exp(-np.clip(p.y-y-.017,0,9)/.05),0)
               *(p.x<.157)*smooth(-.5,1,p.noise(.01,.2)))
    # Hasp and a brass padlock.
    near = (np.abs(p.y-.60)<.020)&(p.x>w-.125)&(p.x<w-.018)
    p.relief += np.where(near,.005,0)
    p.shade(1-.45*smooth(.006,0,np.abs(np.abs(p.y-.60)-.020))*(p.x>w-.127))
    lock = np.maximum(np.abs(p.x-(w-.055))/.021,np.abs(p.y-.655)/.024)
    p.relief += .012*smooth(1.05,.85,lock)
    p.tint("7d6334",.9*smooth(1.02,.96,lock))
    p.shade(1-.5*smooth(.16,.0,np.abs(lock-1.08)))
    for x in np.arange(.018,w,.069):
        for y in (.017,h-.022):
            p.head(x,y,.0055,.002)
    for y in np.arange(.085,h-.05,.083):
        for x in (.016,w-.016):
            p.head(x,y,.0055,.002)
    p.tint("23221f",.80*text("382",p.w,p.h,(p.w*.5,p.h*.345),p.h*.082,None,.02)
           *mix(.5,1,smooth(1.4,-.4,p.noise(.02,.02,2))))
    low = smooth(.20,.0,h-p.y+.05*p.noise(.04,.06))
    p.tint("6f5a43",.55*low)
    p.tint("7a4527",.40*low*smooth(0,1.2,p.noise(.03,.05,2)))
    p.cavity(.008,.004,.45)
    return p


def case_side():
    p = patch("side",222,"9a9f9f")
    steel(p,"7b8081","959a9a","b0b4b2",rust=.29,streak=.26)
    w,h = p.width,p.height
    for y in np.arange(.05,h,.088):
        for x in (.016,w-.016):
            p.head(x,y,.0055,.002)
    # The lap of two sheets, clear of the hasp on the door.
    seam = np.abs(p.y-h*.345)
    p.relief += .002*(p.y>h*.345)
    p.shade(1-.4*smooth(.005,.0,seam))
    low = smooth(.22,.0,h-p.y+.05*p.noise(.04,.06))
    p.tint("6f5a43",.55*low)
    p.cavity(.008,.003,.4)
    return p


def disc():
    """Searchlight background: flat black, chalked by the sun and washed below the bolts."""
    # A little blue in the black keeps it black under a low orange sun.
    p = patch("disc",231,"131a25")
    steel(p,"0b1018","131a25","262f3b",rust=.16,streak=.12,gloss=.86)
    x,y = p.x-p.width/2,p.y-p.height/2
    r = np.hypot(x,y)
    p.relief += .010*smooth(.440,.456,r)
    p.tint("565a5e",.45*np.exp(-((r-.452)/.006)**2))
    p.tint("6b4530",.34*smooth(.425,.46,r)*smooth(.3,1.4,p.noise(.05,.05,2)))
    p.shade(1-.40*np.exp(-((r-.205)/.012)**2))
    for i in range(8):
        a = (i+.5)*np.pi/4
        cx,cy = p.width/2+.235*np.cos(a),p.height/2+.235*np.sin(a)
        d = p.y-cy
        p.tint("5d5f60",.30*np.where(d>0,np.exp(-np.clip(d,0,9)/.09),0)*smooth(.011,.002,np.abs(p.x-cx)))
        p.head(cx,cy,.011,.005,"3d352d")
    p.cavity(.010,.004,.5)
    return p


def carried(p, field, reach):
    """What rain takes from a mark and leaves below it. Gravity runs along X."""
    keep = np.float32(np.exp(-p.width/p.w/reach))
    out = field.copy()
    for i in range(1,p.w):
        out[:,i] = np.maximum(out[:,i],out[:,i-1]*keep)
    return out


def mast():
    """Aluminium paint on pipe. Left is the top. Rust weeps below every clamp.

    Sixty-four rows go round the pipe, so the marks are soft and none is finer than three rows.
    """
    p = patch("mast",241,"a3a7a7")
    steel(p,"83888a","a2a7a8","bfc3c2",rust=-9,streak=.26,gravity="x",gloss=.36)
    up = p.width-p.x
    spots = p.noise(.070,.044,2)+.50*p.noise(.55,.20)+.45*smooth(1.7,.2,up)
    freckle = smooth(1.75,2.75,spots)
    tail = carried(p,freckle,.13)*smooth(-1.2,1.0,p.noise(.30,.030))
    p.tint("8d7054",.55*tail)
    p.tint("71492f",.80*freckle)
    p.tint("453029",.70*smooth(2.5,3.4,spots))
    p.relief -= .0004*freckle
    p.rough += .34*freckle+.14*tail
    for x in (.49,.98,1.15,1.98,2.35,2.84,3.12,4.18,5.12):
        d = p.x-x
        p.tint("8a6244",p.rng.uniform(.15,.42)*np.where(d>0,np.exp(-np.clip(d,0,9)/.15),0)
               *smooth(.0,1.3,p.noise(.35,.030)))
    p.tint("6b5842",.62*smooth(.70,.0,up+.2*p.noise(.09,.04)))
    p.tint("7a4527",.55*smooth(.30,.0,up+.1*p.noise(.05,.04)))
    # The shoe takes the last of the strip: old rust, crusted and pitted.
    crust = smooth(.50,.12,up+.10*p.noise(.06,.05))
    pits = p.noise(.024,.030,2)
    p.tint("5b3d2d",.78*crust)
    p.tint("30211b",.80*crust*smooth(.1,1.4,pits))
    p.tint("875b41",.42*crust*smooth(.4,1.7,-pits))
    p.relief -= .0011*crust*pits
    p.rough += .34*crust
    p.close()
    return p


def bed():
    """Cart deck. Trunks have scraped it bare along the middle."""
    p = patch("bed",251,"7b6c58",.88)
    painted(p,"262d24","3b4536","566050",wood=("3b3027","77695a","a3937c"),wear=.66,edges=.35,
            ring=.019,pith=.42,checks=6,knots=((.62,.05,.013),(1.5,.10,.011)))
    for _ in range(46):
        x,y = p.rng.uniform(0,p.width),p.rng.uniform(0,p.height)
        a = p.rng.normal(0,.16)
        reach = p.rng.uniform(.02,.22)
        d = p.distance((x,y),(x+reach*np.cos(a),y+reach*np.sin(a)))
        light = p.rng.random()<.6
        p.tint("b3a48b" if light else "2f261f",.40*smooth(.0024,.0006,d))
        p.relief -= .0006*smooth(.0022,.0005,d)
    p.tint("3a2f26",.36*smooth(.2,1.6,p.noise(.18,.05,2)))
    for x in (.055,.52,1.10,1.68,p.width-.055):
        for y in (.040,.118):
            p.tint("4b3021",.45*smooth(.020,.003,np.hypot((p.x-x)/1.4,p.y-y)))
            p.head(x,y,.0052,.001,"57483c")
    arrises(p,.008,.004,.5,"a79a84")
    p.cavity(.005,.0025,.5)
    return p


def rail(name, seed):
    p = patch(name,seed,"3d4838",.8)
    painted(p,"242c23","384334","59644f",wear=.12,edges=1.05,ring=.017,pith=.4,checks=4)
    for _ in range(20):
        x,y = p.rng.uniform(0,p.width),p.rng.uniform(0,p.height)
        a = p.rng.normal(0,.3)
        reach = p.rng.uniform(.01,.10)
        d = p.distance((x,y),(x+reach*np.cos(a),y+reach*np.sin(a)))
        p.tint("85775f",.5*smooth(.0022,.0006,d))
    p.tint("6e604a",.32*smooth(.5,1.8,p.noise(.12,.04,2)))
    arrises(p,.007,.0035,.55,"8b7d67")
    p.cavity(.005,.0025,.45)
    return p


def sill(text):
    p = rail("sill",262)
    word = text("R. & H. R.R.",p.w,p.h,(p.w*.5,p.h*.52),p.h*.50,None,.01)
    small = np.maximum(text("LAUREL GAP",p.w,p.h,(p.w*.175,p.h*.53),p.h*.30,None,0),
                       text("No. 7",p.w,p.h,(p.w*.845,p.h*.53),p.h*.34,None,0))
    keep = smooth(1.3,-.3,.6*p.noise(.03,.008,2)+.4*p.noise(.2,.05))
    p.tint("c9b274",np.maximum(word,small)*mix(.35,.92,keep))
    return p


def wheel():
    """Spokes and felloes in worn vermilion, with dried mud at the rim end."""
    p = patch("red",271,"6d2f24",.8)
    painted(p,"3f1d17","6a3024","8c4c3b",wood=("352a22","66574a","917f6b"),wear=.20,edges=.8,
            ring=.015,pith=.5,checks=3)
    p.tint("77664d",.55*smooth(.0,1.5,p.noise(.14,.03,2)+.2))
    arrises(p,.008,.004,.5,"84735e")
    p.cavity(.004,.002,.4)
    return p


def bars():
    """Two iron straps: one left to rust, one polished by boots, hands and rolling."""
    out = []
    for i,(rect,size) in enumerate(strips("bar",2)):
        p = Patch(rect,size,281+i,rough=.7)
        if i==0:
            oxide(p,.8,"262221","43362e","694a38",.42)
        else:
            oxide(p,.8,"35322f","57524d","6d5341",.42)
            p.tint("85827d",.58*smooth(.1,1.2,p.noise(.20,.012)+.5)*smooth(.0,.35,np.minimum(p.y,p.height-p.y)/p.height))
            p.rough -= .26
        edge = np.minimum(p.y,p.height-p.y)
        p.relief -= .003*smooth(.008,.0,edge)
        p.tint("a07a5a" if i==0 else "a09c95",.28*smooth(.007,.002,edge))
        out.append(p)
    return out


def black():
    p = patch("black",291,"1d1d1c")
    steel(p,"131313","20201f","403e3b",rust=.34,streak=.20,gloss=.46)
    p.cavity(.006,.002,.3)
    return p


def iron():
    p = patch("iron",301,"4a3428")
    oxide(p,1.0,amount=.44)
    p.tint("a7a294",.20*smooth(.5,1.8,p.noise(.06,.22,2)))
    p.cavity(.008,.002,.35)
    return p


def concrete():
    """Old footing. Board marks, creosote from the post above, and moss where it meets the ground."""
    p = patch("stone",311,"857d70",.92)
    a = p.noise(.26,.22,3)
    b = p.noise(.012,.012,2)
    t = np.clip(.5+.20*a+.025*b,0,1)[...,None]
    p.rgb[:] = mix(mix(ink("655e53"),ink("827a6d"),np.clip(t*2,0,1)),ink("9b9385"),np.clip(t*2-1,0,1))
    p.relief += .0004*b+.0010*a
    for y in (.19,.37,.56):
        d = p.y-y-.002*p.noise(.2,1)
        p.relief += .0030*smooth(-.003,.003,d)-.0022*smooth(0,.19,d)*(d>0)
        p.shade(1-.34*smooth(.004,.0,np.abs(d)))
    pits = smooth(3.0,3.4,p.noise(.009,.009)+.6*p.noise(.05,.05))
    p.relief -= .002*pits
    p.shade(1-.30*pits)
    p.tint("5d5548",.40*smooth(.2,1.8,p.noise(.17,.26,4)))
    p.tint("a69e90",.30*smooth(.4,1.8,p.noise(.16,.10,3)))
    p.tint("7d5a3c",.20*p.runs([(x,0) for x in p.rng.uniform(.05,.75,5)],.34,.020,.006))
    # The edge below a post is black with it, and it weeps down the face.
    p.tint("3a2e25",.46*smooth(.055,.0,np.abs(p.y-.335)+.03*p.noise(.05,.04,2)))
    p.tint("33281f",.52*p.runs([(x,.325) for x in p.rng.uniform(.03,.77,11)],.21,.019,.006))
    up = p.height-p.y
    # A thin green film that climbs unevenly, so no tuft gives a repeated face away.
    moss = smooth(.24,.03,up+.05*p.noise(.16,.05,2))*mix(.35,1,smooth(-1.0,1.2,p.noise(.030,.022,3)))
    p.tint("55563c",.50*moss)
    p.tint("6f7240",.22*moss*smooth(.2,1.3,p.noise(.008,.008)))
    p.relief += .004*moss
    p.tint("54442f",.62*smooth(.20,.03,up+.06*p.noise(.06,.05,2)))
    p.cavity(.008,.003,.45)
    return p


def duck(name, seed, text, words, stripe=None, color=("8b7c61","b5a686","d0c4a8")):
    """Mail sack canvas. X goes round, Y runs from the neck to the base."""
    p = patch(name,seed,"b5a686",.95)
    bend = p.x+.05*p.noise(.30,.30,2)
    folds = .75*p.noise(.075,.55,3,u=np.broadcast_to(bend,p.shape),v=np.broadcast_to(p.y,p.shape))
    folds = folds*mix(1.25,.55,np.clip(p.y/p.height,0,1))+.35*p.noise(.20,.20,3)
    wear = p.noise(.035,.035,4)
    weave = np.sin(p.x*2*np.pi/.0085)*np.sin(p.y*2*np.pi/.0085)
    t = np.clip(.52+.17*folds+.06*wear+.04*weave,0,1)[...,None]
    p.rgb[:] = mix(mix(ink(color[0]),ink(color[1]),np.clip(t*2,0,1)),ink(color[2]),np.clip(t*2-1,0,1))
    p.relief += .0022*folds+.00035*weave
    if stripe:
        for x in (.30,.37):
            p.tint(stripe,.72*smooth(.013,.010,np.abs(p.x-x*p.width))*mix(.6,1,smooth(1,-1,wear)))
    for i,(word,y,tall) in enumerate(words):
        mark = text(word,p.w,p.h,(p.w*.64,p.h*y),p.h*tall,None,.015)
        p.tint("23262b",.80*mark*mix(.45,1,smooth(1.2,-.6,.7*wear+.5*p.noise(.01,.01))))
    # Doubled seam and hem with their stitching.
    for d in (np.abs(p.x-.018),np.abs(p.y-.045)):
        p.relief += .0022*smooth(.013,.009,d)
        p.shade(1-.25*np.exp(-((d-.013)/.003)**2))
    p.tint("5b4d3a",.55*smooth(.24,.0,p.height-p.y+.10*p.noise(.10,.06,2)))
    damp = p.noise(.17,.15,5)
    p.tint("7a6a50",.26*smooth(.35,.75,damp)+.16*np.exp(-((damp-.42)/.07)**2))
    p.cavity(.014,.003,.40)
    return p


def crate(text):
    """Express box: three boards, two battens and a stencil."""
    p = patch("trunk",331,"8a7455",.9)
    thirds = p.height/3
    row = np.floor(p.y/thirds).astype(int)[:,0]
    fibre = p.noise(.22,.0022)
    for i in range(3):
        rows = np.where(row==i)[0]
        t = np.clip(.5+.18*fibre[rows]+.16*p.rng.normal()+.12*p.noise(.4,.05)[rows],0,1)[...,None]
        p.rgb[rows] = mix(mix(ink("55432f"),ink("8a7353"),np.clip(t*2,0,1)),ink("b39c76"),np.clip(t*2-1,0,1))
    gap = np.abs((p.y+thirds/2)%thirds-thirds/2)
    p.relief -= .005*smooth(.004,.001,gap)*(p.y>.05)*(p.y<p.height-.05)
    p.shade(1-.62*smooth(.0045,.0012,gap)*(p.y>.05)*(p.y<p.height-.05))
    for x in (.055,p.width-.055):
        near = smooth(.046,.043,np.abs(p.x-x))
        p.relief += .012*near
        side = np.abs(np.abs(p.x-x)-.045)
        p.tint("9a835f",.55*near)
        p.shade(1-.45*smooth(.008,.0,side))
        for y in np.arange(.05,p.height,.103):
            p.head(x+.012*((int(y*97)%3)-1),y,.0045,.001,"3f3128")
    keep = mix(.40,.88,smooth(1.2,-.5,p.noise(.02,.02,2)))
    p.tint("201d1b",keep*text("EXPRESS",p.w,p.h,(p.w*.5,p.h*.33),p.h*.17,p.w*.56,.01))
    p.tint("201d1b",keep*text("LAUREL GAP",p.w,p.h,(p.w*.5,p.h*.66),p.h*.12,p.w*.60,.0))
    p.tint("463829",.40*smooth(.3,1.7,p.noise(.15,.12,2)))
    p.cavity(.006,.003,.4)
    return p


def lenses():
    """Stepped lenses, brightest at the bulb. The night dimmer reads this patch as light."""
    p = patch("lens",341,"101010",.12)
    for i,(deep,body,hot) in enumerate((("2a2a2a","b4b4b4","ffffff"),("4a2304","ff9a1c","fff0c0"),
                                        ("3a0504","e8221a","ffc9b0"),("5a3a12","ffbf62","fff4d6"))):
        y = p.y-(i+.5)*p.height/4
        r = np.hypot(p.x-p.width/2,y)/(p.width/2)
        cell = np.abs(y)<=p.height/8
        glow = np.clip(1.06-.62*r-.16*(.5+.5*np.cos(r*2*np.pi*5.5)),0,1)[...,None]
        c = mix(mix(ink(deep),ink(body),np.clip(glow*1.7,0,1)),ink(hot),np.clip(glow*2.6-1.6,0,1))
        p.rgb = np.where(cell[...,None],c,p.rgb)
        p.relief += np.where(cell,.0035*(((r*5.5)%1))*(r<1),0)
    return p


def end_grain():
    p = patch("ends",351,"7a6a56",.92)
    x,y = p.x-.17,p.y-.21
    r = np.hypot(x,y)+.004*p.noise(.09,.09,2)
    a = np.arctan2(y,x)
    late = smooth(.45,.92,(r/.0105)%1)
    t = np.clip(.56-.34*late+.10*p.noise(.01,.01,2)+.14*p.noise(.12,.10),0,1)[...,None]
    p.rgb[:] = mix(mix(ink("352b23"),ink("6c5d4c"),np.clip(t*2,0,1)),ink("978873"),np.clip(t*2-1,0,1))
    for angle in p.rng.uniform(-np.pi,np.pi,9):
        off = np.abs((a-angle+np.pi)%(2*np.pi)-np.pi)*r
        crack = smooth(.0032,.0008,off)*smooth(.012,.05,r)*smooth(.19,.10,r)
        p.shade(1-.72*crack)
        p.relief -= .004*crack
    p.shade(1-.35*smooth(.03,.0,np.minimum(np.minimum(p.x,p.width-p.x),np.minimum(p.y,p.height-p.y))))
    return p


def grate():
    """Bar grating seen as a plate at a distance."""
    p = patch("grate",361,"121211",.7)
    bars_ = smooth(.0085,.0045,np.abs((p.x+.02)%.04-.02))
    ties = smooth(.007,.004,np.abs((p.y+.05)%.10-.05))
    top = np.maximum(bars_,ties*.8)
    rim = np.minimum(np.minimum(p.x,p.width-p.x),np.minimum(p.y,p.height-p.y))
    top = np.maximum(top,smooth(.030,.026,rim))
    p.tint("6b655c",.92*top)
    p.tint("7d4b2c",.5*top*smooth(.1,1.4,p.noise(.05,.05,2)))
    p.relief += .012*top
    return p


def number(text):
    p = patch("plate",371,"d8d3c4",.42)
    steel(p,"b3ad9d","d3cdbd","e6e1d3",rust=.26,streak=.12,gloss=.34)
    rim = np.minimum(np.minimum(p.x,p.width-p.x),np.minimum(p.y,p.height-p.y))
    p.tint("1d1c1b",.95*smooth(.012,.010,rim))
    p.tint("1d1c1b",.95*text("382",p.w,p.h,(p.w*.5,p.h*.5),p.h*.60,None,.03))
    for x in (.024,p.width-.024):
        p.head(x,p.height/2,.007,.002,"6b4a33")
    return p


def caution(text):
    """The enamel plate below the arms."""
    p = patch("caution",372,"d8d3c4",.42)
    steel(p,"b3ad9d","d1cbba","e4dfd0",rust=.30,streak=.16,gloss=.36)
    rim = np.minimum(np.minimum(p.x,p.width-p.x),np.minimum(p.y,p.height-p.y))
    p.tint("1d1c1b",.95*smooth(.012,.0105,np.abs(rim-.014)-.002))
    for word,y,wide in (("STOP",.27,.56),("LOOK",.50,.56),("LISTEN",.73,.72)):
        p.tint("1d1c1b",.95*text(word,p.w,p.h,(p.w*.5,p.h*y),p.h*.172,p.w*wide,.03))
    for x in (.034,p.width-.034):
        for y in (.034,p.height-.034):
            p.head(x,y,.006,.002,"6b4a33")
    return p


def leather():
    p = patch("leather",381,"4a3223",.62)
    t = np.clip(.5+.2*p.noise(.05,.02,3)+.1*p.noise(.006,.006),0,1)[...,None]
    p.rgb[:] = mix(ink("33231a"),ink("6b4a33"),t)
    edge = np.minimum(p.y,p.height-p.y)
    p.tint("8c7458",.5*smooth(.0012,.0004,np.abs(edge-.007))*(np.sin(p.x*2*np.pi/.012)>-.2))
    p.relief -= .002*smooth(.005,.0,edge)
    return p


def newsprint():
    """The evening paper in a bundle. Front page on the left, folded edges on the right."""
    p = patch("paper",401,"b8b09c",.94)
    page = p.width/2
    y = p.y/p.height
    column = (p.x/(page/5))%1
    print_ = smooth(.06,.16,column)*smooth(.98,.88,column)*(y>.30)*(y<.96)*(.55+.25*p.noise(.02,.008,2))
    print_ = np.maximum(print_,.95*((y>.09)&(y<.20)&(p.x>.05)&(p.x<page-.05)))
    print_ = np.where((p.x>page*.42)&(p.x<page*.78)&(y>.34)&(y<.62),.75,print_)
    p.tint("3a3834",.62*np.clip(print_,0,1)*(p.x<page-.004))
    fold = p.noise(.30,.0060)
    p.tint("6f6758",np.where(p.x>page,.62*smooth(.1,1.2,fold),0))
    p.tint("d2cbb8",np.where(p.x>page,.45*smooth(.3,1.2,-fold),0))
    p.tint("8c7f66",.35*smooth(.3,1.6,p.noise(.10,.08,2)))
    return p


def cords():
    """Hemp rope and stud-link chain for the levels that do not model each strand."""
    rope = patch("rope",391,"8d7a58",.95)
    twist = np.sin((rope.x/.030+rope.y/.030)*2*np.pi)
    rope.rgb[:] = mix(ink("5b4c35"),ink("a8946d"),np.clip(.5+.45*twist+.1*rope.noise(.03,.01),0,1)[...,None])
    rope.relief += .003*twist
    links = patch("chain",392,"15120f",.7)
    u = (links.x/.052)%1
    face = np.abs(np.hypot((u-.5)*1.15,(links.y/links.height-.5)*1.25)-.40)<.115
    side = (np.abs(links.y/links.height-.5)<.10)&((u<.22)|(u>.78))
    links.tint("5b4030",.95*(face|side))
    links.tint("8d5a38",.4*(face|side)*smooth(0,1.4,links.noise(.02,.02,2)))
    links.relief += .006*(face|side)
    return [rope,links]


def sheet(text):
    wall = tub()
    return [
        *timber(),*planks(),wall,lettered(wall,text),shingles(),spout(),gauge(text),
        relay_case(text),case_side(),disc(),
        signboard("railroad",131,"RAILROAD",text),signboard("crossing",132,"CROSSING",text),post(),
        mast(),bed(),rail("green",261),sill(text),wheel(),*bars(),black(),iron(),concrete(),
        duck("canvas",321,text,(("U.S.",.40,.13),("MAIL",.60,.16))),
        duck("pouch",322,text,(("MAIL",.52,.17),),"4b3a37",("77705f","9f9682","bdb59f")),
        crate(text),lenses(),end_grain(),grate(),number(text),caution(text),leather(),*cords(),newsprint(),
    ]


def compose(patches):
    """Blit every patch, then run its border out into the gutter."""
    color = np.empty((SIZE,SIZE,3),dtype=np.float32)
    color[:] = ink("5a5148")
    normal = np.zeros((SIZE,SIZE,3),dtype=np.float32)
    normal[...,2] = 1
    rough = np.full((SIZE,SIZE),.85,dtype=np.float32)
    for p in patches:
        dy,dx = np.gradient(p.relief)
        n = np.stack((-dx*p.w/p.width,dy*p.h/p.height,np.ones(p.shape,dtype=np.float32)),axis=-1)
        n /= np.linalg.norm(n,axis=-1,keepdims=True)
        g = GUTTER//2
        rows = np.clip(np.arange(-g,p.h+g),0,p.h-1)
        columns = np.clip(np.arange(-g,p.w+g),0,p.w-1)
        area = (slice(p.top-g,p.top+p.h+g),slice(p.left-g,p.left+p.w+g))
        pick = np.ix_(rows,columns)
        color[area] = np.clip(p.rgb,0,1)[pick]
        normal[area] = n[pick]
        rough[area] = np.clip(p.rough,.06,1)[pick]
    return color,normal,rough
