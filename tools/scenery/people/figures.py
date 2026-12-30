"""People of a coal town in the 1940s, as solids in distance fields (clay.py).

Each figure is a list of pieces: one garment, one head, one pair of hands. A piece knows its
solid, its box, how fine to carve it, how many triangles it may keep and how it is painted.
The figure stands on the origin and looks along +Z, so its left hand is at +X. Colours are
linear light.
"""
from dataclasses import dataclass, field

import numpy as np

from clay import (
    Frame, along, ball, block, bone, crumple, disc, drape, egg, join, loft, noise, ring, smax,
    smin, smooth, turn, v,
)


def hexed(value):
    c = np.array([int(value[i:i+2], 16)/255 for i in (0, 2, 4)], dtype=np.float32)
    return np.where(c < .04045, c/12.92, ((c+.055)/1.055)**2.4).astype(np.float32)


def flat(value, wear=.10, grain=.02, seed=1):
    """One dyed cloth or leather, a little faded and uneven."""
    base = hexed(value)

    def paint(P, N):
        tone = 1+wear*noise(P, .11, seed)+grain*8*wear*noise(P, .013, seed+1)
        return base*np.clip(tone, .5, 1.6)[:, None]
    return paint


def over(base, tint, amount):
    return base+(tint-base)*np.clip(amount, 0, 1)[:, None]


@dataclass
class Piece:
    name: str
    solid: object
    low: tuple
    high: tuple
    paint: object
    triangles: int
    step: float = .005
    # How much more of the atlas a square metre of it gets.
    fine: float = 1
    # Triangles at the middle and far levels, none to leave it out.
    middle: int = 60
    far: int = 0
    # The head's own axes, where a piece is unwrapped around them.
    frame: object = None


@dataclass
class Figure:
    name: str
    pieces: list = field(default_factory=list)

    def add(self, *args, **kw):
        self.pieces.append(Piece(*args, **kw))


# ---- Heads -------------------------------------------------------------------------------------

def face(Q, *, slim=1., jaw=1., nose=1., young=0., smile=.0):
    """A head about 23 cm tall, its middle between the ears."""
    x, y, z = Q.T
    M = np.column_stack((np.abs(x), y, z))
    # Cheeks fill out and the chin draws in on a child.
    d = join(.050,
             egg(Q, (0, .045, -.014), (.0745*slim, .078, .096)),
             egg(Q, (0, -.030, .019), (.060*slim, .076-.007*young, .064)))
    d = smin(d, egg(Q, (0, -.064, .020), (.049*jaw, .032, .044)), .039)
    d = smin(d, egg(Q, (0, -.087+.012*young, .052), (.027*jaw, .021, .024)), .030)
    d = smin(d, egg(M, (.033*slim, -.023, .049), (.023, .027, .023+.004*young)), .039)
    d = smin(d, bone(M, (0, .031, .078), (.040, .029, .067), .011-.003*young, .008), .021)
    d = smax(d, -egg(M, (.031, .009, .097), (.022, .014, .021)), .015)
    # Eyeball under two lids.
    d = smin(d, ball(M, (.0305, .009, .068), .013), .007)
    d = smin(d, bone(M, (.019, .0155, .079), (.044, .0135, .072), .0036, .003), .009)
    # Bridge, tip and wings of the nose.
    n = join(.013,
             bone(Q, (0, .024, .081), (0, -.019, .096-.004*young), .0068, .010*nose),
             ball(M, (.0105*nose, -.023, .087), .0078*nose))
    d = smin(d, n, .016)
    # A continuous muzzle with shallow relief. Paint carries the line of the mouth.
    d = smin(d, egg(Q, (0, -.051+.004*young, .065), (.032, .025, .018)), .022)
    lip = y+.055-.004*young-smile*x*x*15
    d -= .0018*np.exp(-((lip/.006)**2+(x/.018)**2))*smooth(z, .06, .08)
    # Ears.
    ear = egg(M, (.0755*slim, .000, -.010), (.0085, .031, .019))
    ear = smax(ear, -egg(M, (.086*slim, .004, -.006), (.0075, .019, .010)), .006)
    return smin(d, ear, .008)


def complexion(skin, *, brows="3a2b20", eyes="4a3826", blush=.35, stubble=0., lips="a65a4c",
               soot=0., young=0., smile=0.):
    skin, brows, eyes, lips = (hexed(c) for c in (skin, brows, eyes, lips))

    def paint(Q, N):
        x, y, z = Q.T
        a = np.abs(x)
        front = smooth(z, .03, .06)
        c = np.broadcast_to(skin, (len(Q), 3))*(1+.05*noise(Q, .02, 3))[:, None]
        warm = skin*v(1.12, .72, .62)
        rosy = np.exp(-((a-.043)/.02)**2-((y+.022)/.018)**2)+.8*np.exp(-(a/.013)**2-((y+.022)/.012)**2)
        c = over(c, warm, blush*rosy*front+.5*blush*smooth(a, .070, .08))
        c = over(c, skin*v(.52, .47, .46), stubble*smooth(-y, .035, .06)*smooth(z, -.01, .03)
                 *(1-np.exp(-(a/.02)**2-((y+.059)/.007)**2)))
        # The shade under the brow and beside the nose that a painter would glaze in.
        socket = np.exp(-((a-.030)/.017)**2-((y-.010)/.011)**2)*front
        c = over(c, skin*v(.50, .38, .34), .40*socket)
        ey = y-.0085
        white = ((a-.0305)/.0125)**2+(ey/.0062)**2
        c = over(c, v(.42, .39, .36), smooth(-white, -1.25, -.75)*front)
        iris = np.hypot(a-.0305, ey-.0006)
        c = over(c, eyes*.40, smooth(-iris, -.0062, -.0046)*front*smooth(-white, -1.3, -.8))
        lash = np.abs(ey-.0062+((a-.0305)/.0125)**2*.0042)
        c = over(c, brows*.35, smooth(-lash, -.0026, -.0009)*smooth(-np.abs(a-.0305), -.016, -.012)*front)
        arch = y-.0275-.004*np.sin(np.clip((a-.014)/.034, 0, 1)*np.pi)
        c = over(c, brows, (.9-.35*young)*smooth(-np.abs(arch), -.0052, -.0022)
                 *smooth(-np.abs(a-.031), -.021, -.015)*front)
        nostril = ((a-.007)/.0038)**2+((y+.027)/.0026)**2
        c = over(c, skin*.23, .65*np.exp(-nostril)*smooth(z, .083, .092))
        my = y+.055-.004*young-smile*a**2*15
        mouth = smooth(-(a/.0245)**2-(my/.007)**2, -1.25, -.65)*smooth(z, .065, .078)
        c = over(c, lips, .62*mouth)
        c = over(c, lips*.30, .82*smooth(-np.abs(my), -.0023, -.0007)*smooth(-a, -.026, -.019)*front)
        if soot:
            smudge = smooth(noise(Q, .035, 9)+.5*noise(Q, .013, 4), -.35, .55)
            clean = np.exp(-((a-.0305)/.021)**2-((y-.010)/.014)**2)
            c = over(c, v(.022, .020, .020), soot*smudge*(1-.8*clean))
        return c
    return paint


def scalp(Q, thick=.007, line=.066, back=-.085, slim=1.):
    """Short hair: the skull a little larger, cut away from the face, ears and neck."""
    x, y, z = Q.T
    a = np.abs(x)
    d = join(.03, egg(Q, (0, .045, -.014), ((.0745+thick)*slim, .078+thick, .096+thick)),
             egg(Q, (0, -.02, -.045), (.058*slim, .062, .054)))
    d += .0016*noise(Q, (.006, .03, .012), 5)
    # The hairline crosses the brow, drops past the temple and turns behind the ear.
    d = smax(d, np.minimum(z-.030, line-y), .008)
    d = smax(d, np.minimum(-(y+.012), .5)-np.maximum(-.022-z, 0)*3, .008)
    return smax(d, back-y, .012)


def strands(value, across=(.0045, .05, .012)):
    base = hexed(value)

    def paint(P, N):
        return base*(1+.45*noise(P, across, 8)+.2*noise(P, .03, 2))[:, None]
    return paint


def add_head(fig, at, *, yaw=0., nod=0., tilt=0., scale=1., shape=None, skin="c89478", hair=None,
             hair_color="3a2a1e", triangles=1500, **look):
    shape = shape or {}
    frame = Frame(at, turn(yaw, nod, tilt), scale)
    reach = .15*scale
    low, high = v(*at)-reach, v(*at)+reach
    paint = complexion(skin, young=shape.get("young", 0), smile=shape.get("smile", 0), **look)
    fig.add("Face", lambda P: face(frame.local(P), **shape)*scale, low, high,
            lambda P, N: paint(frame.local(P), N), triangles, step=.0021, fine=8, middle=170, far=30, frame=frame)
    if hair:
        locks = strands(hair_color)
        fig.add("Hair", lambda P: hair(frame.local(P))*scale, low-.03, high+.03,
                lambda P, N: locks(frame.local(P), N), 420, step=.0025, fine=1.4, middle=60, far=14)
    return frame


