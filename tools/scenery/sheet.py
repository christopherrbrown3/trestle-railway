"""One original 512 px sheet. Rectangles below use top-left image coordinates."""
from contextlib import contextmanager

import bpy
import numpy as np
from mathutils import Vector

import geometry as g
from instruments import GLYPHS


SIDING = (4, 5, 508, 194)
STEEL = (5, 209, 374, 276)
JOINT = (5, 289, 374, 347)
STONE = (391, 209, 506, 347)
BOARD = (5, 362, 335, 427)
NOTICE = (350, 362, 505, 426)
SASH = (6, 441, 258, 505)
ROOF = (274, 441, 460, 505)
BULB = (486, 462, 494, 476)


def paint():
    y, x = np.indices((512, 512))
    rng = np.random.default_rng(1927)

    def noise(cols, rows):
        grid = rng.standard_normal((rows+1, cols+1))
        u, v = x*cols/512, y*rows/512
        i, j = u.astype(int), v.astype(int)
        u, v = u-i, v-j
        return ((1-u)*((1-v)*grid[j,i] + v*grid[j+1,i]) +
                u*((1-v)*grid[j,i+1] + v*grid[j+1,i+1]))

    grain = noise(512,512)
    grime = noise(22,19)
    pits = noise(143,133)
    rain = noise(329,10)
    runoff = np.maximum(0, rain + .4*pits - .6)
    light = .87 + .053*grain + .06*grime + .048*pits - .12*runoff
    rust = np.clip(.27*grime + .16*rain + .16*grain + .19*pits - .07, 0, .84)
    # Long, coal-black leaks below the laps, with the zinc still bright on the ribs.
    rib = np.cos(2*np.pi*x/10)
    light[:201] += (.115*rib - .13*(rib < -.8) - .11*(x%60 < 2)
                    + .055*rng.standard_normal(9)[x//60]
                    - .25*np.exp(-y/15) - .25*np.exp(-abs(y-194)/12)
                    - .14*np.maximum(rain,0)*np.exp(-(y%96)/34))[:201]
    light[:201] -= .19*(y[:201]%96 < 3)
    # Shadows behind the edges of built-up members. The concrete pier has
    # formwork lines, water under the cap and a band of dark fines at its foot.
    light[201:355,:383] -= (.22*np.exp(-abs(y-209)/7) +
                            .24*np.exp(-abs(y-347)/7))[201:355,:383]
    wet = (x >= 383) & (y >= 201) & (y < 355)
    light[wet] -= (.33*np.clip((y-302)/40,0,1) + .26*np.exp(-abs(y-209)/12)
                   + .10*(y%43 < 2) + .09*runoff)[wet]
    rust[wet] *= .47
    # Raised roof seams and soot accumulated downslope.
    roof = (x > 265) & (y > 434)
    light[roof] += (.11*(x%21 < 3) - .27*(x%21 > 18) - .18*(y-440)/72)[roof]
    rgb = light[:,:,None] * (1 - rust[:,:,None]*[.04,.48,.71])
    # Alternating highlight and shadow on the heads of the rivets and screws.
    for start,stop,pitch,rows,r in [(5,509,20,[12,93,188],1.1),
                                    (11,375,17,[296,341],2.6)]:
        for row in rows:
            for col in range(start,stop,pitch):
                a, b = np.mgrid[-4:5,-4:5]
                patch = rgb[row-4:row+5,col-4:col+5]
                # Long girders use a strip stretched along the bolt line.
                d = np.hypot(a,b*(1.9 if pitch==17 else 1))
                patch[d < r+1] *= .48
                patch[d < r] = np.where((a+b)[d < r,None] < 0, .99, .59)

    # Old mill glazing, twelve panes across, three high. A few lower panes
    # have been replaced. Painted reflections keep the windows opaque.
    glass = (x < 266) & (y > 434)
    u, v = (x-6)%21, (y-441)%21
    panes = rng.uniform(.64,1.21,(5,14))
    tint = panes[np.clip((y-441)//21,0,4),np.clip((x-6)//21,0,13)]
    brightness = (.244+.0031*(505-y)+.068*(u+v<17)+.02*grain)*tint
    rgb[glass] = (brightness[:,:,None]*[.68,.94,1.15])[glass]
    rgb[glass & ((u < 2) | (v < 2))] = [.11,.105,.09]
    rgb[glass & ((u == 2) | (v == 2))] = [.49,.43,.36]
    rgb[436:,469:] = [1,.986,.96]

    # Use the stock workshop's engraved alphabet, extended for the mine.
    letters = {**GLYPHS, "G":"45 36 16 05 01 10 30 41 43 23",
               "C":"45 36 16 05 01 10 30 41", "K":"06 00|46 02|13 40"}
    def line(text, cx, cy, sx, sy, weight, color):
        left = cx - (len(text)*6.4-2.4)*sx/2
        for index,char in enumerate(text):
            for stroke in letters.get(char,"").split("|"):
                points = [(left+(index*6.4+int(p[0]))*sx,cy+(3-int(p[1]))*sy)
                          for p in stroke.split()]
                for (a,b),(c,d) in zip(points,points[1:]):
                    dx,dy = c-a,d-b
                    t = np.clip(((x-a)*dx + (y-b)*dy)/(dx*dx+dy*dy),0,1)
                    rgb[np.hypot(x-a-t*dx,y-b-t*dy) < weight] = color

    cream = [.99,.92,.76]
    for (l,t,r,b),ink in [(BOARD,[.20,.22,.21]),(NOTICE,[.69,.22,.12])]:
        border = np.minimum(np.minimum(x-l,r-x), np.minimum(y-t,b-y))
        rgb[border >= -5] = ink
        rgb[(border >= 3) & (border < 6)] = cream
    line("LAUREL GAP",170,394,4.82,5.7,3.8,cream)
    line("DANGER",427,380,3.2,2.65,2.2,cream)
    rgb[395:419,357:499] = cream
    line("KEEP CLEAR",428,407,2.1,2.2,1.55,[.15,.13,.11])
    wear = (y > 355) & (y < 433)
    rgb[wear] *= (.93 + .05*grain - .09*runoff - .32*(pits+grain>2.9))[wear,None]
    pixels = np.ones((512,512,4), dtype=np.float32)
    pixels[:,:,:3] = np.clip(rgb[::-1],0,1)
    image = bpy.data.images.new("Mill",512,512,alpha=False)
    image.colorspace_settings.name = "sRGB"
    image.pixels.foreach_set(pixels.ravel())
    image.update()
    image.pack()
    return image


# The stock workshop batches by finish. Record face ranges before Blender
# triangulates so the very same UVs work on both scales of the atlas.
patches = {}


@contextmanager
def use(rect,finish="Satin"):
    faces = g.batch(finish).faces
    start = len(faces)
    yield
    for i in range(start,len(faces)):
        patches[finish,i] = rect


def unwrap(mesh,finish):
    layer = mesh.uv_layers.active or mesh.uv_layers.new(name="Mill")
    for face in mesh.polygons:
        rect = patches.get((finish,face.index), BULB if finish=="Glow" else STEEL)
        l,t,r,b = rect
        points = [mesh.vertices[i].co for i in face.vertices]
        normal = face.normal
        if rect in (STEEL, JOINT):
            # Angle iron, flanges and cover plates run along the longest edge.
            right = max((q-p for p,q in zip(points,points[1:]+points[:1])),
                        key=lambda edge: edge.length_squared).normalized()
            length = max(p.dot(right) for p in points) - min(p.dot(right) for p in points)
            width = min(r-l, max(24, length*(72 if rect==JOINT else 51)))
            l += round(((r-l)-width)*((face.index*61)%101)/101)
            r = l+round(width)
        elif abs(normal.z) > .8:
            right = Vector((1,0,0))
        else:
            right = Vector((0,0,1)).cross(normal).normalized()
        up = normal.cross(right)
        u = [p.dot(right) for p in points]
        v = [p.dot(up) for p in points]
        du = max(max(u)-min(u),1e-6)
        dv = max(max(v)-min(v),1e-6)
        if rect==SIDING:
            r = min(r,l+60*du)
        for loop,a,h in zip(face.loop_indices,u,v):
            # Sixteenths of a texel are exact binary fractions. Keep UVs
            # float, without spending meshopt bytes on projection noise.
            layer.uv[loop].vector = (round(16*(l+(r-l)*(a-min(u))/du))/8192,
                                     1-round(16*(b-(b-t)*(h-min(v))/dv))/8192)
