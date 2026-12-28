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
MARKS = {
    # Loop the L under the G. A little spray of laurel, right of the initials.
    (3001,1,1): (
        (CHALK,.83,1.7,
         "9,24 14,21 20,14 22,9 21,7 18,8 15,12 13,18 11,23 8,25 6,24 9,22 "
         "14,22 21,25 26,25 31,23|36,12 36,9 34,8 30,9 26,12 23,17 23,20 "
         "25,22 29,21 34,16 30,17 37,15 34,16 32,23 30,28 26,31 23,31 "
         "22,29 25,27 33,24 41,23"),
        (BUFF,.66,1.25,
         "40,23 46,18 51,10 51,7 48,10 48,14|44,20 42,16 43,12 45,15 44,20|"
         "45,19 50,16 54,16 51,19 45,19"),
    ),
    (3001,-1,1): ((BUFF,.52,1.55,"2,18 4,10 7,6|2,17 8,15"),),

    # Old chalk rubbed away near a post. Almost clean on both sides.
    (3002,1,0): ((CHALK,.49,1.25,"3,12 5,5|7,13 9,4|11,12 13,6"),),
    (3002,-1,1): ((CHALK,.39,1.5,"2,12 4,16 8,7"),),

    # The walking wren. One foot on the wire, one off, with a little bindle.
    (3003,1,1): (
        (CHALK,.87,1.65,
         "10,14 17,17 24,17 29,14 32,9 36,7 40,8 42,11 49,12 42,14 "
         "41,19 38,23 33,25 26,24 20,20 14,20 8,18 17,18|"
         "22,19 31,16 29,20 25,21 22,19|38,11 38,11.4|"
         "29,25 28,30 33,30|35,24 38,28 42,26|15,32 26,30 41,31 50,30"),
        (BUFF,.67,1.35,"16,6 37,22|19,9 15,10 13,14 18,16 22,14 21,11 19,9 20,6"),
    ),
    (3003,1,0): ((BUFF,.38,1.4,"3,16 8,7 12,5|5,11 12,12"),),
    (3003,-1,0): (
        (RED,.48,2.75,"8,29 19,26 39,24 50,21"),
        (CHALK,.89,1.8,
         "22,12 20,9 16,9 12,12 11,16 14,18 18,17 23,11 21,17 15,24 12,25|"
         "27,15 33,9 29,22|39,11 50,8 43,16 40,22 40,25|40,16 48,14"),
    ),

    # A pocket version of the two Ridge & Hollow ridges over the river.
    (3004,-1,0): (
        (RED,.46,2.2,"13,17 14,13 17,10 22,9 25,11 27,15"),
        (BUFF,.73,1.4,"13,17 14,12 17,9 21,8 25,10 27,15|11,10 9,7|18,5 18,3|27,7 29,5"),
        (CHALK,.70,1.5,
         "5,23 14,17 17,19 20,16 27,22 34,17 39,11 45,16 47,15 54,20|"
         "33,18 39,20 42,18 46,21|12,25 28,24 41,24 34,27 24,29 28,30 48,31"),
    ),
    (3004,1,0): ((BUFF,.59,1.7,"3,14 10,15 21,9 13,8|21,9 18,16"),),
    (3004,-1,1): ((CHALK,.59,1.55,"2,8 8,17|2,17 8,6"),),

    # A quick, sloping switch list number, with an older stroke behind it.
    (3005,1,0): (
        (BUFF,.31,1.85,"6,6 12,14 18,19"),
        (CHALK,.82,1.25,
         "9,9 4,10 3,14 6,13 8,14 8,16 6,18 3,19 2,18|10,11 13,8 11,17|"
         "22,6 17,7 16,11 19,10 21,11 20,14 18,16 15,15|9,21 15,18 21,17"),
    ),
    (3005,-1,1): ((CHALK,.63,1.4,"2,17 2,10 5,7 8,8 7,12 2,13 6,17 8,16"),),

    # Across the lake on Lichtensee. Wintertal's wind-bent fir on the return.
    (3006,1,1): (
        (CHALK,.62,1.55,
         "7,15 25,14 43,14 52,13|11,23 12,16 15,16 15,23 17,19 20,17 "
         "23,18 25,21 25,24 28,24 28,20 31,17 34,17 37,19 38,24 "
         "41,23 42,19 45,16 47,17 48,21|18,27 26,26 34,28 44,26|24,31 29,30 36,31"),
        (BUFF,.52,1.15,"14,12 21,7 24,10 28,8 31,11 36,5 43,11"),
    ),
    (3006,-1,0): (
        (CHALK,.7,1.55,
         "10,28 17,24 24,24 39,27 47,25|24,26 25,16 29,6 21,13 26,12 "
         "31,15 28,11|24,13 17,18 24,17 33,21 28,15|21,18 14,23 23,21 33,25"),
        (CHALK,.52,1.3,"37,8 45,16|38,16 46,8|42,6 41,18|35,12 48,12"),
    ),
    (3006,-1,1): ((BUFF,.42,1.2,"2,14 3,6|6,14 7,7|2,13 8,8"),),
}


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
    x = u+.5+rng.normal(0,.13,u.shape)
    y = v+.5+rng.normal(0,.13,v.shape)
    rgb = tile[:,:,:3].astype(float)/255
    rgb = np.where(rgb<.04045,rgb/12.92,((rgb+.055)/1.055)**2.4)
    paint = tile[:,:,3]/255
    rust = np.maximum(0,rgb[:,:,0]-rgb[:,:,2])
    rain = rng.uniform(0,1,width)**7
    dust = np.clip(.93-.17*v/height-.35*rain-1.6*rust+rng.normal(0,.13,v.shape),.18,1)
    for tone,strength,weight,paths in strokes:
        ink = np.zeros_like(paint)
        for path in paths.split("|"):
            pts = [tuple(map(float,p.split(","))) for p in path.split()]
            for (a,b),(c,d) in zip(pts,pts[1:]):
                dx,dy = c-a,d-b
                t = np.clip(((x-a)*dx+(y-b)*dy)/(dx*dx+dy*dy),0,1)
                r = np.hypot(x-a-t*dx,y-b-t*dy)
                radius = weight*rng.uniform(.38,.61)
                line = np.clip(radius+.54-r,0,1)
                if tone==RED:
                    # A soft fringe of atomised oxide paint and a few stray flecks.
                    line += np.exp(-.22*r*r)*rng.uniform(0,.48,r.shape)
                ink = np.maximum(ink,line)
        cover = np.clip(ink*strength*dust,0,1)
        rgb += (np.array(tone)-rgb)*cover[:,:,None]
        paint *= 1-cover
    tile[:,:,:3] = np.rint(255*np.where(rgb<.0031308,rgb*12.92,1.055*rgb**(1/2.4)-.055))
    tile[:,:,3] = np.rint(255*paint)