# ---- Hands, limbs and shoes --------------------------------------------------------------------

def hand(P, wrist, palm, ahead, side, curl=.5, spread=.0, scale=1., thumb=.5):
    """A hand from the wrist. `palm` points out of the palm, `ahead` to the knuckles."""
    f = v(*ahead)/np.linalg.norm(ahead)
    n = v(*palm)-f*np.dot(palm, f)
    n /= np.linalg.norm(n)
    # Toward the thumb.
    t = np.cross(n, f)*side
    s = scale

    def at(a, b, c=0.):
        return v(*wrist)+(f*a+t*b+n*c)*s
    d = join(.018*s, bone(P, at(-.02, 0), at(.02, .0), .026*s, .026*s),
             bone(P, at(.03, .018), at(.078, .025), .0165*s, .0135*s),
             bone(P, at(.03, -.012), at(.074, -.022), .0165*s, .0125*s),
             bone(P, at(.03, .002), at(.078, .002), .0165*s, .0135*s))
    for i, (b, long) in enumerate(((.029, .075), (.010, .083), (-.009, .077), (-.027, .062))):
        k = curl*(1+.13*i)
        a, c, p = .083-.004*abs(i-1), 0., at(.083-.004*abs(i-1), b)
        bend = 0.
        for part, size in ((.45, .0096), (.31, .0088), (.24, .0080)):
            bend += k*(1.15 if part > .4 else 1.3)
            a, c = a+long*part*np.cos(bend), c+long*part*np.sin(bend)
            q = at(a, b*(1+spread*(a-.08)*8), c)
            d = smin(d, bone(P, p, q, size*s, (size-.0006)*s), .005*s)
            p = q
    p, q, r = at(.018, .024, .006), at(.052, .044, .018+.018*thumb), at(.078, .043-.018*thumb, .024+.034*thumb)
    return smin(d, join(.005*s, bone(P, p, q, .0125*s, .0108*s), bone(P, q, r, .0108*s, .0088*s)), .014*s)


def skin_paint(value, soot=0.):
    base = hexed(value)

    def paint(P, N):
        c = base*(1+.08*noise(P, .02, 6))[:, None]
        if soot:
            c = over(c, v(.02, .018, .018), soot*smooth(noise(P, .02, 2), -.6, .5))
        return c
    return paint


def add_hand(fig, name, wrist, palm, ahead, side, skin="c89478", soot=0., scale=1., **pose):
    low, high = v(*wrist)-.2*scale, v(*wrist)+.2*scale
    fig.add(name, lambda P: hand(P, wrist, palm, ahead, side, scale=scale, **pose), low, high,
            skin_paint(skin, soot), 330, step=.0022, fine=1.5, middle=36, far=6)


def sleeve(P, shoulder, elbow, wrist, *, top=.064, mid=.053, cuff=.043, fold=.006, seed=0):
    d = smin(bone(P, shoulder, elbow, top, mid), bone(P, elbow, wrist, mid, cuff), .03)
    # Open at the cuff.
    t = v(*wrist)-v(*elbow)
    t /= np.linalg.norm(t)
    d = smax(d, (P-v(*wrist))@t, .008)
    return d+crumple(P, shoulder, elbow, wrist, fold, seed)+.35*fold*noise(P, .06, seed+3)


def yoke(P, d, left, right, neck=(1.462, -.014), r=.046, k=.05):
    """Slope a coat from the neck to the point of each shoulder."""
    for limb in (left, right):
        x, y, z = limb[0]
        s = np.sign(x)
        d = smin(d, bone(P, (s*.045, neck[0]-r*.75, neck[1]), (x*.93, y+.004, z), r, r*.96), k)
    return d


def trouser(P, hip, knee, ankle, *, top=.092, mid=.070, hem=.066, fold=.006, seed=0, crease=0.):
    d = smin(bone(P, hip, knee, top, mid), bone(P, knee, ankle, mid, hem), .04)
    d = smax(d, ankle[1]-P[:, 1], .008)
    d += crumple(P, hip, knee, ankle, fold, seed, pitch=.06, reach=.15)
    # The break over the shoe.
    low = v(ankle[0], ankle[1]+.05, ankle[2])
    d += crumple(P, knee, low, v(ankle[0], 0, ankle[2]+.05), fold*.9, seed+7, pitch=.05, reach=.10)
    if crease:
        _, off = along(P, hip, ankle)
        d -= crease*np.exp(-(off[:, 0]/.012)**2)*(off[:, 2] > 0)
    return d+.4*fold*noise(P, (.06, .16, .06), seed+2)


def shoe(P, heel, yaw, *, length=.275, width=.047, top=.085, scale=1.):
    """A laced shoe standing on the ground, its heel at `heel`."""
    q = Frame((heel[0], 0, heel[1]), turn(yaw), scale).local(P)
    x, y, z = q.T
    n = length
    up = join(.03, egg(q, (0, .034, n*.74), (width*.98, .040, n*.29)),
              egg(q, (0, .044, n*.28), (width*.76, .050, n*.31)),
              bone(q, (0, .05, n*.20), (0, top, n*.17), .040, .041),
              bone(q, (0, top, n*.22), (0, .052, n*.60), .030, .030))
    up = smax(up, .016-y, .006)
    # A welted sole and a block heel.
    outline = np.minimum(egg(q*v(1, 0, 1), (0, 0, n*.72), (width*1.06, 1, n*.31)),
                         egg(q*v(1, 0, 1), (0, 0, n*.20), (width*.80, 1, n*.24)))
    outline = smin(outline, bone(q*v(1, 0, 1), (0, 0, n*.2), (0, 0, n*.7), width*.62, width*.75), .02)
    sole = smax(outline, np.maximum(y-.019, -y), .004)
    sole = smax(sole, -np.maximum(np.maximum(.33*n-z, z-.58*n)*-1, y-.010), .003)
    return smin(up, sole, .003)*scale


def leather(value, sole="1d1713", shine=.0):
    top, low = hexed(value), hexed(sole)

    def paint(P, N):
        c = top*(1+.16*noise(P, .03, 4)+shine*smooth(N[:, 1], .2, .9))[:, None]
        # Dust of the yard along the welt.
        c = over(c, v(.16, .125, .09), .38*smooth(-P[:, 1], -.07, -.02))
        return over(c, low, smooth(-P[:, 1], -.021, -.017))
    return paint


def add_shoes(fig, feet, paint, triangles=520, **kw):
    x = [f[0][0] for f in feet]
    z = [f[0][1] for f in feet]
    top = kw.get("top", .085)*kw.get("scale", 1)
    fig.add("Shoes", lambda P: np.minimum(*(shoe(P, *f, **kw) for f in feet)),
            (min(x)-.2, -.01, min(z)-.12), (max(x)+.2, top+.09, max(z)+.36), paint, triangles,
            step=.0035, middle=60, far=10)


def both(f, left, right):
    return lambda P: np.minimum(f(P, left), f(P, right))


def buttons(points, r=.0085, out=.005):
    def solid(P):
        d = np.full(len(P), 9., dtype=np.float32)
        for p, n in points:
            n = v(*n)/np.linalg.norm(n)
            d = np.minimum(d, disc(P, v(*p)-n*.006, v(*p)+n*out, r, .002))
        return d
    return solid


def boxed(points, pad=.03):
    p = np.array(points, dtype=np.float32)
    return p.min(axis=0)-pad, p.max(axis=0)+pad


# ---- Hats --------------------------------------------------------------------------------------

def tilted(frame, yaw=0., nod=0., roll=0., lift=0.):
    basis = turn(yaw, nod, roll)
    return lambda P: (frame.local(P)-v(0, .07+lift, -.012))@basis


def fedora(H, crown=.102, brim=.052, dip=1., slouch=0.):
    """Origin at the middle of the band. A pinched crown on a snapped brim."""
    x, y, z = H.T
    d = loft(H, [(-.012, 0, 0, .083, .103, .101), (.03, 0, 0, .081, .101, .099),
                 (.07, 0, -.002, .074, .091, .092), (crown, 0, -.006, .056, .070, .078)], 2.1, .028)
    d = smax(d, -bone(H, (0, crown+.016, -.075), (0, crown+.006, .075), .017, .021), .022)
    for s in (-1, 1):
        d = smax(d, -egg(H, (s*.082, crown-.018, .070), (.026, .034, .032)), .022)
    r = np.sqrt((x/.083)**2+(z/.102)**2+1e-9)
    out = (r-1)*.092
    curl = .020*dip*smooth(np.abs(x), .06, .135)-.013*dip*smooth(z, .05, .15)+.004*smooth(-z, .06, .15)
    curl = curl+slouch*.010*noise(H, .07, 11)
    leaf = np.maximum(np.abs(y+.010-curl)-.0026, out-brim)
    if slouch:
        d += slouch*.005*noise(H, .04, 6)
    return smin(d, leaf*.8, .006)


