"""Original trackside chalk and occasional paint on Ridge & Hollow's coal cars.

Paths are pen strokes in the 1024 px sheet, seen from outside the car.
The two slots on each side run left to right. A blank keeps the same steel,
including the rust and the paint showing through it, as the uncut sheet.
"""
import numpy as np

# Linear pigment, before exposure and a coat of road dirt.
CHALK = (.88,.84,.72)
BUFF = (.85,.62,.33)
RED = (.72,.25,.11)

# Pigment, pressure, stroke width and pen paths. | lifts the chalk.
# On the 80 by 28 panels the centre post hides columns 36 through 43.
MARKS = {
    # One letter in each bay. Sweep the foot of the L across an old buff
    # stroke, then tuck a spray of laurel into the open side of the G.
    (3001,1,1): (
        (BUFF,.52,3.4,"8,23 16,21 27,23 35,21|47,19 51,22 58,20"),
        (CHALK,1,3.7,
         "6,21 13,18 22,12 25,8 25,5 22,4 19,5 16,8 13,15 10,21 7,22 6,21 "
         "9,19 15,19 24,21 30,21 35,18|"
         "64,8 63,5 59,4 54,5 49,9 46.5,15 47,19 50,20 55,19 60,16 62,13 "
         "61,18 59,23|55,13 61,12 66,12"),
        (BUFF,.86,1.8,
         "63,22 70,17 75,9 75,6 72,9 72,13|68,18 66,14 67,10 69,14 68,18|"
         "69,18 74,15 77,15 75,18 70,19"),
    ),
    (3001,-1,1): ((BUFF,.52,1.55,"2,18 4,10 7,6|2,17 8,15"),),

    # Old chalk rubbed away near a post. Almost clean on both sides.
    (3002,1,0): ((CHALK,.38,1.2,"3,12 5,5|7,13 9,4|11,12 13,6"),),
    (3002,-1,1): ((CHALK,.39,1.5,"2,12 4,16 8,7"),),

    # The walking wren. One foot on the wire, one off, with a little bindle.
    (3003,1,1): (
        (BUFF,.83,2.25,
         "12,3 23,5 40,8 57,13|21,6 17,9 13,14 14,17 21,19 27,18 29,15 26,10 21,6 "
         "24,3|17,9 24,9|16,14 20,10"),
        (CHALK,.96,2.65,
         "30,10 39,13 46,12 53,10 58,5 62,3.5 66,4 69,7.5 76,8 68,10.5 "
         "66,15 62,18 56,19 51,18 46,15 40,15 32,14|"
         "54,19 52,24 58,24|61,18 64,22 69,19"),
        (CHALK,.93,1.7,
         "45,13 55,11 57,12 54,14 50,15 47,14|64,7 64.3,7.3|"
         "6,24 20,23 33,24 43,24 55,24 68,24 75,23"),
    ),
    (3003,1,0): ((BUFF,.38,1.4,"3,16 8,7 12,5|5,11 12,12"),),
    (3003,-1,0): (
        (RED,.64,4.5,"6,23 21,21 35,21 47,19 65,19 75,16"),
        (CHALK,1,3.45,
         "30,9 28,6 24,5 18,6 15,9 14,13 17,15 23,14 28,11 31,7 29,14 "
         "25,19 20,22 14,23 11,22|"
         "46,11 52,5 50,20|59,6 68,5 75,4 69,11 65,17 64,21|61,13 71,12"),
    ),

    # A pocket version of the two Ridge & Hollow ridges over the river.
    (3004,-1,0): (
        (RED,.69,4.4,"12,13 16,9 20,8 26,9 29,13|16,13 21,11 27,13"),
        (BUFF,.96,2.7,"11,14 13,10 16,7 21,6 25,7 29,10 30,14|9,9 6,7|18,4 17,2|29,6 32,3"),
        (CHALK,.91,2.55,
         "4,18 13,14 17,15 21,12 27,15 29,15 36,18 45,13 49,12 58,6 64,10 "
         "67,9 76,15|15,20 27,19 39,19 58,17 52,20 45,22 51,24 68,24"),
        (CHALK,.55,1.15,"46,14 54,15 61,11 63,13 66,12 71,15|23,23 32,22"),
    ),
    (3004,1,0): ((BUFF,.59,1.7,"3,14 10,15 21,9 13,8|21,9 18,16"),),
    (3004,-1,1): ((CHALK,.59,1.55,"2,8 8,17|2,17 8,6"),),

    # A switch list number. Give the one a distinct flag and foot.
    (3005,1,0): (
        (CHALK,.92,1.7,
         "7.5,6 3,6.5 2.5,12 5,11 7,12 7,15 5.5,18 3,19 1.5,18|"
         "10,9 12.5,5.5 12,18|9.5,18.5 14,18|"
         "22.5,4.5 17.5,5 17,11 19.5,10 22,11 22,14 20,17 17,17.5 16.5,16.5"),
    ),
    (3005,-1,1): ((CHALK,.63,1.45,"2,20 2.5,12 3,5 6,4 8,5 8,8 7,10 3,12 5,14 8,18"),),

    # Lichtensee. Let the centre post stand in for the pier between two
    # open arches. A low ridge on one side, a glimpse of the red train on the other.
    (3006,1,1): (
        (CHALK,.85,2.6,
         "4,9 14,8 27,9 35,8 51,7 65,8 75,7|"
         "10,21 11,16 14,13 18,11 22,11 26,12 30,15 32,19 32,22|"
         "47,22 48,17 51,13 55,11 59,10.5 63,12 67,15 69,19 69,21"),
        (CHALK,.70,2.35,
         "7,18 8,9 13,9 9,14 9,20|33,21 34,10 30,10 34,16|"
         "45,21 45,9 50,8 46,14|71,20 72,8 67,8 70,13"),
        (BUFF,.79,1.85,"7,8 15,3 19,6 23,4 30,8|19,6 17,8"),
        (RED,.81,2.25,"47,5 54,5 54,6 47,6|58,5 67,4 69,6 58,6"),
        (CHALK,.60,1.55,"14,23 22,22 28,23 35,23|24,26 32,25|48,23 53,22 61,23 72,22|55,25 66,25"),
    ),
    # Wintertal's wind-bent fir on the return.
    (3006,-1,0): (
        (CHALK,.70,1.4,
         "6,22 12,20 17,20 27,22 34,21|16,22 17,13 20,5 14,10 18,10 "
         "21,12 19,9|16,11 11,15 16,14 23,17 19,12|14,15 9,19 16,17 23,20"),
        (CHALK,.52,1.25,"26,7 32,13|26,13 33,7|30,5 29,15|25,10 34,10"),
    ),
    (3006,-1,1): ((BUFF,.42,1.2,"2,14 3,6|6,14 7,7|2,13 8,8"),),
}