def ribbon(felt, band, wear=.12):
    cloth, silk = flat(felt, wear, seed=12), hexed(band)

    def paint(H, N):
        r = np.sqrt((H[:, 0]/.083)**2+(H[:, 2]/.102)**2)
        on = smooth(-H[:, 1], -.026, -.023)*smooth(H[:, 1], -.007, -.004)*smooth(-r, -1.13, -1.07)
        return over(cloth(H, N), silk, on)
    return paint


def peaked(H, soft=.0):
    """A railroad agent's cap: a flat round top wider than its band, and a glossy peak."""
    top = loft(H, [(-.012, 0, 0, .081, .101, .099), (.030, 0, 0, .081, .101, .099),
                   (.052, 0, .004, .101, .120, .114), (.068, 0, .002, .098, .117, .112),
                   (.078, 0, 0, .080, .096, .094)], 2.05, .008)
    x, y, z = H.T
    drop = .55*np.maximum(z-.085, 0)+1.6*x*x
    peak = np.maximum(np.abs(y+.006+drop)-.0026, np.sqrt((x/.086)**2+((z-.050)/.098)**2+1e-9)*.09-.09)
    peak = np.maximum(peak, .060-z)
    return smin(top+soft*.003*noise(H, .04, 3), peak*.8, .003)


def hardboiled(H):
    """A miner's cap of baked canvas and resin, ridged from front to back, with a short brim."""
    x, y, z = H.T
    d = loft(H, [(-.014, 0, 0, .088, .108, .106), (.03, 0, 0, .088, .108, .106),
                 (.068, 0, -.002, .072, .090, .092), (.092, 0, -.004, .040, .056, .060)], 2.1, .022)
    for a in (-.034, 0, .034):
        d = smin(d, bone(H, (a, .050, .088), (a*.7, .094, -.01), .006, .006), .010)
        d = smin(d, bone(H, (a*.7, .094, -.01), (a, .040, -.100), .006, .006), .010)
    r = np.sqrt((x/.088)**2+(z/.108)**2+1e-9)
    brim = np.maximum(np.abs(y+.010+.35*np.maximum(z-.09, 0))-.0035,
                      (r-1)*.098-.014-.024*smooth(z, .03, .12))
    return smin(d, brim*.85, .006)


# ---- The people --------------------------------------------------------------------------------

BRASS, CREAM = v(.52, .33, .10), hexed("e6dcc6")


def agent():
    """The station agent, out on the platform to check the train against a pocket watch."""
    f = Figure("Agent")
    skin = "c08a70"
    hips = (.090, .93, .0), (-.090, .93, -.005)
    knees = (.098, .50, .028), (-.112, .50, .060)
    ankles = (.100, .075, .0), (-.140, .075, .035)
    legs = [*zip(hips, knees, ankles, strict=True)]
    f.add("Trousers", lambda P: smin(np.minimum(
        trouser(P, *legs[0], seed=1, crease=.004), trouser(P, *legs[1], seed=2, crease=.004)),
        loft(P, [(.86, 0, 0, .150, .098, .108), (.96, 0, 0, .166, .108, .118), (1.06, 0, 0, .158, .110, .104)]), .035),
        (-.32, .05, -.2), (.3, 1.07, .24), flat("4c4f57", .10, seed=2), 620, middle=130, far=34)
    add_shoes(f, [((.100, -.065), .16), ((-.140, -.030), -.34)], leather("2a211d", shine=.6))

    body = [(.985, 0, 0, .164, .114, .118), (1.08, 0, 0, .156, .116, .104), (1.20, 0, .003, .168, .126, .108),
            (1.30, 0, .002, .176, .121, .116), (1.39, 0, -.006, .158, .090, .102), (1.465, 0, -.016, .088, .062, .066)]

    def vest(P):
        d = yoke(P, loft(P, body), left, right, r=.040)+.45*drape(P, .003, 4, (.07, .05, .07))
        # Two points below the last button, and a welt at each pocket.
        x, y, z = P.T
        cut = 1.018-.035*np.exp(-((np.abs(x)-.035)/.026)**2)
        d = np.where(z > .02, smax(d, cut-y, .006), d)
        for s in (-1, 1):
            d = smin(d, block(P, (s*.085, 1.125, .112), (.032, .005, .012), .003), .004)
        return d

    def vest_paint(P, N):
        x, y, z = P.T
        wool = flat("37435c", .13, seed=4)(P, N)
        edge = np.exp(-((np.abs(x)-.40*(y-1.235))/.004)**2)*smooth(z, 0, .02)*smooth(y, 1.22, 1.25)
        c = over(wool, wool*.35, .7*edge)
        front = np.exp(-((x-.008)/.0025)**2)*smooth(z, 0, .02)*smooth(-y, -1.235, -1.22)
        return over(c, wool*.35, .7*front)
    f.add("Vest", vest, (-.24, .95, -.17), (.24, 1.5, .18), vest_paint, 640, fine=1.3, middle=110, far=28)

    # Separate cloth edges stay sharp where the tie narrows to a few texels on the sheet.
    def bib(P, tie=False):
        x, y, z = P.T
        width = .40*(y-1.235)
        if tie:
            width = np.minimum(width, .016+.09*(1.43-y)+.007*smooth(y, 1.415, 1.43))
        front = loft(P, body)-(.019 if tie else .011)
        return smax(front, np.maximum.reduce([.016-z, np.abs(x)-width, y-1.458]), .004)
    for name, tie, cloth in (("Linen", False, "e6dcc6"), ("Tie", True, "812c2d")):
        f.add(name, lambda P, tie=tie: bib(P, tie), (-.10, 1.22, .01), (.10, 1.47, .18),
              flat(cloth), 170, step=.0028, middle=34, far=10)

    left = (.166, 1.362, -.012), (.262, 1.150, .035), (.105, 1.232, .205)
    right = (-.166, 1.362, -.012), (-.232, 1.115, -.045), (-.222, .880, .030)
    linen = flat("e9e2d2", .05, seed=8)

    def cuffs(P, N):
        c = linen(P, N)
        for s, e, _ in (left, right):
            t, _ = along(P, s, e)
            near = smooth(-np.linalg.norm(P-v(*s)-(v(*e)-v(*s))*.62, axis=1), -.09, -.07)
            c = over(c, hexed("6b4a35"), near*smooth(-np.abs(t-.62), -.034, -.024))
        return c
    f.add("Sleeves", both(lambda P, a: sleeve(P, *a, top=.058, mid=.054, cuff=.036, fold=.009, seed=int(a[0][0] > 0)), left, right),
          (-.33, .85, -.15), (.35, 1.49, .29), cuffs, 700, middle=130, far=36)
    add_hand(f, "HandL", left[2], (-.12, .75, -.45), (-.75, .22, .42), -1, skin, curl=.62, thumb=.9)
    add_hand(f, "HandR", right[2], (.95, 0, .15), (.05, -1, .22), 1, skin, curl=.42)
    watch = v(*left[2])+v(-.075, .046, .010)
    face_way = v(-.10, .72, -.62)

    def dial(P, N):
        n = face_way/np.linalg.norm(face_way)
        d = P-watch
        h = d@n
        r = np.linalg.norm(d-h[:, None]*n, axis=1)
        return over(np.broadcast_to(BRASS, (len(P), 3)), v(.85, .82, .72), smooth(-r, -.0200, -.0185)*smooth(h, 0, .004))
    chain = [v(.085, 1.128, .124), v(.075, 1.075, .165), v(.045, 1.13, .19), watch]
    f.add("Watch", lambda P: np.minimum(
        disc(P, watch-face_way*.006, watch+face_way*.006, .0255, .003),
        np.minimum.reduce([bone(P, a, b, .0028, .0028) for a, b in zip(chain, chain[1:])])),
        *boxed(chain, .05), dial, 180, step=.0022, fine=2.2, middle=20)

    f.add("Neck", lambda P: bone(P, (0, 1.42, -.018), (0, 1.55, -.004), .054, .052),
          (-.08, 1.42, -.09), (.08, 1.58, .07), skin_paint(skin), 80, middle=0)
    f.add("Collar", lambda P: smax(bone(P, (0, 1.435, -.014), (0, 1.492, -.006), .066, .059),
                                   P[:, 1]-1.492-.25*(-P[:, 2]), .004), (-.1, 1.42, -.1), (.1, 1.54, .09),
          lambda P, N: over(np.broadcast_to(CREAM, (len(P), 3)), hexed("7c2a2b"),
                            smooth(-np.abs(P[:, 0]), -.017, -.013)*smooth(P[:, 2], .03, .04)*smooth(-P[:, 1], -1.482, -1.474)),
          120, step=.004, fine=2.5, middle=20)
    head = add_head(f, (.004, 1.604, .020), yaw=.16, nod=.30, skin=skin, hair=lambda Q: scalp(Q, .006, .05),
                    hair_color="6d675f", brows="4d463f", eyes="3d4a50", blush=.45,
                    shape=dict(jaw=1.05, nose=1.1, smile=.10))
    cap = tilted(head, nod=.03)
    navy = flat("2c3850", .10, seed=3)

    def cap_paint(P, N):
        H = cap(P)
        x, y, z = H.T
        c = navy(P, N)
        c = over(c, v(.012, .012, .014), smooth(-y, .002, .006)*smooth(z, .06, .075))
        c = over(c, v(.02, .02, .022), smooth(-np.abs(y-.012), -.016, -.013)*smooth(-np.hypot(x, z), -.115, -.108))
        badge = smooth(.028-np.abs(x), 0, .003)*smooth(.0105-np.abs(y-.030), 0, .003)*smooth(z, .06, .08)
        return over(c, BRASS*1.15, badge)
    f.add("Cap", lambda P: peaked(cap(P)), (-.17, 1.56, -.17), (.18, 1.80, .24), cap_paint, 460, step=.003,
          fine=1.8, middle=80, far=22)
    f.add("Buttons", buttons([((.012, 1.045+.045*i, .118+.004*min(i, 2)), (0, 0, 1)) for i in range(5)], .0068),
          (-.02, 1.02, .08), (.04, 1.26, .16), lambda P, N: np.broadcast_to(BRASS, (len(P), 3)), 90, step=.0025, middle=0)
    return f


def collier():
    """His mate, a stride behind and raising a hand to the girl at the gate."""
    return miner(waving=True)


def miner(waving=False):
    """A miner at the end of the shift, lunch pail in hand and coal on the face."""
    f = Figure("Collier" if waving else "Miner")
    skin = "94664d" if waving else "b98a72"
    hips = (.092, .92, -.005), (-.092, .92, .0)
    knees = (.112, .50, .055), (-.100, .50, .022)
    ankles = (.150, .15, .040), (-.102, .15, -.010)
    if waving:
        knees = (.085, .51, -.035), (-.098, .48, .128)
        ankles = (.102, .15, -.092), (-.105, .15, .111)
    legs = [*zip(hips, knees, ankles, strict=True)]
    denim = flat("776b5a" if waving else "55677f", .22, .03, 5)

    def dusty(P, N):
        c = denim(P, N)
        c = over(c, v(.032, .030, .030), .75*smooth(noise(P, .09, 7)+.5*noise(P, .03, 8)-1.5*(P[:, 1]-.55), .1, 1.3))
        knee = sum(np.exp(-(np.linalg.norm(P-v(*k)-v(0, 0, .06), axis=1)/.07)**2) for k in knees)
        return over(c, v(.05, .045, .042), .8*knee)
    f.add("Trousers", lambda P: smin(np.minimum(
        trouser(P, *legs[0], top=.098, mid=.078, hem=.048, fold=.008, seed=11),
        trouser(P, *legs[1], top=.098, mid=.078, hem=.048, fold=.008, seed=12)),
        loft(P, [(.84, 0, 0, .160, .100, .114), (.96, 0, 0, .172, .112, .122), (1.10, 0, 0, .164, .114, .108)]), .04),
        (-.32, .12, -.2), (.34, 1.1, .26), dusty, 640, middle=130, far=34)
    # Rubber boots with a rolled top.
    boot = [((x, z-.075), angle) for (x, _, z), angle in zip(ankles, (.22, -.26), strict=True)]

    def boots(P):
        d = np.minimum(*(shoe(P, *b, length=.295, width=.053, top=.11) for b in boot))
        for (x, _, z), a in zip(ankles, (.07, -.05), strict=True):
            tall = loft(P, [(.05, x, z, .050, .060, .058), (.20, x, z, .062, .066, .068),
                            (.285, x+a*.1, z+.004, .086, .090, .090)], 2., .006)
            d = smin(d, tall, .03)
            d = smin(d, ring(P, (x+a*.1, .283, z+.004), (0, 1, 0), .082, .009), .004)
        return d
    f.add("Boots", boots, (-.26, -.01, -.22), (.33, .34, .35), leather("2b2a29", "151413", .5), 640, step=.004, middle=100, far=26)

    left = (.176, 1.358, -.012), (.268, 1.120, -.020), (.262, .872, .045)
    right = (-.176, 1.358, -.012), (-.300, 1.150, -.055), (-.200, .985, .075)
    if waving:
        left = (.176, 1.358, -.012), (.334, 1.263, .153), (.314, 1.475, .272)
        right = (-.176, 1.358, -.012), (-.239, 1.117, -.055), (-.255, .887, .009)
    body = [(.90, 0, .002, .190, .132, .136), (.98, 0, 0, .184, .128, .134), (1.10, 0, 0, .172, .124, .116),
            (1.28, 0, 0, .188, .128, .124), (1.39, 0, -.006, .170, .098, .110), (1.468, 0, -.016, .092, .068, .072)]

    def jacket(P):
        d = yoke(P, loft(P, body), left, right)
        for s, a in ((3, left), (4, right)):
            d = smin(d, sleeve(P, *a, top=.064, mid=.061, cuff=.051, fold=.010, seed=s), .035)
        x, y, z = P.T
        d += .5*drape(P, .007, 3, (.06, .13, .06))
        # The front lies open below the third button; patch pockets.
        gap = np.abs(x+.004)-.10*np.maximum(1.10-y, 0)
        d = np.where(z > .03, smax(d, -np.maximum(gap, -(z-.075)), .008), d)
        for s in (-1, 1):
            d = smin(d, block(P-v(0, 0, 0), (s*.108, 1.010, .108), (.052, .056, .014), .010), .006)
            # Collar points.
            d = smin(d, bone(P, (s*.030, 1.462, .054), (s*.066, 1.395, .096), .017, .010), .008)
        return d
    canvas = flat("5a7883" if waving else "8a6f50", .20, .03, 9)

    def grimy(P, N):
        x, y, z = P.T
        c = canvas(P, N)
        c = over(c, v(.05, .043, .038), .72*smooth(noise(P, .08, 17)+.6*noise(P, .025, 3), .0, 1.0))
        c = over(c, c*.4, .75*np.exp(-((x+.004)/.003)**2)*smooth(z, .03, .05)*smooth(y, 1.1, 1.12))
        return over(c, hexed("a5472f"), smooth(-np.abs(x)*2.2-(1.468-y), -.10, -.085)*smooth(z, .02, .04))
    f.add("Jacket", jacket, (-.42, .84, -.2), (.43, 1.56, .38) if waving else (.38, 1.52, .2), grimy, 1250, middle=230, far=60)
    if waving:
        add_hand(f, "HandL", left[2], (.24, -.1, 1), (.15, 1, .2), -1, skin, .44, curl=.12, spread=.6)
        add_hand(f, "HandR", right[2], (.96, .2, .12), (.1, -1, .26), 1, skin, .44, curl=.52)
    else:
        add_hand(f, "HandL", left[2], (-1, 0, .05), (.03, -1, .16), -1, skin, .55, curl=1.12, thumb=.95)
    grip = v(.254, .787, .062)

    def pail(P):
        c = grip+v(0, -.225, 0)
        d = disc(P, c+v(0, -.075, 0), c+v(0, .075, 0), .078, .006)
        d = np.minimum(d, disc(P, c+v(0, .070, 0), c+v(0, .088, 0), .083, .006))
        d = np.minimum(d, disc(P, c+v(0, .088, 0), c+v(0, .108, 0), .050, .006))
        for s in (-1, 1):
            d = np.minimum(d, bone(P, c+v(0, .06, s*.084), c+v(0, .165, s*.060), .0032, .0032))
            d = np.minimum(d, bone(P, c+v(0, .165, s*.060), grip+v(0, 0, s*.045), .0032, .0032))
        return np.minimum(d, bone(P, grip-v(0, 0, .045), grip+v(0, 0, .045), .0075, .0075))
    tin = flat("a9adab", .22, .04, 14)
    if not waving:
        f.add("Pail", pail, grip-v(.1, .33, .1), grip+v(.1, .03, .1),
              lambda P, N: over(tin(P, N), v(.06, .05, .045), .6*smooth(noise(P, .04, 5), .1, .8)), 300, step=.0032, middle=60, far=12)
    f.add("Neck", lambda P: bone(P, (0, 1.42, -.018), (0, 1.55, -.004), .057, .055),
          (-.08, 1.42, -.09), (.08, 1.58, .07), skin_paint(skin, .6), 80, middle=0)
    head = add_head(f, (0, 1.606, .012), yaw=.48 if waving else -.24, nod=.02, skin=skin, hair=lambda Q: scalp(Q, .005, .045),
                    hair_color="2b211a", brows="2a211b", eyes="55707c", stubble=.45, soot=.4 if waving else .62,
                    shape=dict(slim=1.03, jaw=1.14, nose=1.12, smile=.30))
    cap = tilted(head, nod=-.06, lift=.004)

    def lamp(H):
        return np.minimum(disc(H, (0, .036, .096), (0, .036, .122), .021, .003),
                          disc(H, (0, .036, .120), (0, .036, .134), .030, .003))

    def cap_paint(P, N):
        H = cap(P)
        c = over(flat("ac8853" if waving else "4a4039", .2, seed=6)(P, N), v(.02, .019, .019), .5*smooth(noise(P, .04, 4), 0, .8))
        shade = smooth(-lamp(H), -.003, -.001)
        c = over(c, v(.40, .38, .34), shade)
        r = np.hypot(H[:, 0], H[:, 1]-.036)
        return over(c, v(.92, .86, .66), shade*smooth(-r, -.023, -.020)*smooth(H[:, 2], .128, .131))
    f.add("Cap", lambda P: np.minimum(hardboiled(cap(P)), lamp(cap(P))), (-.17, 1.60, -.17), (.17, 1.81, .2),
          cap_paint, 560, step=.003, fine=1.6, middle=90, far=22)
    return f