def stroke_mask(rng,shape,weight,paths,spray):
    """A worn chisel tip. Vary pressure along the stroke and soften the edges
    before reducing to the packed sheet. The broadest pulls leave a dry tail.
    """
    scale = 4
    height,width = shape
    v,u = np.indices((height*scale,width*scale),dtype=np.float32)
    x,y = (u+.5)/scale,(v+.5)/scale
    ink = np.zeros_like(x)
    for path in paths.split("|"):
        pts = np.array([p.split(",") for p in path.split()],dtype=float)
        length = np.linalg.norm(np.diff(pts,axis=0),axis=1)
        run = np.r_[0,length.cumsum()]
        # Press and lift over several texels, independent of the number of
        # vertices used for a curve. Tilt the tip on the downstrokes.
        steps = np.linspace(0,run[-1],max(3,int(run[-1]/4)+1))
        pressure = rng.uniform(.71,1.24,steps.size)
        pressure[[0,-1]] *= (.8,.59)
        for i,((a,b),(c,d)) in enumerate(zip(pts,pts[1:])):
            dx,dy = c-a,d-b
            t = np.clip(((x-a)*dx+(y-b)*dy)/(dx*dx+dy*dy),0,1)
            r = np.hypot(x-a-t*dx,y-b-t*dy)
            force = np.interp(run[i]+t*length[i],steps,pressure)
            radius = weight*force*(.46+.09*abs(dy)/length[i])
            ink = np.maximum(ink,np.clip((radius-r)*1.25+.5,0,1))
            if spray:
                ink = np.maximum(ink,.42*np.exp(-.18*r*r))
    mask = ink.reshape(height,scale,width,scale).mean(axis=(1,3))
    # Drag a little loose pigment down and along the sheet. No wrap at the edges.
    smear = np.zeros_like(mask)
    smear[1:,1:] = mask[:-1,:-1]*.14
    smear[1:,2:] += mask[:-1,:-2]*.07
    return np.clip(mask+smear*(1-mask),0,1)


def mark_sheet(tile,number,side,spot):
    """Draw on the existing dirt in linear light, then let rain and coal show through."""
    strokes = MARKS.get((number,side,spot))
    if not strokes:
        return
    rng = np.random.default_rng(10*number+2*side+spot)
    height,width = tile.shape[:2]
    v,u = np.indices((height,width))
    # The steel tooth catches chalk unevenly. Rust breaks through the oldest
    # strokes first. Rain sweeps soot down across several strokes at once.
    rgb = tile[:,:,:3].astype(float)/255
    rgb = np.where(rgb<.04045,rgb/12.92,((rgb+.055)/1.055)**2.4)
    paint = tile[:,:,3]/255
    rust = np.maximum(0,rgb[:,:,0]-rgb[:,:,2])
    rain = rng.uniform(0,1,width)**8
    pits = rng.random(u.shape)**14
    if width<40:
        pits *= .45
    dust = np.clip(1.08-.17*v/height-.45*rain-1.5*rust-.85*pits+rng.normal(0,.11,v.shape),.07,1)
    for tone,strength,weight,paths in strokes:
        ink = stroke_mask(rng,paint.shape,weight,paths,tone==RED)
        cover = np.clip(ink*strength*dust,0,1)
        rgb += (np.array(tone)-rgb)*cover[:,:,None]
        # Let some paint show through even the strongest chalk. Otherwise
        # alpha-weighted resizing can punch black holes in the half-size map.
        paint *= 1-.75*cover
    tile[:,:,:3] = np.rint(255*np.where(rgb<.0031308,rgb*12.92,1.055*rgb**(1/2.4)-.055))
    tile[:,:,3] = np.rint(255*paint)