def lady():
    """A woman in a belted coat and small hat, both hands on her bag, looking down the line."""
    f = Figure("Lady")
    skin = "d6a78c"
    hips = (.075, .86, 0), (-.075, .86, .004)
    knees = (.066, .47, .020), (-.058, .47, .052)
    ankles = (.060, .085, -.030), (-.058, .085, .018)

    def stockings(P):
        d = np.full(len(P), 9., dtype=np.float32)
        for k, a in zip(knees, ankles, strict=True):
            calf = v(*k)*.62+v(*a)*.38-v(0, 0, .014)
            leg = join(.05, bone(P, k, calf, .044, .045), bone(P, calf, a, .044, .028))
            d = np.minimum(d, leg)
        return d
    f.add("Stockings", stockings, (-.14, .07, -.12), (.14, .54, .13),
          lambda P, N: np.broadcast_to(hexed("b98367"), (len(P), 3))*(1+.12*noise(P, .06, 1))[:, None], 260, middle=60, far=16)
    foot = [((.060, -.060), .10), ((-.058, -.012), -.16)]

    def pumps(P):
        d = np.full(len(P), 9., dtype=np.float32)
        for (x, z), yaw in foot:
            q = Frame((x, 0, z), turn(yaw)).local(P)
            up = join(.022, egg(q, (0, .021, .172), (.035, .024, .062)), bone(q, (0, .034, .12), (0, .066, .03), .026, .029))
            up = smax(up, -egg(q, (0, .088, .085), (.023, .040, .060)), .006)
            heel = bone(q, (0, .002, .012), (0, .05, .012), .0135, .021)
            d = np.minimum(d, smax(smin(up, heel, .010), -q[:, 1], .003))
        return d
    f.add("Pumps", pumps, (-.16, -.01, -.13), (.17, .13, .26), leather("5a2f28", shine=.7), 420, step=.003, middle=60, far=10)

    left = (.140, 1.278, -.012), (.222, 1.065, .012), (.060, .955, .185)
    right = (-.140, 1.278, -.012), (-.222, 1.065, .012), (-.050, .950, .190)
    body = [(.455, 0, .004, .232, .188, .182), (.62, 0, 0, .212, .168, .164), (.80, 0, -.002, .186, .140, .146),
            (.92, 0, -.004, .170, .118, .130), (1.045, 0, 0, .128, .094, .092), (1.15, 0, .008, .146, .118, .098),
            (1.22, 0, .010, .152, .122, .102), (1.31, 0, -.006, .142, .086, .096), (1.385, 0, -.016, .070, .056, .062)]

    def coat(P):
        x, y, z = P.T
        a = np.arctan2(x, z)
        d = loft(P, body, 2.1)
        # The skirt of the coat falls in flares from the belt.
        flare = smooth(-y, -1.0, -.50)
        d = yoke(P, d, left, right, (1.382, -.014), .036)
        d += flare*.012*np.sin(9*a+.9*noise(P, (.2, .3, .2), 2))
        d += .5*drape(P, .004, 21, (.05, .12, .05))
        for s, limb in ((5, left), (6, right)):
            d = smin(d, sleeve(P, *limb, top=.053, mid=.050, cuff=.046, fold=.007, seed=s), .03)
            # Turned-back cuffs.
            w, e = v(*limb[2]), v(*limb[1])
            t = (e-w)/np.linalg.norm(e-w)
            d = np.minimum(d, disc(P, w-t*.004, w+t*.050, .053, .008))
        # Gathers above and below the belt, and a wide collar.
        waist = np.exp(-((y-1.045)/.05)**2)
        d += waist*.0035*np.sin(26*a)
        d = smin(d, smax(loft(P, [(1.018, 0, 0, .136, .102, .100), (1.066, 0, 0, .136, .104, .100)], 2.1, .008),
                         -(1.018-y), .002), .004)
        for s in (-1, 1):
            d = smin(d, bone(P, (s*.034, 1.378, .040), (s*.078, 1.275, .118), .024, .011), .010)
        return smax(d, .458-y, .006)
    wool = flat("8c3b3f", .14, .025, 5)

    def coat_paint(P, N):
        x, y, z = P.T
        c = wool(P, N)
        belt = smooth(-np.abs(y-1.042), -.026, -.022)*smooth(-np.hypot(x, z), -.150, -.143)
        c = over(c, wool(P, N)*.62, belt)
        buckle = belt*smooth(-np.abs(x-.012), -.026, -.022)*smooth(z, .06, .08)
        c = over(c, BRASS, buckle*(1-smooth(-np.abs(x-.012), -.016, -.012)*smooth(-np.abs(y-1.042), -.014, -.010)))
        c = over(c, c*.35, .8*np.exp(-((x-.012)/.0032)**2)*smooth(z, .03, .06)*(1-belt)*smooth(-y, -1.27, -1.25))
        return c

    def scarf(P):
        # A folded kerchief following the wool, tucked between the lapels.
        x, y, z = P.T
        hem = np.maximum.reduce([np.abs(x)-.57*(y-1.255), .028-z, y-1.397])
        return smax(coat(P)-.012, hem, .004)

    def spots(P, N):
        dots = smooth(np.sin(P[:, 0]*230)*np.sin(P[:, 1]*230), .35, .6)
        return over(np.broadcast_to(hexed("e3d3ab"), (len(P), 3)), hexed("2f5d63"), dots)
    f.add("Scarf", scarf, (-.095, 1.24, .01), (.095, 1.41, .17), spots, 230, step=.003, fine=4, middle=46, far=12)
    f.add("Coat", coat, (-.33, .42, -.24), (.33, 1.42, .30), coat_paint, 1500, fine=1.1, middle=280, far=76)
    f.add("Buttons", buttons([((.040, 1.13, .117), (0, 0, 1)), ((.040, 1.20, .128), (0, 0, 1)),
                              ((.040, .93, .118), (0, 0, 1)), ((.040, .84, .140), (0, 0, 1))], .0105),
          (-.0, .80, .06), (.08, 1.24, .17), lambda P, N: np.broadcast_to(hexed("3a1c1c"), (len(P), 3)), 90, step=.003, middle=0)
    add_hand(f, "HandL", left[2], (-.15, -.55, -.55), (-.80, -.35, .28), -1, "4a2a26", scale=.92, curl=.80, thumb=.8)
    add_hand(f, "HandR", right[2], (.15, -.55, -.55), (.80, -.42, .24), 1, "4a2a26", scale=.92, curl=.80, thumb=.8)
    bag = v(.004, .775, .232)

    def purse(P):
        d = loft(P-v(0, 0, 0), [(bag[1]-.085, bag[0], bag[2], .118, .046, .046), (bag[1]-.02, bag[0], bag[2], .115, .044, .044),
                                (bag[1]+.062, bag[0], bag[2], .092, .021, .021)], 3., .014)
        d = smin(d, block(P, bag+v(0, .064, 0), (.093, .006, .012), .004), .003)
        hoop = ring(P, bag+v(0, .070, 0), (0, 0, 1), .062, .0058)
        return np.minimum(d, smax(hoop, bag[1]+.062-P[:, 1], .002))

    def purse_paint(P, N):
        c = leather("6d4028", shine=.4)(P+v(0, 1, 0), N)
        return over(c, BRASS, smooth(-np.abs(P[:, 1]-bag[1]-.066), -.0085, -.0065)*smooth(-np.abs(P[:, 0]), -.098, -.094))
    f.add("Bag", purse, bag-.16, bag+.16, purse_paint, 330, step=.003, middle=60, far=12)
    f.add("Neck", lambda P: bone(P, (0, 1.33, -.018), (0, 1.47, -.002), .045, .043),
          (-.07, 1.33, -.08), (.07, 1.49, .06), skin_paint(skin), 80, middle=0)

    def waves(Q):
        x, y, z = Q.T
        M = np.column_stack((np.abs(x), y, z))
        d = join(.02, scalp(Q, .010, .062, -.10, .98),
                 bone(M, (.052, .066, .045), (.076, .020, .006), .019, .021),
                 bone(M, (.076, .020, .006), (.072, -.052, -.022), .022, .024),
                 bone(Q, (-.060, -.078, -.052), (.060, -.078, -.052), .029, .029),
                 egg(Q, (0, -.02, -.070), (.070, .075, .042)))
        return d+.0028*np.sin(170*y+60*np.abs(x)+2*noise(Q, .03, 4))
    head = add_head(f, (.002, 1.520, .008), yaw=.62, nod=-.02, tilt=-.04, scale=.95, skin=skin, hair=waves,
                    hair_color="6b3f25", brows="5a3a26", eyes="3f5a48", blush=.62, lips="a83a38",
                    shape=dict(slim=.96, jaw=.84, nose=.84, smile=.45))
    hat = tilted(head, yaw=.25, nod=-.10, roll=.26, lift=.022)

    def pillbox(H):
        x, y, z = H.T
        d = loft(H, [(-.014, 0, 0, .080, .090, .090), (.018, 0, 0, .082, .092, .092), (.050, 0, 0, .066, .076, .076)], 2.05, .014)
        r = np.sqrt((x/.082)**2+(z/.092)**2+1e-9)
        d = smin(d, np.maximum(np.abs(y+.004-.030*smooth(r, 1, 1.35))-.0028, (r-1)*.087-.026)*.8, .006)
        for i in range(5):
            d = np.minimum(d, bone(H, (.078, .010, -.02+.006*i), (.128-.008*i, .075+.012*i, -.075+.010*i), .009, .003))
        return d
    f.add("Hat", lambda P: pillbox(hat(P)), (-.18, 1.49, -.18), (.2, 1.75, .2),
          lambda P, N: over(over(flat("5c2529", .1, seed=3)(P, N), hexed("2a1113"), smooth(-np.abs(hat(P)[:, 1]-.006), -.012, -.009)),
                            hexed("c79a45"), smooth(hat(P)[:, 0], .088, .096)*smooth(hat(P)[:, 1], .012, .022)),
          400, step=.0028, fine=1.4, middle=70, far=18)
    return f


def child():
    """A girl of seven in a plaid dress, waving at the engine with a bear under one arm."""
    f = Figure("Child")
    skin, s = "dba98d", .92
    knees = (.052, .345, .010), (-.056, .345, .020)
    ankles = (.050, .075, -.020), (-.060, .075, .004)

    def legs(P):
        d = np.full(len(P), 9., dtype=np.float32)
        for k, a in zip(knees, ankles, strict=True):
            top = v(k[0]*1.05, .56, 0)
            d = np.minimum(d, join(.02, bone(P, top, k, .052, .037), bone(P, k, v(*a)+v(0, .11, -.004), .036, .036),
                                   bone(P, v(*a)+v(0, .11, -.004), a, .036, .026)))
        return d

    def legs_paint(P, N):
        c = skin_paint(skin)(P, N)
        c = over(c, skin_paint("c97f68")(P, N), .5*sum(np.exp(-(np.linalg.norm(P-v(*k)-v(0, 0, .035), axis=1)/.025)**2) for k in knees))
        sock = smooth(-P[:, 1], -.172, -.168)
        return over(c, hexed("ece6d8")*(1-.2*smooth(-np.abs(P[:, 1]-.160), -.010, -.004))[:, None], sock)
    f.add("Legs", legs, (-.13, .05, -.09), (.13, .56, .09), legs_paint, 300, step=.004, middle=70, far=18)
    add_shoes(f, [((.050, -.055), .20), ((-.060, -.030), -.22)], leather("5b1f1e", shine=.8), 360, length=.185, width=.036,
              top=.062, scale=1)

    left = (.108, .935, -.008), (.172, .775, -.004), (.090, .745, .120)
    right = (-.108, .938, -.008), (-.228, 1.045, .030), (-.238, 1.215, .085)
    body = [(.40, 0, 0, .208, .180, .180), (.50, 0, 0, .178, .150, .150), (.62, 0, 0, .136, .108, .110),
            (.70, 0, .002, .098, .080, .078), (.80, 0, .002, .106, .084, .080), (.90, 0, 0, .108, .076, .078),
            (.965, 0, -.008, .080, .056, .060), (1.0, 0, -.01, .046, .042, .044)]

    def dress(P):
        x, y, z = P.T
        a = np.arctan2(x, z)
        d = loft(P, body, 2.05)
        d += smooth(-y, -.68, -.42)*.011*np.sin(13*a+.8*noise(P, .2, 4))
        for i, limb in enumerate((left, right)):
            sh, el = v(*limb[0]), v(*limb[1])
            # Puffed sleeves stop above the elbow.
            d = smin(d, ball(P, sh+(el-sh)*.18, .054)+.002*np.sin(70*(P@v(.3, 1, .4))), .016)
        return smax(d, .402-y, .005)

    def plaid(P, N):
        x, y, z = P.T
        a = np.arctan2(x, z)*.15
        c = np.broadcast_to(hexed("a8322f"), (len(P), 3))*(1+.08*noise(P, .07, 3))[:, None]
        for w, pitch, width, tone in ((a, .046, .012, "2c4a3c"), (y, .046, .012, "2c4a3c"), (a+.023, .046, .0035, "e6c873"), (y+.023, .046, .0035, "e6c873")):
            k = np.abs((w/pitch) % 1-.5)*pitch
            c = over(c, hexed(tone), .68*smooth(-k, -width/2-.002, -width/2+.001))
        c = over(c, hexed("f0e9d9"), smooth(-np.hypot(x, z+.01), -.086, -.082)*smooth(y, .935, .940))
        c = over(c, hexed("3c1d1a"), smooth(-np.abs(y-.700), -.013, -.010))
        return c
    f.add("Dress", dress, (-.25, .37, -.21), (.25, 1.02, .21), plaid, 1000, fine=1.7, middle=200, far=54)
    bare = [(left, 9), (right, 8)]
    f.add("Arms", lambda P: np.minimum(*(sleeve(P, *a, top=.034, mid=.029, cuff=.022, fold=0, seed=i) for a, i in bare)),
          (-.30, .68, -.08), (.22, 1.24, .16), skin_paint(skin), 300, step=.0035, middle=60, far=14)
    add_hand(f, "HandL", left[2], (-.3, .1, -.9), (-.85, .10, .25), -1, skin, scale=.68, curl=.55)
    add_hand(f, "HandR", right[2], (.10, .05, 1), (.05, 1, .10), 1, skin, scale=.70, curl=.10, spread=.45, thumb=.1)
    bear = v(.075, .825, .118)

    def teddy(P):
        q = (P-bear)@turn(-.35, .1, .3)
        M = np.column_stack((np.abs(q[:, 0]), q[:, 1], q[:, 2]))
        d = join(.010, egg(q, (0, 0, 0), (.036, .046, .032)), ball(q, (0, .066, .004), .032), ball(q, (0, .058, .034), .014),
                 ball(M, (.026, .092, .0), .012), bone(M, (.030, .022, .006), (.060, .000, .024), .0135, .012),
                 bone(M, (.020, -.036, .008), (.034, -.056, .040), .016, .016))
        return d+.0012*noise(P, .006, 2)

    def bear_paint(P, N):
        q = (P-bear)@turn(-.35, .1, .3)
        c = flat("a9773f", .2, seed=3)(P, N)
        c = over(c, hexed("dcbd8a"), smooth(-np.linalg.norm(q-v(0, .058, .046), axis=1), -.016, -.012))
        for at in ((.012, .073, .034), (-.012, .073, .034), (0, .061, .048)):
            c = over(c, v(.01, .008, .008), smooth(-np.linalg.norm(q-v(*at), axis=1), -.0055, -.004))
        return c
    f.add("Bear", teddy, bear-.13, bear+.13, bear_paint, 340, step=.0025, fine=1.6, middle=60, far=12)
    f.add("Neck", lambda P: bone(P, (0, .97, -.012), (0, 1.05, 0), .034, .032), (-.05, .97, -.06), (.05, 1.07, .05),
          skin_paint(skin), 60, middle=0)

    def bob(Q):
        x, y, z = Q.T
        M = np.column_stack((np.abs(x), y, z))
        d = join(.02, scalp(Q, .012, .040, -.10, 1.0), egg(Q, (0, -.015, -.050), (.078, .085, .060)),
                 bone(M, (.074, .035, .012), (.080, -.045, -.002), .017, .020),
                 bone(Q, (-.045, .046, .070), (.045, .046, .070), .016, .016))
        for sgn in (-1, 1):
            tail = [(sgn*.080, -.030, -.030), (sgn*.108, -.075, -.034), (sgn*.106, -.130, -.020)]
            d = smin(d, join(.008, bone(Q, tail[0], tail[1], .016, .021), bone(Q, tail[1], tail[2], .021, .008)), .006)
        return d+.0016*np.sin(260*x+3*noise(Q, .03, 4))
    head = add_head(f, (0, 1.114, .008), yaw=-.18, nod=-.16, tilt=.07, scale=.90, skin=skin, hair=bob, hair_color="8a5a30",
                    brows="6d4a2c", eyes="3b5c74", blush=.85, lips="b5554c",
                    shape=dict(slim=.98, jaw=.82, nose=.74, young=1., smile=.85))

    def bows(P):
        q = head.local(P)
        d = np.full(len(P), 9., dtype=np.float32)
        for sgn in (-1, 1):
            c = v(sgn*.094, -.040, -.026)
            for w in (-1, 1):
                d = np.minimum(d, egg(q, c+v(sgn*.006, w*.017, .012), (.010, .017, .014)))
        return d*.9
    f.add("Bows", bows, (-.15, 1.01, -.08), (.15, 1.14, .06), flat("e6c873", .1), 120, step=.0028, middle=20)
    return f


def trackman():
    """A section hand resting on a shovel, in striped overalls with the sleeves rolled."""
    f = Figure("Trackman")
    skin = "8a5c42"
    hips = (.092, .93, -.02), (-.092, .93, -.015)
    knees = (.150, .51, .015), (-.105, .50, .010)
    ankles = (.205, .085, -.030), (-.115, .085, -.055)
    legs = [*zip(hips, knees, ankles, strict=True)]
    body = [(.90, 0, -.005, .176, .118, .128), (1.02, 0, 0, .172, .124, .120), (1.14, 0, .012, .166, .122, .108),
            (1.27, 0, .026, .170, .112, .100), (1.34, 0, .032, .150, .100, .090)]

    def overalls(P):
        d = np.minimum(trouser(P, *legs[0], top=.099, mid=.080, hem=.077, fold=.011, seed=31),
                       trouser(P, *legs[1], top=.099, mid=.080, hem=.077, fold=.011, seed=32))
        x, y, z = P.T
        trunk = loft(P, body)+.5*drape(P, .006, 13, (.06, .10, .06))
        # A bib in front and a low back, with the shirt above them.
        top = np.where(z > .02, 1.335-9*np.maximum(np.abs(x)-.100, 0), 1.12)
        trunk = smax(trunk, y-top, .006)
        d = smin(d, trunk, .04)
        d = smin(d, block(P, (0, 1.235, .137), (.056, .046, .010), .006), .004)
        for s in (-1, 1):
            strap = [(s*.082, 1.325, .137), (s*.092, 1.43, .070), (s*.075, 1.462, -.030), (s*.040, 1.32, -.112), (s*.02, 1.12, -.118)]
            for a, b in zip(strap, strap[1:]):
                d = smin(d, bone(P, a, b, .0165, .0165), .004)
        return d

    def hickory(P, N):
        x, y, z = P.T
        # Stripes run down each leg and round the body with the cloth.
        a = np.arctan2(x, z)*.150
        for (hip, knee, ankle), side in zip(legs, (1, -1), strict=True):
            on = (y < .86) & (x*side > -.02)
            h = [ankle[1], knee[1], hip[1]]
            cx, cz = (np.interp(y, h, [ankle[i], knee[i], hip[i]]) for i in (0, 2))
            a = np.where(on, np.arctan2(x-cx, z-cz)*.082, a)
        line = np.abs((a/.0215) % 1-.5)*2
        c = over(np.broadcast_to(hexed("5a7291"), (len(P), 3)), hexed("d4d2c4"), smooth(line, .42, .62)*(1-smooth(y, 1.31, 1.33)))
        c = c*(1+.16*noise(P, .10, 3))[:, None]
        c = over(c, hexed("8a6a48"), .62*smooth(noise(P, .08, 5)-1.3*(y-.45), .0, 1.1))
        edge = np.maximum(np.abs(x)/.056, np.abs(y-1.235)/.046)
        c = over(c, c*.4, .8*np.exp(-((edge-1)/.05)**2)*smooth(z, .10, .12))
        for s in (-1, 1):
            c = over(c, BRASS*.9, smooth(-np.linalg.norm(P-v(s*.082, 1.318, .150), axis=1), -.013, -.010))
        return c
    f.add("Overalls", overalls, (-.32, .06, -.2), (.36, 1.49, .22), hickory, 1300, fine=1.1, middle=240, far=60)
    add_shoes(f, [((.205, -.095), .42), ((-.115, -.120), -.20)], leather("6d4a30"), 480, length=.29, width=.052, top=.10)

    rest = v(.055, 1.075, .330)
    left = (.170, 1.364, .012), (.292, 1.150, .110), (.120, 1.118, .270)
    right = (-.170, 1.364, .012), (-.262, 1.170, .130), (-.045, 1.105, .290)

    def rolled(a):
        sh, el, wr = (v(*p) for p in a)
        return sh, el, el+(wr-el)*.30

    def shirt(P):
        d = loft(P, [(1.08, 0, .008, .158, .108, .102), (1.27, 0, .022, .172, .110, .110), (1.39, 0, .012, .160, .086, .104),
                     (1.470, 0, .004, .088, .062, .070)])
        d = yoke(P, d, left, right, (1.468, .004), .044)+.45*drape(P, .005, 2)
        for i, a in enumerate((left, right)):
            sh, el, wr = rolled(a)
            d = smin(d, sleeve(P, sh, el, wr, top=.062, mid=.058, cuff=.055, fold=.010, seed=40+i), .035)
            t = (wr-el)/np.linalg.norm(wr-el)
            d = np.minimum(d, disc(P, wr-t*.030, wr+t*.008, .059, .009))
        for s in (-1, 1):
            d = smin(d, bone(P, (s*.030, 1.476, .066), (s*.056, 1.420, .100), .016, .009), .007)
        return d
    chambray = flat("a34a37", .16, .02, 6)

    def shirt_paint(P, N):
        c = chambray(P, N)
        line = smooth(np.abs((P[:, 1]/.05) % 1-.5)*2, .80, .92)
        return over(c, hexed("e3c9a0"), smooth(1.35*(P[:, 1]-1.425)-np.abs(P[:, 0]), -.003, .003)*smooth(P[:, 2], .02, .04))*(1-.25*line)[:, None]
    f.add("Shirt", shirt, (-.36, 1.04, -.14), (.38, 1.53, .24), shirt_paint, 900, middle=160, far=44)

    def forearm(P, a):
        _, el, wr = a
        return bone(P, el, wr, .043, .029)
    f.add("Arms", both(forearm, left, right), (-.33, 1.03, .03), (.36, 1.24, .36), skin_paint(skin), 200, step=.004, middle=40, far=10)
    add_hand(f, "HandR", right[2], (.25, -.95, .10), (.86, -.12, .34), 1, skin, scale=1.05, curl=.70, thumb=.6)
    add_hand(f, "HandL", left[2]+v(0, .020, 0), (-.25, -.95, .10), (-.74, -.02, .52), -1, skin, scale=1.05, curl=.55, thumb=.6)

    toe = v(.030, .02, .415)
    way = (rest-toe)/np.linalg.norm(rest-toe)

    def shovel(P):
        neck = toe+way*.30
        d = bone(P, neck-way*.03, rest-way*.105, .0165, .0155)
        for s in (-1, 1):
            d = smin(d, bone(P, rest-way*.105, rest+v(s*.050, -.012, 0), .011, .009), .006)
        d = np.minimum(d, bone(P, rest+v(-.052, 0, 0), rest+v(.052, 0, 0), .0145, .0145))
        # A round-point blade, dished toward the handle.
        x = P[:, 0]-(toe[0]+(P-toe)@way*way[0])
        h = (P-toe)@way
        n = v(0, way[2], -way[1])*-1
        dish = (P-toe)@n-.022*(1-(x/.11)**2)
        width = .104*np.sqrt(np.clip(h/.11, 0, 1))
        blade = np.maximum(np.abs(dish)-.0035, np.maximum(np.abs(x)-width, h-.262))
        return np.minimum(d, smin(blade*.8, bone(P, toe+way*.17+n*.02, neck+way*.02, .012, .020), .012))

    def shovel_paint(P, N):
        h = (P-toe)@way
        wood = hexed("b48a58")*(1+.25*noise(P, (.006, .09, .006), 5))[:, None]
        steel = over(np.broadcast_to(v(.20, .19, .185), (len(P), 3)), hexed("7a4a30"), smooth(noise(P, .035, 7), -.1, .7))
        steel = over(steel, v(.42, .42, .41), .7*smooth(-h, -.07, -.02))
        return over(wood, steel, smooth(-h, -.375, -.365))
    f.add("Shovel", shovel, (-.13, -.01, .24), (.20, 1.12, .50), shovel_paint, 380, step=.0034, middle=80, far=20)

    f.add("Neck", lambda P: bone(P, (0, 1.42, .000), (0, 1.55, .024), .057, .055),
          (-.08, 1.42, -.08), (.08, 1.58, .10), skin_paint(skin), 80, middle=0)
    head = add_head(f, (.004, 1.598, .044), yaw=.38, nod=.06, tilt=.05, skin=skin, hair=lambda Q: scalp(Q, .006, .05),
                    hair_color="4a443f", brows="2c2420", eyes="2f2018", blush=.25, lips="7d4438", stubble=.25,
                    shape=dict(slim=1.02, jaw=1.08, nose=1.22, smile=.35))
    hat = tilted(head, yaw=-.1, nod=-.10, roll=-.05, lift=.002)
    paint = ribbon("7d6a50", "3d2f24", .25)
    f.add("Hat", lambda P: fedora(hat(P), .098, .062, 1.2, 1.), (-.2, 1.59, -.18), (.21, 1.82, .27),
          lambda P, N: paint(hat(P), N), 560, step=.0028, fine=1.3, middle=100, far=26)
    return f


def traveller():
    """A man in a long camel coat and fedora with one case, waiting for the Limited."""
    f = Figure("Traveller")
    skin = "cf9a80"
    hips = (.088, .92, 0), (-.088, .92, 0)
    knees = (.100, .50, .030), (-.094, .50, .018)
    ankles = (.122, .075, .020), (-.100, .075, -.015)
    legs = [*zip(hips, knees, ankles, strict=True)]
    f.add("Trousers", lambda P: np.minimum(trouser(P, *legs[0], seed=51, crease=.005), trouser(P, *legs[1], seed=52, crease=.005)),
          (-.24, .05, -.14), (.26, .72, .18), flat("5d6068", .1, seed=2), 420, middle=90, far=22)
    add_shoes(f, [((.122, -.045), .30), ((-.100, -.080), -.16)], leather("4d2a1c", shine=.7))

    left = (.174, 1.366, -.012), (.292, 1.150, -.050), (.196, .985, .085)
    right = (-.174, 1.360, -.012), (-.258, 1.118, -.030), (-.268, .868, .030)
    body = [(.545, 0, .004, .208, .160, .158), (.75, 0, .002, .198, .146, .148), (.95, 0, 0, .188, .132, .138),
            (1.10, 0, 0, .176, .128, .118), (1.28, 0, .002, .192, .134, .126), (1.40, 0, -.006, .176, .100, .112),
            (1.475, 0, -.016, .092, .068, .072)]

    def lapel(P):
        x, y, z = P.T
        a = np.abs(x)
        inner, outer = .34*(y-1.185), .112-.10*np.abs(y-1.345)
        return smooth(a-inner, -.003, .003)*smooth(outer-a, -.003, .003)*smooth(y, 1.185, 1.20)*smooth(z, .01, .04)

    def coat(P):
        x, y, z = P.T
        d = yoke(P, loft(P, body), left, right, r=.048)
        d += smooth(-y, -1.0, -.60)*.008*np.sin(7*np.arctan2(x, z)+noise(P, (.2, .3, .2), 5))
        d += .5*drape(P, .006, 23, (.06, .17, .06))
        for s, a in ((7, left), (8, right)):
            d = smin(d, sleeve(P, *a, top=.065, mid=.059, cuff=.052, fold=.009, seed=s), .035)
        d -= .006*lapel(P)
        # Pocket flaps, the vent and the edge of the front, which laps right over left.
        for s in (-1, 1):
            d = smin(d, block(P, (s*.112, 1.005, .118), (.050, .018, .014), .005), .004)
        d -= .004*smooth(x, -.004, .0)*smooth(-x, -.066, -.060)*smooth(z, .04, .06)*smooth(-y, -1.19, -1.18)
        vent = np.maximum(np.abs(x)-.004, np.maximum(z+.06, y-.86))
        d = smax(d, -vent, .004)
        # The collar stands away from the neck.
        collar = smax(bone(P, (0, 1.450, -.020), (0, 1.500, -.012), .078, .070), .25*P[:, 2]+P[:, 1]-1.502, .006)
        collar = smax(collar, z-.030, .008)
        return smin(smax(d, .548-y, .006), collar, .006)
    camel = flat("b08a58", .10, .025, 9)

    def coat_paint(P, N):
        x, y, z = P.T
        c = camel(P, N)
        a = np.abs(x)
        opening = smooth(.34*(y-1.185)-a, -.003, .003)*smooth(z, .01, .03)
        front = smooth(z, .03, .05)
        edge = np.exp(-((x+.003)/.003)**2)*smooth(-y, -1.19, -1.18)*front
        rim = np.maximum(np.exp(-((a-.34*(y-1.185))/.003)**2), np.exp(-((a-(.112-.10*np.abs(y-1.345)))/.003)**2))
        notch = np.exp(-((y-1.375-.25*(a-.06))/.003)**2)*smooth(a, .055, .06)*smooth(-a, -.105, -.10)
        c = over(c, c*.38, .75*np.maximum(edge, np.maximum(rim, notch)*smooth(y, 1.19, 1.2)*front*(a < .125)))
        inside = np.broadcast_to(hexed("ece5d6"), (len(P), 3))
        tie = smooth(.016+.09*np.maximum(1.43-y, 0)-a, -.002, .002)
        stripe = smooth(np.sin((x+y)*260), .2, .5)[:, None]
        inside = over(inside, hexed("2f4a66"), tie)*(1-tie[:, None]*0)+tie[:, None]*stripe*hexed("b9893e")*.7
        c = over(c, inside, opening)
        return over(c, inside, smooth(y, 1.462, 1.468)*smooth(z, .03, .036))
    f.add("Coat", coat, (-.38, .51, -.22), (.38, 1.53, .23), coat_paint, 1600, fine=1.2, middle=290, far=78)
    pair = [((s, y, .150-.012*(y < 1)), (0, 0, 1)) for s in (.018, .050) for y in (1.02, 1.09, 1.16)]
    f.add("Buttons", lambda P: buttons([((x-.004 if x < .03 else x+.012, y, .126 if y < 1.1 else .131), n)
                                        for (x, y, _), n in pair], .0105, .006)(P),
          (-.02, .99, .08), (.10, 1.19, .18), lambda P, N: np.broadcast_to(hexed("3d2718"), (len(P), 3)), 120, step=.003, middle=0)
    # The left hand rests in the coat pocket. The right holds the case.
    add_hand(f, "HandR", right[2], (1, 0, .05), (-.02, -1, .12), 1, skin, curl=1.12, thumb=.95)
    case = v(-.262, .560, .042)

    def suitcase(P):
        q = (P-case)@turn(.06)
        d = block(q, (0, 0, 0), (.068, .150, .220), .020)
        d = np.minimum(d, np.maximum(d-.0025, np.abs(np.abs(q[:, 2])-.120)-.016))
        for sy in (-1, 1):
            for sz in (-1, 1):
                d = np.minimum(d, block(q, (0, sy*.130, sz*.200), (.0705, .024, .024), .016))
        for sz in (-1, 1):
            d = np.minimum(d, bone(q, (0, .150, sz*.060), (0, .226, sz*.045), .0055, .0065))
        d = np.minimum(d, bone(q, (0, .226, -.045), (0, .226, .045), .0100, .0100))
        for sz in (-.085, .085):
            d = np.minimum(d, block(q, (0, .152, sz), (.016, .006, .014), .003))
        return d

    def case_paint(P, N):
        q = (P-case)@turn(.06)
        c = flat("8a5230", .16, .03, 7)(P, N)
        dark = np.maximum(smooth(-np.abs(np.abs(q[:, 2])-.120), -.0175, -.0155), 0)
        dark = np.maximum(dark, smooth(np.abs(q[:, 1]), .104, .108)*smooth(np.abs(q[:, 2]), .174, .178))
        c = over(c, hexed("4a2817"), .85*dark)
        c = over(c, c*.3, .7*np.exp(-(q[:, 0]/.0022)**2)*smooth(np.maximum(np.abs(q[:, 1])/.150, np.abs(q[:, 2])/.220), .97, .99))
        lock = smooth(-np.abs(np.abs(q[:, 2])-.085), -.0145, -.0125)*smooth(q[:, 1], .143, .148)*smooth(-np.abs(q[:, 0]), -.017, -.015)
        label = smooth(-np.abs(q[:, 1]-.03), -.038, -.036)*smooth(-np.abs(q[:, 2]-.02), -.056, -.054)*smooth(-q[:, 0], .060, .064)
        c = over(c, hexed("d9b56a"), .9*label)
        c = over(c, hexed("3f6a5c"), label*smooth(-np.abs(q[:, 1]-.03), -.022, -.020)*smooth(-np.abs(q[:, 2]-.02), -.044, -.042))
        return over(c, BRASS, lock)
    f.add("Case", suitcase, case-v(.10, .19, .27), case+v(.10, .26, .27), case_paint, 520, step=.004, middle=90, far=20)
    f.add("Neck", lambda P: bone(P, (0, 1.42, -.018), (0, 1.55, -.004), .054, .052),
          (-.08, 1.42, -.09), (.08, 1.58, .07), skin_paint(skin), 80, middle=0)
    head = add_head(f, (0, 1.610, .012), yaw=-.42, nod=.0, skin=skin, hair=lambda Q: scalp(Q, .006, .05),
                    hair_color="3b2a1d", brows="35271c", eyes="46603f", blush=.35, stubble=.18,
                    shape=dict(slim=.98, jaw=1.0, nose=1.0, smile=.20))
    hat = tilted(head, yaw=.0, nod=.05, roll=.07)
    paint = ribbon("6a5444", "2b211c")
    f.add("Hat", lambda P: fedora(hat(P)), (-.19, 1.60, -.19), (.19, 1.84, .22),
          lambda P, N: paint(hat(P), N), 560, step=.0028, fine=1.3, middle=100, far=26)
    return f


FIGURES = (agent, miner, lady, child, trackman, traveller, collier)
